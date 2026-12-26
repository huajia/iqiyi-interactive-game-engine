// OfficialAudioInput.sample() is RMS * 7, normalized to [0, 1].
// Use elapsed capture time, never the game's capped physics timestep.

export function observeReplyWait(state,{dt=0,speaking=false,ended=false,phase='reply'}={},waitSeconds){
 if(phase!=='reply')return false;
 if(speaking||ended)state.replyStarted=true;
 if(!state.replyStarted)state.replyWait=(state.replyWait||0)+Math.max(0,dt);
 return!state.replyStarted&&state.replyWait>=waitSeconds;
}
export function createSpeechTurnPolicy(rules){
 if(!rules||!['start','quiet','loud','onset','loudHold','silence','minimum','maximum'].every(key=>Number.isFinite(rules[key])&&rules[key]>=0))throw new TypeError('Explicit speech thresholds and durations are required');
 let last=null,onset=0,loud=0,started=null,silence=0,heard=0,blocked=false,quiet=0;
 function reset(requireQuiet=false){last=null;onset=0;loud=0;started=null;silence=0;heard=0;blocked=requireQuiet;quiet=0;}
 function sample(level,now,phase){
  const dt=last==null?0:Math.max(0,now-last);last=now;
  if(blocked){quiet=level<rules.quiet?quiet+dt:0;if(quiet>=.28)blocked=false;return{speaking:false};}
  loud=level>=rules.loud?loud+dt:0;
  onset=level>=rules.start?onset+dt:0;
  if(started==null&&onset>=rules.onset)started=now-onset;
  if(started!=null){
   if(level>=rules.quiet){heard+=dt;silence=0;}else silence+=dt;
   const failure=loud>=rules.loudHold?'loud':phase==='speaking'?'interrupt':now-started>rules.maximum?'long':null;
   if(failure){reset(true);return{failure,speaking:false};}
   if(silence>=rules.silence){const ended=heard>=rules.minimum;reset();last=now;return{ended,speaking:false};}
   return{speaking:level>=rules.quiet,duration:now-started};
  }
  return{speaking:false};
 }
 return{sample,reset};
}
