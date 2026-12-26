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

test('one call offers alternatives, only a live selection commits once',async()=>{
  const {options,calls}=fixture({'role.speak':()=>({code:0,data:{text:'第一条路 ||| 第二条路'}})});
  const actor=createRoleScene(options);
  const first=await actor.draft(input);
  assert.equal(first.status,'draft');assert.equal(actor.snapshot().turn,0);
  first.discard();assert.equal(first.select(0).status,'cancelled');
  const old=await actor.draft(input),fresh=await actor.draft(input);
  assert.equal(old.select(1).status,'cancelled');
  assert.equal(fresh.select(2).status,'rejected');
  const chosen=fresh.select(1);
  assert.equal(chosen.text,'第二条路');
  assert.equal(chosen.turn,actor.snapshot().turn);
  assert.equal(chosen.entryId,actor.snapshot().lines[0].id);
  assert.equal(fresh.select(0).status,'cancelled');
  assert.equal(actor.snapshot().turn,1);
  assert.equal(actor.snapshot().lines[0].reply,'第二条路');
  assert.equal(calls.filter(k=>k==='role.speak').length,3);
  const c=new AbortController(),last=await actor.draft({...input,signal:c.signal});
  c.abort();assert.equal(last.select(0).status,'cancelled');actor.dispose();
});
test('cancel during pure validation never reaches the persistence boundary',async()=>{
  const {options}=fixture({'role.speak':()=>({code:0,data:{text:'甲：取信\n乙：还信'}})});
  const controller=new AbortController();let release,writes=0;
  const actor=createRoleScene({...options,accept:()=>new Promise(r=>release=r)});
  const work=actor.draft({...input,signal:controller.signal});
  await new Promise(r=>setImmediate(r));controller.abort();release(true);
  const result=await work;
  if(result.status==='draft'&&result.select(0).status==='accepted')writes++;
  assert.equal(result.status,'cancelled');assert.equal(actor.snapshot().turn,0);assert.equal(writes,0);actor.dispose();
});
test('broken or equivalent alternatives never commit',async()=>{
  const {readRolePair}=await import('../src/taodou-scene.mjs');
  for(const text of ['唯一一条','甲 ||| 甲。','甲|||乙|||丙','["甲",null]','空||| '])assert.equal(readRolePair(text),null);
  assert.deepEqual(readRolePair('{"choices":["取信","还信"]}'),['取信','还信']);
  assert.deepEqual(readRolePair('甲：取信\n乙：还信'),['取信','还信']);
});

test('executable example resumes only the selected version and applies one reward per record', async () => {
  const {checkDraft}=await import('../examples/role-draft-check.mjs');
  assert.deepEqual(await checkDraft(),{calls:3,turns:2,saves:2,fans:10});
});
