export function createVideoClock(video){
 let time=0,source='',id=null,closed=false,revision=0;
 function reset(){if(closed)return;time=0;source=video.getAttribute('src')||'';revision++;if(id!=null&&hasFrames)video.cancelVideoFrameCallback(id);if(hasFrames)next();}
 const hasFrames=typeof video.requestVideoFrameCallback==='function';
 function next(){const version=revision;if(!closed)id=video.requestVideoFrameCallback((_,frame)=>{if(version!==revision)return;source=video.getAttribute('src')||'';time=frame.mediaTime;next();});}
 for(const event of ['emptied','loadeddata','seeking'])video.addEventListener(event,reset);
 if(hasFrames)next();
 return {reset,get time(){
  if(source!==(video.getAttribute('src')||''))return 0;
  return hasFrames?time:video.currentTime;
 },dispose(){closed=true;revision++;if(id!=null&&hasFrames)video.cancelVideoFrameCallback(id);for(const event of ['emptied','loadeddata','seeking'])video.removeEventListener?.(event,reset);}};
}
