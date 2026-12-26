import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {FrameHost} from '../src/frame-host.mjs';
import {bindAudioUnlock} from '../src/audio-unlock.mjs';
import {createRenderBudget} from '../src/render-budget.mjs';
import {loadMobileRenderer} from '../src/mobile-renderer.mjs';
import {PluginRegistry} from '../src/plugin-registry.mjs';
import {AdaptiveQuality} from '../src/adaptive-quality.mjs';
import {qualityPlan,runtimeId} from '../tools/qa/quality-plan.mjs';

test('60 submissions per second across common phone refresh rates, no burst after a stall',()=>{
  for(const hz of [60,90,120,144]){
    let draws=0,step;
    const host=new FrameHost({request:f=>{step=f;return 1;},cancel(){},draw:()=>draws++});
    host.start();
    for(let i=0;i<hz*10;i++)step(1000*i/hz);
    assert.equal(draws,600);
    step(20000);step(20002);
    assert.equal(draws,601);host.dispose();
  }
});
function mock(){
  const handlers=new Map();
  return {hidden:false,addEventListener:(t,f)=>handlers.set(t,f),removeEventListener:t=>handlers.delete(t),
    emit:(type='pointerup',isTrusted=true)=>handlers.get(type)?.({type,isTrusted}),handlers};
}
test('reject, retry, mute, background, interrupted state, no queued sound',async()=>{
  const doc=mock(),context=Object.assign(new EventTarget(),{state:'suspended'});
  let requests=0,ready=0,muted=false;
  context.resume=()=>{if(++requests===1)return Promise.reject(new DOMException('Denied','NotAllowedError'));
    context.state='running';return Promise.resolve();};
  const binding=bindAudioUnlock({context,document:doc,enabled:()=>!muted,onReady:()=>ready++});
  doc.emit('click',false);assert.equal(requests,0);
  doc.emit();assert.equal(requests,1);await Promise.resolve();
  assert.equal(binding.snapshot().last,'NotAllowedError');
  doc.emit();await Promise.resolve();doc.emit('click');
  assert.equal(ready,1);assert.equal(requests,2);
  context.state='interrupted';context.dispatchEvent(new Event('statechange'));
  muted=true;doc.emit();muted=false;
  doc.hidden=true;doc.emit('visibilitychange');doc.emit();assert.equal(requests,2);
  doc.hidden=false;doc.emit('visibilitychange');doc.emit('keydown');
  await Promise.resolve();assert.equal(requests,3);
  assert.equal(ready,2);binding.dispose();assert.equal(doc.handlers.size,0);
});
test('a stuck pointerdown resume cannot consume the eligible touch release',async()=>{
  const doc=mock(),context={state:'suspended',resume:()=>new Promise(()=>{})};
  const sound=bindAudioUnlock({document:doc,context,timeoutMs:20});
  doc.emit('pointerdown');context.resume=()=>{context.state='running';};
  doc.emit('touchend');await Promise.resolve();
  assert.equal(sound.snapshot().ready,true);sound.dispose();
});
test('pressure actually reduces buffer and recovers, no resizing every frame',()=>{
  const quality=new AdaptiveQuality({minSamples:3,windowMs:60,downCooldownMs:0,upCooldownMs:0,recoveryWindows:2});
  const view=()=>({width:800,height:400,dpr:2});
  const sizes=[];
  const budget=createRenderBudget({view,resize:s=>sizes.push(s)});
  let now=0;
  const tick=ms=>{quality.observe({now:now+=ms,cpuMs:ms/2,targetFps:60});budget.apply(quality);};
  for(let i=0;i<14;i++)tick(34);
  assert.equal(sizes.length,3);assert.ok(sizes[2].pixelWidth<sizes[0].pixelWidth);
  for(let i=0;i<60;i++)tick(16.7);
  assert.equal(sizes.length,5);assert.equal(sizes[4].pixelWidth,sizes[0].pixelWidth);
  assert.ok(sizes.every(s=>s.width===800&&s.height===400));
});
test('one selected factory, no new frame loop and deterministic cleanup on abort or registry dispose',async()=>{
  const app=new EventEmitter(),registry=new PluginRegistry();
  const size=[];
  app.graphicsDevice={canvas:{clientWidth:720,clientHeight:340},setResolution:(w,h)=>size.push([w,h])};
  let disposed=0;
  const factories={babylon:()=>assert.fail(),playcanvas:async()=>({instance:app,dispose(){disposed++;}})};
  const controller=new AbortController();
  const first=await loadMobileRenderer(registry,'playcanvas',factories,{signal:controller.signal});
  for(const name of ['frameupdate','framerender','postrender','frameend'])app.emit(name);
  assert.deepEqual(size,[[720,340]]);assert.equal(first.observer.monitor.frames,1);
  await assert.rejects(loadMobileRenderer(registry,'babylon',factories));
  controller.abort();first.dispose();assert.equal(disposed,1);assert.deepEqual(app.eventNames(),[]);
  const second=await loadMobileRenderer(registry,'playcanvas',factories);
  registry.dispose();second.dispose();assert.equal(disposed,2);
});
test('QA plans are selective and distinguish declarations from calls',()=>{
  const root=fs.mkdtempSync(fileURLToPath(new URL('../work/mobile-plan-',import.meta.url)));
  fs.mkdirSync(path.join(root,'src'));fs.mkdirSync(path.join(root,'dist'));
  fs.writeFileSync(path.join(root,'src/main.mjs'),"import {createPlaySession as run} from 'common'; // bindDualControls()\nrun({audio:{}});");
  const config={runtime:'dist',experience:{tags:['sports']}};
  const before=qualityPlan({root,config});
  assert.ok(before.source.seen.unlock);assert.equal(before.source.seen.dual,undefined);
  assert.ok(before.checks.some(c=>c.id==='objective'));assert.ok(!before.tags.includes('large'));
  const runtime=path.join(root,'dist'),id=runtimeId(runtime);
  const file=path.join(runtime,'film.mp4');
  fs.writeFileSync(file,'');fs.truncateSync(file,8*1048576);
  config.experience.openWorld=true;
  const after=qualityPlan({root,config});assert.notEqual(runtimeId(runtime),id);
  assert.ok(after.tags.includes('large')&&after.tags.includes('film'));
  assert.ok(!after.checks.some(c=>c.id==='objective'));
  fs.unlinkSync(file);fs.unlinkSync(path.join(root,'src/main.mjs'));
  fs.rmdirSync(runtime);fs.rmdirSync(path.join(root,'src'));fs.rmdirSync(root);
});
