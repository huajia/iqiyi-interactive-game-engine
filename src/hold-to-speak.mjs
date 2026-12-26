// The scene accepts the silent gesture. Only a stationary hold on the mic
// (or its keyboard equivalent) starts capture.
export function bindHoldToSpeak(button,{canStart=()=>true,start,end,surface,swipe,holdDelayMs=300,dragCancelPx=10,swipeDistancePx=36,swipeRatio=1.25,environment=globalThis}={}){
 let press=null,key=null,keySwiped=false,recording=false,timer;
 const available=()=>!button.hidden&&!button.disabled&&canStart();
 function begin(){
  if(!available())return;
  recording=true;start?.();
 }
 function stop(cancelled){
  clearTimeout(timer);
  if(recording){recording=false;end?.({cancelled});}
 }
 function cancel(){press=null;key=null;keySwiped=false;stop(true);}
 function down(e){
  if(press||key||e.isPrimary===false||(e.button!=null&&e.button!==0)||!available())return;
  e.preventDefault();press={id:e.pointerId,x:e.clientX,y:e.clientY,done:false};
  e.currentTarget.setPointerCapture?.(e.pointerId);
  if(e.currentTarget===button){
   if(swipe)timer=setTimeout(begin,holdDelayMs);else begin();
  }
 }
 function move(e){
  if(!swipe||!press||press.done||e.pointerId!==press.id)return;
  const up=press.y-e.clientY,across=Math.abs(e.clientX-press.x);
  if(Math.hypot(up,across)>dragCancelPx)clearTimeout(timer);
  if(up<swipeDistancePx||up<across*swipeRatio||!available())return;
  press.done=true;stop(true);swipe();
 }
 function up(e){
  if(!press||e.pointerId!==press.id)return;
  move(e);press=null;stop(false);
 }
 function lost(e){if(press&&e.pointerId===press.id)cancel();}
 function keydown(e){
  if(key&&swipe&&e.key==='ArrowUp'&&!e.repeat&&!keySwiped&&available()){e.preventDefault();keySwiped=true;stop(true);swipe();return;}
  if(![' ','Enter'].includes(e.key)||e.repeat||press||key||!available())return;
  e.preventDefault();key=e.key;keySwiped=false;begin();
 }
 function keyup(e){if(e.key===key){e.preventDefault();key=null;keySwiped=false;stop(false);}}
 const click=e=>e.preventDefault();
 const listeners=[];
 function on(node,type,fn){node.addEventListener(type,fn);listeners.push([node,type,fn]);}
 for(const node of surface?[button,surface]:[button]){
  for(const [type,fn] of [['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',lost],['lostpointercapture',lost]])on(node,type,fn);
 }
 on(button,'keydown',keydown);on(button,'keyup',keyup);on(button,'click',click);on(button,'blur',()=>{if(key)cancel();});
 if(environment.addEventListener)on(environment,'blur',cancel);
 return {cancel,dispose(){cancel();for(const [node,type,fn] of listeners)node.removeEventListener(type,fn);}};
}
