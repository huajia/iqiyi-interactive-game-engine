import {canvasResolution,resizeCanvasBuffer} from './canvas-compat.mjs';

// Change the scene buffer only at a discrete quality transition or resize.
// Keep the logical viewport, HUD, input and simulation independent of this scale.
export function createRenderBudget({view,ctx,resize,maxPixels=1500000,maxRatio=2,maxSide=4096}={}){
  if(typeof view!=='function'||(!ctx&&typeof resize!=='function')||
     ![maxPixels,maxRatio,maxSide].every(v=>Number.isFinite(v)&&v>0))throw Error('Invalid drawing surface');
  let current=null,resizes=0;
  function apply(quality){
    const {width,height,dpr=globalThis.devicePixelRatio||1}=view();
    const detail=quality.levels[quality.level].detail;
    if(current&&current.width===width&&current.height===height&&current.dpr===dpr&&current.detail===detail)return current;
    const factor=Math.min(1,Math.max(.25,detail));
    const size=canvasResolution({width,height},dpr,{maxPixels:maxPixels*factor,
      maxRatio:Math.min(maxRatio,Math.max(1,dpr))*Math.sqrt(factor),maxSide});
    if(!size)throw Error('Expected a positive logical viewport');
    const next={width,height,dpr,detail,ratio:size.ratio,pixelWidth:size.width,pixelHeight:size.height};
    if(ctx){
      resizeCanvasBuffer(ctx.canvas,size);
      ctx.setTransform(size.width/width,0,0,size.height/height,0,0);
    }
    resize?.(next);
    resizes++;current=next;
    return current;
  }
  return {apply,snapshot:()=>({...current,resizes})};
}
