import {TaodouRoles} from './taodou-roles.mjs';
import {createTavern} from './tavern-lite.mjs';

// Bound the input before parsing. Do not mistake ordinary paragraph breaks for two alternatives.
export function readRolePair(raw){
  if(typeof raw!=='string'||raw.length>4200)return null;
  const body=raw.trim().replace(/^\u0060{3}(?:json)?\s*|\s*\u0060{3}$/gi,'').trim();
  let rows;
  if(/^[\[{]/.test(body)){
    try{const data=JSON.parse(body);rows=Array.isArray(data)?data:data.choices;}catch{}
  }
  if(!rows){
    const chunks=body.split(/\s*\|{3}\s*/);
    if(chunks.length===2)rows=chunks;
    else {
      const match=body.match(/^(?:候选|方案)?[甲A一1][：:.、]\s*([\s\S]+?)\n\s*(?:候选|方案)?[乙B二2][：:.、]\s*([\s\S]+)$/i);
      if(match)rows=match.slice(1);
    }
  }
  if(!Array.isArray(rows)||rows.length!==2||rows.some(v=>typeof v!=='string'||!v.trim()||v.length>2000||/\|{3}|[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v)))return null;
  rows=rows.map(v=>v.trim().replace(/^(?:候选|方案)?[甲乙AB一二12][：:.、]\s*/i,''));
  const plain=s=>s.normalize('NFKC').replace(/[\p{P}\s]/gu,'');
  if(rows.some(s=>!plain(s))||plain(rows[0])===plain(rows[1]))return null;
  return Object.freeze(rows);
}

// accept is a pure validator. Writes, rewards and UI updates belong after an accepted result.
// A scene owns memory. Reuse the host bridge so pending sends stay serialized.
// No automatic role substitution, playback, persistence or reward side effects.
export function createRoleScene({bridge,scope,role,card='',lore=[],budget=1200,saved,accept=()=>true}){
  if(!scope?.trim()||!role?.id||!role.name?.trim())throw Error('Expected a scope and a verified role identity');
  const id=role.id,name=role.name.trim();
  const memory=createTavern({scope:JSON.stringify([scope,id,name]),card,lore,budget},saved);
  const client=new TaodouRoles(bridge,{createAudio:null});
  let active,closed=false,verified=false,pending;
  function discard(){pending?.discard();}
  const cancel=()=>{discard();const op=active;active=null;op?.abort();};
  async function generate({input,scene,stage='',topics=[],recall=[],voice=false,maxTokens=100,signal},pair){
    if(closed||signal?.aborted)return {status:'cancelled'};
    if(active||client.busy)return {status:'busy'};
    if(typeof input!=='string'||!input.trim()||input.length>500||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(input))return {status:'edit'};
    discard();
    const op=active=new AbortController();
    const stale=()=>closed||op.signal.aborted||active!==op;
    const stop=()=>{if(active===op)cancel();};
    signal?.addEventListener('abort',stop,{once:true});
    const cancelled=new Promise(resolve=>op.signal.addEventListener('abort',()=>resolve({status:'cancelled'}),{once:true}));
    async function send(){
      const check=await bridge.call('apiCall','sensitive_word.check',{content:input.trim()},{signal:op.signal,timeoutMs:7000});
      if(stale())return {status:'cancelled'};
      if(check?.code!==0)return {status:'unavailable'};
      if(check.data?.passed!==true||check.data?.hitting?.some(x=>x.level===1))return {status:'edit'};
      if(!verified){
        const row=await client.get(id,{signal:op.signal});
        if(stale())return {status:'cancelled'};
        if(row.roleId!==id||row.roleName.trim()!==name)return {status:'unavailable'};
        verified=true;
      }
      if(pair)scene+='\n只写两段互斥的备选正文，用三个竖线 ||| 隔开。不要标题、序号或解释。';
      const token=memory.prepare({input:input.trim(),scene,stage,topics,recall,writing:pair});
      const answer=await client.speak({roleId:id,pe:token.pe,maxTokens,generateVoice:voice});
      if(stale())return {status:'cancelled'};
      if(pair){
        const choices=readRolePair(answer.text);
        if(!choices)return {status:'rejected',reason:'INVALID_PAIR'};
        for(const text of choices){
          const ok=await accept(text);
          if(stale())return {status:'cancelled'};
          if(ok!==true)return {status:'rejected'};
        }
        const release=()=>{
          if(pending!==draft)return;
          pending=null;
          signal?.removeEventListener('abort',release);
        };
        const draft=Object.freeze({status:'draft',choices,discard:release,select(index){
          if(pending!==draft||closed||signal?.aborted)return {status:'cancelled'};
          if(index!==0&&index!==1)return {status:'rejected'};
          release();
          const text=choices[index];
          const entryId=memory.commit(token,{reply:text});
          return {status:'accepted',text,entryId,turn:memory.snapshot().turn};
        }});
        pending=draft;
        signal?.addEventListener('abort',release,{once:true});
        return draft;
      }
      const valid=await accept(answer.text);
      if(stale())return {status:'cancelled'};
      if(valid!==true)return {status:'rejected'};
      const entryId=memory.commit(token,{reply:answer.text});
      return {status:'accepted',entryId,turn:memory.snapshot().turn,text:answer.text,...(answer.audioUrl?{audioUrl:answer.audioUrl}:{})};
    }
    try{return await Promise.race([send(),cancelled]);}
    catch(e){
      if(stale())return {status:'cancelled'};
      if(e.reason==='ROLE_UNAVAILABLE')verified=false;
      return {status:'unavailable',reason:e.reason??e.code??'INVALID_RESPONSE'};
    }finally{
      signal?.removeEventListener('abort',stop);
      if(active===op)active=null;
    }
  }
  const reply=options=>generate(options,false);
  const draft=options=>generate({maxTokens:360,...options,voice:false},true);
  return {reply,draft,cancel,get busy(){return !!active||client.busy;},snapshot:memory.snapshot,
    forget(source){cancel();memory.forget(source);},dispose(){if(!closed){closed=true;cancel();client.dispose();memory.dispose();}}};
}
