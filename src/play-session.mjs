import {bindAudioUnlock} from './audio-unlock.mjs';
import {createRenderBudget} from './render-budget.mjs';
import {FrameHost} from './frame-host.mjs';
import {FrameMonitor} from './frame-monitor.mjs';
import {FramePressure} from './frame-pressure.mjs';
import {AdaptiveQuality} from './adaptive-quality.mjs';
import {FixedStep} from './fixed-step.mjs';

// One frame owner. A media cache or a standalone pipeline can be supplied by
// the work, including caches with their own concurrency controller.
export function createPlaySession({pipeline,audio,surface,quality=new AdaptiveQuality(),step,update,draw,
  document:doc=globalThis.document,policy=()=>({fps:60,animated:true}),onPause, ...options}={}){
  const monitor=new FrameMonitor({quality});
  const clock=step?new FixedStep(step):null;
  const budget=surface?createRenderBudget(surface):null;
  const sound=audio?bindAudioUnlock({...audio,document:doc}):null;
  let hidden=!!doc?.hidden, paused=false, previous=null, closed=false;
  const pressure=new FramePressure(()=>sync());
  function sync(){pipeline?.setBackgroundPaused(hidden||pressure.busy);}
  const host=new FrameHost({...options,monitor,pressure,
    policy(){
      const active=policy();
      return hidden||paused?{...active,covered:hidden||active.covered,animated:false,idleMs:500}:active;
    },
    update(time){
      if(hidden||paused)return;
      const ms=previous===null?0:Math.max(0,time-previous);
      previous=time;
      if(clock)clock.advance(ms,(seconds,i)=>{const ok=update?.(seconds,i);return paused||hidden||closed?false:ok;});
      else update?.(Math.min(ms,125)/1000,0);
    },
    draw:time=>{budget?.apply(quality);return draw?.(time,clock?.alpha??0,quality.detail);},
  });
  function reset(){
    previous=null;clock?.reset();monitor.reset();pressure.sample(0,{idle:true});
    sound?.pause(hidden||paused);sync();host.invalidate();onPause?.(hidden||paused);
  }
  function visibility(){hidden=!!doc.hidden;reset();}
  doc?.addEventListener('visibilitychange',visibility);
  sync();
  return {host,budget,sound,pressure,quality,monitor,start:()=>host.start(),invalidate:()=>host.invalidate(),
    pause(value=true){if(!closed&&paused!==!!value){paused=!!value;reset();}},
    get paused(){return paused||hidden;},
    snapshot:()=>({host:host.snapshot(),pressure:pressure.snapshot(),monitor:monitor.snapshot(),surface:budget?.snapshot(),audio:sound?.snapshot(),paused,hidden}),
    dispose(){if(closed)return;closed=true;doc?.removeEventListener('visibilitychange',visibility);host.dispose();sound?.dispose();
      pipeline?.setBackgroundPaused(false);pressure.onChange=null;}
  };
}
