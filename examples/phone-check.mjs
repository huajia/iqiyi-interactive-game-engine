// Run a local createGame canvas through the same touch targets a player sees.
// Usage: node examples/phone-check.mjs quick/index.html primary=lit primary=wait
import {existsSync,mkdirSync,mkdtempSync} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {playwright} from '../tools/qa/dependencies.mjs';

const [file,...actions]=process.argv.slice(2);
if(!file||!existsSync(file)||!/[.]html?$/i.test(file))
  throw Error('Expected a local page, e.g. quick/index.html primary=lit primary=wait');
const steps=actions.map(action=>{
  const [id,state,...rest]=action.split('=');
  if(!id||!state||rest.length)throw Error('Use target=expectedScene for each tap');
  return {id,state};
});
mkdirSync('work',{recursive:true});
const folder=mkdtempSync(path.join('work','phone-'));
const {chromium}=playwright();
const browser=await chromium.launch(existsSync(chromium.executablePath())?{}:{channel:'chrome'});
async function play(width,height){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,offline:true});
  const errors=[], scenes=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('Unexpected network request');});
  const canvas=page.locator('canvas').first();
  page.setDefaultTimeout(3000);
  async function capture(){
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    const scene=await canvas.getAttribute('data-scene');
    await page.screenshot({path:path.join(folder,width+'-'+scenes.length+'.png')});
    if(errors.length)throw Error(errors[0]);
    if(!scene)throw Error('Expected createGame with a scene on the first canvas');
    scenes.push(scene);
  }
  try{
    await page.goto(pathToFileURL(path.resolve(file)).href);
    await capture();
    for(const {id,state} of steps){
      const targets=await canvas.evaluate(c=>c.phoneControls?.()?.targets??[]);
      const t=targets.find(t=>t.id===id);
      if(!t)throw Error('Missing '+id+' in '+scenes.at(-1)+'; available: '+targets.map(t=>t.id).join(','));
      const rect=await canvas.boundingBox();
      if(!rect)throw Error('Hidden canvas');
      const x=rect.x+t.x, y=rect.y+t.y;
      if(!(x>=0&&x<width&&y>=0&&y<height))throw Error('Outside viewport: '+id);
      await page.touchscreen.tap(x,y);
      try{await page.waitForFunction(expected=>document.querySelector('canvas')?.dataset.scene===expected,state);}
      catch{await capture();throw Error(id+' expected '+state+', got '+scenes.at(-1));}
      await capture();
    }
    return {width,height,scenes,targets:await canvas.evaluate(c=>c.phoneControls?.()?.targets.map(t=>t.id)??[])};
  }catch(error){throw Error(width+'x'+height+' step '+scenes.length+' ('+folder+'): '+error.message);}
  finally{await page.close();}
}
try{
  const runs=[];
  for(const [w,h] of [[390,844],[844,390]])runs.push(await play(w,h));
  console.log(JSON.stringify({check:'touch-preview',release:false,folder,runs}));
}finally{await browser.close();}
