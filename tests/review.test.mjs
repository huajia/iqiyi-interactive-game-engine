import test from 'node:test';
import assert from 'node:assert/strict';
import {triage,reviewWithCLI} from '../tools/qa/review.mjs';
test('only attributed feedback tied to this build and its evidence can be applied',()=>{
  const run={id:'now',evidence:[{key:'opening'}]};
  const item={kind:'confusion',observation:'入口看不清',evidence:['opening']};
  const report={id:run.id,reviewer:'local',items:[item]};
  assert.equal(triage(report,run)[0].kind,'confusion');
  assert.throws(()=>triage({...report,id:'old'},run));
  assert.throws(()=>triage(report,{...run,evidence:[]}));
  assert.throws(()=>reviewWithCLI(run,{root:process.cwd(),executable:'not-selected'}));
  assert.equal(triage({...report,items:[{...item,kind:'taste'}]},run)[0].kind,'taste');
});
