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

import {compareChoices} from '../tools/qa/contrasts.mjs';
test('an exhaustive grid separates strict winners, ties, irrelevant decisions and changing priorities',async()=>{
 const choices=[['A','B'],['A','B'],['A','B'],['A','B']];
 const choiceGrid=()=>({metric:'readers',choices,score:([a,b,c])=>Number(a==='A')*10+Number(b===c)});
 const grid=compareChoices(choiceGrid());
 assert.equal(grid.paths,16);assert.equal(grid.ties,4);
 assert.deepEqual(grid.decisions[0].strictlyBest,['A']);
 assert.deepEqual(grid.decisions[0].neverBest,['B']);
 assert.deepEqual(grid.decisions[1].alwaysBest,[]);
 assert.ok(grid.decisions[3].noEffect);
 assert.deepEqual(grid.decisions[3].alwaysBest,[]);
 const weak=compareChoices({...choiceGrid(),score:([a,b])=>Number(a==='A'&&b==='B')});
 assert.deepEqual(weak.decisions[0].alwaysBest,['A']);
 assert.deepEqual(weak.decisions[0].strictlyBest,[]);
 const result=await playText({create,cases:[left,right],choiceGrid});
 assert.equal(result.passed,true);assert.deepEqual(result.choiceGrid,grid);
 assert.throws(()=>compareChoices({...choiceGrid(),choices:Array(17).fill(['1','2'])}),/65536/);
 assert.throws(()=>compareChoices({...choiceGrid(),score:()=>NaN}),/finite/);
 assert.throws(()=>compareChoices({...choiceGrid(),choices:[['A','A']]}),/distinct/);
});
