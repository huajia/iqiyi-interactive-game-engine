import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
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
test('bundle works from a separate dependency-free directory and never overwrites',async t=>{
 const work=path.resolve('work');
 fs.mkdirSync(work,{recursive:true});
 const root=fs.mkdtempSync(path.join(work,'starter-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.writeFileSync(path.join(root,'entry.mjs'),"import {createGame} from '@engine/game'; const g=createGame({external:true,initial:'play',states:{play:{}}}); document.title=g.state; g.dispose();");
 const demo=await bundleEntry(['--starter','quick'],root);
 assert.equal(demo.open,'quick/index.html');
 const brief=engineBrief({},'bundle',true);
 assert.equal(fs.readFileSync(path.join(root,demo.edit),'utf8'),brief.source);
 assert.equal(fs.readFileSync(path.join(root,demo.open),'utf8'),brief.html);
 await assert.rejects(bundleEntry(['--starter','quick'],root),/EEXIST/);
 await assert.rejects(bundleEntry(['--starter','..'],root),/NEW_FOLDER/);
 const files=['entry.mjs','dist/app.js'];
 const report=await bundleEntry(files,root);
 assert.equal(report.release,false);
 const js=fs.readFileSync(path.join(root,files[1]),'utf8');
 assert.match(js,/document\.title/);assert.doesNotMatch(js,/@engine\/|file:\/\/|\bimport\s*\{/);
 await assert.rejects(bundleEntry(files,root),/exists/);
 await assert.rejects(bundleEntry(['entry.mjs','../outside.js'],root),/escapes/);
 assert.equal(js,fs.readFileSync(path.join(root,files[1]),'utf8'));
});
