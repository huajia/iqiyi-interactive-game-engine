// The current objective observes real state. A cue never advances a step,
// consumes a control or blocks the player's other actions.
export function createGuidedPath(steps){
  if(!Array.isArray(steps)||!steps.length||steps.some(s=>!s.id||typeof s.done!=='function')||
    new Set(steps.map(s=>s.id)).size!==steps.length)throw Error('Invalid objective sequence');
  let index=0,idle=0;
  return {update(state,dt,{progress=false}={}){
    if(!Number.isFinite(dt)||dt<0)throw Error('Invalid objective clock');
    idle=progress?0:idle+dt;
    while(index<steps.length&&steps[index].done(state)){index++;idle=0;}
    const step=steps[index];
    if(!step)return null;
    return {id:step.id,index,idle,focus:step.focus?.(state),cue:idle>=(step.after??4)};
  },reset(){index=0;idle=0;}};
}
