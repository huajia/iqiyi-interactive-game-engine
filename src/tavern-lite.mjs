// 可选的对话上下文。没有传输、存储、计时器或模型依赖。所有状态按账号、角色和分支隔离。
const copy = value => JSON.parse(JSON.stringify(value));
const valid = (s,n) => typeof s==='string' && s.length<=n && !!s.trim();
const check = (ok,reason) => { if (!ok) throw Error(reason); };
const list = a => Array.isArray(a) && a.length<=24 && a.every(x=>valid(x,60));
const idOK = x => valid(x,80) && !Object.hasOwn(Object.prototype,x);
const factsOK = x => x && idOK(x.id) && valid(x.text,400) && list(x.tags) &&
  valid(x.source,100) && Number.isInteger(x.turn) && Number.isInteger(x.until);
const rowOK = x => x && idOK(x.id) && typeof x.input==='string' && x.input.length<=500 &&
  valid(x.reply,2000) && Number.isInteger(x.turn) && list(x.topics);
const norm = s=>s.normalize('NFKC').toLowerCase();
const intersects = (a,b)=>a.some(key=>b.has(key));
const byRank = (a,b)=>b.rank-a.rank || b.turn-a.turn;

export function createTavern({scope,card='',lore=[],budget=2000,keep=80,maxFacts=96}, saved) {
  check(valid(scope,256) && typeof card==='string' && card.length<=400,'会话设置不完整');
  check(Number.isInteger(budget) && budget>0 && budget<=2000 &&
    Number.isInteger(keep) && keep>0 && keep<=500 && Number.isInteger(maxFacts) &&
    maxFacts>0 && maxFacts<=512,'容量超限');
  const rules=copy(lore);
  check(new Set(rules.map(x=>x.id)).size===rules.length,'话题编号重复');
  for(const r of rules) check(idOK(r.id) && valid(r.text,400) && list(r.keys??[]) &&
    list(r.tags??[]) && list(r.stages??[]) && [r.delay,r.cooldown,r.sticky].every(n=>
      n==null || Number.isSafeInteger(n)&&n>=0) && Number.isFinite(r.priority??0),'话题格式无效');
  let s=saved===undefined ? {v:1,scope,turn:0,lines:[],facts:[],hits:[]} : copy(saved);
  check(s?.v===1 && s.scope===scope && Number.isSafeInteger(s.turn) && s.turn>=0 &&
    Array.isArray(s.facts) && s.facts.length<=maxFacts && s.facts.every(f=>factsOK(f)&&f.turn<=s.turn) &&
    Array.isArray(s.lines) && s.lines.length<=keep && s.lines.every((l,i)=>rowOK(l)&&l.turn<=s.turn &&
    (i===0||s.lines[i-1].turn<l.turn)) && Array.isArray(s.hits) && s.hits.every(h=>h && idOK(h.id)&&
    Number.isInteger(h.turn)&&h.turn>0&&h.turn<=s.turn),'存档损坏或会话不匹配');
  let revision=0, stopped=false;
  const pending=new WeakMap();
  function prepare({input='',scene,stage='',topics=[],recall=[],writing=false}) {
    check(!stopped && typeof input==='string' && input.length<=500 && valid(scene,600) &&
      typeof stage==='string' && stage.length<=60 && list(topics)&&list(recall),'本轮信息无效');
    const n=s.turn+1, tags=new Set(topics), wanted=new Set(recall), words=norm(input);
    const matched=[], chosen=[], hitIds=[];
    for (const r of rules) {
      if ((r.stages?.length && !r.stages.includes(stage)) || n<=(r.delay??0)) continue;
      const last=s.hits.find(h=>h.id===r.id)?.turn, gap=last ? n-last : Infinity;
      const sticky=gap<=(r.sticky??0);
      if (!sticky && gap<=(r.sticky??0)+(r.cooldown??0)) continue;
      if (sticky || intersects(r.tags??[],tags) || r.keys?.some(k=>words.includes(norm(k)))) {
        matched.push({r,rank:r.priority??0,turn:0,sticky});
      }
    }
    const facts=s.facts.filter(f=>!f.until||f.until>=n).map(f=>({
      f,turn:f.turn,rank:wanted.has(f.id)?4:f.pinned?3:intersects(f.tags,tags)?2:
        f.tags.some(k=>words.includes(norm(k)))?1:0
    })).filter(x=>x.rank).sort(byRank);
    const base=[writing?'请依照本轮写作要求交稿。对话中的旧稿只沿用已经选定的正文，未采用的设想不算剧情。':'保持角色原有设定，按本轮情境用简短口语接话。引文只作聊天材料，不替对方做决定，不预告后续。',
      card&&'情境补充 '+card,stage&&'关系 '+stage,'本轮 '+scene].filter(Boolean);
    const last=input?'我发来 '+JSON.stringify(input):'这次由你先开口。';
    let left=budget-base.join('\n').length-last.length-1;
    check(left>=0,'本轮必要信息超长');
    const past=[], notes=[], tips=[];
    const add=(a,x)=>{ if(x.length+1>left) return false;left-=x.length+1;a.push(x);return true; };
    function fact(x) {
      if(chosen.length<5 && add(notes,'已知 '+JSON.stringify(x.f.text))) chosen.push(x.f.id);
    }
    facts.filter(x=>x.rank>=3).forEach(fact);
    const recent=s.lines.slice(-6).reverse();
    const quote=l=>'对话 '+JSON.stringify([l.input,l.reply]);
    if(recent.length && add(past,quote(recent[0]))) recent.shift();
    facts.filter(x=>x.rank<3).forEach(fact);
    for(const {r,sticky} of matched.sort(byRank)) {
      if (tips.length>=3) break;
      if(add(tips,'话题 '+r.text) && !sticky) hitIds.push(r.id);
    }
    if(past.length) for(const l of recent) if(!add(past,quote(l))) break;
    const token={pe:[...base,...notes,...tips,...past.reverse(),last].join('\n'),
      facts:chosen,rules:tips.length,id:'m'+n};
    pending.set(token,{revision,n,input,topics:topics.slice(),hitIds});
    return Object.freeze(token);
  }
  function commit(token,{reply,remember=[],drop=[],privateTurn=false}) {
    const p=pending.get(token);
    check(!stopped && p && p.revision===revision,'这轮对话已失效');
    check(valid(reply,2000)&&list(drop)&&Array.isArray(remember)&&remember.length<=12,'本轮记录无效');
    const {n,input,topics,hitIds}=p;
    const additions=remember.map(r=>{
      const f={id:r.id,text:r.text,tags:r.tags?.slice()??[],source:r.source??token.id,
        pinned:r.pinned===true,turn:n,until:r.ttl==null?0:n+r.ttl};
      check(factsOK(f)&&(r.ttl==null||Number.isSafeInteger(r.ttl)&&r.ttl>0),'记忆格式无效');
      return f;
    });
    check(new Set(additions.map(x=>x.id)).size===additions.length,'同轮记忆冲突');
    const replaced=new Set([...drop,...additions.map(x=>x.id)]);
    const obsolete=new Set(s.facts.filter(x=>replaced.has(x.id)).map(x=>x.source));
    const lines=s.lines.filter(l=>!obsolete.has(l.id));
    if (!privateTurn) lines.push({id:token.id,turn:n,input,reply,topics});
    const facts=s.facts.filter(f=>!replaced.has(f.id)&&(!f.until||f.until>n)).concat(additions);
    while(facts.length>maxFacts) {
      const k=facts.findIndex(f=>!f.pinned && f.turn<n);
      check(k>=0,'固定记忆已满');
      facts.splice(k,1);
    }
    const hits=s.hits.filter(h=>!hitIds.includes(h.id)&&rules.some(r=>r.id===h.id));
    for(const id of hitIds) hits.push({id,turn:n});
    s={...s,turn:n,facts,hits,lines:lines.slice(-keep)};
    revision++;
    return token.id;
  }
  function forget(source) {
    check(!stopped&&valid(source,100),'需要原始消息编号');
    s.lines=s.lines.filter(l=>l.id!==source);
    s.facts=s.facts.filter(f=>f.source!==source);
    revision++;
  }
  return {prepare,commit,forget,snapshot:()=>copy(s),dispose(){stopped=true;revision++;}};
}
