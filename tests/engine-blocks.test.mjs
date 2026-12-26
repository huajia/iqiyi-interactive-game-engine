import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {engineBrief} from '../tools/engine-context.mjs';
import {qaCli} from '../tools/qa/cli.mjs';

test('select one workflow and expand only that workflow',()=>{
  for(const [focus,topic,variant] of [
    ['金币飞跃','reward'],['指定模型测试','review'],['Pixi 重绘','render'],['视频单播放器','playback'],
    ['扫码手机试玩','phone'],['文字导出润色','copy'],['导出对白','copy'],['文本试玩','qa'],
    ['模型节点绑定','bindings','model'],['骨骼挂点','bindings','rig'],['玩法节点','bindings','logic'],
    ['音频剪辑','sound-edit'],['视频衔接测试','cuts'],['视频压缩','media-build'],
    ['手机横屏双指','touch'],['大地图','map'],['输入法','keyboard'],['桃豆对话','role'],['桃豆两段候选选中记入正史涨粉改稿复测','role-draft']
  ]){
    const brief=engineBrief({},focus);
    assert.equal(brief.topic,topic,focus);
    assert.equal(brief.variant,variant);
    assert.equal(brief.steps,undefined);
    assert.equal(brief.section,undefined);
    const full=engineBrief({},focus,true);
    assert.ok(full.steps?.length || full.section,focus);
    assert.ok(!full.steps || !full.section);
    assert.ok(JSON.stringify(brief).length<400);
  }
});
test('copy block keeps drafts separate and rejects missing tokens, lost lines and stale source',async t=>{
  const base=path.resolve('work');
  fs.mkdirSync(base,{recursive:true});
  const root=fs.mkdtempSync(path.join(base,'copy-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const project=path.join(root,'project.json');
  fs.writeFileSync(project,JSON.stringify({schemaVersion:1,root:'.',runtime:'runtime',reports:'reports',delivery:'delivery',
    versionFile:'version.json',build:{script:'build.mjs',args:[]},pack:{script:'pack.mjs',args:[]},testArgs:['--test']}));
  fs.writeFileSync(path.join(root,'version.json'),'{"version":"1.0.0"}');
  for(const name of ['build.mjs','pack.mjs'])fs.writeFileSync(path.join(root,name),'');
  fs.mkdirSync(path.join(root,'src'));
  const src=path.join(root,'src/entry.mjs'),original='export const a="剩余 {count} 次",b="再来一次";';
  fs.writeFileSync(src,original);
  fs.writeFileSync(path.join(root,'index.html'),'<main></main>');
  const cmd=['copy','--project',project];
  const first=await qaCli(cmd);
  assert.equal(first.entries,2);
  const file=path.resolve(root,first.edited);
  const check=()=>qaCli([...cmd,'--edited',first.edited]);
  const text=fs.readFileSync(file,'utf8');
  const edit=replacement=>fs.writeFileSync(file,text.replace('"剩余 {count} 次"\t""','"剩余 {count} 次"\t"'+replacement+'"'));
  edit('还剩 {count} 次');
  const plan=await check();
  assert.equal(plan.passed,true);assert.equal(plan.edits,1);assert.equal(plan.applied,false);
  assert.equal(fs.readFileSync(src,'utf8'),original);
  assert.notEqual((await qaCli(cmd)).edited,first.edited);
  assert.equal((await check()).edits,1);
  edit('还剩几次');
  assert.ok((await check()).findings.some(f=>f.code==='TEXT_PROTECTED_TOKEN'));
  fs.writeFileSync(file,text.split('\n').slice(0,2).join('\n'));
  assert.ok((await check()).findings.some(f=>f.code==='TEXT_MISSING_ID'));
  fs.writeFileSync(file,text);
  fs.appendFileSync(src,'\n');
  assert.ok((await check()).findings.some(f=>f.code==='TEXT_STALE_SOURCE'));
  await assert.rejects(qaCli([...cmd,'--edited','../catalog.tsv']));
});
