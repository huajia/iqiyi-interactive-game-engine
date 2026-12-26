// The work supplies a tiny silent media resource. No story, asset or UI defaults.
export class ContinuousMediaSession{
 constructor({document:doc=globalThis.document,videoCount=2,audioCount=3,videoSelector='main video',activationURL,activationTimeoutMs=2500,makeAudio=()=>new Audio()}={}){
  if(!doc||!activationURL)throw new TypeError('ContinuousMediaSession requires a document and activation resource URL');
  if(!Number.isInteger(videoCount)||videoCount<1||!Number.isInteger(audioCount)||audioCount<0)throw new TypeError('Invalid media pool size');
  Object.assign(this,{document:doc,videoCount,videoSelector,activationURL,activationTimeoutMs});
  this.pool=[];this.controllers=new Map();this.activated=new WeakSet();this.activating=new Map();this.closed=false;
  this.audioSlots=Array.from({length:audioCount},()=>({audio:makeAudio(),owner:null}));
  this.adopt();this.gesture=event=>this.activate(event);
  this.events=['pointerdown','pointerup','touchend','keydown'];
  for(const type of this.events)doc.addEventListener(type,this.gesture,{capture:true,passive:true});
 }
 markActivated(media){if(!this.closed)this.activated.add(media);}
 waitActivation(media){return this.activating.get(media)??Promise.resolve();}
 filmPresented(controller){this.onPresented?.(controller);}
 adopt(source=this.document){
  const placeholders=[...source.querySelectorAll(this.videoSelector)];
  for(let i=0;i<Math.max(this.videoCount,placeholders.length);i++){
   const placeholder=placeholders[i];
   let video=this.pool[i];
   if(!video){video=placeholder??this.document.createElement('video');this.pool.push(video);}
   if(placeholder&&placeholder!==video){
    for(const attr of [...video.attributes])video.removeAttribute(attr.name);
    for(const attr of [...placeholder.attributes])video.setAttribute(attr.name,attr.value);
    placeholder.replaceWith(video);
   }
   video.playsInline=true;video.setAttribute('playsinline','');video.setAttribute('webkit-playsinline','');
   video.setAttribute('x5-playsinline','');video.setAttribute('disablepictureinpicture','');
   video.hidden=true;
   if(!placeholder){video.removeAttribute('id');this.document.body.append(video);}
  }
 }
 attach(video,controller){this.controllers.set(video,controller);return()=>{if(this.controllers.get(video)===controller)this.controllers.delete(video);};}
 activate(event){
  if(!event.isTrusted||this.closed)return;
  for(const video of this.pool){
   const controller=this.controllers.get(video);
   if(controller?.active){if(!controller.paused&&['starting','awaiting-play'].includes(controller.state))controller.unlock();continue;}
   if(!this.activated.has(video)&&!this.activating.has(video))this.prime(video,controller);
  }
  for(const slot of this.audioSlots){
   const audio=slot.audio,owner=slot.owner;
   if(owner?.current===audio){
    if(!owner.paused&&['blocked','starting','paused'].includes(owner.state)){const result=owner.attempt();Promise.resolve(result).then(ok=>{if(ok)this.activated.add(audio);});}
   }else if(!this.activated.has(audio)&&!this.activating.has(audio))this.prime(audio);
  }
 }
 prime(video,controller){
  if(this.closed||this.activating.has(video))return;
  const muted=video.muted;
  controller?.beforeActivation();
  video.muted=false;video.src=this.activationURL;video.preload='auto';
  // play() is called synchronously in the real input stack, before any await.
  let request;try{request=video.play();}catch(error){request=Promise.reject(error);}
  let timer;
  const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Media activation did not start')),this.activationTimeoutMs);});
  const pending=Promise.race([Promise.resolve(request),timeout]).then(()=>{if(!this.closed)this.activated.add(video);},()=>{}).finally(()=>{
   clearTimeout(timer);video.pause();video.muted=muted;this.activating.delete(video);
   if(!this.closed&&this.controllers.get(video)===controller)controller?.afterActivation();
  });
  this.activating.set(video,pending);
 }
 claimAudio(owner){
  if(this.closed)throw Error('Media session disposed');
  const slot=this.audioSlots.find(row=>!row.owner);
  if(!slot)throw Error('Story audio channels exhausted');
  slot.owner=owner;
  let released=false;return{audio:slot.audio,release:()=>{if(released)return;released=true;if(slot.owner===owner){slot.audio.pause();slot.audio.onended=null;slot.owner=null;}}};
 }
 snapshot(){return{players:this.pool.length,activated:this.pool.filter(v=>this.activated.has(v)).length,active:[...this.controllers.values()].filter(c=>c.active).length,claims:this.audioSlots.filter(s=>s.owner).length,activating:this.activating.size,closed:this.closed};}
 dispose(){
  if(this.closed)return;this.closed=true;
  for(const type of this.events)this.document.removeEventListener(type,this.gesture,{capture:true});
  for(const controller of [...this.controllers.values()])controller.dispose();this.controllers.clear();
  for(const media of [...this.pool,...this.audioSlots.map(s=>s.audio)]){media.pause();media.onended=null;media.removeAttribute('src');media.load();}
  this.audioSlots.forEach(s=>s.owner=null);this.onPresented=null;
 }
}
