import {isDeepStrictEqual as same} from 'node:util';

// Compare two successful routes with the same seed and one different player action.
// Use the end of a later action, reload or simulated time interval as the checkpoint.
export function checkContrasts(runs,contrasts){
  if(!Array.isArray(contrasts))throw Error('Expected a list of contrasts');
  const input=({expect,loop,...player})=>player;
  return contrasts.map(({left,right,key})=>{
    const result={left,right,key,passed:false};
    const fail=error=>({...result,error});
    if(!key||['ms','paused','cue','accepted'].includes(key))return fail('Choose a gameplay field');
    const find=name=>runs.filter(row=>row.name===name);
    const a=find(left),b=find(right);
    if(!left||!right||left===right||a.length!==1||b.length!==1)return fail('Use two distinct, unambiguous case names');
    const [x]=a,[y]=b;
    if(!x.passed||!y.passed||x.seed!==y.seed||x.steps.length!==y.steps.length)return fail('Use passing cases of equal length with the same seed');
    let at=-1;
    for(let i=0;i<x.steps.length;i++){
      const p=input(x.steps[i].action),q=input(y.steps[i].action);
      if(same(p,q))continue;
      const {send,value,move,...other}=p;
      const {send:s,value:v,move:m,...rest}=q;
      if(at>=0||!same(other,rest)||!(send||move)||!(s||m)||same({send,value,move},{send:s,value:v,move:m}))return fail('Change exactly one send or movement');
      at=i;
    }
    if(at<0||!x.steps.slice(at+1).some(({action:k})=>k.send||k.move||k.reopen||k.wait>0))return fail('Exercise a later consequence after one decision');
    result.decision=at+1;
    const end=[x.steps.at(-1),y.steps.at(-1)];
    if(end.some(e=>!Object.hasOwn(e.actual,key)||!Object.hasOwn(e.action.expect??{},key)))return fail('Assert the outcome on both last steps');
    result.values=end.map(e=>e.actual[key]);
    if(same(...result.values))return fail('Both choices produced the same outcome');
    return {...result,passed:true};
  });
}
