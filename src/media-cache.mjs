import{ResourcePipeline}from'./resource-pipeline.mjs';
import{retryResource}from'./resource-recovery.mjs';
import{AdaptiveDownloads}from'./adaptive-downloads.mjs';
import{mediaType,readMediaFile,verifyMediaFile}from'./media-file.mjs';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const typedBlob=(blob,file)=>{const type=mediaType(file);return type&&blob.type!==type?blob.slice(0,blob.size,type):blob;};
export function createMediaCache(index,options={}){
 const {fetcher=fetch,cacheStorage=globalThis.caches,maxMemory=6_000_000,timeoutMs=18000,namespace,autoRetry=true,recoveryDelays,concurrency=3,backgroundConcurrency=1,onTransfer,adaptiveDownloads=onTransfer===undefined&&!Object.hasOwn(options,'concurrency')&&!Object.hasOwn(options,'backgroundConcurrency'),baseURL=globalThis.location?.href}=options;
 if(typeof namespace!=='string'||!namespace.trim())throw new TypeError('A work-specific media cache namespace is required');
 const lifetime=new AbortController(),pipeline=new ResourcePipeline({concurrency,backgroundConcurrency,autoRetry,retryDelays:recoveryDelays}),memory=new Map(),urls=new Map(),allUrls=new Set(),pins=new Map();
 const files=index.files||{},name=namespace,stats={network:0,diskHits:0,retries:0,writes:0,hashChecks:0,corruptions:0,storageAvailable:false},failures=[];let bytes=0,closed=false;
 const adaptive=adaptiveDownloads?new AdaptiveDownloads({...(typeof adaptiveDownloads==='object'?adaptiveDownloads:{}),apply:limits=>pipeline.setConcurrency(limits)}):null;
 const progress=new Map(),progressListeners=new Set();
 function publish(file,loaded,total,phase){
  const row={file,loaded,total,phase};progress.set(file,row);
  for(const fn of progressListeners)try{fn(row);}catch{}
 }
 const disk=Promise.resolve().then(()=>cacheStorage?.open(name)).then(c=>{stats.storageAvailable=!!c;return c;}).catch(()=>null);
 const key=file=>new URL(file+'?content='+(files[file]?.sha256||index.revision),baseURL).href;
 const valid=(blob,file,signal)=>{
  stats.hashChecks++;
  return verifyMediaFile(blob,files[file],signal);
 };
 function keep(file,blob){
  blob=typedBlob(blob,file);
  if(memory.has(file))bytes-=memory.get(file).size;
  memory.delete(file);memory.set(file,blob);bytes+=blob.size;
  for(const[f,b]of memory){if(bytes<=maxMemory)break;if(pins.get(f))continue;memory.delete(f);bytes-=b.size;pipeline.release(f);}
 }
 const transfer=row=>{if(closed)return;adaptive?.observe(row);try{onTransfer?.(row);}catch{}};
 async function download(file,{signal,priority,attempt:loadAttempt=1}){
  const store=await disk;
  if(store)try{const saved=await store.match(key(file));if(saved){const blob=await saved.blob();if(await valid(blob,file,signal)){stats.diskHits++;keep(file,blob);publish(file,blob.size,blob.size,'ready');return file;}stats.corruptions++;await store.delete(key(file));}}catch{}
  let error;
  for(let attempt=0;attempt<3;attempt++){
   if(closed||signal.aborted)throw new DOMException('Loading stopped','AbortError');
   const started=performance.now();
   transfer({file,priority,phase:'start',at:started});
   try{
    stats.network++;stats.hashChecks++;
    const blob=await readMediaFile(file,{...files[file],fetcher,signal,cache:attempt||loadAttempt>1?'reload':'default',idleMs:timeoutMs,onProgress:row=>publish(file,row.loaded,row.total,row.phase)});
    transfer({file,priority,phase:'complete',bytes:files[file]?.transport?.bytes??blob.size,at:performance.now(),elapsedMs:performance.now()-started});
    if(store)try{await store.put(key(file),new Response(blob,{headers:{'Content-Type':blob.type||'application/octet-stream'}}));stats.writes++;}catch{}
    if(signal.aborted||closed)throw signal.reason??new DOMException('Loading stopped','AbortError');
    keep(file,blob);publish(file,blob.size,blob.size,'ready');return file;
   }catch(e){if(signal.aborted||closed)throw e;transfer({file,priority,phase:'failed',at:performance.now(),elapsedMs:performance.now()-started,code:e.code});error=e;failures.push({file,attempt:attempt+1,kind:e.code==='MEDIA_IDLE_TIMEOUT'?'idle-timeout':e.code==='MEDIA_INTEGRITY_FAILED'?'integrity':e.code==='MEDIA_HTTP_FAILED'?'http':'transport',status:e.status,phase:e.phase,received:e.received,expected:files[file]?.bytes||0,message:e.message});if(failures.length>16)failures.shift();publish(file,0,files[file]?.bytes||0,'failed');if(attempt<2){stats.retries++;await sleep(350*2**attempt);}}
  }
  const corrupt=error?.code==='MEDIA_INTEGRITY_FAILED';throw Object.assign(Error(corrupt?'素材校验未通过。':'素材下载暂未完成。'),{cause:error,file,code:corrupt?'MEDIA_INTEGRITY_FAILED':'MEDIA_DOWNLOAD_FAILED',resourceMessage:corrupt?'素材校验未通过。':undefined});
 }
 function ensure(file,{priority=0,signal}={}){
  if(!file)return Promise.resolve(null);
  pipeline.define(file,task=>download(file,task),{interruptible:options.interruptibleBackground===true});
  return pipeline.ensure(file,{priority,signal,retry:true});
 }
 async function blob(file,options){
  await ensure(file,options);
  if(memory.has(file)){const b=memory.get(file);memory.delete(file);memory.set(file,b);return b;}
  const store=await disk,saved=await store?.match(key(file));
  if(saved){const b=typedBlob(await saved.blob(),file);if(await valid(b,file)){stats.diskHits++;keep(file,b);return b;}}
  pipeline.release(file);await ensure(file,options);const b=memory.get(file);
  if(!b)throw Error('素材缓存未就绪。');return b;
 }
 async function acquire(file,options){
  pins.set(file,(pins.get(file)||0)+1);
   try{const b=await blob(file,options);let entry=urls.get(file);if(!entry){entry={url:URL.createObjectURL(b),refs:0};urls.set(file,entry);allUrls.add(entry);}entry.refs++;let released=false;
   return{url:entry.url,file,bytes:b.size,release(){if(released)return;released=true;if(!closed)pins.set(file,Math.max(0,(pins.get(file)||1)-1));if(--entry.refs===0){if(allUrls.delete(entry))URL.revokeObjectURL(entry.url);if(urls.get(file)===entry)urls.delete(file);}}};
  }catch(error){pins.set(file,Math.max(0,(pins.get(file)||1)-1));throw error;}
 }
 return{ensure,blob,acquire,pipeline,stats,signal:lifetime.signal,
  subscribeProgress(fn){progressListeners.add(fn);for(const row of progress.values())fn(row);return()=>progressListeners.delete(fn);},
  json:async file=>JSON.parse(await(await blob(file)).text()),
  response:async(file,options)=>new Response(await blob(file,options)),
  prefetch(files,{priority=10}={}){for(const file of files.filter(Boolean))void ensure(file,{priority}).catch(()=>{});},
  async invalidate(file){pipeline.release(file);urls.delete(file);const b=memory.get(file);if(b){bytes-=b.size;memory.delete(file);}try{await(await disk)?.delete(key(file));}catch{}},
  async cleanup(){const store=await disk;if(!store)return;const current=new Set(Object.keys(files).map(key));try{for(const request of await store.keys())if(!current.has(request.url))await store.delete(request);}catch{}},
  snapshot(){return{...stats,memoryBytes:bytes,leases:urls.size,failures:failures.map(row=>({...row})),adaptiveDownloads:adaptive?.snapshot()??null,...pipeline.summary()};},
  dispose(){closed=true;lifetime.abort();pipeline.dispose();for(const e of allUrls)URL.revokeObjectURL(e.url);allUrls.clear();urls.clear();memory.clear();pins.clear();bytes=0;progressListeners.clear();progress.clear();}
 };
}
export function createStagedImages(cache,{makeImage=()=>new Image(),recoveryDelays}={}){
 const groups=new Map(),active=new Map(),lifetime=new AbortController();
 const cancel=()=>lifetime.abort();cache.signal?.addEventListener('abort',cancel,{once:true});if(cache.signal?.aborted)cancel();
 function start(row,priority=0){
  if(row.image.naturalWidth)return Promise.resolve(row.image);
  if(row.pending)return row.pending;
  row.pending=retryResource(async()=>{const lease=await cache.acquire(row.file,{priority,signal:lifetime.signal});try{row.image.src=lease.url;await row.image.decode();if(lifetime.signal.aborted)throw lifetime.signal.reason;if(!row.image.naturalWidth)throw Error('图片未就绪');return row.image;}finally{lease.release();}},{signal:lifetime.signal,delays:recoveryDelays}).finally(()=>{row.pending=null;});
  return row.pending;
 }
 return{
  image(file,group){const image=makeImage();image.decoding='async';if(!file)return image;const row={file,image};if(!groups.has(group))groups.set(group,[]);groups.get(group).push(row);if(active.has(group))void start(row,active.get(group)).catch(()=>{});return image;},
  ready(group,priority=0){active.set(group,priority);return Promise.all((groups.get(group)||[]).map(row=>start(row,priority)));},
  files(group){return (groups.get(group)||[]).map(row=>row.file);},
  factory(group){return file=>this.image(file,group);},
  dispose(){lifetime.abort();cache.signal?.removeEventListener('abort',cancel);groups.clear();active.clear();}
 };
}
