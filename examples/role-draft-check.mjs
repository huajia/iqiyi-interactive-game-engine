// Run from the engine root with node examples/role-draft-check.mjs.
// This file uses a local service double. The game uses the host bridge and verified identities.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {createRoleScene} from '../src/taodou-scene.mjs';
import {chooseDraft} from './role-draft.mjs';

export async function checkDraft(){
  const role={id:'1',name:'示例作者'},scope='local-reader:story-1';
  const sent=[];
  const bridge={async call(group,method,p){
    assert.equal(group,'apiCall');
    if(method==='sensitive_word.check')return {code:0,data:{passed:true,hitting:[]}};
    if(method==='role.get')return {code:0,data:{roleId:role.id,roleName:role.name}};
    assert.equal(method,'role.speak');
    sent.push(JSON.parse(p.bodyStr).pe);
    const text=['往东走|||往西走','在桥下等|||去山顶等','风终于停了|||雪终于停了'][sent.length-1];
    return {code:0,data:{text}};
  }};
  let file;
  const read=()=>file?JSON.parse(file):{fans:0,keys:[]};
  // Only resume a confirmed account + story + role snapshot. Discard unselected alternatives.
  // On write failure retry the same row before the next turn. Never reselect or regenerate it.
  const open=()=>createRoleScene({bridge,scope,role,saved:read().memory,accept:text=>text.length>=3});
  // One replacement of the complete record. In a game wait for persistence before advancing.
  const saveOnce=({key,memory,text})=>{
    const old=read();
    if(old.keys.includes(key))return;
    file=JSON.stringify({memory,text,keys:old.keys.concat(key),fans:old.fans+5});
  };
  const task={input:'让两个人碰面',scene:'写一个短场景'};
  let actor=open();
  const retry=await actor.draft(task);
  retry.discard();
  assert.equal(retry.select(1).status,'cancelled');
  assert.equal(actor.snapshot().turn,0);
  const draft=await actor.draft(task);
  assert.equal(draft.status,'draft');
  const chosen=draft.select(1);
  assert.equal(chosen.status,'accepted');
  assert.equal(draft.select(1).status,'cancelled');
  const memory=actor.snapshot();
  const row={key:JSON.stringify([memory.scope,chosen.entryId]),memory,text:chosen.text};
  saveOnce(row);saveOnce(row);
  assert.equal(read().fans,5);
  actor.dispose();
  actor=open();
  assert.equal(actor.snapshot().turn,1);
  const next=await chooseDraft(actor,{...task,pick:()=>0,saveOnce});
  assert.equal(next.turn,2);
  assert.match(sent[2],/去山顶等/);
  assert.doesNotMatch(sent[2],/往东走|往西走|在桥下等/);
  assert.equal(read().fans,10);
  actor.dispose();
  return {calls:sent.length,turns:next.turn,saves:read().keys.length,fans:read().fans};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)console.log(await checkDraft());
