// Based on the measured-throughput controller from panda-worries, 2026-12-08.
// Cache hits and foreground transfers do not enter the background bandwidth probe.
export class AdaptiveDownloads{
 constructor({apply,initial=2,min=1,max=6,windowMs=1500}={}){
  if(typeof apply!=='function'||![initial,min,max].every(Number.isInteger)||min<1||max<min||initial<min||initial>max||!Number.isFinite(windowMs)||windowMs<=0)throw new TypeError('Invalid adaptive download configuration');
  Object.assign(this,{apply,min,max,windowMs,limit:initial});
  this.bytes=0;this.completed=0;this.start=null;this.cooldown=0;this.probe=null;this.rate=0;this.history=[];
  apply({concurrency:Math.max(3,initial+1),backgroundConcurrency:initial});
 }
 set(limit,reason,at){
  limit=Math.max(this.min,Math.min(this.max,limit));if(limit===this.limit)return;
  this.limit=limit;this.apply({concurrency:Math.max(3,limit+1),backgroundConcurrency:limit});
  this.history.push({at,limit,reason});if(this.history.length>24)this.history.shift();
 }
 observe(row){
  if(!Number.isFinite(row?.priority)||row.priority<10||!Number.isFinite(row.at))return;
  if(row.phase==='start'){this.start??=row.at;return;}
  if(row.phase==='failed'){
   if(row.at>=this.cooldown){this.set(Math.floor(this.limit/2),'request-failed',row.at);this.cooldown=row.at+5000;}
   this.probe=null;this.resetWindow(row.at);return;
  }
  if(row.phase!=='complete'||!(row.bytes>0)||!Number.isFinite(row.bytes)||!(row.elapsedMs>0)||!Number.isFinite(row.elapsedMs))return;
  this.start??=row.at-row.elapsedMs;this.bytes+=row.bytes;this.completed++;
  const elapsed=row.at-this.start;if(elapsed<this.windowMs||this.completed<Math.max(2,this.limit))return;
  this.rate=this.bytes*1000/elapsed;
  if(row.at>=this.cooldown){
   if(this.probe&&this.rate<this.probe.rate*1.08){
    this.set(this.rate<this.probe.rate*.75?Math.floor(this.limit/2):this.probe.limit,'no-throughput-gain',row.at);
    this.probe=null;this.cooldown=row.at+8000;
   }else if(this.limit<this.max){this.probe={rate:this.rate,limit:this.limit};this.set(this.limit+1,'throughput-probe',row.at);}
  }
  this.resetWindow(row.at);
 }
 resetWindow(at){this.start=at;this.bytes=0;this.completed=0;}
 snapshot(){return{backgroundConcurrency:this.limit,bytesPerSecond:this.rate,min:this.min,max:this.max,history:this.history.map(row=>({...row}))};}
}
