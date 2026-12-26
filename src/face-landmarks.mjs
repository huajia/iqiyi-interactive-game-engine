// Optional local face-api.js 0.22.2 adapter. No camera, upload, identity model,
// private scheduling loop or project-specific face editor is created here.
const cancelled=()=>Object.assign(Error('五官定位已取消'),{code:'ABORTED'});
const failure=(code,message,extra={})=>Object.assign(Error(message),{code,...extra});
const shared=new Map();let inference=Promise.resolve();
function enqueue(task){const result=inference.then(task,task);inference=result.catch(()=>{});return result;}
export function validateLandmarks(points){return Array.isArray(points)&&points.length===68&&points.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite));}
export function boundFaceInput(input,{maxWidth=640,maxHeight=760,canvasFactory=()=>document.createElement('canvas')}={}){
 const w=input?.naturalWidth||input?.videoWidth||input?.width,h=input?.naturalHeight||input?.videoHeight||input?.height;
 if(!(w>0&&h>0&&maxWidth>0&&maxHeight>0))throw failure('INVALID_INPUT','画面尚未就绪');const s=Math.min(1,maxWidth/w,maxHeight/h),c=canvasFactory();c.width=Math.max(1,Math.round(w*s));c.height=Math.max(1,Math.round(h*s));c.getContext('2d').drawImage(input,0,0,c.width,c.height);return c;
}
export function createFaceLandmarker({assetBase='assets/face-landmarks',backend='webgl',timeoutMs=20000,loadRuntime=null}={}){
 let closed=false,serial=0,record=null,pending=null,state='idle',lastError=null;
 const check=(signal,own=serial)=>{if(closed||signal?.aborted||own!==serial)throw cancelled();};
 function release(owned,key){owned.users--;void Promise.resolve(owned.promise).then(()=>enqueue(()=>{if(owned.users===0){owned.api?.nets?.tinyFaceDetector?.dispose();owned.api?.nets?.faceLandmark68TinyNet?.dispose();owned.api=null;owned.promise=null;if(shared.get(key)===owned)shared.delete(key);}})).catch(()=>{if(owned.users===0&&shared.get(key)===owned)shared.delete(key);});}
 async function ready({signal}={}){const requestSerial=serial;check(signal,requestSerial);if(record?.api)return record.api;if(!pending){state='loading';const key=assetBase.replace(/\/$/,'');record=shared.get(key);if(!record){record={users:0,api:null,promise:null};shared.set(key,record);}record.users++;const owned=record;
  if(!owned.promise)owned.promise=enqueue(()=>loadRuntime?loadRuntime():loadFaceApiRuntime(key,{backend,timeoutMs})).then(api=>{owned.api=api;return api;}).catch(e=>{owned.promise=null;throw e;});
  pending=owned.promise.then(api=>{check(signal,requestSerial);state='ready';return api;}).catch(e=>{state=closed?'disposed':'failed';lastError=e.code??'MODEL_LOAD_FAILED';if(record===owned){record=null;release(owned,key);}pending=null;throw e;});}
  const api=await pending;check(signal,requestSerial);return api;
 }
 async function detect(input,{signal,single=false}={}){const own=serial;check(signal,own);const api=await ready({signal});return enqueue(async()=>{check(signal,own);state='detecting';let rows=[],attempts=[];try{
   for(const spec of[{size:320,threshold:.3},{size:416,threshold:.25,cpu:true}]){check(signal,own);if(spec.cpu)await api.tf.setBackend('cpu');try{rows=await api.detectAllFaces(input,new api.TinyFaceDetectorOptions({inputSize:spec.size,scoreThreshold:spec.threshold})).withFaceLandmarks(true);attempts.push({backend:api.tf.getBackend(),size:spec.size,count:rows.length});if(rows.length)break;}catch(e){if(e.code==='ABORTED')throw e;attempts.push({backend:api.tf.getBackend(),error:e.message});}}
   check(signal,own);const width=input.width||input.videoWidth||input.naturalWidth,height=input.height||input.videoHeight||input.naturalHeight;
   const faces=rows.map(row=>{const points=row.landmarks.positions.map(p=>[p.x,p.y]);if(!validateLandmarks(points))throw failure('INVALID_LANDMARKS','五官位置数据不完整');const b=row.detection.box;return{points,normalized:points.map(p=>[p[0]/width,p[1]/height]),score:row.detection.score,box:b?{x:b.x,y:b.y,width:b.width,height:b.height}:null,width,height};});
   if(single&&faces.length!==1)throw failure(faces.length?'MULTIPLE_FACES':'NO_FACE',faces.length?'画面里有多张脸，请换成只有你的一张':'没找准五官，请换一张清楚的正面照片',{count:faces.length});
   return{faces,backend:api.tf.getBackend(),attempts,width,height};
  }finally{if(!closed)state='ready';}});
 }
 return{ready,detect,async detectSingle(input,options={}){const r=await detect(input,{...options,single:true});return{...r.faces[0],backend:r.backend,attempts:r.attempts};},cancel(){serial++;},dispose(){if(closed)return;closed=true;serial++;state='disposed';if(record){const owned=record;record=null;release(owned,assetBase.replace(/\/$/,''));}},snapshot:()=>({state,disposed:closed,lastError,model:'face-api.js-68tiny',identityRecognition:false,upload:false})};
}
async function loadFaceApiRuntime(base,{backend,timeoutMs}){
 let api=globalThis.faceapi;
 if(!api)api=await new Promise((resolve,reject)=>{const script=document.createElement('script'),timer=setTimeout(()=>{script.remove();reject(failure('SCRIPT_TIMEOUT','定位组件读取超时'));},timeoutMs);script.src=base+'/face-api.min.js';script.onload=()=>{clearTimeout(timer);globalThis.faceapi?resolve(globalThis.faceapi):reject(failure('SCRIPT_INVALID','定位组件不完整'));};script.onerror=()=>{clearTimeout(timer);script.remove();reject(failure('SCRIPT_UNAVAILABLE','定位组件暂未读到，请重试'));};document.head.append(script);});
 try{await api.tf.setBackend(backend);}catch{await api.tf.setBackend('cpu');}
 async function load(net,name){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);try{const r=await fetch(base+'/'+name+'-parameters.json',{signal:controller.signal});if(!r.ok)throw failure('MODEL_UNAVAILABLE','定位数据暂时无法读取');const value=await r.json();if(value.encoding!=='quantized-uint8-array'||!Array.isArray(value.data)||value.data.length>300000||value.data.some(n=>!Number.isInteger(n)||n<0||n>255)||!Array.isArray(value.specs))throw failure('INVALID_MODEL','定位数据格式不完整');const tensors=api.tf.io.decodeWeights(Uint8Array.from(value.data).buffer,value.specs);net.loadFromWeightMap(tensors);}finally{clearTimeout(timer);}}
 await Promise.all([load(api.nets.tinyFaceDetector,'tiny_face_detector_model'),load(api.nets.faceLandmark68TinyNet,'face_landmark_68_tiny_model')]);return api;
}
