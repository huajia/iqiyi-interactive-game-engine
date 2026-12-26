import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import {bundleEntry,formatReport,runEngine} from '../tools/engine.mjs';
import {engineBrief} from '../tools/engine-context.mjs';

test('doctor gives real tasks for a copied placeholder, preserves paths through legacy pipes',async()=>{
 const out=[];
 await runEngine(['doctor','--focus','任务'],{print:v=>out.push(v)});
 assert.ok(out.at(-1).examples.includes('--focus role-draft'));
 for(const focus of ['静态试玩','esbuild','bundle'])assert.equal(engineBrief({},focus).topic,'bundle');
 const sample={read:engineBrief({},'design').read,label:'📖'};
 assert.doesNotMatch(formatReport(sample,true),/[^\x00-\x7F]/);
 assert.deepEqual(JSON.parse(formatReport(sample,true)),sample);
 assert.match(formatReport(sample,false),/开发入口/);
});
test('a general game query finds a runnable page and points to real rule and test files',()=>{
 for(const focus of ['game','游戏开发','new game','做游戏']){
   const hint=engineBrief({},focus);
   assert.match(hint.start,/bundle --starter/);
   assert.equal(hint.edit,'quick/main.mjs');
   assert.equal(hint.source,undefined);
   const more=engineBrief({},focus,true);
   for(const f of [more.rules,more.test])assert.ok(fs.existsSync(new URL('../'+f,import.meta.url)));
 }
 const draft=engineBrief({},'game 桃豆选稿涨粉');
 assert.equal(draft.topic,'role-draft');
 assert.equal(draft.test,'node examples/role-draft-check.mjs');
 for(const label of ['桃豆双稿','两稿','桃豆写两稿','双稿验证'])assert.equal(engineBrief({},label).topic,'role-draft');
 assert.equal(engineBrief({},'桃豆').pair,'--focus role-draft');
 assert.equal(engineBrief({},'游戏设计稿').topic,'design');
});
test('bundle works from a separate dependency-free directory and never overwrites',async t=>{
 const work=path.resolve('work');
 fs.mkdirSync(work,{recursive:true});
 const root=fs.mkdtempSync(path.join(work,'starter-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.writeFileSync(path.join(root,'entry.mjs'),"import {createGame} from '@engine/game'; const g=createGame({external:true,initial:'play',states:{play:{}}}); document.title=g.state; g.dispose();");
 const engine=fileURLToPath(new URL('../tools/engine.mjs',import.meta.url));
 const briefFromProject=focus=>{
   const out=spawnSync(process.execPath,[engine,'doctor','--focus',focus],{cwd:root,encoding:'utf8'});
   assert.equal(out.status,0,out.stderr);return JSON.parse(out.stdout);
 };
 assert.equal(briefFromProject('game').start,'node "'+engine.split(path.sep).join('/')+'" bundle --starter quick');
 const phone=briefFromProject('game').phone;
 assert.ok(phone.startsWith('node "')&&fs.existsSync(phone.split('"')[1]));
 assert.match(phone,/quick\/index\.html primary=lit primary=wait$/);
 const check=briefFromProject('role-draft').test;
 assert.ok(check.startsWith('node "')&&fs.existsSync(check.split('"')[1]));
 const demo=await bundleEntry(['--starter','quick'],root);
 assert.equal(demo.open,'quick/index.html');
 assert.equal(demo.phone,'node examples/phone-check.mjs "quick/index.html" primary=lit primary=wait');
 const brief=engineBrief({},'bundle',true);
 assert.equal(fs.readFileSync(path.join(root,demo.edit),'utf8'),brief.source);
 assert.equal(fs.readFileSync(path.join(root,demo.open),'utf8'),brief.html);
 await assert.rejects(bundleEntry(['--starter','quick'],root),/EEXIST/);
 await assert.rejects(bundleEntry(['--starter','..'],root),/NEW_FOLDER/);
 assert.match(brief.html,/charset="utf-8"/);
 const source=path.join(root,demo.edit),compiled=path.join(root,demo.output),page=path.join(root,demo.open);
 const previous=fs.readFileSync(compiled,'utf8');
 fs.writeFileSync(source,'document.title="中文试写";');
 const updated=await bundleEntry(['--refresh','quick'],root);
 assert.equal(updated.open,demo.open);
 assert.equal(fs.readFileSync(page,'utf8'),brief.html);
 const changed=fs.readFileSync(compiled,'utf8');
 assert.notEqual(changed,previous);assert.match(changed,/document.title/);
 fs.writeFileSync(source,'const = ;');
 await assert.rejects(bundleEntry(['--refresh','quick'],root));
 assert.equal(fs.readFileSync(compiled,'utf8'),changed);
 fs.appendFileSync(compiled,'// custom');
 await assert.rejects(bundleEntry(['--refresh','quick'],root),/edited/);
 assert.equal(fs.readFileSync(compiled,'utf8'),changed+'// custom');
 const nested=await bundleEntry(['--starter','./work/试玩 1'],root);
 assert.equal(nested.open,'work/试玩 1/index.html');
 assert.ok(fs.existsSync(path.resolve(root,nested.output)));
 await assert.rejects(bundleEntry(['--starter','work\\试玩 1'],root),/EEXIST/);
 for(const name of ['../escape','work/../../escape','work/..','/abs','X:/abs','foo//bar']){
   await assert.rejects(bundleEntry(['--starter',name],root),/NEW_FOLDER/);
 }
 const files=['entry.mjs','dist/app.js'];
 const report=await bundleEntry(files,root);
 assert.equal(report.release,false);
 const js=fs.readFileSync(path.join(root,files[1]),'utf8');
 assert.match(js,/document\.title/);assert.doesNotMatch(js,/@engine\/|file:\/\/|\bimport\s*\{/);
 await assert.rejects(bundleEntry(files,root),/exists/);
 await assert.rejects(bundleEntry(['entry.mjs','../outside.js'],root),/escapes/);
 assert.equal(js,fs.readFileSync(path.join(root,files[1]),'utf8'));
});
