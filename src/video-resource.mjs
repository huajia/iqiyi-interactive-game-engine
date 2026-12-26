export function videoResourceError(video,{timeout=false,cause}={}){
 const code=video.error?.code;
 const message=code===4?'当前设备无法播放这段视频。':code===3?'视频解码中断。':timeout?'视频准备超时。':'视频暂时无法读取。';
 return Object.assign(Error(message),{code:code===4?'VIDEO_UNSUPPORTED':code===3?'VIDEO_DECODE_FAILED':code===2?'VIDEO_NETWORK_FAILED':timeout?'VIDEO_READY_TIMEOUT':'VIDEO_LOAD_FAILED',mediaCode:code,cause,resourceMessage:message});
}
export function prepareVideoResource(video,url,{valid=()=>true,timeoutMs=18000,signal,requireDimensions=false}={}){
 return new Promise((resolve,reject)=>{
  let timer,check,done=false;
  const clean=()=>{clearTimeout(timer);clearInterval(check);video.removeEventListener('loadeddata',ready);video.removeEventListener('error',failed);signal?.removeEventListener('abort',cancel);};
  const finish=(error,result)=>{if(done)return;done=true;clean();error?reject(error):resolve(result);};
  const cancel=()=>finish(signal.reason??new DOMException('Video loading stopped','AbortError'));
  const ready=()=>{if(!valid())finish(null,false);else if(video.error)failed();else if(video.readyState>=2&&(!requireDimensions||video.videoWidth>0&&video.videoHeight>0))finish(null,true);};
  const failed=()=>finish(videoResourceError(video));
  if(signal?.aborted){cancel();return;}if(!valid()){finish(null,false);return;}
  timer=setTimeout(()=>finish(videoResourceError(video,{timeout:true})),timeoutMs);
  check=setInterval(ready,100);
  video.addEventListener('loadeddata',ready);video.addEventListener('error',failed);
  signal?.addEventListener('abort',cancel,{once:true});
  try{
   // preload=metadata may never decode a first frame in mobile WebViews. This
   // foreground resource is complete and verified before it reaches the player.
   video.preload='auto';video.src=url;video.load();
   if(video.error)failed();else if(video.readyState>=2)ready();
  }catch(cause){finish(videoResourceError(video,{cause}));}
 });
}
export function seekVideoResource(video,time,{valid=()=>true,timeoutMs=8000}={}){
 if(Math.abs(video.currentTime-time)<.04&&!video.seeking)return Promise.resolve(valid());
 return new Promise((resolve,reject)=>{
  let timer,check;
  const clean=()=>{clearTimeout(timer);clearInterval(check);video.removeEventListener('seeked',ready);video.removeEventListener('error',failed);};
  const ready=()=>{clean();resolve(valid());},failed=()=>{clean();reject(videoResourceError(video));};
  timer=setTimeout(()=>{clean();reject(videoResourceError(video,{timeout:true}));},timeoutMs);
  check=setInterval(()=>{if(!valid()){clean();resolve(false);}else if(!video.seeking&&Math.abs(video.currentTime-time)<.08)ready();},100);
  video.addEventListener('seeked',ready);video.addEventListener('error',failed);
  try{video.currentTime=time;if(!video.seeking)ready();}catch(cause){clean();reject(videoResourceError(video,{cause}));}
 });
}
