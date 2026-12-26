import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlaySession} from '../src/play-session.mjs';
import {FixedStep} from '../src/fixed-step.mjs';
import {createDecodePool} from '../src/decode-pool.mjs';
import {createPixiLayer} from '../src/pixi-adapter.mjs';
import {createVideoTrack} from '../src/video-track.mjs';
import {controlLayout,bindDualControls} from '../src/dual-controls.mjs';
import {partitionTerrain,visibleTerrain} from '../src/terrain-tiles.mjs';
import {createGuidedPath} from '../src/guided-path.mjs';
import {createFeedbackTrack} from '../src/feedback-track.mjs';

test('fixed cadence has bounded catch-up and drops old scene debt',()=>{
  const s=new FixedStep({hz:90,maxSteps:6});
  let n=0;
  for(let i=0;i<60;i++)s.advance(1000/60,()=>{n++;});
  assert.equal(n,90);
  assert.equal(s.advance(2000,()=>false).steps,1);
  assert.equal(s.advance(0,()=>{}).steps,0);
  assert.equal(s.advance(2000,()=>{}).steps,6);
  assert.throws(()=>s.advance(-1,()=>{}));
});
test('one host handles visibility, held pressure and zero stable pause draws',()=>{
  let ms=0,submitted=0,busy=false,fn;
  const doc=new EventTarget();
  const session=createPlaySession({document:doc,step:{hz:60},pipeline:{setBackgroundPaused(v){busy=v;}},
    now:()=>ms,request:cb=>{fn=cb;return 1;},cancel(){},timer:cb=>{fn=cb;return 1;},clearTimer(){},
    draw(){submitted++;ms+=20;}});
  session.start();
  for(let i=0;i<3;i++)fn(ms);
  assert.ok(busy);
  const release=session.pressure.hold('transfer');
  session.pause();fn(ms);const paused=submitted;
  for(let i=0;i<5;i++)fn(ms);
  assert.equal(submitted,paused);assert.ok(busy);
  doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));release();assert.ok(busy);
  doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));assert.equal(busy,false);
  session.pause(false);fn(ms);assert.ok(submitted>paused);
  session.dispose();assert.equal(busy,false);
});
test('decoded results share work, survive cancellation, evict idle values and retry failures',async()=>{
  let count=0;const destroyed=[];
  const pool=createDecodePool({maxBytes:4,bytes:()=>4,decode:async k=>{count++;if(k==='fail')throw Error('fail');return {k};},destroy:v=>destroyed.push(v.k)});
  const a=pool.acquire('a'),b=pool.acquire('a');
  a.release();await assert.rejects(a.ready);await b.ready;b.release();
  const c=pool.acquire('a');await c.ready;c.release();assert.equal(count,1);
  const d=pool.acquire('b');await d.ready;d.release();assert.deepEqual(destroyed,['a']);
  await assert.rejects(pool.acquire('fail').ready);await assert.rejects(pool.acquire('fail').ready);
  assert.equal(count,4);pool.dispose();assert.deepEqual(destroyed,['a','b']);
});
test('Pixi renders dirty or animated frames only, including retry after failed submission',()=>{
  let draws=0,resizes=0,fail=true;
  const p=createPixiLayer({renderer:{render(){if(fail)throw Error('draw');draws++;},resize(){resizes++;}},stage:{}});
  assert.throws(()=>p.draw());fail=false;p.draw();p.draw();p.draw(true);
  p.resize(50,30);p.resize(50,30);p.draw();p.draw();
  assert.deepEqual([draws,resizes],[3,1]);p.dispose();assert.equal(p.draw(true),false);
});
test('one media element owns selection including late prefetch and repeated selection',async()=>{
  const v=Object.assign(new EventTarget(),{pause(){},load(){},removeAttribute(){},currentTime:0});
  let wake;const released=[],loaded=[];
  const track=createVideoTrack(v,{prefetch(){},async acquire(file){if(file==='slow')await new Promise(r=>wake=r);
    return {url:file,release:()=>released.push(file)};}},{prepare:async (video,src)=>{assert.equal(video,v);loaded.push(src);return true;}});
  const first=track.select('slow');await track.select('B');wake();assert.equal(await first,false);
  await track.select('B');await track.select('C');track.dispose();
  assert.deepEqual(loaded,['B','C']);assert.deepEqual(released,['slow','B','C']);
});
test('a triangle crossing the focus region remains visible even with a remote centroid',()=>{
  const p=[-1,0,-1,100,0,0,0,0,1, -80,0,0,-79,0,2,-77,0,0];
  const tiles=partitionTerrain(p,{span:12,attributes:{id:{size:1,values:[1,2,3,4,5,6]}}});
  const visible=visibleTerrain(tiles,{x:0,z:0,width:4,height:4});
  assert.equal(visible.length,1);assert.deepEqual([...visible[0].attributes.id],[1,2,3]);
  assert.equal(visibleTerrain(tiles,{x:-79,z:0,width:4,height:4,yaw:Math.PI/2})[0].min[0],-80);
  assert.throws(()=>partitionTerrain([1,2]));
});
test('gesture owner survives crossing, stationary release, cancellation and attempt changes',()=>{
  const win=new EventTarget(),doc=Object.assign(new EventTarget(),{defaultView:win});
  const el=Object.assign(new EventTarget(),{ownerDocument:doc,style:{},setPointerCapture(){}});
  const actions=[];let epoch=1;
  const l=controlLayout({width:844,height:390,turn:1},{right:25,top:14});
  assert.equal(l.hit({x:35,y:44}),null);
  const input=bindDualControls(el,{layout:()=>l,epoch:()=>epoch,onAction:q=>actions.push(q)});
  const send=(type,pointerId,clientX,clientY)=>el.dispatchEvent(Object.assign(new Event('pointer'+type),{pointerId,clientX,clientY,button:0}));
  send('down',1,105,231);send('down',2,630,200);send('move',1,204,231);send('move',2,211,170);send('up',2,211,170);
  assert.equal(actions[0].direction,'left');assert.equal(input.read().x,1);
  send('down',2,630,200);send('cancel',2,530,140);send('up',2,530,140);
  send('down',2,630,200);epoch++;send('up',2,530,140);
  assert.equal(actions.length,1);assert.equal(input.read().x,0);
  send('down',1,126,210);win.dispatchEvent(new Event('blur'));assert.equal(input.read().x,0);input.dispose();
});
test('objectives follow actions, cues never advance, presentation cannot issue rewards',()=>{
  const guide=createGuidedPath([{id:'a',done:s=>s.a},{id:'b',done:s=>s.b}]);
  assert.equal(guide.update({},5).cue,true);
  assert.equal(guide.update({a:true},0).id,'b');
  assert.equal(guide.update({a:true,b:true},0),null);
  const fx=createFeedbackTrack(),e={id:'gold',at:0,kind:'flight',x:2,y:40};
  assert.ok(fx.push(e));assert.equal(fx.push(e),false);
  assert.equal(fx.sample(420,{x:10,y:50})[0].x,6);assert.equal(fx.sample(900).length,0);
});
