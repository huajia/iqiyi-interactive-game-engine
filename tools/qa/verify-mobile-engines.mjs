import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {playwright} from './dependencies.mjs';
import {nestedServer} from './browser.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const require=createRequire(import.meta.url);
const work=path.join(root,'work/mobile-engines');
import {compactRuntime} from '../modern-build.mjs';
import {auditRelease} from '../release-audit.mjs';
import {rendererKinds,assertStaticRenderer} from '../static-renderer.mjs';
if(process.argv[2]&&!rendererKinds.includes(process.argv[2]))throw Error('Unknown engine');
const names={phaser:'Phaser',babylon:'BABYLON',playcanvas:'pc',layaair:'Laya'};
fs.mkdirSync(work,{recursive:true});
const browser=await playwright().chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']});

const result={scope:'Desktop Chrome, software rendering, lifecycle and resize only',engines:{}};
try{
for(const kind of rendererKinds){
  if(process.argv[2]&&process.argv[2]!==kind)continue;
  const output=path.join(work,'build-'+kind);
  try{
    const stub=path.join(work,kind+'-entry.mjs');
    fs.writeFileSync(stub,"import M from 'mobile-engine';window."+names[kind]+"=M;import {run} from '../../tools/qa/mobile-renderer-fixture.mjs';run('"+kind+"');");
    const bundle=await compactRuntime({root,entryPoint:stub,esbuild:require('esbuild'),terser:require('terser'),
      targets:['chrome110','safari15.4'],profile:{mode:'project',id:'static-'+kind,iterativePreview:true,renderer:kind}});
    const vendor=bundle.code;
    fs.mkdirSync(output,{recursive:true});
    fs.writeFileSync(path.join(output,'app.js'),vendor);
    fs.writeFileSync(path.join(output,'index.html'),'<!doctype html><meta http-equiv="Content-Security-Policy" content="script-src &#39;self&#39;; worker-src &#39;none&#39;; object-src &#39;none&#39;"><link rel="icon" href="data:,"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}canvas{width:640px;height:360px;display:block}</style><body><canvas id="surface"></canvas><script src="app.js"></script></body>');
    const audit=auditRelease(output);
    if(!audit.passed)throw Error(JSON.stringify(audit.issues.slice(0,3)));
    assertStaticRenderer(vendor);
  }catch(e){console.error(kind,e.message.slice(0,560));process.exitCode=1;continue;}
  const server=nestedServer(output),url=await server.start();
  const page=await browser.newPage({viewport:{width:640,height:360},deviceScaleFactor:1,hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('response',res=>{if(res.status()>=400)errors.push(new URL(res.url()).pathname);});
  try{
    page.on('console',msg=>{if(msg.type()==='error'&&errors.length<3)console.warn(msg.text().slice(0,250));});
    await page.addInitScript(()=>{window.violations=[];addEventListener('securitypolicyviolation',e=>window.violations.push(e.blockedURI));});
    await page.goto(url);
    await page.waitForFunction(()=>window.report?.().counter>4&&window.report().frames>=4,null,{timeout:18000});
    const before=await page.evaluate(()=>window.report());
    await page.touchscreen.tap(200,100);
    await page.evaluate(()=>window.lower());
    await page.waitForFunction(([n,isAudio])=>window.report().frames>n+4&&(!isAudio||window.report().sound==='running'),[before.frames,kind==='phaser'],{timeout:10000});
    const after=await page.evaluate(()=>window.report());
    if(kind==='phaser'){assert.equal(after.sound,'running');assert.equal(await page.evaluate(()=>window.receivedTap),true);}
    await page.screenshot({path:path.join(work,kind+'.png')});
    await page.evaluate(()=>window.finish());
    const closed=await page.evaluate(()=>window.report().closed);
    console.log(kind,{before,after,closed,errors});
    assert.equal(closed,true);assert.deepEqual(errors,[]);
    if(kind!=='phaser'){
      assert.equal(before.width,640);assert.ok(after.width<before.width);assert.equal(after.screen,640);
    }
    assert.deepEqual(await page.evaluate(()=>window.violations),[]);
    result.engines[kind]={before,after,closed,static:true,releaseAudit:true};
  }catch(e){console.error(kind,e.message,errors,await page.evaluate(()=>window.report?.()).catch(()=>null));process.exitCode=1;}
  finally{await page.close();await server.close();}
}
}finally{await browser.close();}
fs.writeFileSync(path.join(work,'report.json'),JSON.stringify(result,null,2));
