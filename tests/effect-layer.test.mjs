import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EffectLayer } from '../src/effect-layer.mjs';
import { openEffekseerLayer } from '../src/effekseer-layer.mjs';

test('bounded native and atlas lanes, overlay, cooldown, frames, expiry and cleanup', () => {
  let stopped=0,advanced=0,drawn=0,frame;
  const native={play:()=>({exists:true,stop(){stopped++;}}),advance(t){advanced+=t;},draw(){drawn++;},flush(){}};
  const layer=new EffectLayer({atlas:{frame:id=>id},native,maxNative:1,maxAtlas:1,
    effects:{ring:{effect:'ring',frames:['first','last'],life:.5},slash:{frames:['s'],life:.25,cooldown:.4}}});
  assert.ok(layer.emit('ring'));assert.ok(layer.emit('ring'));assert.equal(layer.emit('ring'),false);
  layer.advance(.3);layer.draw({paint:f=>frame=f});assert.equal(frame,'last');assert.equal(drawn,1);
  layer.advance(4);assert.equal(stopped,1);assert.equal(layer.snapshot().active,0);assert.equal(advanced,.2);
  assert.ok(layer.emit('ring',{overlay:true}));assert.deepEqual(layer.snapshot(),{native:1,atlas:1,active:1,peak:2});
  layer.reset();assert.ok(layer.emit('slash'));layer.advance(.25);assert.equal(layer.emit('slash'),false);
  layer.advance(.16);assert.ok(layer.emit('slash'));layer.dispose();layer.dispose();assert.equal(layer.emit('ring'),false);
});
test('shared WASM boot, sync success callback, failed load releases siblings and retry succeeds',async()=>{
  let initialized=0,released=0,freed=0;
  const runtime={initRuntime(_,done){initialized++;queueMicrotask(done);},releaseContext(){released++;},
    createContext(){return {nativeptr:1,init(){},setRestorationOfStatesFlag(){},stopAll(){},
      loadEffect(source,scale,done,fail){source==='bad'?queueMicrotask(()=>fail('missing',source)):done();return {source};},
      releaseEffect(){freed++;}};}};
  const config={runtime,wasm:'w',gl:{},effects:{ring:'ok',beam:'bad'}};
  const [one,two]=await Promise.allSettled([openEffekseerLayer(config),openEffekseerLayer({...config,effects:{}})]);
  assert.equal(one.status,'rejected');assert.equal(two.status,'fulfilled');two.value.dispose();
  assert.equal(initialized,1);assert.equal(released,2);assert.equal(freed,2);
  const layer=await openEffekseerLayer({...config,effects:{ring:'ok'}});layer.dispose();assert.equal(freed,3);
});
