import{validateLandmarks}from'./face-landmarks.mjs';
export const face68Groups=Object.freeze({eye_left:[36,37,38,39,40,41],eye_right:[42,43,44,45,46,47],nose:[27,28,29,30,31,32,33,34,35],mouth:[48,49,50,51,52,53,54,55,56,57,58,59]});
function hull(points){const rows=points.map(p=>[...p]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]),cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]),a=[],b=[];for(const p of rows){while(a.length>1&&cross(a.at(-2),a.at(-1),p)<=0)a.pop();a.push(p);}for(const p of [...rows].reverse()){while(b.length>1&&cross(b.at(-2),b.at(-1),p)<=0)b.pop();b.push(p);}return a.slice(0,-1).concat(b.slice(0,-1));}
// Returns coordinate data only. The caller chooses inpainting, an opaque skin
// fill, a camera guide or a mask; no transparent face hole is implied.
export function faceFeatureRegions(points,{groups=Object.keys(face68Groups),padding=.2,minPadding=3,width=Infinity,height=Infinity}={}){
 if(!validateLandmarks(points))throw Error('Expected 68 finite landmark pairs');const regions={};for(const key of groups){const ids=face68Groups[key];if(!ids)throw Error('Unknown facial region: '+key);const p=ids.map(i=>points[i]),xs=p.map(v=>v[0]),ys=p.map(v=>v[1]),x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y,px=Math.max(minPadding,w*padding),py=Math.max(minPadding,h*padding),cx=x+w/2,cy=y+h/2;
  const polygon=hull(p).map(([a,b])=>[Math.max(0,Math.min(width,cx+(a-cx)*(1+px*2/Math.max(1,w)))),Math.max(0,Math.min(height,cy+(b-cy)*(1+py*2/Math.max(1,h))))]);regions[key]={polygon,box:{x:Math.max(0,x-px),y:Math.max(0,y-py),width:Math.min(width,x+w+px)-Math.max(0,x-px),height:Math.min(height,y+h+py)-Math.max(0,y-py)}};
 }return regions;
}
