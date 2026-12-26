import {TaodouRoles} from './taodou-roles.mjs';
import {createTavern} from './tavern-lite.mjs';

// A scene owns memory. Reuse the host bridge so pending sends stay serialized.
// No automatic role substitution, playback, persistence or reward side effects.
export function createRoleScene({bridge,scope,role,card='',lore=[],budget=1200,saved,accept=()=>true}){
  if(!scope?.trim()||!role?.id||!role.name?.trim())throw Error('Expected a scope and a verified role identity');
  const id=role.id,name=role.name.trim();
  const memory=createTavern({scope:JSON.stringify([scope,id,name]),card,lore,budget},saved);
  const client=new TaodouRoles(bridge,{createAudio:null});
  let active,closed=false,verified=false;
  const cancel=()=>{const op=active;active=null;op?.abort();};
  async function reply({input,scene,stage='',topics=[],recall=[],voice=false,maxTokens=100,signal}){
    if(closed||signal?.aborted)return {status:'cancelled'};
    if(active||client.busy)return {status:'busy'};
    if(typeof input!=='string'||!input.trim()||input.length>500||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(input))return {status:'edit'};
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
      const token=memory.prepare({input:input.trim(),scene,stage,topics,recall});
      const answer=await client.speak({roleId:id,pe:token.pe,maxTokens,generateVoice:voice});
      if(stale())return {status:'cancelled'};
      const valid=await accept(answer.text);
      if(stale())return {status:'cancelled'};
      if(valid!==true)return {status:'rejected'};
      const turn=memory.commit(token,{reply:answer.text});
      return {status:'accepted',turn,text:answer.text,...(answer.audioUrl?{audioUrl:answer.audioUrl}:{})};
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
  return {reply,cancel,get busy(){return !!active||client.busy;},snapshot:memory.snapshot,
    forget:memory.forget,dispose(){if(!closed){closed=true;cancel();client.dispose();memory.dispose();}}};
}
