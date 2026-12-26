// The context belongs to the caller. Never synthesize an input, start a sound,
// unmute the device or wait for a network request in the gesture handler.
export function bindAudioUnlock({document:doc=globalThis.document,context,enabled=()=>true,
  onReady=()=>{},onError=()=>{},timeoutMs=1600}={}){
  if(!context||!Number.isFinite(timeoutMs)||timeoutMs<=0)throw Error('Audio context or factory required');
  const events=['pointerdown','pointerup','touchend','click','keydown'];
  let active,job,closed=false,paused=false,ready=false,attempts=0,failures=0,last=null;
  const allowed=()=>!closed&&!paused&&!doc?.hidden&&enabled();
  function clear(){
    if(job)clearTimeout(job.timer);
    job=null;
  }
  function running(){
    if(!allowed()||active?.state!=='running'){ready=false;return false;}
    clear();
    if(!ready){ready=true;last=null;onReady(active);}
    return true;
  }
  function fail(token,reason){
    if(job!==token||closed)return;
    clear();failures++;last=reason?.name??'blocked';onError(reason);
  }
  function input(event){
    if(!event.isTrusted||event.repeat||!allowed())return;
    const token={type:event.type};
    try{
      if(!active||active.state==='closed'){
        active?.removeEventListener?.('statechange',running);
        active=typeof context==='function'?context():context;
        active?.addEventListener?.('statechange',running);
      }
      if(!active||active.state==='closed'||running())return;
      // A touch-down is not an activation on every browser. A previously
      // pending resume must not swallow the first eligible touch release.
      if(job&&!(job.type==='pointerdown'&&event.type!=='pointerdown'))return;
      clear();job=token;attempts++;
      const result=active.resume();
      if(job!==token)return;
      token.timer=setTimeout(()=>fail(token,{name:'timeout'}),timeoutMs);
      Promise.resolve(result).then(()=>{
        if(job===token&&!running())fail(token,{name:'suspended'});
      },e=>fail(token,e));
    }catch(e){if(!job)job=token;fail(token,e);}
  }
  function visibility(){
    if(!allowed()){clear();ready=false;}
    else if(active)running();
  }
  for(const type of events)doc?.addEventListener(type,input,{capture:true,passive:true});
  doc?.addEventListener('visibilitychange',visibility);
  return {
    pause(value=true){paused=!!value;visibility();},
    snapshot:()=>({state:active?.state??'waiting',ready:ready&&allowed()&&active?.state==='running',
      pending:!!job,attempts,failures,last}),
    dispose(){
      if(closed)return;closed=true;clear();ready=false;
      for(const type of events)doc?.removeEventListener(type,input,true);
      doc?.removeEventListener('visibilitychange',visibility);
      active?.removeEventListener?.('statechange',running);active=null;
    }
  };
}
