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

// A finite grid of comparable decisions. Hold every other action fixed, including later ones.
// Report who wins across all contexts for one named metric. Never score artistic quality.
export function compareChoices({metric,choices,score}){
  if(typeof metric!=='string'||!metric.trim()||typeof score!=='function'||!Array.isArray(choices)||!choices.length)throw Error('Expected metric, choices and score(actions)');
  let size=1;
  for(const list of choices){
    if(!Array.isArray(list)||list.length<2||new Set(list).size!==list.length||list.some(v=>typeof v!=='string'||!v.trim()))throw Error('Each decision needs distinct action names');
    size*=list.length;
    if(size>65536)throw Error('Use a smaller grid (at most 65536 routes)');
  }
  const values=new Float64Array(size);
  let best=-Infinity,path,lowest=Infinity,ties=0;
  for(let i=0;i<size;i++){
    let n=i;
    const actions=choices.map(list=>{const k=n%list.length;n=Math.floor(n/list.length);return list[k];});
    const value=score([...actions]);
    if(!Number.isFinite(value))throw Error('Return a finite number for every legal combination');
    values[i]=value;
    if(value>best){best=value;path=actions;ties=1;}else if(value===best)ties++;
    lowest=Math.min(lowest,value);
  }
  let stride=1;
  const decisions=choices.map((names,index)=>{
    const contexts=size/names.length,hits=names.map(()=>0),alone=names.map(()=>0);
    let equal=0;
    for(let i=0;i<size;i+=stride*names.length)for(let j=0;j<stride;j++){
      let high=-Infinity,winners=[];
      for(let k=0;k<names.length;k++){
        const value=values[i+j+k*stride];
        if(value>high){high=value;winners=[k];}else if(value===high)winners.push(k);
      }
      if(winners.length===names.length)equal++;
      if(winners.length===1)alone[winners[0]]++;
      for(const k of winners)hits[k]++;
    }
    stride*=names.length;
    return {step:index+1,contexts,equal,noEffect:equal===contexts,
      alwaysBest:equal===contexts?[]:names.filter((_,k)=>hits[k]===contexts),
      strictlyBest:names.filter((_,k)=>alone[k]===contexts),
      neverBest:names.filter((_,k)=>hits[k]===0)};
  });
  return {metric,paths:size,lowest,best,path,ties,decisions};
}
