import test from 'node:test';
import assert from 'node:assert/strict';
import { LaneDefense } from '../src/lane-defense.mjs';
const setup=()=>new LaneDefense({path:[[-5,0],[0,0],[5,0]],lives:3});
test('route follows bends and leaks once; defeat stops remaining simulation',()=>{
  const world=new LaneDefense({path:[[0,0],[2,0],[2,2]],lives:1});assert.deepEqual(world.position(3),{x:2,z:1});
  world.startWave({count:2,hp:1,speed:10,interval:.1});world.advance(1);assert.equal(world.lives,0);
  assert.equal(world.drainEvents().filter(e=>e.type==='defeat').length,1);world.advance(1);assert.deepEqual(world.drainEvents(),[]);
});
test('two towers cannot reward the same dead enemy and completed wave cannot emit twice',()=>{
  const world=setup();world.setTowers([{id:'a',x:0,z:0,range:20,damage:10,interval:.1},{id:'b',x:0,z:0,range:20,damage:10,interval:.1}]);
  assert.ok(world.startWave({count:3,hp:1,speed:1,interval:.1,reward:4}));assert.equal(world.startWave({count:1}),false);
  world.advance(1);const events=world.drainEvents();assert.equal(events.filter(e=>e.type==='reward').length,3);
  assert.equal(events.filter(e=>e.type==='wave-complete').length,1);assert.equal(world.kills,3);
  world.advance(1);assert.deepEqual(world.drainEvents(),[]);
});
test('frame partitions produce same fixed-step state and pause prevents all advancement',()=>{
  const a=setup(),b=setup();for(const w of [a,b])w.startWave({count:4,hp:10,speed:1,interval:.2});
  a.advance(1);for(let i=0;i<100;i++)b.advance(.01);
  assert.deepEqual(a.snapshot(),b.snapshot());const before=a.snapshot();a.advance(1,{paused:true});assert.deepEqual(a.snapshot(),before);
});
test('removed tower cannot shoot; reconfiguration preserves cooldown; spawn cap is bounded',()=>{
  const w=new LaneDefense({path:[[0,0],[100,0]],maxEnemies:2});const tower={id:'a',x:0,z:0,range:20,damage:1,interval:1};
  w.setTowers([tower]);w.startWave({count:10,hp:30,speed:1,interval:.01});w.advance(.1);assert.equal(w.enemies.length,2);
  w.drainEvents();w.setTowers([{...tower,damage:2}]);w.advance(.1);assert.equal(w.drainEvents().filter(e=>e.type==='shot').length,0);
  w.setTowers([]);w.advance(1);assert.equal(w.drainEvents().filter(e=>e.type==='shot').length,0);
});

test('configurable targeting uses route, distance or health with stable ties',()=>{
  for(const [targeting,expected] of [['first',2],['nearest',1],['strongest',3],['weakest',2]]){
    const w=setup();w.enemies=[{id:1,hp:5,maxHp:5,speed:0,reward:0,damage:1,distance:4},{id:2,hp:2,maxHp:2,speed:0,reward:0,damage:1,distance:7},{id:3,hp:10,maxHp:10,speed:0,reward:0,damage:1,distance:2}];
    w.setTowers([{id:'a',x:-1,z:0,range:20,damage:1,interval:1,targeting}]);w.advance(.05);
    assert.equal(w.drainEvents().find(e=>e.type==='shot').enemyId,expected);
  }
});
