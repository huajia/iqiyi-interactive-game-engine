import {ensureCanvasPaths} from './canvas-compat.mjs';
// A cached Canvas overlay, painted only by the caller's existing frame owner.
// Regions are data for hit testing and read-only QA; no DOM controls are built.
export function createCanvasHUD(canvas,{paint,maxPixelRatio=1.7}={}){
 if(!canvas?.getContext||typeof paint!=='function'||!Number.isFinite(maxPixelRatio)||maxPixelRatio<=0)throw Error('Invalid canvas HUD');
 const cache=canvas.ownerDocument.createElement('canvas'),ctx=canvas.getContext('2d'),cached=cache.getContext('2d');let width=0,height=0,dpr=0,key=null,overlayKey='',regions=[],closed=false,paints=0,draws=0,resizes=0;ensureCanvasPaths(ctx);ensureCanvasPaths(cached);
 return {draw(state,{width:w,height:h,pixelRatio=globalThis.devicePixelRatio??1,key:nextKey,overlay,overlayKey:nextOverlayKey=''}={}){
  if(closed)return;if(![w,h,pixelRatio].every(Number.isFinite)||w<=0||h<=0||pixelRatio<=0)throw Error('Invalid HUD dimensions');const ratio=Math.min(maxPixelRatio,pixelRatio),resize=w!==width||h!==height||ratio!==dpr;
  if(resize){width=w;height=h;dpr=ratio;canvas.width=cache.width=Math.round(w*ratio);canvas.height=cache.height=Math.round(h*ratio);key=null;resizes++;}
  const changed=resize||nextKey!==key;if(changed){cached.setTransform(ratio,0,0,ratio,0,0);cached.clearRect(0,0,w,h);regions=paint(cached,state,{width:w,height:h})??[];key=nextKey;paints++;}
  if(!changed&&overlayKey===nextOverlayKey)return false;overlayKey=nextOverlayKey;ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,w,h);ctx.drawImage(cache,0,0,w,h);overlay?.(ctx);draws++;return true;
 },hit(x,y){return [...regions].reverse().find(r=>x>=r.x&&x<=r.x+r.width&&y>=r.y&&y<=r.y+r.height)?.id??null;},snapshot(){return {paints,draws,resizes,width,height,regions:regions.map(r=>({...r})),closed};},dispose(){if(closed)return;closed=true;regions=[];cache.width=cache.height=0;canvas.width=canvas.height=0;}};
}
