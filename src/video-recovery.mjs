import {seekVideoResource,videoResourceError} from './video-resource.mjs';

// The work owns its loading UI and consequences. This controller only preserves
// media position and coordinates the caller's pause/resume callbacks.
export function protectVideoPlayback(video,{
 file,valid=()=>true,load,recover,play,isPaused=()=>false,
 onFreeze=()=>{},onRestore=()=>{}
}={}){
 if(!file||typeof load!=='function'||typeof recover!=='function'||typeof play!=='function')throw new TypeError('Video recovery needs file, load, recover and play');
 let recovering=false,closed=false;
 const previous=video.onerror,active=()=>!closed&&valid();
 const error=()=>{
  if(recovering||!active())return;recovering=true;
  const failure=videoResourceError(video),time=video.currentTime,rate=video.playbackRate;
  video.pause();const frozen=onFreeze({file,time,rate,failure});
  return recover(async()=>{
   if(!active()||!await load(file,active)||!active())return;
   if(!await seekVideoResource(video,time,{valid:active}))return;
   video.playbackRate=rate;if(!isPaused())await play(video);
   if(!active())return;recovering=false;video.onerror=error;
   onRestore(frozen,{file,time,rate,paused:isPaused()});
  },failure);
 };
 video.onerror=error;
 return{get recovering(){return recovering;},dispose(){closed=true;if(video.onerror===error)video.onerror=previous;}};
}
