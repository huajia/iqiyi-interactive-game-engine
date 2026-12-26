import { createCurrentPlatformBridge } from '../src/platform-bridge.mjs';
import { TaodouRoles } from '../src/taodou-roles.mjs';

// Bind these actions to the work's own canvas and input method. No mock
// characters or network fallback are shipped when the SDK is absent.
export function createRoleDialogue({render, onRequestId, bridge, createAudio}) {
  const native = bridge ?? createCurrentPlatformBridge();
  const roles = new TaodouRoles(native, {onRequestId, createAudio});
  const selection = new Set();
  let revision = 0, current = null, disposed = false;
  async function read(action) {
    if (disposed) return;
    const ticket = ++revision;
    roles.stopVoice();
    current = null;
    try {
      const state = await action();
      if (ticket !== revision) return;
      current = state.card ?? null;
      if (current) selection.add(current.roleId);
      render(state);
    } catch (error) {
      if (ticket === revision) render({error:error.message});
    }
  }
  return {
    search(searchKey = '', page = 1) {
      return read(async () => ({page:await roles.list({searchKey, page})}));
    },
    choose(roleId) {
      return read(async () => {
        const card = await roles.get(roleId);
        if (!selection.has(card.roleId) && selection.size >= 50) throw Error('最多选择 50 位角色');
        return {card};
      });
    },
    selected() {
      return read(async () => {
        if (!selection.size) return {cards:[]};
        const result = await roles.get([...selection]);
        return {cards:Array.isArray(result) ? result : [result]};
      });
    },
    async send(pe, generateVoice = false) {
      if (!current || roles.busy || disposed) return;
      const ticket = revision, roleId = current.roleId;
      try {
        const reply = await roles.send({roleId, pe, generateVoice});
        if (ticket === revision) render({roleId, text:reply.text});
      } catch (error) {
        if (ticket !== revision) return;
        if (error.code === 'ROLE_UNAVAILABLE') {
          current = null;
          selection.delete(roleId);
        }
        const message = error.code === 'VOICE_UNSUPPORTED' ? '已切换为文字，请重新发送' : error.message;
        render({error:message});
      }
    },
    dispose() {
      disposed = true;
      revision++;
      roles.dispose();
      if (!bridge) native.dispose();
    }
  };
}
