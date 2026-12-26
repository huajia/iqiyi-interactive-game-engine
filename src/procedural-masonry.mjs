import {coordinateSeed} from './chunk-stream.mjs';
// Tileable colour, normal and roughness maps. Generate once, cache at the caller.
export function createMasonryMaterial({seed=1,size=64,columns=4,rows=8,base=[152,132,104],mortar=[68,65,59],grain=10,normalStrength=2}={}){
  const rgb=v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&x>=0&&x<=255);
  if(!Number.isSafeInteger(size)||size<16||size>256||!Number.isSafeInteger(columns)||!Number.isSafeInteger(rows)||columns<1||rows<2||columns>16||rows>16||rows%2||size%columns||size%rows||!rgb(base)||!rgb(mortar)||!Number.isFinite(grain)||grain<0||grain>40||!Number.isFinite(normalStrength)||normalStrength<0||normalStrength>8||!['number','string'].includes(typeof seed)||(typeof seed==='number'&&!Number.isFinite(seed))||String(seed).length>128)throw new TypeError('Invalid masonry material budget');
  const n=size*size,color=new Uint8ClampedArray(n*4),normal=new Uint8Array(n*4),roughness=new Uint8Array(n),height=new Float32Array(n),bw=size/columns,bh=size/rows;
  const rnd=(x,z,s=seed)=>coordinateSeed(s,x,z)/4294967295,wrap=(v,m)=>(v%m+m)%m;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const row=Math.floor(y/bh),xx=x+(row%2)*bw/2,col=Math.floor(xx/bw),fx=wrap(xx,bw)+.5,fy=y%bh+.5;
    const edge=Math.min(fx,bw-fx,fy,bh-fy),bevel=Math.max(0,Math.min(1,(edge-.45)/1.4)),shade=.84+rnd(wrap(col,columns),row)*.3;
    const noise=(rnd(x,y,String(seed)+':grain')-.5)*grain,i=y*size+x;
    height[i]=bevel*(.6+.4*rnd(wrap(col,columns),row));
    for(let c=0;c<3;c++)color[i*4+c]=mortar[c]*(1-bevel)+(base[c]*shade+noise)*bevel;
    color[i*4+3]=255;roughness[i]=Math.round(235-bevel*42+rnd(x,y,String(seed)+':rough')*12);
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x,dx=(height[y*size+wrap(x+1,size)]-height[y*size+wrap(x-1,size)])*normalStrength,dy=(height[wrap(y+1,size)*size+x]-height[wrap(y-1,size)*size+x])*normalStrength,len=Math.hypot(dx,dy,1);
    normal[i*4]=Math.round((-dx/len*.5+.5)*255);normal[i*4+1]=Math.round((-dy/len*.5+.5)*255);normal[i*4+2]=Math.round((1/len*.5+.5)*255);normal[i*4+3]=255;
  }
  return{width:size,height:size,color,normal,roughness,bytes:color.byteLength+normal.byteLength+roughness.byteLength};
}
