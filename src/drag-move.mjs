import {SingleFingerInput} from './gesture-input.mjs';
// Floating movement input built on the common single-finger recognizer. Read
// its vector from the project's FrameHost; holding a direction needs no moves.
export function bindDragMove(element,{radius=48,deadZone=8,dragPx=6,responsive=false,radial=false,enabled=()=>true,onStart=()=>{},onTap=()=>{},onChange=()=>{}}={}){
 if(![radius,deadZone,dragPx].every(Number.isFinite)||radius<=0||deadZone<0||deadZone>=radius||dragPx<0||dragPx>radius)throw Error('Invalid drag movement configuration');
 let turnStart=null;
 let state={...(responsive?{radius}:{}),active:false,dragging:false,x:0,y:0,strength:0,originX:0,originY:0,offsetX:0,offsetY:0},closed=false,lastPoint=null;
 const previousTouch=element.style.touchAction; element.style.touchAction='none';
 const previousTabIndex=element.getAttribute?.('tabindex')??null,addedTabIndex=element.tabIndex<0;
 if(addedTabIndex)element.setAttribute('tabindex','0');
 const notify=()=>onChange({...state});
 const reset=()=>{turnStart=null;lastPoint=null;state={...state,active:false,dragging:false,x:0,y:0,strength:0,offsetX:0,offsetY:0};notify();};
 const input=new SingleFingerInput(element,{toLocal:(x,y)=>({x,y}),hitTest:p=>!closed&&enabled()&&p.isPrimary!==false?{id:'movement',dragPx}:null,emit:event=>{
  if(event.type==='press'){element.focus?.({preventScroll:true});lastPoint={x:event.point.clientX,y:event.point.clientY};state={...state,active:true,originX:event.point.clientX,originY:event.point.clientY};onStart();notify();}
  else if(event.type==='drag'){
   if(!enabled()){input.logic.cancel();return;}
   const px=event.point.clientX,py=event.point.clientY;
   if(radial){
    // Measure from the thumb's pivot. Chord direction is nearly perpendicular
    // to the intended heading on a circular sweep. Never use it as a stick.
    const dx=px-state.originX,dy=py-state.originY,d=Math.hypot(dx,dy);
    const nx=d?dx/d:0,ny=d?dy/d:0,reach=Math.min(radius,d);
    // Keep the pivot through ordinary arcs. On a long swipe let the base
    // follow, with at most one stick diameter to travel back to neutral.
    if(d>radius*2){state.originX=px-nx*radius*2;state.originY=py-ny*radius*2;}
    const t=Math.max(0,(reach-deadZone)/(radius-deadZone));
    const strength=t*(1.65-.65*t);
    state={...state,dragging:true,x:nx*strength,y:ny*strength,strength,offsetX:nx*reach,offsetY:ny*reach};
    notify();return;
   }
   // Same thumb motion may arrive as one event or a series of 1px samples.
   // Accumulate the change in direction until it exceeds tremor distance.
   const ref=responsive?(turnStart??lastPoint):lastPoint;
   const mx=px-(ref?.x??px),my=py-(ref?.y??py),moved=Math.hypot(mx,my);
   const aim=turnStart?.aim??state;
   const turning=state.dragging&&aim.strength>(responsive?.05:.1)&&(mx*aim.x+my*aim.y)<moved*aim.strength*(responsive?.975:.35);
   if(responsive&&moved)turnStart=state.dragging&&moved<3.9999?(turnStart??{...ref,aim:state}):null;
   // Turning intent is relative to the latest finger movement, not the first
   // press. Rebase the floating centre instead of forcing a trip back across
   // the entire old stick. Ignore sub-3px jitter while a direction is held.
   if(turning&&moved>=(responsive?3.9999:3)){
    const reach=responsive?Math.min(radius,Math.max(12,Math.hypot(ref.x-state.originX,ref.y-state.originY))):Math.max(radius*.5,Math.min(radius,state.strength*radius));state.originX=px-mx/moved*reach;state.originY=py-my/moved*reach;}
   let dx=px-state.originX,dy=py-state.originY,d=Math.hypot(dx,dy);if(d>radius){state.originX=px-dx/d*radius;state.originY=py-dy/d*radius;dx=px-state.originX;dy=py-state.originY;d=radius;}const linear=Math.min(1,Math.max(0,(d-deadZone)/(radius-deadZone))),strength=responsive?linear*(1.65-.65*linear):linear,cap=d?Math.min(radius,d)/d:0;lastPoint={x:px,y:py};
   state={...state,dragging:true,x:d?dx/d*strength:0,y:d?dy/d*strength:0,strength,offsetX:dx*cap,offsetY:dy*cap};notify();
  }else if(event.type==='tap'){reset();if(enabled())onTap({x:event.point.clientX,y:event.point.clientY,pointerType:event.pointerType});}
  else if(event.type==='drop'||event.type==='cancel')reset();
 }});
 const doc=element.ownerDocument,view=doc?.defaultView??globalThis.window;
 const hidden=()=>{if(doc.visibilityState==='hidden')cancel();},cancel=()=>{input.logic.cancel();};
 for(const name of ['resize','pagehide'])view.addEventListener(name,cancel);doc.addEventListener('visibilitychange',hidden);
 return {read(){if(!enabled()&&state.active)cancel();return {...state};},cancel,dispose(){if(closed)return;closed=true;input.dispose();for(const name of ['resize','pagehide'])view.removeEventListener(name,cancel);doc.removeEventListener('visibilitychange',hidden);element.style.touchAction=previousTouch;if(addedTabIndex){if(previousTabIndex===null)element.removeAttribute('tabindex');else element.setAttribute('tabindex',previousTabIndex);}}};
}
