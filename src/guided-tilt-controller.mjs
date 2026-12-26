import {TiltController} from './tilt-controller.mjs';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const average=values=>values.reduce((a,b)=>a+b,0)/values.length;
const poses=[['degrees-ZXY',360,'ZXY'],['radians-ZXY',2*Math.PI,'ZXY'],['degrees-ZYX',360,'ZYX'],['radians-ZYX',2*Math.PI,'ZYX']];

// Two opposite corrections measure the player's sign convention and range.
// Multiple protocol interpretations are evaluated against that exercise; small
// raw numbers alone never decide the unit. Output is lateral only by design.
export class GuidedTiltController{
 constructor({now=()=>performance.now(),screenAngle=0,stableSamples=12,neutralSamples=24,smoothingMs=120,staleMs=750}={}){
  Object.assign(this,{now,angle:screenAngle,stableSamples,neutralSamples,smoothingMs,staleMs});this.closed=false;this.received=0;this.recalibrate();
 }
 recalibrate(){
  this.ready=false;this.phase='neutral';this.x=0;this.y=0;this.last=-Infinity;this.neutral=[];this.window=[];this.selected=null;
  this.candidates=poses.map(([id,anglePeriod,rotationOrder])=>({id,controller:new TiltController({now:this.now,screenAngle:this.angle,anglePeriod,rotationOrder,relativeRotation:true,lateralMode:'screen-gravity',fullScale:anglePeriod,deadZone:0,smoothingMs:1,stableSamples:this.neutralSamples,stableRange:anglePeriod/300,staleMs:this.staleMs})}));
 }
 setScreenAngle(value){const angle=((value%360)+360)%360;if(angle===this.angle)return;this.angle=angle;this.recalibrate();}
 feed(data,time=this.now()){
  if(this.closed||!Number.isFinite(data?.roll)||!Number.isFinite(data?.pitch)||!Number.isFinite(time)||time<this.last)return false;
  if(time-this.last>this.staleMs&&this.received)this.recalibrate();
  this.last=time;this.received++;
  const raw={roll:data.roll,pitch:data.pitch,yaw:Number.isFinite(data.yaw)?data.yaw:0};
  for(const candidate of this.candidates)candidate.controller.feed(raw,time);
  if(this.phase==='neutral'){
   this.neutral.push(raw);if(this.neutral.length>this.neutralSamples)this.neutral.shift();
   if(this.candidates.some(c=>c.controller.ready)){this.phase='left';this.window=[];}
   return true;
  }
  if(this.ready)return true;
  const values=this.candidates.map(c=>c.controller.sample(30,time));this.window.push(values);
  if(this.window.length>this.stableSamples)this.window.shift();if(this.window.length<this.stableSamples)return true;
  const stable=this.candidates.map((c,i)=>{
   const rows=this.window.map(row=>row[i]);if(!rows.every(row=>row.ready))return null;
   const xs=rows.map(row=>row.x),mean=average(xs),range=Math.max(...xs)-Math.min(...xs);
   return range<=Math.max(.0007,Math.abs(mean)*.08)?mean:null;
  });
  if(this.phase==='left'){
   if(!stable.some(x=>x!==null&&Math.abs(x)>=.006))return true;
   this.candidates.forEach((c,i)=>{c.left=stable[i]!==null&&Math.abs(stable[i])>=.006?stable[i]:null;});
   this.phase='right';this.window=[];
  }else if(this.phase==='right'){
   const options=this.candidates.map((c,i)=>{
    const right=stable[i];if(c.left===null||right===null||right*c.left>=0||Math.abs(right)<.006)return null;
    const ratio=Math.abs(right/c.left);if(ratio<.3||ratio>3)return null;
    // Prefer symmetric, comfortably sized responses. This is an empirical
    // control choice, not a claim that the bridge protocol is identified.
    const span=Math.max(Math.abs(right),Math.abs(c.left));
    return{candidate:c,right,score:Math.abs(Math.log(ratio))+(span>.12?(span-.12)*10:0)};
   }).filter(Boolean).sort((a,b)=>a.score-b.score);
   if(!options.length)return true;
   this.selected=options[0].candidate;this.selected.right=options[0].right;this.phase='centre-before-start';this.window=[];
  }else if(this.phase==='centre-before-start'){
   const i=this.candidates.indexOf(this.selected),value=stable[i];
   if(value!==null&&Math.abs(value)<Math.max(.002,Math.min(Math.abs(this.selected.left),Math.abs(this.selected.right))*.15)){this.ready=true;this.phase='ready';this.x=0;}
  }
  return true;
 }
 sample(dt=16,time=this.now()){
  if(this.closed||time-this.last>this.staleMs||!this.ready)return{x:0,y:0,ready:false,calibrating:!this.closed,received:this.received};
  const value=this.selected.controller.sample(dt,time);if(!value.ready)return{...value,x:0,y:0};
  const position=value.x*this.selected.left>=0?-value.x/this.selected.left:value.x/this.selected.right;
  const target=Math.abs(position)<=.06?0:Math.sign(position)*clamp((Math.abs(position)-.06)/.94*.72,0,1);
  this.x+=(target-this.x)*(1-Math.exp(-clamp(dt,0,100)/this.smoothingMs));
  return{x:this.x,y:0,ready:true,calibrating:false,received:this.received};
 }
 exportCalibration(){return this.ready?{angle:this.angle,neutral:this.neutral.slice(),id:this.selected.id,left:this.selected.left,right:this.selected.right}:null;}
 restoreCalibration(reference){
  if(!reference||reference.angle!==this.angle||!reference.neutral?.length)return false;
  for(const raw of reference.neutral)this.feed(raw,this.now());
  const chosen=this.candidates.find(c=>c.id===reference.id);
  if(!chosen?.controller.ready||!Number.isFinite(reference.left)||!Number.isFinite(reference.right)||reference.left*reference.right>=0)return false;
  Object.assign(chosen,{left:reference.left,right:reference.right});this.selected=chosen;this.ready=true;this.phase='ready';return true;
 }
 dispose(){this.closed=true;this.ready=false;this.candidates.forEach(c=>c.controller.dispose());}
 snapshot(){return{ready:this.ready,received:this.received,screenAngle:this.angle,phase:this.phase,mode:'guided-lateral',unit:'measured-comfortable-range',interpretation:this.selected?.id??null};}
}
