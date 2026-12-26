import {FrameMonitor} from './frame-monitor.mjs';
import {FramePressure} from './frame-pressure.mjs';
import {AdaptiveQuality} from './adaptive-quality.mjs';

const attached=new WeakSet();
// Phaser owns input, audio, visibility, rendering and RAF. Subscribe to one
// game, not to individual scenes which may restart or overlap during a fade.
export function observePhaser(game,{fps=60,quality=new AdaptiveQuality(),pipeline,onDetail,
  now=()=>performance.now(),active=()=>true}={}){
  if(!game?.events?.on||!game.events.off||attached.has(game)||!Number.isFinite(fps)||fps<=0)
    throw Error('Expected one observer per Phaser instance');
  const events=game.events,monitor=new FrameMonitor({quality});
  let start=null,updated=null,hidden=false,paused=false,closed=false,level=-1;
  const sync=()=>pipeline?.setBackgroundPaused(hidden||paused||pressure.busy);
  const pressure=new FramePressure(sync);
  function reset(){start=updated=null;monitor.reset();pressure.sample(0,{idle:true});sync();}
  function begin(){
    if(hidden||paused||!active()){if(start!==null||monitor.previous!==null)reset();return;}
    start=now();updated=null;
    if(level!==quality.level){level=quality.level;onDetail?.(quality.levels[level].detail);}
  }
  function finish(){
    if(start===null)return;
    const end=now();
    monitor.record({start,updated:updated??start,beforeDraw:updated??start,end,active:true,fps});
    pressure.sample(end-start,{fps});start=null;
  }
  const handlers={prestep:begin,poststep:()=>{updated=now();},postrender:finish,
    hidden:()=>{hidden=true;reset();},visible:()=>{hidden=false;reset();},
    pause:()=>{paused=true;reset();},resume:()=>{paused=false;reset();},destroy:dispose};
  function dispose(){
    if(closed)return;closed=true;
    for(const [name,fn] of Object.entries(handlers))events.off(name,fn);
    pressure.onChange=null;pipeline?.setBackgroundPaused(false);attached.delete(game);
  }
  for(const [name,fn] of Object.entries(handlers))events.on(name,fn);
  attached.add(game);
  return {monitor,pressure,quality,dispose,snapshot:()=>({frames:monitor.snapshot(),pressure:pressure.snapshot(),
    sound:game.sound?.context?.state??(game.sound?.locked?'locked':'unknown'),closed})};
}
