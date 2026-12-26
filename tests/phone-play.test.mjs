import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,createImpactNumbers,phoneTargets,controlLayout,phoneHit} from '../src/index.mjs';
import {recommendRuntime} from '../tools/qa/quality-plan.mjs';
import {playText,chooseQA} from '../tools/qa/play-text.mjs';
import {assertStaticRenderer,rendererImportGuard} from '../tools/static-renderer.mjs';
import {convertLayaData} from '../tools/renderer-names.mjs';
import {inspectScreen} from '../tools/qa/render-probe.mjs';
import {launchChromium} from '../tools/qa/dependencies.mjs';

test('AI starts from existing ownership and chooses an optional engine only for a concrete need',()=>{
  assert.equal(recommendRuntime().engine,'canvas');
  assert.equal(recommendRuntime({tags:['3d','film'],owners:['pixi']}).engine,'pixi');
  assert.equal(recommendRuntime({tags:['film']}).engine,'video');
  assert.equal(recommendRuntime({tags:['3d']}).engine,'playcanvas');
  assert.equal(recommendRuntime({tags:['3d','complex-materials']}).engine,'babylon');
  assert.equal(recommendRuntime({tags:['3d','compute'],owners:['mobile-engine','layaair']}).engine,'layaair');
  assert.match(recommendRuntime({tags:['compute']}).compute,/回退/);
});
test('phone actions have thumb-sized hit areas, no invisible attack, disabled controls swallow gestures',()=>{
  for(const [width,height,turn] of [[320,568,0],[375,667,0],[667,375,1],[844,390,0],[844,390,1]]){
    const l=controlLayout({width,height,turn},{bottom:12});
    const b=phoneTargets(l,{move:true,primary:true,secondary:true});
    for(const t of b){
      assert.ok(t.w>=48&&t.h>=48&&l.allowed(t));assert.equal(phoneHit(b,t),t.id);
      assert.equal(phoneHit(b,{x:t.x+20,y:t.y-8}),t.id);
    }
    assert.equal(phoneHit(phoneTargets(l),l.primary),null);
    const key={id:'retry',x:width/2,y:height/2,label:'重试',disabled:true};
    assert.equal(phoneHit(phoneTargets(l,{buttons:[key]}),key),'');
    assert.throws(()=>phoneTargets(l,{buttons:[{...key,label:'不要在界面写满操作方式与长篇解释'}]}));
  }
  const l=controlLayout({width:390,height:844},{bottom:20,right:16});
  const targets=phoneTargets(l,{buttons:[{id:'home',x:390,y:13},{id:'okay',x:100,y:844,label:'好'}]});
  assert.ok(targets[1].y-targets[1].h/2>=l.reserved.height);
  assert.ok(targets[2].y+targets[2].h/2<=824);
  assert.equal(chooseQA('优化伤害数字',true),'both');
});
test('damage is the actual delta with group-local aggregation, capped size, sign and movement',()=>{
  const effects=createImpactNumbers(),screen={width:390,height:720};
  const hit={at:0,id:1,target:'a',group:1,x:210,y:380,before:10,after:3};
  assert.ok(effects.record(hit));assert.ok(!effects.record(hit));
  assert.ok(effects.record({...hit,id:2,before:3,after:0,at:100}));
  const [ten]=effects.sample(155,screen);
  assert.equal(ten.amount,10);assert.equal(ten.count,2);assert.match(ten.text,/−10/);assert.ok(ten.x>210);
  effects.record({...hit,id:3,group:2,before:200000,at:160,direction:-1});
  effects.record({...hit,id:4,target:'b',kind:'heal',after:15,at:160});
  const rows=effects.sample(370,{...screen,avoid:[{x:0,y:350,width:390,height:60}]});
  assert.equal(rows.length,3);assert.ok(rows.every(r=>r.y+r.h/2<=350||r.y-r.h/2>=410));
  assert.equal(rows[0].text,'+5');assert.ok(rows[1].size<=38&&rows[1].x<210);
  assert.throws(()=>effects.record({...hit,id:5,at:400,after:12}));
  assert.equal(effects.sample(1300,screen).length,0);
});
test('multi-hit time boundary, reduced motion, separate recipients and no balance changes',()=>{
  const fx=createImpactNumbers(),opt={width:375,height:660,reduced:true};
  for(const [i,at] of [0,319,639].entries())fx.record({id:i,at,target:'a',group:0,x:160,y:180,before:1,after:0});
  const a=fx.sample(640,opt),b=fx.sample(670,opt);
  assert.equal(a.length,2);assert.equal(a[1].amount,2);
  assert.deepEqual(a.map(r=>[r.x,r.y,r.size]),b.map(r=>[r.x,r.y,r.size]));
});
test('text QA ties a hit, a changed action, and an earned persistent item to real state',async()=>{
  const create=(seed,saved)=>{
    const data={power:1,hp:3,wins:saved?.wins??0};
    const round=createGame({external:true,initial:'run',states:{run:{on:{
      hit(){data.hp=Math.max(0,data.hp-data.power);if(!data.hp)data.wins=1;},
      train(){data.power++;}
    }}}});
    return {round,read:()=>data,save:()=>({wins:data.wins})};
  };
  const loops=['instant','round','return'];
  const steps=[{send:'hit',loop:'instant',expect:{hp:2}},{send:'train'},
    {send:'hit',loop:'round',expect:{hp:0,wins:1}},
    {reopen:true,loop:'return',expect:{power:1,hp:3,wins:1}}];
  const run=steps=>playText({create,loops,cases:[{name:'成长回访',steps}]});
  const result=await run(steps);
  assert.ok(result.passed);assert.equal(result.loops.evidence.length,3);
  assert.deepEqual((await run(steps.slice(0,3))).loops.missing,['return']);
  assert.ok(!(await run([...steps.slice(0,3),{loop:'return',expect:{wins:1}}])).passed);
});
test('reject scripting, unsupported worker and raw library import, migrate Laya keys without changing text',()=>{
  for(const code of ["eval('0')","new Function('return 1')","new Worker('a.js')","import('./x')","document.createElement('script')"])
    assert.throws(()=>assertStaticRenderer(code));
  assert.doesNotThrow(()=>assertStaticRenderer('const obj={eval(){return 1}};obj.eval()'));
  let guard;rendererImportGuard().setup({onResolve(_,fn){guard=fn;}});
  for(const path of ['phaser','@babylonjs/core/index','playcanvas','layaair','../work/renderer-reference/file.js'])
    assert.throws(()=>guard({path}));
  for(const path of ['pixi.js','mobile-engine'])assert.equal(guard({path}),undefined);
  const data=convertLayaData({'_$id':1,'_$child':[{'_$ref':'entry'}],text:'_$ref'});
  assert.equal(data._sceneMeta_id,1);assert.equal(data._sceneMeta_child[0]._sceneMeta_ref,'entry');assert.equal(data.text,'_$ref');
  assert.throws(()=>convertLayaData({'_$id':1,_sceneMeta_id:2}));
});
test('QA sees button styling, instruction text and small touch sizes without treating captions as controls',async()=>{
  const browser=await launchChromium();
  try{
    const page=await browser.newPage({viewport:{width:360,height:720}});
    await page.setContent('<button>+</button><p>点击左边的按钮进行下一步</p><p>她离开了这个小镇。</p>');
    const r=await page.evaluate(inspectScreen,{});
    assert.equal(r.webFaces,1);assert.equal(r.directions.length,1);assert.ok(r.buttons[0].flags.includes('small'));
    await page.setContent('<main data-pixi="ready"><button style="opacity:0;width:120px;height:56px">看一看</button></main>');
    const semantic=await page.evaluate(inspectScreen,{});
    assert.equal(semantic.webFaces,0);assert.equal(semantic.buttons.length,1);assert.deepEqual(semantic.buttons[0].flags,[]);
  }finally{await browser.close();}
});
