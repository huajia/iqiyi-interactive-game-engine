const clamp=v=>Math.max(0,Math.min(1,v));
export const whipDuration=.26;
export function whipPose(seconds,direction=-1,{duration=whipDuration}={}){
 if(!Number.isFinite(duration)||duration<=0)throw new TypeError('Invalid whip duration');
 const t=clamp(seconds/duration),incoming=t>=.5;
 const burst=incoming?Math.pow((1-t)*2,1.5):Math.pow(t*2,1.5);
 return{t,incoming,burst,direction,zoom:1+burst*.22,shift:direction*(incoming?-1:1)*burst*.30,done:seconds>=duration};
}
export function createWhipRenderer({makeCanvas=()=>document.createElement('canvas')}={}){
 const layer=makeCanvas(),context=layer.getContext('2d');
 const warped=makeCanvas(),warpContext=warped.getContext('2d');
 let closed=false;
 const render=(c,frame,pose,paint)=>{
  if(closed)return;
  const width=Math.ceil(frame.width*1.5),height=Math.ceil(frame.height*1.5);
  if(layer.width!==width||layer.height!==height){layer.width=width;layer.height=height;warped.width=width;warped.height=height;}
  context.setTransform(1,0,0,1,0,0);context.clearRect(0,0,width,height);
  context.scale(width/frame.width,height/frame.height);context.translate(-frame.left,-frame.top);paint(context);
  c.save();c.beginPath();c.rect(frame.left,frame.top,frame.width,frame.height);c.clip();
  paint(c);warpContext.clearRect(0,0,width,height);
  // Source coordinates are compressed near the moving edge: that side visibly
  // stretches, while the far edge retains its proportions. Switch shots at
  // peak velocity, without a crossfade or an uncovered frame.
  const strips=56,near=pose.incoming?-pose.direction:pose.direction;
  for(let i=0;i<strips;i++){
   const u=i/strips,v=(i+1)/strips;
   const warp=x=>{
    const edge=near<0?Math.pow(1-x,3):Math.pow(x,3);
    return clamp(.5+(x-.5)/pose.zoom-pose.shift+near*pose.burst*.16*edge);
   };
   const a=warp(u),b=warp(v),sx=Math.min(width-1,a*width),sw=Math.max(1,(b-a)*width);
   warpContext.drawImage(layer,sx,0,sw,height,u*width-1,0,width/strips+2,height);
  }
  c.filter=pose.burst>.05?`blur(${pose.burst*5}px)`:'none';
  c.drawImage(warped,frame.left-1,frame.top-1,frame.width+2,frame.height+2);
  c.restore();
 };
 render.dispose=()=>{closed=true;layer.width=layer.height=warped.width=warped.height=1;};
 return render;
}
