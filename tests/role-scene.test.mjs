import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoleScene} from '../src/taodou-scene.mjs';
const input={input:'第二次呢',scene:'工作室'};
function fixture(overrides={}){
  const calls=[];
  const bridge={async call(group,key,params){
    calls.push(key);
    if(overrides[key])return overrides[key](params);
    const data={'role.get':{roleId:'4',roleName:'小余'},'sensitive_word.check':{passed:true,hitting:[]},
      'role.speak':{text:'再试一次',audioUrl:'https://example.invalid/a.m4a'}}[key];
    return {code:0,data};
  }};
  const options={bridge,scope:'local:one',role:{id:'4',name:'小余'}};
  return {options,calls};
}
test('preflight, identity, bounded memory and one accepted turn per reply',async()=>{
  const {options,calls}=fixture();
  const scene=createRoleScene(options);
  const r=await scene.reply({...input,voice:true});
  assert.equal(r.status,'accepted');assert.ok(r.audioUrl);
  assert.deepEqual(calls,['sensitive_word.check','role.get','role.speak']);
  const saved=scene.snapshot();scene.dispose();
  assert.equal(saved.turn,1);
  assert.throws(()=>createRoleScene({...options,scope:'other',saved}));
  const next=createRoleScene({...options,saved});assert.equal(next.snapshot().turn,1);next.dispose();
});
test('moderation, name mismatch and rejected reply do not persist or reissue',async()=>{
  for(const [overrides,n] of [[{'sensitive_word.check':()=>({code:0,data:{passed:false}})},0],
    [{'role.get':()=>({code:0,data:{roleId:'4',roleName:'别名'}})},0],[{},1]]){
    const {options,calls}=fixture(overrides),s=createRoleScene({...options,accept:()=>false});
    assert.notEqual((await s.reply(input)).status,'accepted');
    assert.equal(calls.filter(k=>k==='role.speak').length,n);assert.equal(s.snapshot().turn,0);s.dispose();
  }
});
test('late native reply cannot mutate cancelled turns or release another sender',async()=>{
  let release;
  const {options}=fixture({'role.speak':()=>new Promise(res=>release=res)});
  const s=createRoleScene(options),r=s.reply(input);
  await new Promise(res=>setImmediate(res));s.cancel();
  assert.equal((await r).status,'cancelled');
  assert.equal((await s.reply(input)).status,'busy');
  release({code:0,data:{text:'过期'}});
  await new Promise(res=>setImmediate(res));assert.equal(s.snapshot().turn,0);assert.equal(s.busy,false);s.dispose();
});
