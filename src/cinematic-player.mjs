import {prepareVideoResource,seekVideoResource,videoResourceError} from './video-resource.mjs';

export class CinematicPlayer {
 constructor(video,{sourceFor,waitForSource=()=>()=>{},prepare=prepareVideoResource,session=null,onBind=()=>{},onUnbind=()=>{},onLayout=()=>{},onStart=()=>{},onFinish=()=>{},required=true,maxRetries=2,readyTimeoutMs=18000,startTimeoutMs=1500,stallTimeoutMs=4500,retryDelayMs=3000}={}) {
  if(!video||typeof sourceFor!=='function')throw new TypeError('CinematicPlayer needs a video and verified source resolver');
  if(!Number.isInteger(maxRetries)||maxRetries<0||[readyTimeoutMs,startTimeoutMs,stallTimeoutMs,retryDelayMs].some(n=>!Number.isFinite(n)||n<=0))throw new TypeError('Invalid cinematic timing');
  Object.assign(this,{waitForSource,onBind,onUnbind,onLayout,required,maxRetries,readyTimeoutMs,startTimeoutMs,stallTimeoutMs,retryDelayMs,video,sourceFor,prepareResource:prepare,onStart,onFinish,url:'',version:0,loadId:0,standbyId:0,active:false,paused:false,state:'unconfigured'});
  this.host=session;this.detach=this.host?.attach(video,this);
  this.ended=()=>{if(this.active&&!this.paused&&this.state==='playing')this.finish();};
  this.failed=()=>{
   if(this.activating)return;
   if(this.active&&['playing','starting','awaiting-play','paused'].includes(this.state))void this.recover(videoResourceError(video));
   else if(!this.active&&this.state==='ready'&&!this.hasFrame())void this.prepare(this.url,{retry:true});
  };
  this.emptied=()=>{if(!this.active)this.failed();};
  this.visible=()=>{if(!video.ownerDocument.hidden)this.emptied();};
  video.ownerDocument?.addEventListener('visibilitychange',this.visible);
  this.progress=()=>{if(this.active&&['starting','awaiting-play'].includes(this.state))this.awaitPresentation(this.version);if(this.active&&this.state==='playing'&&video.currentTime>this.position){this.position=video.currentTime;this.markProgress();}};
  video.addEventListener('ended',this.ended);
  video.addEventListener('error',this.failed);
  video.addEventListener('emptied',this.emptied);
  video.addEventListener('timeupdate',this.progress);
  this.playing=()=>{if(this.active&&!this.paused&&!this.activating)this.awaitPresentation(this.version);};
  video.addEventListener('playing',this.playing);
 }
 prepare(url,{retry=false}={}) {
  if(!url||this.disposed)return Promise.resolve(false);
  if(!retry&&this.url===url&&this.prepared)return this.prepared;
  if(this.url!==url)this.onBind(this.video,url);
  this.url=url;
  this.stopWaiting?.();
  const id=++this.standbyId;
  this.prepared=this.prepareStandby(url,id);
  return this.prepared;
 }
 hasFrame(){
  const v=this.video;
  return !v.error&&(v.readyState===undefined||(v.readyState>=2&&v.videoWidth>0&&v.videoHeight>0));
 }
 async prepareRequired(url){
  this.required=true;
  if(!await this.prepare(url,{retry:this.state==='failed'})){
   throw this.error??Error('影片仍在准备中');
  }
  return true;
 }
 async prepareStandby(url,id){
  if(this.host)await this.host.waitActivation(this.video);
  if(this.disposed||id!==this.standbyId)return false;
  const src=this.sourceFor(url);
  if(!src){
   this.state='failed';
   this.stopWaiting=this.waitForSource(url,()=>{if(!this.disposed&&!this.active)void this.prepare(url,{retry:true});});
   return false;
  }
  this.source=src;
  // The same video element which decodes frame zero stays attached for the cut.
  for(let attempt=0;attempt<=this.maxRetries;attempt++){
   if(this.disposed||id!==this.standbyId)return false;
   if(await this.load(src))return true;
  }
  return false;
 }
 load(src) {
  const id=++this.loadId;
  this.controller?.abort();
  this.controller=new AbortController();
  this.state='preparing';
  return this.prepareResource(this.video,src,{signal:this.controller.signal,timeoutMs:this.readyTimeoutMs,requireDimensions:true,valid:()=>id===this.loadId&&!this.disposed})
   .then(ok=>{if(id!==this.loadId)return false;this.state=ok?'ready':'failed';if(ok){this.error=null;if(!this.cover?.isConnected)this.captureFrame();}return ok;})
   .catch(error=>{if(id===this.loadId){this.state='failed';this.error=error;}return false;});
 }
 start() {
  if(!this.url||this.active||this.disposed)return Promise.resolve(false);
  this.startPromise=new Promise(resolve=>{this.resolveStart=resolve;});
  this.hasPresented=false;this.presentedVersion=null;this.startNotified=false;
  this.active=true;this.hasStarted=true;this.retries=0;this.position=0;
  const version=++this.version;
  const prepared=this.activating?this.host.waitActivation(this.video).then(()=>this.prepared):this.prepared;
  return this.resumePrepared(version,prepared,true);
 }
 async resumePrepared(version,pending,opening=false) {
  const ok=await pending;
  if(!this.current(version))return false;
  if(!ok||!this.hasFrame()){
   const error=this.error??Error('影片未就绪');
   if(!opening||this.required)return this.recover(error);
   this.finish(error);return false;
  }
  try{
   if(this.position>0&&this.video.ownerDocument){
    this.state='seeking';
    await seekVideoResource(this.video,this.position,{timeoutMs:2000,valid:()=>this.current(version)});
   }else if(this.video.currentTime!==this.position)this.video.currentTime=this.position;
  }catch(error){if(this.current(version))return this.recover(error);return false;}
  if(!this.current(version))return false;
  if(!this.startNotified){this.startNotified=true;this.holdFrame();this.onStart();}
  this.video.hidden=false;this.video.style?.setProperty('opacity','0');
  if(this.paused){this.state='paused';return true;}
  return this.playNative(version);
 }
 current(version){return this.active&&this.version===version&&!this.disposed;}
 cancelPresentation(){if(this.frameRequest!=null)this.video.cancelVideoFrameCallback?.(this.frameRequest);this.frameRequest=null;}
 clearTimer(){clearTimeout(this.timer);}
 captureFrame(){
  const v=this.video;if(!v.ownerDocument||!v.videoWidth||v.readyState<2)return false;
  if(this.cover&&this.coverLoad===this.loadId&&this.coverTime===v.currentTime&&
    this.cover.width===v.videoWidth&&this.cover.height===v.videoHeight)return true;
  this.cover??=v.ownerDocument.createElement('canvas');
  this.cover.width=v.videoWidth;this.cover.height=v.videoHeight;
  this.cover.getContext('2d').drawImage(v,0,0);
  this.coverLoad=this.loadId;this.coverTime=v.currentTime;
  return true;
 }
 holdFrame(){
  if(this.cover?.isConnected&&!this.hasPresented)return;
  if(!this.captureFrame()||!this.cover)return;
  const v=this.video;v.style.setProperty('opacity','0');v.hidden=false;this.onLayout(v);const style=getComputedStyle(v);
  this.cover.setAttribute('data-film-cover','');
  Object.assign(this.cover.style,{position:'absolute',inset:'0',width:'100%',height:'100%',objectFit:v.style.objectFit||style.objectFit,objectPosition:v.style.objectPosition||style.objectPosition,zIndex:style.zIndex,pointerEvents:'none'});
  v.after(this.cover);this.cover.hidden=false;
 }
 releaseCover(){this.cover?.remove();}
 awaitPresentation(version){
  if(!this.current(version)||this.paused)return;
  if(this.frameRequest!=null||this.presentedVersion===version)return;
  if(this.video.requestVideoFrameCallback){
   this.frameRequest=this.video.requestVideoFrameCallback(()=>{this.frameRequest=null;this.present(version);});
  }else if(this.video.currentTime>this.position+.01)this.present(version);
 }
 present(version){
  if(!this.current(version)||this.paused)return;
  this.presentedVersion=version;this.hasPresented=true;this.state='playing';
  this.video.hidden=false;this.video.style?.setProperty('opacity','1');this.releaseCover();
  this.host?.filmPresented(this);this.markProgress();this.resolveStart?.(true);this.resolveStart=null;
 }
 beforeActivation(){
  this.releaseCover();
  this.activating=true;this.standbyId++;this.loadId++;this.controller?.abort();this.state='activating';
 }
 afterActivation(){
  this.activating=false;
  if(!this.disposed&&this.url)void this.prepare(this.url,{retry:true});
 }
 unlock(){
  if(!this.active||this.paused||this.activating)return;
  this.restoreMute();
  this.attemptNative(this.version);
 }
 markProgress(){
  this.clearTimer();
  this.timer=setTimeout(()=>{
   if(this.paused||!this.active)return;
   if(this.video.ended){this.finish();return;}
   if(this.video.currentTime>this.position){this.position=this.video.currentTime;this.markProgress();return;}
   void this.recover(Error('影片长时间没有推进'));
  },this.stallTimeoutMs);
  this.timer.unref?.();
 }
 playNative(version=this.version) {
  this.clearTimer();this.state='starting';
  this.presentedVersion=null;
  const started=this.startPromise??Promise.resolve(false);
  this.attemptNative(version);
  // Some WebViews leave play() pending rather than rejecting autoplay.
  // Retry muted without reloading the file or cutting back to the scene.
  this.timer=setTimeout(()=>{
   if(!this.current(version)||this.paused||this.state!=='starting')return;
   if(!this.video.muted){this.autoMuted=true;this.video.muted=true;this.attemptNative(version);}
   this.state='awaiting-play';
  },this.startTimeoutMs);
  this.timer.unref?.();
  return started;
 }
 attemptNative(version){
  const attempt=this.playAttempt=(this.playAttempt??0)+1;
  const trustedActivation=globalThis.navigator?.userActivation?.isActive;
  let request;try{request=this.video.play();}catch(error){request=Promise.reject(error);}
  Promise.resolve(request).then(()=>{
   if(!this.current(version)||this.paused||attempt!==this.playAttempt)return;
   if(trustedActivation)this.host?.markActivated(this.video);
   if(!this.video.ownerDocument)this.present(version);else this.awaitPresentation(version);
  },error=>{
   if(!this.current(version)||this.paused||attempt!==this.playAttempt)return;
   if(error?.name==='NotAllowedError'&&!this.video.muted){
    this.autoMuted=true;this.video.muted=true;
    this.attemptNative(version);return;
   }
   if(error?.name==='NotAllowedError'){this.state='awaiting-play';return;}
   void this.recover(error);
  });
 }
 recover(error) {
  this.error=error;
  if(this.paused){this.needsRecovery=true;this.state='paused';return Promise.resolve(false);}
  if(this.retries>=this.maxRetries){
   if(!this.required){this.finish(error);return Promise.resolve(false);}
   // Keep this story beat and its local bytes. A decoder failure cannot earn
   // completion or silently advance to the next chapter.
   this.clearTimer();this.state='waiting';this.needsRecovery=true;
   const version=this.version;
   this.timer=setTimeout(()=>{
    if(!this.current(version)||this.paused)return;
    this.needsRecovery=false;this.retries=0;void this.recover(error);
   },this.retryDelayMs);
   this.timer.unref?.();
   return Promise.resolve(false);
  }
  this.clearTimer();this.retries++;
  const version=++this.version;
  if(this.state==='playing'||this.state==='paused')this.position=Math.max(this.position,this.video.currentTime||0);
  this.state='recovering';
  this.cancelPresentation();this.holdFrame();this.video.style?.setProperty('opacity','0');
  this.video.pause();
  return this.resumePrepared(version,this.load(this.source));
 }
 setPaused(value) {
  if(this.paused===Boolean(value))return;
  this.paused=Boolean(value);
  if(!this.active)return;
  if(value){
   this.cancelPresentation();
   this.clearTimer();this.video.pause();
   if(['playing','starting','awaiting-play'].includes(this.state)){this.state='paused';this.version++;this.resolveStart?.(false);this.resolveStart=null;}
  }else if(this.needsRecovery){
   this.needsRecovery=false;void this.recover(this.error);
  }else if(this.video.ended)this.finish();
  else if(this.state==='paused')void this.playNative();
 }
 restoreMute(){if(this.autoMuted){this.video.muted=false;this.autoMuted=false;}}
 finish(error) {
  if(!this.active)return;
  this.cancelPresentation();this.holdFrame();this.active=false;this.version++;this.clearTimer();this.needsRecovery=false;this.video.pause();this.restoreMute();
  this.video.hidden=true;this.state=error?'failed':'ended';this.error=error;
  this.resolveStart?.(false);this.resolveStart=null;
  this.onFinish(error);
 }
 stopForSwitch(){
  if(this.active&&this.hasPresented)this.holdFrame();
  this.cancelPresentation();this.clearTimer();this.stopWaiting?.();
  this.standbyId++;this.loadId++;this.version++;this.controller?.abort();
  this.resolveStart?.(false);this.resolveStart=null;
  this.active=false;this.hasPresented=false;this.hasStarted=false;this.needsRecovery=false;
  this.video.pause();this.restoreMute();this.prepared=null;this.state='unconfigured';
 }
 reset(){
  this.cancelPresentation();
  this.resolveStart?.(false);this.resolveStart=null;this.releaseCover();
  this.version++;this.active=false;this.paused=false;this.needsRecovery=false;this.clearTimer();this.video.pause();this.restoreMute();this.video.hidden=true;
  if(this.url&&this.hasStarted&&!this.disposed){
   this.hasStarted=false;
   if(this.video.currentTime>0||this.video.ended||this.retries>0||this.state==='failed')void this.prepare(this.url,{retry:true});
   else if(this.state!=='preparing')this.state='ready';
  }
 }
 dispose(){
  this.disposed=true;this.reset();this.standbyId++;this.loadId++;this.stopWaiting?.();this.controller?.abort();
  this.onUnbind(this.video);
  this.video.ownerDocument?.removeEventListener('visibilitychange',this.visible);
  this.video.removeEventListener('ended',this.ended);this.video.removeEventListener('error',this.failed);this.video.removeEventListener('emptied',this.emptied);this.video.removeEventListener('timeupdate',this.progress);
  this.video.removeEventListener('playing',this.playing);this.detach?.();
  this.video.removeAttribute('src');this.video.load();
 }
 snapshot(){return{presented:Boolean(this.hasPresented),held:Boolean(this.cover?.isConnected),state:this.state,active:this.active,paused:this.paused,time:this.video.currentTime||0,configured:Boolean(this.url),retries:this.retries??0,error:this.error?.code??this.error?.name??null};}
}
