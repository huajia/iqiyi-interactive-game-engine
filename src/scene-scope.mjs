// Explicit scene ownership; never patch EventTarget or synthesize pagehide.
export class SceneScope{
 constructor(){this.closed=false;this.listeners=[];this.cleanups=[];this.controller=new AbortController();}
 get signal(){return this.controller.signal;}
 listen(target,type,listener,options){
  if(this.closed||!target?.addEventListener)return()=>{};
  target.addEventListener(type,listener,options);
  const row={target,type,listener,options};this.listeners.push(row);
  return()=>{const at=this.listeners.indexOf(row);if(at<0)return;this.listeners.splice(at,1);target.removeEventListener(type,listener,options);};
 }
 own(cleanup){
  if(typeof cleanup!=='function')throw new TypeError('Scene cleanup must be a function');
  if(this.closed){cleanup();return()=>{};}
  this.cleanups.push(cleanup);
  return()=>{const at=this.cleanups.indexOf(cleanup);if(at>=0)this.cleanups.splice(at,1);};
 }
 dispose(reason={sceneTransition:true}){
  if(this.closed)return;this.closed=true;this.controller.abort();
  const errors=[];
  // Keep source nodes attached while their owners release GPU/audio resources.
  for(const cleanup of this.cleanups.splice(0))try{cleanup(reason);}catch(error){errors.push(error);}
  for(const row of this.listeners.splice(0))row.target.removeEventListener(row.type,row.listener,row.options);
  if(errors.length)throw new AggregateError(errors,'Scene cleanup failed');
 }
 snapshot(){return{closed:this.closed,listeners:this.listeners.length,cleanups:this.cleanups.length};}
}
