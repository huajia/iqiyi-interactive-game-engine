import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {launchChromium} from './dependencies.mjs';
import {instrumentStartup} from './startup-probe.mjs';
import {instrumentMediaLifecycle,inspectMediaLifecycle} from './media-lifecycle-probe.mjs';
import {instrumentRender,inspectScreen} from './render-probe.mjs';
import {hostMenuLayout} from '../../src/host-menu-layout.mjs';
import {qualityPlan,runtimeId} from './quality-plan.mjs';
import {journey} from './journey.mjs';
import {inspectLayout} from './layout-probe.mjs';

const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function reportHtml(r){
  return '<!doctype html><html lang="zh"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>自动验收</title><style>body{margin:4vw auto;max-width:1050px;padding:0 3vw;color:#173e3b;background:#f4f7f6;font:15px/1.7 system-ui}section{background:white;border-radius:14px;padding:20px;margin:16px 0}img{max-height:410px;max-width:100%;border-radius:6px}pre{overflow-wrap:anywhere;white-space:pre-wrap}b{color:#aa4a29}a{color:#075955}</style>'+
    '<h1>'+escape(r.state)+'</h1><p>'+escape(r.plan.tags.join(' · '))+'　'+(r.plan.size.bytes/1048576).toFixed(2)+' MiB　'+r.id.slice(0,12)+'　<a href="report.json">完整记录</a></p>'+
    '<section><h2>待处理</h2>'+r.next.map(n=>'<div>'+escape(n)+'</div>').join('')+
    '<pre>'+escape(JSON.stringify(r.findings,null,2))+'</pre></section>'+
    r.shots.map(s=>'<section><strong>'+escape(s.name)+'</strong>　'+s.width+' × '+s.height+'<p><a href="'+s.file+'"><img src="'+s.file+'"></a></p>'+s.frames.map(f=>'<div>绘制时间戳 '+f.render.submissions+' 次　间隔 P95 '+(f.render.p95Ms??'未测')+' ms　大面积复制 '+f.render.largeCopies+' 次　视频元素 '+f.render.videoElements+' 个</div>').join('')+'</section>').join('')+
    '<section><h2>接入线索</h2>'+r.plan.checks.map(c=>'<p>'+escape(c.label)+'　'+(c.status==='review'?'<b>待核对</b>':'发现源码信号')+'　'+escape(c.entry)+'</p>').join('')+'</section><p>'+escape(r.scope)+'</p></html>';
}
export function outside(root,relative,runtime){
  const dest=path.resolve(root,relative);
  if(!dest.startsWith(root+path.sep)||dest===runtime||dest.startsWith(runtime+path.sep))throw Error('QA output must stay in project and outside runtime');
  for(let dir=dest;dir!==root;dir=path.dirname(dir)){
    if(fs.existsSync(dir)&&fs.lstatSync(dir).isSymbolicLink())throw Error('Linked QA path');
  }
  return dest;
}
export function summarize(r){
  return {id:r.id,state:r.state,passed:r.passed,scope:r.scope,route:r.route,shots:r.shots.length,
    errors:r.findings.filter(f=>f.severity==='error').length,review:r.findings.filter(f=>f.severity==='review').length,
    next:r.next,report:r.report};
}
export async function automaticQA({root,config,route,plan=qualityPlan({root,config}),full=false,output,launch={},query=''}){
  root=path.resolve(root);
  const runtime=path.resolve(root,config.runtime);
  if(!fs.existsSync(path.join(runtime,'index.html')))throw Error('Build the runtime before QA');
  const dir=outside(root,output??path.join(config.reports,'automatic'),runtime);
  if(runtime.startsWith(dir+path.sep))throw Error('Invalid QA directory');
  fs.mkdirSync(dir,{recursive:true});
  const file=name=>outside(root,path.join(dir,name),runtime);
  const r={schema:1,date:new Date().toISOString(),id:runtimeId(runtime),plan,passed:false,shots:[],findings:[],next:[],route:'uncovered',
    report:path.relative(root,file('index.html')).replaceAll('\\','/'),
    scope:'桌面触控模拟。绘制计数按包含 Canvas 或 WebGL 调用的动画时间戳统计，不能推断 GPU 耗时、真机帧率或画面质量。'};
  const note=(severity,code,detail)=>r.findings.push({severity,code,detail});
  let browser,server;
  try{
    const {nestedServer}=await import('./browser.mjs');
    server=nestedServer(runtime);
    const base=await server.start();
    const steps=outside(root,config.qa?.journey??'qa/journey.json',runtime);
    const autoRoute=full&&(config.qa?.journey||fs.existsSync(steps));
    const adapter=route?await import(pathToFileURL(route).href):
      autoRoute?journey(JSON.parse(fs.readFileSync(steps,'utf8'))):null;
    browser=await launchChromium(launch);
    const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true,deviceScaleFactor:1,serviceWorkers:'block'});
    const page=await context.newPage();
    page.setDefaultTimeout(10000);
    await page.route('**/*',req=>{
      const url=req.request().url();
      if(url.startsWith(base)||url.startsWith('data:')||url.startsWith('blob:'))return req.continue();
      if(!r.externalBlocked)note('review','OFFLINE_ONLY','自动检查限制在本机构建，外部请求未验证');
      r.externalBlocked=true;return req.abort();
    });
    page.on('pageerror',err=>{if(r.findings.length<100)note('error','PAGE_ERROR',err.message.slice(0,280));});
    page.on('response',res=>{if(res.status()>=400&&r.findings.length<100)note('error','HTTP_'+res.status(),new URL(res.url()).pathname.slice(-140));});
    await page.addInitScript(instrumentStartup,{includeFrames:true});
    await page.addInitScript(instrumentMediaLifecycle,{mode:'observe'});
    await page.addInitScript(instrumentRender);
    const frames=()=>page.frames().filter(f=>f.url().startsWith(base));
    let action=false;
    async function checkpoint(name){
      const {width,height}=page.viewportSize();
      const filename='view-'+(r.shots.length+1)+'.png';
      const row={name,action,file:filename,width,height,frames:[]};
      for(const frame of frames()){
        const menu=config.target==='iqiyi'&&frame===page.mainFrame()?hostMenuLayout(width,height).reserved:null;
        const screen=await frame.evaluate(inspectScreen,{menu});
        const render=await frame.evaluate(()=>window.__qaRender.read());
        const media=await frame.evaluate(()=>window.__qaMediaLifecycle.read());
        const layout=await frame.evaluate(inspectLayout,{maxElements:800});
        if(screen.fault)note('error','FRAME_CALLBACK_FAILED',{name,phase:screen.fault});
        if(screen.pointError!==null&&(!Number.isFinite(screen.pointError)||screen.pointError>.5))note('error','POINT_ROUNDTRIP',name);
        if(screen.width!==width&&frame===page.mainFrame())note('review','VIEWPORT_WIDTH',name);
        if(!screen.painted)note('review','EMPTY_SURFACE',name);
        if(screen.webFaces)note('review','WEB_BUTTON_FACE',{name,count:screen.webFaces,suggestion:'检查默认网页外观，沿用语义命中层并绘制作品自己的图标与按压态'});
        const directions=[...new Set([...screen.directions,...render.directions])];
        if(directions.length)note('review','OPERATION_COPY',{name,directions,suggestion:'操作说明优先改成短暂示意。保留剧情、无障碍内容和必要功能文案'});
        const buttons=screen.buttons.filter(v=>v.flags.length);
        if(buttons.length)note('review','TOUCH_TARGETS',{name,buttons:buttons.slice(0,8)});
        if(render.largeCopies>8||render.repeatedVideoCopies>2)note('review','FRAME_COPY',{name,count:render.largeCopies,repeat:render.repeatedVideoCopies});
        if(render.repeatDecodeCalls)note('review','REPEATED_DECODE_CALLS',{name,count:render.repeatDecodeCalls});
        if(render.activeVideos>1||media.records.filter(m=>m.kind==='video'&&m.plays.length).length>1)note('review','MULTIPLE_PLAYERS',name);
        if(render.samples>=8&&render.p95Ms>50)note('review','SLOW_DRAW_INTERVAL',{name,p95:render.p95Ms});
        if(layout.findings.length)note('review','LAYOUT',{name,codes:[...new Set(layout.findings.map(f=>f.code))]});
        for(const finding of inspectMediaLifecycle(media))note(finding.severity,finding.code,name);
        row.frames.push({screen,render,layout:layout.findings.slice(0,24),media:media.records.map(m=>({kind:m.kind,loads:m.loads.length,plays:m.plays.length,errors:m.errors.length,advanced:m.frames.some(f=>f.time>0)}))});
      }
      if(!row.frames.length)throw Error('Application frame unavailable');
      await page.screenshot({path:file(filename),timeout:12000});
      r.shots.push(row);
      for(const f of frames())await f.evaluate(()=>window.__qaRender.cut());
      return row;
    }
    await page.goto(base+(adapter?.query??query),{waitUntil:'domcontentloaded',timeout:25000});
    if(adapter?.ready&&(adapter.orientation!=='landscape'||await page.locator('[data-display-turn="1"]').count())){
      await adapter.ready(page,{markStartup:name=>page.evaluate(k=>window.__qaMarkStartup(k),name)});
      r.readyVerified=true;
    }
    await page.waitForTimeout(plan.observeMs);
    r.startup=await page.evaluate(flag=>window.__qaFinishStartup(flag),!!r.readyVerified);
    await checkpoint('竖屏首屏');
    const resize=async(width,height,name)=>{
      await page.setViewportSize({width,height});
      await page.waitForTimeout(450);
      await checkpoint(name);
    };
    if(adapter?.orientation!=='portrait')await resize(844,390,'同页横屏');
    if(adapter?.orientation==='landscape'&&adapter.ready&&!r.readyVerified)await adapter.ready(page,{markStartup:()=>{}});
    if(adapter?.scenarios?.length){
      action=true;
      for(const scenario of adapter.scenarios){
        await scenario.run({page,checkpoint,base,viewport:page.viewportSize(),outerViewport:page.viewportSize(),hostContainer:{id:'direct'},reducedMotion:'no-preference',findings:r.findings});
      }
      action=false;r.route='completed';
    }
    if(adapter?.orientation==='portrait')await resize(844,390,'同页横屏');
    if(full)await resize(667,375,'小屏横屏');
    await resize(390,844,'转回竖屏');
    if(adapter?.afterRotation)await adapter.afterRotation({page,checkpoint});
    if(full)await resize(820,1180,'平板竖屏');
  }catch(error){note('error','QA_RUN_FAILED',error.message.slice(0,480));}
  finally{try{await browser?.close();}finally{await server?.close();}}
  if(runtimeId(runtime)!==r.id)note('error','QA_RUNTIME_CHANGED','构建在检查过程中发生变化，请重测');
  const rows=r.shots.flatMap(s=>s.frames);
  if(!r.startup?.milestones?.['first-playable'])r.next.push('用真实可操作信号标记 first-playable，首屏截图不能代替可玩时间');
  if(r.route!=='completed')r.next.push(config.qa?.config?'运行项目 QA 路线，检查操作结果':'补实战路线和结果断言，覆盖操作、暂停与恢复');
  if(plan.tags.includes('film')&&!rows.some(f=>f.media.some(m=>m.kind==='video'&&m.advanced)))r.next.push('补视频播放、切段和手势恢复检查');
  if(!rows.some(f=>f.render.samples>=8))r.next.push('补动态场景绘制采样');
  if(plan.tags.includes('map'))r.next.push('实测跨块移动、传送及镜头边界，核对远近物件与碰撞');
  if(plan.tags.includes('pixi'))r.next.push('复核静止界面和暂停期间 Pixi 实际提交增量');
  r.next.push('AI 逐张检查画面、控件、遮挡与动作反馈，修正后复跑同一路线','真机手感与原生接口仍需独立证据');
  r.passed=!r.findings.some(f=>f.severity==='error');
  if(!r.passed)r.next.unshift('先修复运行错误并重测本次构建');
  r.state=!r.passed?'运行检查失败':r.route==='completed'?'操作路线已执行，待复核':'基础检查完成，实战未覆盖';
  fs.writeFileSync(file('report.json'),JSON.stringify(r,null,2)+'\n');
  fs.writeFileSync(file('index.html'),reportHtml(r));
  return r;
}
