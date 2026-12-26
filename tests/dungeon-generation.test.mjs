import test from 'node:test';
import assert from 'node:assert/strict';
import {generateDungeon,validateDungeon,findDungeonPath,dungeonFingerprint} from '../src/dungeon-layout.mjs';
import {DungeonRun} from '../src/dungeon-run.mjs';
import {createMasonryMaterial} from '../src/procedural-masonry.mjs';
const walk=(run,path)=>{assert.ok(path);for(let i=1;i<path.length;i++){const result=run.move(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]);assert.ok(result.moved);}};

test('1200 seeds and size combinations have a reachable key, mandatory door and connected exit',()=>{
  for(let seed=0;seed<300;seed++)for(const [width,height]of [[41,29],[51,37],[77,61],[99,99]]){
    const layout=generateDungeon({seed,width,height});assert.deepEqual(validateDungeon(layout),{passed:true,issues:[]});
    assert.ok(findDungeonPath(layout,layout.start,layout.key));assert.equal(findDungeonPath(layout,layout.start,layout.exit),null);
    assert.ok(findDungeonPath(layout,layout.start,layout.exit,{doorOpen:true}));
  }
});
test('same seed reconstructs all data despite other generations; loops and seeds change layouts',()=>{
  const first=generateDungeon({seed:'灯下回廊'});generateDungeon({seed:999});assert.deepEqual(generateDungeon({seed:'灯下回廊'}),first);
  assert.notEqual(dungeonFingerprint(generateDungeon({seed:7,loops:0})),dungeonFingerprint(generateDungeon({seed:7,loops:1})));
  const variants=new Set(Array.from({length:100},(_,seed)=>dungeonFingerprint(generateDungeon({seed}))));assert.ok(variants.size>95);
  for(const options of [{width:1000},{height:20},{roomColumns:5,width:41},{seed:NaN},{loops:-1},{roomRows:6}])assert.throws(()=>generateDungeon(options));
});
test('validator rejects bypass routes, islands and invalid objectives using the actual tile grid',()=>{
  const original=generateDungeon({seed:7}),copy=()=>({...original,tiles:original.tiles.slice()});
  const bypass=copy(),[dx,dz]=bypass.door;
  for(let x=dx-4;x<=dx+4;x++)bypass.tiles[(dz+1)*bypass.width+x]=1;
  bypass.tiles[dz*bypass.width+dx-4]=1;
  assert.ok(validateDungeon(bypass).issues.includes('Exit bypasses its door'));
  const island=copy();island.tiles[island.width+1]=1;assert.ok(validateDungeon(island).issues.includes('Disconnected floor'));
  const missingDoor=copy();missingDoor.tiles[dz*missingDoor.width+dx]=1;assert.equal(validateDungeon(missingDoor).passed,false);
  assert.equal(validateDungeon({...original,key:[0,0]}).passed,false);
  assert.equal(findDungeonPath(original,[-1,0],original.key),null);
});
test('real orthogonal movement collects key and opens door before reaching exit; caller mutations are isolated',()=>{
  const layout=generateDungeon({seed:7}),run=new DungeonRun(layout);
  assert.equal(run.routeTo(...layout.exit),null);
  walk(run,findDungeonPath(layout,layout.start,[layout.door[0]-1,layout.door[1]]));
  assert.equal(run.move(1,0).reason,'locked');assert.equal(run.snapshot().doorOpen,false);
  walk(run,run.routeTo(...layout.key));assert.equal(run.snapshot().hasKey,true);
  const path=run.routeTo(...layout.exit);layout.tiles.fill(0);layout.exit[0]=0;
  walk(run,path);assert.equal(run.snapshot().doorOpen,true);assert.equal(run.snapshot().escaped,true);
  assert.equal(run.move(1,0).reason,'escaped');assert.throws(()=>run.move(1,1));
});
test('progress restores collected chests once, rejects another layout and invalid saves transactionally',()=>{
  const layout=generateDungeon({seed:8}),run=new DungeonRun(layout),chest=layout.chests[0];
  walk(run,run.routeTo(...chest.position));assert.equal(run.snapshot().opened.filter(id=>id===chest.id).length,1);
  walk(run,run.routeTo(...layout.start));walk(run,run.routeTo(...chest.position));assert.equal(run.snapshot().opened.filter(id=>id===chest.id).length,1);
  const saved=run.serialize(),restored=new DungeonRun(generateDungeon({seed:8}));restored.restore(saved);assert.deepEqual(restored.serialize(),saved);
  for(const bad of [{...saved,identity:'wrong'},{...saved,doorOpen:true},{...saved,position:layout.exit},{...saved,opened:['unknown']}]){assert.throws(()=>restored.restore(bad));assert.deepEqual(restored.serialize(),saved);}
  assert.throws(()=>new DungeonRun(generateDungeon({seed:9})).restore(saved));
  restored.reset();assert.equal(restored.snapshot().opened.length,0);assert.deepEqual(restored.snapshot().position,layout.start);
  restored.dispose();restored.dispose();assert.throws(()=>restored.move(1,0));assert.equal(restored.snapshot().closed,true);
});
test('masonry produces reproducible bounded colour, normal and roughness data with relief',()=>{
  const a=createMasonryMaterial({seed:'stone'}),b=createMasonryMaterial({seed:'stone'}),c=createMasonryMaterial({seed:'other'});
  assert.deepEqual(a,b);assert.notDeepEqual(a.color,c.color);assert.notDeepEqual(a.normal,c.normal);assert.equal(a.bytes,64*64*9);
  assert.ok(new Set(a.normal).size>20);assert.ok(new Set(a.roughness).size>5);
  for(let i=0;i<a.normal.length;i+=4){const v=[a.normal[i],a.normal[i+1],a.normal[i+2]].map(v=>v/255*2-1);assert.ok(Math.abs(Math.hypot(...v)-1)<.015);assert.equal(a.color[i+3],255);assert.equal(a.normal[i+3],255);}
  a.color[0]=0;assert.notEqual(b.color[0],0);
  for(const options of [{size:8192},{size:63},{rows:3},{columns:0},{base:[-1,2,3]},{normalStrength:Infinity}])assert.throws(()=>createMasonryMaterial(options));
});
