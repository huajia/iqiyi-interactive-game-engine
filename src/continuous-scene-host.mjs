import {SceneScope} from './scene-scope.mjs';
import {retryResource} from './resource-recovery.mjs';
// Optional adapter for works split into ordinary compiled classic entry files.
// A single-document application can use ContinuousMediaSession directly.
export class ContinuousSceneHost{
 constructor({media,routes,rootSelector='main',persistentScript=()=>false,metaNames=[],document:doc=globalThis.document,window:view=globalThis.window,onError=()=>{}}={}){
  if(!media||!Array.isArray(routes)||!routes.length)throw new TypeError('ContinuousSceneHost needs a media session and explicit routes');
  Object.assign(this,{media,rootSelector,persistentScript,metaNames,document:doc,window:view,onError});
  this.routes=new Set(routes);this.directory=new URL('./',view.location.href);this.scope=new SceneScope();this.lifetime=new AbortController();this.transitions=0;this.persistent=new SceneScope();
  this.media.onPresented=controller=>this.filmPresented(controller);
  this.persistent.listen(doc,'click',event=>{
   const link=event.target.closest?.('a[href]');if(!link||event.defaultPrevented)return;
   const url=new URL(link.href,doc.baseURI);if(!this.accepts(url))return;
   event.preventDefault();void this.navigate(url).catch(()=>{});
  });
  this.persistent.listen(view,'popstate',()=>void this.navigate(new URL(view.location.href),{history:false}).catch(()=>{}));
  this.persistent.listen(view,'pagehide',event=>{if(!event.persisted)this.dispose();});
 }
 accepts(url){return url.origin===this.directory.origin&&this.routes.has(url.pathname.split('/').pop().replace(/\.html$/,''))&&new URL('./',url).pathname===this.directory.pathname;}
 async read(url){
  const controller=new AbortController(),abort=()=>controller.abort(this.lifetime.signal.reason);
  this.lifetime.signal.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(()=>controller.abort(Error('Scene transfer timed out')),18000);
  try{const response=await fetch(url,{cache:'default',signal:controller.signal});if(!response.ok)throw Error('Scene document unavailable');return await response.text();}
  finally{clearTimeout(timer);this.lifetime.signal.removeEventListener('abort',abort);}
 }
 async loadStyle(href){
  return retryResource(()=>new Promise((resolve,reject)=>{
   const link=this.document.createElement('link');link.rel='stylesheet';link.href=href;link.media='not all';let done=false;
   const finish=error=>{if(done)return;done=true;clearTimeout(timer);this.lifetime.signal.removeEventListener('abort',cancel);error?(link.remove(),reject(error)):resolve(link);};
   const cancel=()=>finish(this.lifetime.signal.reason);
   const timer=setTimeout(()=>finish(Error('Scene stylesheet transfer timed out')),18000);
   link.addEventListener('load',()=>finish(),{once:true});link.addEventListener('error',()=>finish(Error('Scene stylesheet transfer failed')),{once:true});
   this.lifetime.signal.addEventListener('abort',cancel,{once:true});this.document.head.append(link);
  }),{signal:this.lifetime.signal});
 }
 async loadScript(src){
  return retryResource(()=>new Promise((resolve,reject)=>{
   const script=this.document.createElement('script');script.src=src;
   let done=false;
   const cancel=()=>finish(this.lifetime.signal.reason);
   const finish=error=>{if(done)return;done=true;clearTimeout(timer);this.lifetime.signal.removeEventListener('abort',cancel);error?(script.remove(),reject(error)):resolve();};
   // Removing a slow script does not reliably cancel execution in every WebView.
   // Keep that one element pending; only onerror (failed transfer) is replayed.
   const timer=setTimeout(()=>this.onError(Error('Scene script still pending; retaining single execution')),18000);
   script.addEventListener('load',()=>finish(),{once:true});script.addEventListener('error',()=>finish(Error('Scene script transfer failed')),{once:true});
   this.lifetime.signal.addEventListener('abort',cancel,{once:true});this.document.body.append(script);
  }),{signal:this.lifetime.signal});
 }
 setFrameInvalidator(invalidate){this.invalidateFrame=invalidate;}
 async freezeScene(){
  const main=this.document.querySelector(this.rootSelector);if(!main)return;
  const source=[...main.querySelectorAll('video')].find(v=>!v.hidden&&v.readyState>=2&&v.videoWidth);
  if(!source&&this.invalidateFrame){
   await new Promise(resolve=>{
    const capture=()=>{clearTimeout(timer);this.captureScene();resolve();};
    const timer=setTimeout(()=>{this.pendingFreeze=null;capture();},800);
    this.pendingFreeze=capture;this.invalidateFrame();
   });
  }else this.captureScene();
 }
 captureScene(){
  const main=this.document.querySelector(this.rootSelector);if(!main)return;
  const rect=main.getBoundingClientRect();
  const source=[...main.querySelectorAll('video')].find(v=>!v.hidden&&v.readyState>=2&&v.videoWidth);
  const cover=this.document.createElement('div');cover.setAttribute('data-scene-cover','');
  Object.assign(cover.style,{position:'fixed',inset:'0',zIndex:'100',background:getComputedStyle(this.document.body).backgroundColor,pointerEvents:'none'});
  if(source){
   const frame=this.document.createElement('canvas');frame.width=source.videoWidth;frame.height=source.videoHeight;
   frame.getContext('2d').drawImage(source,0,0);
   Object.assign(frame.style,{position:'absolute',left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',objectFit:source.style.objectFit||'cover',objectPosition:source.style.objectPosition||'50% 50%'});
   cover.append(frame);
  }else{
   // Snapshot directly after the world's draw: WebGL may discard its buffer
   // after presentation. Shadow styling isolates outgoing IDs from the new UI.
   const copy=main.cloneNode(true);
   for(const [i,canvas]of [...copy.querySelectorAll('canvas')].entries()){
    const original=main.querySelectorAll('canvas')[i];canvas.getContext('2d')?.drawImage(original,0,0);
   }
   const shadow=cover.attachShadow({mode:'closed'}),style=this.document.createElement('style');
   style.textContent=[...this.document.querySelectorAll('link[rel="stylesheet"]')].filter(link=>link.media!=='not all').map(link=>[...(link.sheet?.cssRules??[])].map(rule=>rule.cssText).join('\n')).join('\n');
   Object.assign(copy.style,{position:'absolute',left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',margin:'0'});
   shadow.append(style,copy);
  }
  this.document.body.append(cover);this.cover?.remove();this.cover=cover;
 }
 sceneReady(){
  if(this.pendingFreeze){const capture=this.pendingFreeze;this.pendingFreeze=null;capture();return;}
  if([...this.media.controllers.values()].some(controller=>controller.active&&!controller.hasPresented))return;
  this.cover?.remove();this.cover=null;
  if(![...this.media.controllers.values()].some(controller=>controller.active)){
   for(const controller of this.media.controllers.values())if(controller.video.hidden)controller.releaseCover();
  }
 }
 filmPresented(controller){
  this.cover?.remove();this.cover=null;
  for(const other of this.media.controllers.values())if(other!==controller)other.releaseCover();
 }
 async navigate(destination,{history=true}={}){
  const url=destination instanceof URL?destination:new URL(destination,this.window.location.href);
  if(this.closed||this.navigating||!this.accepts(url))return false;
  this.navigating=true;
  try{
   const text=await retryResource(()=>this.read(url.href),{signal:this.lifetime.signal});
   const next=new this.window.DOMParser().parseFromString(text,'text/html');
   const main=next.querySelector(this.rootSelector);const scripts=[...next.querySelectorAll('script[src]')].filter(script=>!this.persistentScript(script.getAttribute('src')));
   if(!main||scripts.length!==1)throw Error('Unexpected chapter document');
   const baseElement=next.querySelector('base');const base=new URL(baseElement?.getAttribute('href')??'./',url);
   const links=[...next.querySelectorAll('link[rel="stylesheet"]')].map(link=>new URL(link.getAttribute('href'),base).href);
   // Styles are prepared before leaving the outgoing picture.
   const scriptURL=new URL(scripts[0].getAttribute('src'),base).href;
   const [styles]=await Promise.all([Promise.all(links.map(href=>this.loadStyle(href))),retryResource(()=>this.read(scriptURL),{signal:this.lifetime.signal})]);
   await this.freezeScene();
   try{this.scope.dispose({sceneTransition:true});}catch(error){this.onError(error);}
   this.scope=new SceneScope();this.invalidateFrame=null;
   for(const video of this.media.pool){video.pause();video.hidden=true;video.remove();}
   this.document.querySelector(this.rootSelector)?.remove();
   for(const link of [...this.document.querySelectorAll('link[rel="stylesheet"]')])if(!styles.includes(link))link.remove();
   for(const link of styles)link.media='all';
   for(const el of [...this.document.querySelectorAll('script[src]')])if(!this.persistentScript(el.getAttribute('src')))el.remove();
   for(const name of this.metaNames){
    this.document.querySelector('meta[name="'+name+'"]')?.remove();
    const meta=next.querySelector('meta[name="'+name+'"]');if(meta)this.document.head.append(this.document.importNode(meta,true));
   }
   this.document.querySelector('base')?.remove();
   if(baseElement){const element=this.document.createElement('base');element.href=base.href;this.document.head.prepend(element);}
   this.document.title=next.title;
   if(history)this.window.history.pushState(null,'',url.href);
   this.document.body.append(this.document.importNode(main,true));this.media.adopt(this.document);
   await this.loadScript(scriptURL);
   this.transitions++;
   return true;
  }catch(error){this.onError(error);throw error;}
  finally{this.navigating=false;}
 }
 snapshot(){return{transitions:this.transitions,...this.media.snapshot(),listeners:this.scope.listeners.length,pending:Boolean(this.navigating)};}
 dispose(){
  if(this.closed)return;this.closed=true;this.lifetime.abort();
  this.pendingFreeze=null;this.invalidateFrame=null;
  try{this.scope.dispose({sceneTransition:false});}finally{this.persistent.dispose();this.media.dispose();this.cover?.remove();}
 }
}
