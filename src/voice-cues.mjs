import {ResourcePipeline} from './resource-pipeline.mjs';
export function createVoiceCues(contextFor,manifest,onError=()=>{},{destination=context=>context.destination,process,fetcher=fetch,onDemand,now=()=>performance.now()/1000,timeoutMs=18000,recoveryDelays}={}){
 const resources=new ResourcePipeline({retryDelays:recoveryDelays}),buffers=new Map();let current=null,serial=0,pauseRequested=false,closed=false;
 async function load(id,{priority=10}={}){
  const row=manifest[id];if(!row||closed)return null;
  if(!buffers.has(id)){
   resources.define(id,async({signal,attempt,priority})=>{
    const controller=new AbortController(),cancel=()=>controller.abort(signal.reason);
    signal.addEventListener('abort',cancel,{once:true});
    const timer=setTimeout(()=>controller.abort(Error('语音准备超时')),timeoutMs);
    let stop;const aborted=new Promise((_,reject)=>{stop=()=>reject(controller.signal.reason);controller.signal.addEventListener('abort',stop,{once:true});});
    try{return await Promise.race([(async()=>{
     const context=await contextFor();if(controller.signal.aborted)throw controller.signal.reason;
     const response=await fetcher(row.file,{signal:controller.signal,...(attempt>1?{cache:'reload'}:{})},{priority});
     if(!response.ok)throw Error('语音未就绪');
     const bytes=await response.arrayBuffer();if(controller.signal.aborted)throw controller.signal.reason;
     return{context,buffer:context?await context.decodeAudioData(bytes):{duration:row.duration||3}};
    })(),aborted]);}catch(error){if(!signal.aborted)try{onError(error);}catch{}throw error;}
    finally{clearTimeout(timer);signal.removeEventListener('abort',cancel);controller.signal.removeEventListener('abort',stop);}
   });
   buffers.set(id,resources.ensure(id,{priority}).catch(()=>null));
  }
  else resources.ensure(id,{priority}).catch(()=>{});
  return buffers.get(id);
 }
 function position(state){return Math.min(state.buffer.duration,state.offset+(state.paused?0:state.silent?Math.max(0,now()-state.clockAt):Math.max(0,state.context.currentTime-state.at)));}
 function disconnect(state){
  clearTimeout(state.timer);state.timer=null;
  if(state.source){state.source.onended=null;try{state.source.stop();}catch{}state.source.disconnect();state.source=null;}
  state.gain?.disconnect();state.gain=null;state.effect?.dispose();state.effect=null;
 }
 function finish(state){if(current!==state)return;current=null;disconnect(state);state.context?.removeEventListener?.('statechange',state.contextChanged);state.ended?.();}
 function stop(){serial++;if(current){disconnect(current);current.context?.removeEventListener?.('statechange',current.contextChanged);}current=null;}
 function start(state){
  state.paused=false;state.silent=!state.context||['suspended','interrupted','closed'].includes(state.context.state);
  if(state.offset>=state.buffer.duration){finish(state);return;}
  if(state.silent){
   // Subtitles and story time remain usable without speaker permission. A
   // later trusted gesture catches audio up to this clock, never restarts it.
   state.clockAt=now();state.timer=setTimeout(()=>finish(state),(state.buffer.duration-state.offset)*1000);state.timer.unref?.();return;
  }
  const source=state.context.createBufferSource();source.buffer=state.buffer;
  const gain=state.context.createGain(),out=destination(state.context,state.id);gain.gain.value=.88;
  state.effect=process?.(state.context,state.id,out);source.connect(gain).connect(state.effect?.input||out);
  state.source=source;state.gain=gain;state.at=state.context.currentTime;state.paused=false;
  source.onended=()=>finish(state);
  source.start(0,Math.min(state.offset,state.buffer.duration));
 }
 return{
  has:id=>!!manifest[id],duration:id=>manifest[id]?.duration||0,preload:load,
  async play(id,{started,ended}={}){
   stop();if(!manifest[id]||closed)return false;
   try{Promise.resolve(onDemand?.(manifest[id].file)).catch(()=>{});}catch{}
   const revision=serial,loaded=await load(id,{priority:0});if(!loaded||revision!==serial)return false;
   const state=current={...loaded,id,offset:0,ended,paused:pauseRequested};
   state.contextChanged=()=>{
    if(current!==state||state.paused)return;
    const silent=!state.context||['suspended','interrupted','closed'].includes(state.context.state);
    if(silent===state.silent)return;
    state.offset=position(state);disconnect(state);start(state);
   };
   state.context?.addEventListener?.('statechange',state.contextChanged);
   if(!pauseRequested)start(state);started?.(loaded.buffer.duration);return true;
  },stop,dispose(){closed=true;stop();resources.dispose();buffers.clear();},
  pause(){pauseRequested=true;if(!current||current.paused)return;current.offset=position(current);current.paused=true;disconnect(current);},
  resume(){pauseRequested=false;if(current?.paused)start(current);},
  get active(){return current?.id;},get position(){return current?position(current):0;},get remaining(){return current?Math.max(0,current.buffer.duration-position(current)):0;}
 };
}
