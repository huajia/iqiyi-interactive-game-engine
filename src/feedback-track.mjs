// Events only produce visual samples. Game state, rewards and audio stay outside.
export function createFeedbackTrack({capacity=64}={}){
  if(!Number.isInteger(capacity)||capacity<1||capacity>1024)throw Error('Invalid effect capacity');
  const events=new Map();
  let last=-Infinity;
  function push({id,kind='hit',at,x,y,amount=1,duration=kind==='hit'?720:840}){
    if(!['hit','flight'].includes(kind)||id==null||![at,x,y,amount,duration].every(Number.isFinite)||duration<=0)throw Error('Invalid effect');
    if(events.has(id))return false;
    if(events.size===capacity)events.delete(events.keys().next().value);
    events.set(id,{id,kind,at,x,y,amount,duration});return true;
  }
  function sample(now,target){
    if(!Number.isFinite(now)||now<last)throw Error('Reset effects before rewinding');
    last=now;
    const rows=[];
    for(const [id,e] of events){
      const u=(now-e.at)/e.duration;
      if(u<0)continue;
      if(u>=1){events.delete(id);continue;}
      const hit=e.kind==='hit',t=u*u*(3-2*u);
      if(!hit&&(!Number.isFinite(target?.x)||!Number.isFinite(target?.y)))throw Error('Missing target');
      rows.push({...e,u,x:hit?e.x:e.x+(target.x-e.x)*t,
        y:hit?e.y-32*u:e.y+(target.y-e.y)*t-54*Math.sin(Math.PI*u),
        alpha:Math.min(1,(1-u)*(hit?2.3:7)),scale:1+.33*Math.sin(Math.min(1,u*4)*Math.PI)});
    }
    return rows;
  }
  return {push,sample,clear(){last=-Infinity;events.clear();}};
}
