import { pauseIcon } from './pause-icon.mjs';

// Shared pause ownership. No loop, game rules or visual skin is installed here.
export class PauseController {
 constructor({canPause=()=>true,canResume=()=>true,cancelInput=()=>{},onPause=()=>{},onResume=()=>{},invalidate=()=>{},onError=()=>{}}={}){
  Object.assign(this,{canPause,canResume,cancelInput,onPause,onResume,invalidate,onError});
  this.paused=false;this.closed=false;this.reasons=new Set();this.blocks=new Set();this.listeners=new Set();
 }
 run(phase,fn){try{return fn();}catch(error){try{this.onError(phase,error);}catch{}}}
 changed(){const state=this.snapshot();for(const listener of [...this.listeners])this.run('listener',()=>listener(state));this.run('invalidate',this.invalidate);}
 pause(reason='user'){
  if(this.closed||(!this.paused&&!this.canPause()))return false;
  this.reasons.add(reason);if(this.paused)return false;
  this.paused=true;this.run('cancelInput',this.cancelInput);this.run('pause',()=>this.onPause(this.snapshot()));this.changed();return true;
 }
 resume(){
  if(this.closed||!this.paused||this.blocks.size||!this.canResume())return false;
  this.run('cancelInput',this.cancelInput);this.paused=false;this.reasons.clear();this.run('resume',this.onResume);this.changed();return true;
 }
 toggle(){return this.paused?this.resume():this.pause();}
 block(reason){if(!this.closed)this.blocks.add(reason);}
 unblock(reason){if(!this.closed)this.blocks.delete(reason);}
 // Scene replacement is not a resume of the old scene or its held gesture.
 reset(){if(this.closed)return;this.run('cancelInput',this.cancelInput);this.paused=false;this.reasons.clear();this.blocks.clear();this.changed();}
 subscribe(listener){if(this.closed)return()=>{};this.listeners.add(listener);return()=>this.listeners.delete(listener);}
 snapshot(){return{paused:this.paused,reasons:[...this.reasons],blockedBy:[...this.blocks],closed:this.closed};}
 dispose(){if(this.closed)return;this.run('cancelInput',this.cancelInput);this.closed=true;this.listeners.clear();this.reasons.clear();this.blocks.clear();}
}

// Window/page and WebGL state pause once. Explicit autoResume is for works
// without a pause menu; the default preserves manual pauses across wakeups.
export function bindPauseLifecycle({controller,environment=globalThis,document=environment.document,canvas,host,onWake=()=>{},onRestored=()=>{},autoResume=false}){
 const stops=[];const listen=(target,name,fn)=>{if(!target?.addEventListener)return;target.addEventListener(name,fn);stops.push(()=>target.removeEventListener(name,fn));};
 const resumeAutomatic=()=>{if(autoResume&&!document.hidden&&controller.reasons.size&&[...controller.reasons].every(reason=>['hidden','blur','pagehide','contextlost'].includes(reason)))controller.resume();};
 const hidden=()=>{if(document.hidden)controller.pause('hidden');else resumeAutomatic();};
 listen(document,'visibilitychange',hidden);listen(environment,'blur',()=>controller.pause('blur'));listen(environment,'focus',resumeAutomatic);
 listen(environment,'pagehide',()=>{controller.pause('pagehide');host?.stop();});
 listen(environment,'pageshow',()=>{onWake();host?.start();resumeAutomatic();});
 listen(canvas,'webglcontextlost',event=>{event.preventDefault();controller.block('context');controller.pause('contextlost');});
 listen(canvas,'webglcontextrestored',()=>{controller.unblock('context');onRestored();resumeAutomatic();});
 return{dispose(){for(const stop of stops.splice(0))stop();}};
}

// Reuse the work's own button and dialog, with an optional default SVG.
export function bindPauseControls({controller,trigger,dialog,resume,escapeTarget=trigger?.ownerDocument,inertRoots=[],icon=true,onChange=()=>{}}){
 const doc=trigger.ownerDocument;const oldChildren=[...trigger.childNodes],oldLabel=trigger.getAttribute('aria-label');let previousFocus=null;
 if(icon)trigger.innerHTML=pauseIcon();
 trigger.setAttribute('aria-label',oldLabel||'暂停');trigger.setAttribute('aria-haspopup','dialog');
 dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');
 const initialInert=inertRoots.map(root=>[root,root.inert]);
 const sync=state=>{
  dialog.hidden=!state.paused;trigger.setAttribute('aria-expanded',String(state.paused));
  for(const root of inertRoots)root.inert=state.paused;
  if(state.paused){previousFocus=doc.activeElement;resume?.focus({preventScroll:true});}
  else if(previousFocus?.isConnected){previousFocus.focus?.({preventScroll:true});previousFocus=null;}
  onChange(state);
 };
 const pause=()=>controller.pause(),wake=()=>controller.resume();
 const key=event=>{if(event.key==='Escape'){event.preventDefault();controller.toggle();}else if(event.key==='Tab'&&controller.paused){
  const controls=[...dialog.querySelectorAll('button:not(:disabled),[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')].filter(e=>!e.hidden&&e.getClientRects().length);
  if(!controls.length){event.preventDefault();return;}
  const first=controls[0],last=controls.at(-1);
  if(event.shiftKey&&(doc.activeElement===first||!dialog.contains(doc.activeElement))){event.preventDefault();last.focus();}
  else if(!event.shiftKey&&(doc.activeElement===last||!dialog.contains(doc.activeElement))){event.preventDefault();first.focus();}
 }};
 trigger.addEventListener('click',pause);resume?.addEventListener('click',wake);escapeTarget?.addEventListener('keydown',key);
 const unsubscribe=controller.subscribe(sync);sync(controller.snapshot());
 return{dispose(){unsubscribe();trigger.removeEventListener('click',pause);resume?.removeEventListener('click',wake);escapeTarget?.removeEventListener('keydown',key);trigger.replaceChildren(...oldChildren);trigger.removeAttribute('aria-expanded');trigger.removeAttribute('aria-haspopup');if(oldLabel===null)trigger.removeAttribute('aria-label');for(const [root,inert]of initialInert)root.inert=inert;}};
}
