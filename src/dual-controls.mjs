import {hostMenuLayout} from './host-menu-layout.mjs';
const clamp=t=>Math.max(0,Math.min(1,t));
const inside=(p,r)=>r&&p.x>=r.x&&p.y>=r.y&&p.x<r.x+r.width&&p.y<r.y+r.height;

// Work in the same logical CSS coordinates as displayViewport.point.
export function controlLayout({width,height,turn=0,hostCapsule=true},physical={}){
  const pad=['top','right','bottom','left'].map(k=>physical[k]??0);
  if(!pad.every(n=>Number.isFinite(n)&&n>=0))throw Error('Invalid insets');
  const [top,right,bottom,left]=turn?[pad[1],pad[2],pad[3],pad[0]]:pad;
  const {reserved}=hostMenuLayout(width,height,{turn,enabled:hostCapsule,insetTop:pad[0],insetRight:pad[1]});
  const w=width-left-right,h=height-top-bottom, size=Math.min(w,h);
  if(size<160)throw Error('Insufficient playfield');
  const r=Math.min(78,Math.max(34,size*.133),w*.18,h*.18);
  const y=height-bottom-Math.max(r+18,h*.18);
  const move={x:left+Math.max(r+14,w*.13),y,r};
  const primary={x:width-right-r-16,y,r:Math.max(30,r*.82)};
  const secondary={x:primary.x-Math.max(64,1.68*r),y:y+.1*r,r:Math.max(24,r*.61)};
  const pause={x:left+27+(turn&&reserved?reserved.width-left:0),y:top+27,r:24};
  const allowed=p=>inside(p,{x:left,y:top,width:w,height:h})&&!inside(p,reserved);
  const hit=p=>!allowed(p)?null:[['pause',pause],['primary',primary],['secondary',secondary],['move',move]]
    .find(([,q])=>Math.hypot(p.x-q.x,p.y-q.y)<=q.r)?.[0]??null;
  return {width,height,move,primary,secondary,pause,reserved,allowed,hit,size,safe:{x:left,y:top,width:w,height:h}};
}

export function bindDualControls(element,{layout,point=(x,y)=>({x,y}),enabled=()=>true,epoch=()=>0,
  choose=(p,l)=>l.hit(p)??(p.x<l.width*.45?'move':'swipe'),fixed=false,
  validRelease=()=>true,onPress=()=>{},onAction=()=>{},onChange=()=>{}}){
  const doc=element.ownerDocument,win=doc.defaultView;
  const listeners=[],held=new Map(),roles=new Set();
  const listen=(el,name,fn)=>{el.addEventListener(name,fn);listeners.push(()=>el.removeEventListener(name,fn));};
  const touch=element.style.touchAction;element.style.touchAction='none';
  function read(){
    let x=0,y=0;const actions=[];
    for(const q of held.values()){
      if(q.role==='move'){
        const d=Math.hypot(q.dx,q.dy),speed=clamp((d/q.radius-.085)/.915)**.84;
        if(d>0){x=q.dx/d*speed;y=q.dy/d*speed;}
      }else actions.push({...q});
    }
    return {x,y,actions};
  }
  function end(id){
    const q=held.get(id);if(!q)return;
    held.delete(id);roles.delete(q.role);
    try{if(element.hasPointerCapture?.(id))element.releasePointerCapture(id);}catch{}
    onChange(read());
  }
  function cancel(){for(const id of [...held.keys()])end(id);}
  function sample(q,e){
    const p=point(e.clientX,e.clientY);
    if(!Number.isFinite(p.x)||!Number.isFinite(p.y))return false;
    const dx=p.x-q.x,dy=p.y-q.y,d=Math.hypot(dx,dy);
    if(q.role!=='move'&&Math.hypot(dx-q.dx,dy-q.dy)<2)return true;
    q.dx=dx;q.dy=dy;
    const dead=Math.max(6,q.size*.025);
    if(d>=dead)q.moved=true;
    q.cancelled=q.role!=='swipe'&&q.moved&&d<dead*.8;
    if(!q.startMove&&d>=4)q.startMove=d>q.size*.08?q.at:Math.max(q.at,e.timeStamp-45);
    const seconds=Math.max(.044,(e.timeStamp-(q.startMove??q.at))/1000);
    q.strength=clamp(.54*clamp(d/q.size/seconds/1.65)+.34*clamp(d/q.size/.25)+.12);
    q.direction=!q.moved?'tap':Math.abs(dx)>Math.abs(dy)*1.18?(dx<0?'left':'right'):(dy<0?'up':'down');
    return true;
  }
  listen(element,'pointerdown',e=>{
    if(!enabled()||e.button!==0||held.has(e.pointerId))return;
    const l=layout(),p=point(e.clientX,e.clientY);
    if(!l.allowed(p))return;
    const role=choose(p,l);
    if(!role||roles.has(role))return;
    const origin=fixed&&role==='move'?l.move:p;
    const q={id:e.pointerId,role,x:origin.x,y:origin.y,dx:0,dy:0,size:l.size,radius:l.move.r*.72,
      epoch:epoch(),at:e.timeStamp,direction:'tap',strength:.14,moved:false,cancelled:false};
    try{element.setPointerCapture(q.id);}catch{return;}
    e.preventDefault();roles.add(role);held.set(q.id,q);sample(q,e);onPress({...q});onChange(read());
  });
  function input(e){
    const q=held.get(e.pointerId);if(!q)return;
    if(!enabled()||q.epoch!==epoch()||!sample(q,e)){end(q.id);return;}
    if(e.type==='pointermove'){onChange(read());return;}
    end(q.id);
    if(q.role!=='move'&&!q.cancelled&&q.epoch===epoch()&&enabled()&&validRelease(q,point(e.clientX,e.clientY)))onAction({...q});
  }
  for(const type of ['pointermove','pointerup'])listen(element,type,input);
  for(const type of ['pointercancel','lostpointercapture'])listen(element,type,e=>end(e.pointerId));
  for(const type of ['resize','blur','pagehide'])listen(win,type,cancel);
  listen(doc,'visibilitychange',()=>{if(doc.hidden)cancel();});
  return {read(){if(!enabled())cancel();else for(const q of held.values())if(q.epoch!==epoch())end(q.id);return read();},
    cancel,dispose(){for(const off of listeners.splice(0))off();cancel();element.style.touchAction=touch;}};
}
