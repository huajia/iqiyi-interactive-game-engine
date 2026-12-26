import { PlatformError } from './platform-bridge.mjs';

// One native bridge can serve several scenes. Remounting a scene must not
// release a pending send, open two login sheets or reset the rate limit.
const gates = new WeakMap();
const messages = {
  BAD_PARAM: '参数错误', NOT_LOGGED_IN: '未登录', ROLE_UNAVAILABLE: '角色不可用',
  AUDIT_REJECTED: '内容未通过审核', VOICE_UNSUPPORTED: '角色未开启语音',
  RATE_LIMITED: '请求过于频繁', TIMEOUT: '生成超时', UNAVAILABLE: '服务暂不可用'
};
const reasons = new Map(Object.entries(messages).map(([key, value]) => [value, key]));
const validId = id => typeof id === 'string' && /^[1-9][0-9]{0,19}$/.test(id);
function requireParam(ok, message) {
  if (!ok) throw new PlatformError('BAD_PARAM', message);
}
function requireResult(ok) {
  if (!ok) throw new PlatformError('INVALID_RESPONSE', '角色服务返回格式错误');
}
function idsOf(value) {
  const ids = typeof value === 'string' ? value.split(',') : Array.isArray(value) ? Array.from(value) : [];
  requireParam(ids.length >= 1 && ids.length <= 50 && ids.every(validId), '需要 1 至 50 个有效角色 ID');
  return ids;
}
function card(row) {
  requireResult(validId(row?.roleId) && typeof row.roleName === 'string' &&
    typeof (row.qVersionImage ?? '') === 'string' && typeof (row.briefDesc ?? '') === 'string');
  return {roleId:row.roleId, roleName:row.roleName, qVersionImage:row.qVersionImage ?? '', briefDesc:row.briefDesc ?? ''};
}
function businessFailure(result) {
  const msg = typeof result.msg === 'string' ? result.msg.trim() : '';
  const reason = result.data?.reason || reasons.get(msg);
  // Never attach the rejected packet, server echoes or prompt to the error.
  const error = new PlatformError(reason || 'ROLE_BUSINESS_ERROR',
    reason === 'AUDIT_REJECTED' ? messages.AUDIT_REJECTED : msg || messages[reason] || '角色请求失败');
  error.reason = reason;
  error.businessCode = result.code;
  error.requestId = result.data?.requestId;
  return error;
}
function withContext(turns, pe) {
  if (!turns?.length) return pe;
  const suffix = '\n本轮：' + pe;
  let previous = '';
  for (let i = turns.length - 1; i >= 0; i--) {
    const line = '玩家：' + turns[i].pe + '\n角色：' + turns[i].text + '\n';
    if (line.length + previous.length + suffix.length > 2000) break;
    previous = line + previous;
  }
  return previous ? previous + suffix : pe;
}

export class TaodouRoles {
  #bridge;
  #gate;
  #controller = new AbortController();
  #turns = new Map();
  #textOnly = new Set();
  #audio;
  #createAudio;
  #onRequestId;
  #lastRequestId;
  #voiceGeneration = 0;
  #contextGeneration = 0;

  constructor(bridge, {createAudio = url => new Audio(url), onRequestId} = {}) {
    requireParam(typeof bridge?.call === 'function', '缺少官方桥接');
    this.#bridge = bridge;
    if (!gates.has(bridge)) gates.set(bridge, {busy:false, until:0, login:null});
    this.#gate = gates.get(bridge);
    this.#createAudio = createAudio;
    this.#onRequestId = onRequestId;
  }

  get busy() { return this.#gate.busy; }
  get lastRequestId() { return this.#lastRequestId; }
  get retryAfterMs() { return Math.max(0, this.#gate.until - Date.now()); }
  isTextOnly(roleId) { return this.#textOnly.has(roleId); }

  #active(signal) {
    if (this.#controller.signal.aborted || signal?.aborted) throw new PlatformError('ABORTED', '操作已停止');
  }
  #ready(signal) {
    this.#active(signal);
    const remaining = this.retryAfterMs;
    if (remaining) {
      const error = new PlatformError('RATE_LIMITED', messages.RATE_LIMITED);
      error.retryAfterMs = remaining;
      throw error;
    }
  }
  #login() {
    // User.getProfile opens the native login UI. Do not store the profile.
    this.#gate.login ??= this.#bridge.call('User', 'getProfile', {}, {timeoutMs:60000})
      .then(response => response?.code === 0)
      .finally(() => { this.#gate.login = null; });
    return this.#gate.login;
  }
  #unpack(method, result) {
    requireResult(Number.isInteger(result?.code));
    const requestId = result.data?.requestId;
    if (requestId) {
      this.#lastRequestId = requestId;
      try { this.#onRequestId?.({method, requestId, code:result.code}); } catch { /* diagnostics only */ }
    }
    if (result.code === 0) return result.data;
    const error = businessFailure(result);
    if (error.reason === 'RATE_LIMITED') {
      this.#gate.until = Date.now() + 1000;
      error.retryAfterMs = 1000;
    }
    throw error;
  }
  async #read(method, params, signal) {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    const lifetime = this.#controller.signal;
    lifetime.addEventListener('abort', cancel, {once:true});
    signal?.addEventListener('abort', cancel, {once:true});
    let loggedIn = false, retried = false;
    try {
      for (;;) {
        this.#ready(signal);
        const result = await this.#bridge.call('apiCall', method, {bodyStr:JSON.stringify(params)}, {timeoutMs:3000, signal:controller.signal});
        this.#active(signal);
        try {
          return this.#unpack(method, result);
        } catch (error) {
          if (error.reason === 'UNAVAILABLE' && !retried) {
            retried = true;
            continue;
          }
          if (error.reason !== 'NOT_LOGGED_IN' || loggedIn) throw error;
          loggedIn = await this.#login();
          if (!loggedIn) throw error;
        }
      }
    } finally {
      lifetime.removeEventListener('abort', cancel);
      signal?.removeEventListener('abort', cancel);
    }
  }

  async list({searchKey = '', page = 1, size = 20} = {}, {signal} = {}) {
    requireParam(typeof searchKey === 'string' && [...searchKey.trim()].length <= 64, '角色名过长或无效');
    requireParam(Number.isSafeInteger(page) && page >= 1, '页码无效');
    requireParam(Number.isInteger(size) && size >= 1 && size <= 50, '每页需要 1 至 50 条');
    const data = await this.#read('role.list', {searchKey:searchKey.trim(), page, size}, signal);
    requireResult(Array.isArray(data?.items) &&
      [data.current, data.size, data.total, data.pages].every(n => Number.isSafeInteger(n) && n >= 0));
    return {current:data.current, size:data.size, total:data.total, pages:data.pages, items:data.items.map(card)};
  }

  async get(roleId, {signal} = {}) {
    const ids = idsOf(roleId);
    const data = await this.#read('role.get', {roleId:ids.join(',')}, signal);
    if (ids.length === 1) {
      const item = card(data);
      requireResult(item.roleId === ids[0]);
      return item;
    }
    requireResult(Array.isArray(data));
    const byId = new Map(data.map(card).map(row => [row.roleId, row]));
    return [...new Set(ids)].filter(id => byId.has(id)).map(id => byId.get(id));
  }

  // speak passes the supplied pe as-is. send adds only complete accepted
  // exchanges for this role. No operation queues or replays a failed turn.
  speak(params) { return this.#speak(params, false); }
  send(params) { return this.#speak(params, true); }
  async #speak({roleId, pe = '', maxTokens = 80, generateVoice = false} = {}, remember) {
    this.#ready();
    if (this.busy) throw new PlatformError('BUSY', '请等待当前回复');
    requireParam(validId(roleId), '角色 ID 无效');
    requireParam(typeof pe === 'string' && pe.length <= 2000, '本轮内容最多 2000 个字符');
    requireParam(Number.isInteger(maxTokens) && maxTokens >= 1 && maxTokens <= 5000, '回复长度无效');
    requireParam(typeof generateVoice === 'boolean', '语音选项无效');
    const turns = this.#turns.get(roleId);
    const contextGeneration = this.#contextGeneration;
    const voice = generateVoice && !this.isTextOnly(roleId);
    const bodyStr = JSON.stringify({roleId, pe:remember ? withContext(turns, pe) : pe, maxTokens, generateVoice:voice});
    this.#gate.busy = true;
    try {
      this.stopVoice();
      const generation = this.#voiceGeneration;
      // Do not abort an in-flight native generation on scene changes. The
      // gate stays closed until its callback or the bridge's 30s deadline.
      const result = await this.#bridge.call('apiCall', 'role.speak', {bodyStr}, {timeoutMs:30000});
      this.#active();
      const data = this.#unpack('role.speak', result);
      requireResult(typeof data?.text === 'string' && data.text.trim().length > 0);
      if (remember && this.#contextGeneration === contextGeneration) {
        this.#turns.set(roleId, [...(turns ?? []), {pe, text:data.text}].slice(-12));
      }
      const reply = {text:data.text};
      if (data.requestId) reply.requestId = data.requestId;
      if (voice && typeof data.audioUrl === 'string' && /^https?:\/\//i.test(data.audioUrl)) {
        reply.audioUrl = data.audioUrl;
        if (generation === this.#voiceGeneration && this.#createAudio) this.#play(data.audioUrl);
      }
      return reply;
    } catch (error) {
      if (error.reason === 'VOICE_UNSUPPORTED') this.#textOnly.add(roleId);
      if (error.reason === 'NOT_LOGGED_IN') {
        error.loggedIn = await this.#login();
        this.#active();
        if (error.loggedIn) error.message = '已登录，请重新发送';
      }
      throw error;
    } finally {
      this.#gate.busy = false;
    }
  }

  #play(url) {
    try {
      const audio = this.#createAudio(url);
      this.#audio = audio;
      const done = () => { if (this.#audio === audio) this.stopVoice(); };
      audio.onended = audio.onerror = done;
      Promise.resolve(audio.play()).catch(done);
    } catch { this.stopVoice(); }
  }
  stopVoice() {
    this.#voiceGeneration++;
    const audio = this.#audio;
    this.#audio = null;
    if (audio) {
      try {
        audio.onended = audio.onerror = null;
        audio.pause();
        audio.removeAttribute?.('src');
        audio.load?.();
      } catch { /* audio failure never invalidates a text reply */ }
    }
  }
  clearContext(roleId) {
    this.#contextGeneration++;
    if (roleId === undefined) this.#turns.clear();
    else this.#turns.delete(roleId);
  }
  dispose() {
    this.#controller.abort();
    this.stopVoice();
    this.clearContext();
    this.#textOnly.clear();
  }
}
