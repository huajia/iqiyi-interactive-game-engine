import{prepareVideoResource}from'./video-resource.mjs';
import{ResourcePipeline}from'./resource-pipeline.mjs';
import{retryResource}from'./resource-recovery.mjs';

// Binary downloads stay on the shared cache queue. A single additional decoder
// checks upcoming clips quietly, then releases the decoder and its Blob lease.
export function createVideoReadiness(cache,{makeVideo=()=>document.createElement('video'),prepare=prepareVideoResource,recoveryDelays,environment=globalThis,idle=()=>new Promise(resolve=>globalThis.requestIdleCallback?requestIdleCallback(resolve,{timeout:700}):setTimeout(resolve,60))}={}){
 const records=new Map(),queue=new Map(),controller=new AbortController();let tail=Promise.resolve(),running=false,closed=false;
 const prechecks=new ResourcePipeline({concurrency:2,backgroundConcurrency:1,retryDelays:recoveryDelays,environment});
 async function decodeOnce(file,{priority=10,capture,force=false}={}){
  if(!file||closed)return Promise.resolve(null);
   let lease;
   try{
    lease=await cache.acquire(file,{priority,signal:controller.signal});
    if(!force&&!capture&&records.get(file)?.state==='ready')return records.get(file);
    const previous=tail;let unlock;tail=new Promise(resolve=>{unlock=resolve;});await previous;
    let video;
    try{
     if(closed)return null;video=makeVideo();video.muted=true;video.playsInline=true;
     records.set(file,{file,state:'decoding'});
     await prepare(video,lease.url,{valid:()=>!closed,signal:controller.signal,requireDimensions:true});if(closed)return null;
     const info={file,state:'ready',duration:video.duration,width:video.videoWidth,height:video.videoHeight};records.set(file,info);
     return capture?capture(video):info;
    }catch(error){records.set(file,{file,state:'failed',code:error.code||'VIDEO_PRECHECK_FAILED',message:error.message});throw error;}
    finally{if(video){video.pause();video.removeAttribute('src');video.load();}unlock();}
   }catch(error){if(records.get(file)?.state!=='failed')records.set(file,{file,state:'failed',code:error.code||'VIDEO_PRECHECK_FAILED',message:error.message});throw error;}
   finally{lease?.release();}
 }
 function decode(file,options={}){
  if(!file||closed)return Promise.resolve(null);
  if(options.capture)return retryResource(()=>decodeOnce(file,options),{signal:controller.signal,delays:recoveryDelays,environment});
  prechecks.define(file,({priority})=>decodeOnce(file,{priority,force:options.force}));
  if(options.force){records.delete(file);prechecks.release(file);}
  return prechecks.ensure(file,{priority:options.priority??10});
 }
 async function pump(){
  if(running||closed)return;running=true;
  try{while(queue.size&&!closed){await idle();if(closed)break;const[file]=queue.keys();queue.delete(file);void decode(file).catch(()=>{});}}
  finally{running=false;}
 }
 return{
  check:(file,options)=>decode(file,options),decode,
  warm(files){const existing=[...queue.keys()];queue.clear();for(const file of [...files,...existing].filter(Boolean))if(records.get(file)?.state!=='ready')queue.set(file,true);void pump();},
  snapshot:()=>[...records.values()].map(row=>({...row})),
  dispose(){closed=true;queue.clear();controller.abort();prechecks.dispose();}
 };
}
