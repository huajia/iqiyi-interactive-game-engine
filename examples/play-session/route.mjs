import assert from 'node:assert/strict';
const read=page=>page.evaluate(()=>window.observePlay());
export async function ready(page,{markStartup}){
  await page.waitForFunction(()=>window.observePlay?.().draws>0);
  await markStartup('first-playable');
}
export const scenarios=[{name:'靠近并击打',async run({page,checkpoint}){
  await page.waitForFunction(()=>window.observePlay().cue);
  const first=await read(page);
  assert.equal(first.goal,'move');assert.ok(first.visible>0&&first.visible<first.total);
  await checkpoint('迟疑时指向前方');
  const cdp=await page.context().newCDPSession(page);
  const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const a={x:157,y:320,id:1},b={x:650,y:278,id:2};
  await touch('touchStart',{...a,x:110});
  await touch('touchMove',a);
  await page.waitForFunction(()=>window.observePlay().goal==='strike');
  await touch('touchStart',a,b);
  await touch('touchMove',a,{...b,y:175});
  await touch('touchEnd');
  await page.waitForFunction(()=>window.observePlay().gold===1);
  await checkpoint('双指击中');
  const hit=await read(page);
  assert.equal(first.sound.state,'waiting');
  assert.equal(hit.sound.state,'running');assert.equal(hit.sound.ready,true);
  assert.equal(hit.held,0);assert.equal(hit.cue,false);assert.equal(hit.goal,undefined);
  await page.touchscreen.tap(24,24);
  await page.waitForTimeout(140);
  const paused=await read(page);
  assert.equal(paused.paused,true);
  await page.waitForTimeout(660);
  assert.equal((await read(page)).draws,paused.draws);
  await checkpoint('暂停');
  await page.touchscreen.tap(24,24);
  await page.waitForFunction(n=>window.observePlay().draws>n,paused.draws);
  const end=await read(page);
  assert.equal(end.paused,false);assert.equal(end.gold,1);assert.equal(end.errors,0);
  await page.touchscreen.tap(422,316);
  await page.waitForFunction(()=>window.observePlay().goal==='move');
  assert.equal((await read(page)).gold,0);
  await cdp.detach();
}}];
export async function afterRotation({page}){
  const state=await read(page);
  // Deliberately tap off-centre using physical pixels in the portrait host.
  await page.touchscreen.tap(362,89);
  await page.waitForFunction(()=>window.observePlay().paused);
  await page.touchscreen.tap(367,73);
  await page.waitForFunction(()=>!window.observePlay().paused);
  assert.equal((await read(page)).gold,state.gold);
}
