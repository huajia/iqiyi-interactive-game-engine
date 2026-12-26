// Movement responds to input immediately. Only the visible rig turns over time.
// Don't let contact with a nearby counter take over while steering or coasting to a stop.
export class PlayerFacing {
 constructor(){this.reset();}
 reset(){this.actual=this.target=.35;this.still=0;this.mode='idle';}
 advance(dt,{dx,dz,steering,station,player}){
  const moving=Math.hypot(dx,dz)>.0002;
  this.still=moving||steering?0:this.still+dt;
  if(moving){this.target=Math.atan2(dx,dz);this.mode='walking';}
  else if(!steering&&station&&this.still>=.2){
   this.target=Math.atan2(station.x-player.x,station.z-.8-player.z);this.mode='working';
  }else this.mode='idle';
  // Keep the shortest arc at +/- pi. Use a finite turn speed for a U-turn
  // so that a large frame doesn't animate a half turn in a single blink.
  const gap=Math.atan2(Math.sin(this.target-this.actual),Math.cos(this.target-this.actual));
  const working=this.mode==='working';
  const step=Math.min(Math.abs(gap)*(1-Math.exp(-dt*(working?15:34))),dt*Math.PI*(working?4:8));
  this.actual+=Math.sign(gap)*step;
  if(Math.abs(gap)<.001)this.actual+=gap-Math.sign(gap)*step;
  return this.actual;
 }
 snapshot(){return {target:this.target,heading:this.actual,mode:this.mode};}
}
