import test from 'node:test';
import assert from 'node:assert/strict';
import {playText} from '../tools/qa/play-text.mjs';

function create(seed,initial=0){
  let charge=initial,doors=[];
  return {
    round:{ms:0,dispose(){},emit(name,n){if(name==='allocate')charge=n;else if(name==='enter')doors=charge?['east','west']:['east'];return true;}},
    read:()=>({doors}),save:()=>charge
  };
}
const trial=(name,value,expected)=>({name,steps:[
  {send:'allocate',value},{reopen:true},{send:'enter',expect:{doors:expected}}
]});
const left=trial('spend',0,['east']),right=trial('save',1,['east','west']);
const contrasts=[{left:'spend',right:'save',key:'doors'}];
test('same controls after reload expose a choice that still changes play',async()=>{
  const result=await playText({create,cases:[left,right],contrasts});
  assert.equal(result.passed,true);
  assert.equal(result.contrasts[0].decision,1);
  assert.deepEqual(result.contrasts[0].values,[['east'],['east','west']]);
});
test('equal effects, ambiguous cases, immediately echoed values and other changed inputs fail',async()=>{
  const edit=fn=>{const row=structuredClone(right);fn(row);return row;};
  for(const other of [trial('save',false,['east']),edit(x=>x.seed=2),edit(x=>x.name='spend'),
    edit(x=>x.steps[1]={send:'enter'}),edit(x=>x.steps[2].value=1),edit(x=>delete x.steps[2].expect)]){
    const r=await playText({create,cases:[left,other],contrasts});
    assert.equal(r.passed,false);assert.ok(r.contrasts[0].error);
  }
  const cases=[0,1].map((value,i)=>({name:['spend','save'][i],steps:[{send:'allocate',value,expect:{doors:[]}}]}));
  const r=await playText({create,cases,contrasts});
  assert.equal(r.passed,false);assert.match(r.contrasts[0].error,/later/);
});
