import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame} from '../src/game.mjs';
import {chooseQA,playText} from '../tools/qa/play-text.mjs';
import * as sample from '../examples/play-session/play.mjs';
import {journey} from '../tools/qa/journey.mjs';
test('same scene in a text run, duplicate rewards, stuck hints, pause and resume',async()=>{
  const result=await playText(sample);
  assert.equal(result.passed,true);
  const failure=await playText({...sample,cases:[{name:'expect failure',steps:[{send:'primary',expect:{gold:1}}]}]});
  assert.equal(failure.passed,false);
  assert.deepEqual(failure.runs[0].steps[0].diffs,[{key:'gold',expected:1,actual:0}]);
});
test('inactive state cannot deliver old signals or timers, no timer advances during pause',()=>{
  let done=0,cancelled=0;
  const g=createGame({external:true,nodes:{a:{}},initial:'a',states:{
    a:{enter(g){
      g.on('touch',()=>done++);
      g.after(.5,()=>done++);
      g.own(()=>cancelled++);
    },on:{touch:g=>g.go('b')}},
    b:{enter:g=>g.after(.5,()=>done++)}
  }});
  const old=g.signal;g.emit('touch');g.pause();g.step(2);assert.equal(done,0);assert.ok(old.aborted);
  g.pause(false);g.step(1);assert.equal(done,1);assert.equal(cancelled,1);assert.throws(()=>g.node('b'));
  g.go('a');g.dispose();g.dispose();assert.equal(cancelled,2);
});
test('balance iteration avoids visual work, mixed requests retain visual QA',()=>{
  assert.equal(chooseQA('检查战斗数值',true),'text');
  assert.equal(chooseQA('检查战斗数值和按钮遮挡',true),'both');
  assert.equal(chooseQA('auto',true),'both');
  assert.equal(chooseQA('auto',false),'visual');
  assert.throws(()=>journey({schema:1,orientation:'portrait',steps:[{name:'first',tap:[.2,.2]}]}));
});
