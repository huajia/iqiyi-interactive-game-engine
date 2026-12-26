import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';

const require = createRequire(import.meta.url);
const mib = 1048576;
function walk(dir, visit, top=true) {
  if (!fs.existsSync(dir) || fs.lstatSync(dir).isSymbolicLink()) return;
  for (const entry of fs.readdirSync(dir, {withFileTypes:true})) {
    if (entry.isSymbolicLink() || entry.name==='node_modules' ||
        (top && entry.isDirectory() && entry.name.toLowerCase()==='v')) continue;
    const file=path.join(dir,entry.name);
    if(entry.isDirectory()) walk(file, visit, false);
    else if(entry.isFile()) visit(file,fs.statSync(file));
  }
}
export function runtimeId(runtime) {
  const hash=crypto.createHash('sha256');
  const names=[];
  walk(runtime,file=>names.push(path.relative(runtime,file).split(path.sep).join('/')));
  for(const name of names.sort()) {
    hash.update(JSON.stringify(name)).update(crypto.createHash('sha256').update(fs.readFileSync(path.join(runtime,name))).digest());
  }
  return hash.digest('hex');
}
const rules={
  unlock:['bindAudioUnlock','SampleAudio'], audio:['AudioContext','webkitAudioContext','SampleAudio'], renderer:['mobileRendererPlugin','loadMobileRenderer','observePhaser'],
  host:['FrameHost'], monitor:['FrameMonitor'], quality:['AdaptiveQuality'],
  pressure:['FramePressure'], pauseQueue:['setBackgroundPaused'], adaptive:['AdaptiveDownloads'],
  mediaCache:['createMediaCache'], sharedDecode:['ResourcePool','createStagedImages','createDecodePool','SampleAudio'],
  singleVideo:['createVideoTrack'], dirtyPixi:['createPixiLayer'], dual:['bindDualControls'],
  tiles:['partitionTerrain','ChunkStream'], viewport:['createLandscapeViewport','startProjectDisplay'],
  capsule:['hostMenuLayout','controlLayout'], session:['createPlaySession','createGame'],
  map:['mapPanel','partitionTerrain'], scene:['WebGLRenderer','autoDetectRenderer','PerspectiveCamera'],
  copies:['drawImage','getImageData','toDataURL','readPixels'], decode:['decode','decodeAudioData','createImageBitmap'],
  guided:['createGuidedPath'], simulation:['FixedStep','ActionBuffer','SweepWorld'], feedback:['createFeedbackTrack','createImpactNumbers'], phone:['drawPhoneUI','phoneTargets','drawGesture'],
};
function inspectSources(root) {
  const seen={}, skipped=[], kinds=new Set(),owners=new Set();
  let files=0, bytes=0, parser;
  function mark(name,file,node) {
    const row=seen[name]??=[];
    if(row.length<4)row.push(file+':'+node.loc.start.line);
  }
  walk(path.join(root,'src'),(abs,stat)=>{
    if(!/\.[cm]?[jt]sx?$/i.test(abs))return;
    const file=path.relative(root,abs).replaceAll('\\','/');
    if(stat.size>768*1024 || files>=450 || bytes+stat.size>10*mib) {skipped.push(file);return;}
    files++; bytes+=stat.size;
    let tree;
    try {
      parser??=require('acorn');
      tree=parser.parse(fs.readFileSync(abs,'utf8'),{ecmaVersion:'latest',sourceType:'module',locations:true});
    } catch {skipped.push(file);return;}
    const aliases=new Map();
    for(const node of tree.body) if(node.type==='ImportDeclaration') {
      const src=node.source.value;
      const known=/^(?:@)?(babylonjs|playcanvas|layaair|phaser|three|pixi\.js|mobile-engine)(?:\/|$)/i.exec(src);
      if(known)owners.add(known[1].toLowerCase().replace('babylonjs','babylon').replace('pixi.js','pixi'));
      if(/babylonjs|playcanvas|layaair/i.test(node.source.value))kinds.add('3d');
      if(/phaser/i.test(node.source.value))kinds.add('phaser');
      if(/pixi/i.test(node.source.value))kinds.add('pixi');
      if(/(?:^|\/)three(?:[./]|$)/i.test(node.source.value))kinds.add('3d');
      for(const item of node.specifiers)if(item.imported)aliases.set(item.local.name,item.imported.name);
    }
    const queue=[tree];
    while(queue.length) {
      const node=queue.pop();
      if(node.type==='NewExpression'||node.type==='CallExpression') {
        const call=node.callee, id=call.name??call.property?.name;
        const name=aliases.get(id)??id;
        for(const [tag,names] of Object.entries(rules)) if(names.includes(name))mark(tag,file,node);
        if(name==='createGame'){
          const has=k=>node.arguments[0]?.properties?.some(p=>p.key?.name===k);
          if(node.arguments[0]?.properties?.some(p=>p.key?.name==='controls'&&p.value?.value===true))mark('dual',file,node);
          if(has('states'))mark('guided',file,node);
        }
        if(['createGame','createPlaySession'].includes(name)&&node.arguments[0]?.properties?.some(p=>p.key?.name==='audio'))mark('unlock',file,node);
        if(['mobileRendererPlugin','loadMobileRenderer'].includes(name)){
          const engine=node.arguments[name==='mobileRendererPlugin'?0:1]?.value;
          if(['babylon','playcanvas','layaair','phaser'].includes(engine))owners.add(engine);
          if(['babylon','playcanvas','layaair'].includes(engine))kinds.add('3d');
          if(engine==='phaser')kinds.add('phaser');
        }
        if(name==='createElement'&&node.arguments[0]?.value==='video')mark('video',file,node);
        if(name==='createMediaCache'){
          const opts=node.arguments[1], props=opts?.properties??[];
          const prop=k=>props.find(p=>(p.key?.name??p.key?.value)===k);
          if(!opts||opts.type==='ObjectExpression'&&!props.some(p=>p.type==='SpreadElement')&&
            (prop('adaptiveDownloads') ? [true,'ObjectExpression'].includes(prop('adaptiveDownloads').value.value??prop('adaptiveDownloads').value.type)
              : !['onTransfer','concurrency','backgroundConcurrency'].some(prop)))mark('automaticDownloads',file,node);
        }
      }
      for(const child of Object.values(node)) {
        if(Array.isArray(child)){for(const item of child)if(item?.type)queue.push(item);}
        else if(child?.type)queue.push(child);
      }
    }
  });
  return {seen,files,skipped:skipped.slice(0,12),skippedCount:skipped.length,kinds:[...kinds],owners:[...owners]};
}

// Give the agent one starting point. This is advice, never an installer or an automatic migration.
export function recommendRuntime({tags=[],owners=[],textPlay=false,route=false}={}){
  const has=t=>tags.includes(t);
  const keep=[...new Set(owners)].filter(t=>t!=='mobile-engine');
  let engine='canvas',reason='小型交互先用共享帧循环和手机控件',entry='createGame';
  if(keep.length||owners.includes('mobile-engine')){
    engine=keep.join(' + ')||'mobile-engine';reason='已有依赖，先核对实际帧循环并复用现有场景';
    entry='沿用已有渲染入口';
  }else if(has('film')){
    engine='video';entry='createVideoTrack + drawPhoneUI';reason='视频顺播和轻量控件优先，避免反复复制整帧';
  }else if(has('3d')){
    engine=has('complex-materials')||has('physics-3d')?'babylon':'playcanvas';
    reason='用代表性场景测清晰度、帧时和包体后定案，先检查所需模块是否在静态构建内';
  }else if(has('phaser')||has('scene-2d')){
    engine='phaser';reason='场景管理、精灵和声音由成熟的二维引擎负责';
  }else if(has('pixi')||has('sprites')){
    engine='pixi';reason='大量图层或精灵时先测批次和静止重绘';
  }
  if(['phaser','playcanvas','layaair','babylon'].includes(engine))
    entry='mobile-engine / profile.renderer='+engine+' / work/renderer-aliases/'+engine+'.json';
  else if(engine==='pixi')entry='pixiWorkbenchPlugin + createPixiLayer';
  const first=!route?'补一条手机操作和结果断言，再跑 visual':textPlay?'规则先跑 text，触控与画面跑 visual':'用已有路线跑 visual';
  const advice={engine,reason,entry,first};
  if(has('compute')||has('webgpu')){
    advice.compute='先定位并行计算瓶颈。仅在目标容器支持、成熟后端实测更快且有等价回退时选用。当前静态示例没有启用 WebGPU Compute。';
  }
  return advice;
}

// Source call sites guide selection. They never count as runtime measurements.
export function qualityPlan({root,config,runtime=path.resolve(root,config.runtime)}) {
  const source=inspectSources(root), s=source.seen;
  const size={files:0,bytes:0,video:0,audio:0,images:0,largest:0};
  walk(runtime,(file,stat)=>{
    size.files++; size.bytes+=stat.size; size.largest=Math.max(size.largest,stat.size);
    if(/\.(mp4|webm|video\.json)$/i.test(file))size.video++;
    if(/\.(mp3|m4a|wav|ogg|audio\.json)$/i.test(file))size.audio++;
    if(/\.(webp|png|jpg|jpeg|gif|svg)$/i.test(file))size.images++;
  });
  const profile=config.experience??{};
  const tags=new Set([...(Array.isArray(profile.tags)?profile.tags:[]),...source.kinds].filter(v=>typeof v==='string'&&v.length<=32));
  const heavy=size.bytes>=16*mib||size.files>=100||size.largest>=8*mib;
  if(heavy)tags.add('large');
  if(size.video||s.video||s.singleVideo)tags.add('film');
  if(s.map||s.tiles)tags.add('map');
  if(s.simulation||s.dual||s.feedback)tags.add('action');
  const display=config.display?.orientation??(s.viewport?'custom':'unspecified');
  const film=tags.has('film'), scene=tags.has('map')||tags.has('action')||tags.has('sports')||tags.has('3d');
  const checks=[];
  const add=(id,label,reason,match,entry)=>{
    checks.push({id,label,reason,entry,status:match?'source-signal':'review'});
  };
  const openWorld=profile.openWorld===true||tags.has('open-world');
  if(!openWorld)add('objective','当前目标和停滞暗示','非开放世界优先验证一条可跟随的主线',s.guided,'createGuidedPath / 作品状态机');
  if(s.audio||size.audio||film||tags.has('phaser'))add('audio','首次手势音频解锁','拒绝、恢复和静音',s.unlock,'bindAudioUnlock / 引擎原生声音管理器');
  add('frame','帧监测','所有作品',s.monitor||s.session||s.renderer,'createPlaySession / FrameMonitor');
  add('orientation','横竖屏与触控坐标','所有作品',config.display||s.viewport,'display / createLandscapeViewport');
  if(film||heavy||s.mediaCache){
    add('download','自适应下载','媒体或较多资源',s.adaptive||s.automaticDownloads,'createMediaCache');
    add('pressure','帧负载与后台让路','媒体或较多资源',s.session||s.pressure&&s.pauseQueue,'createPlaySession / FramePressure');
  }
  if(s.decode||film||size.images>10||size.audio>1)add('decode','解码复用','同源资源复用',s.sharedDecode,'createDecodePool');
  if(film){
    add('player','顺序视频复用播放器','预取文件与播放分离，合成多路另审',s.singleVideo,'createVideoTrack');
    if(s.copies)add('copy','整帧复制','检查视频和画布之间的大面积拷贝',false,'原生呈现层 / 按需定格');
  }
  if(tags.has('pixi'))add('pixi','Pixi 按需重绘','静止界面与暂停',s.dirtyPixi,'createPixiLayer');
  if(scene||tags.has('pixi'))add('detail','自适应画质','实时绘制',s.quality||s.session||s.renderer,'AdaptiveQuality');
  if(tags.has('map'))add('terrain','地图分块与裁剪','跨块物体、远处分层',s.tiles,'partitionTerrain / ChunkStream');
  if(scene||display==='landscape'||display==='custom'){
    add('input','双指与按钮取消','移动与出招同时进行',s.dual,'bindDualControls');
    add('menu','宿主菜单与安全区','横屏和旋转兜底',s.capsule||config.display?.orientation==='landscape','controlLayout / hostMenuLayout');
  }
  if(tags.has('action'))add('feedback','击中与收益反馈','命中位置、飞行与结算分离',s.feedback,'createFeedbackTrack');
  add('phone','手机操作与示意','检查真实命中框、按压反馈与操作长文',s.phone||s.session,'createGame / drawPhoneUI');
  const growing=['progression','combat','growth','management','action','rpg'].some(t=>tags.has(t));
  if(growing)add('loops','一次操作、本局投入与跨局保留','按作品声明适用范围，回访需新实例',false, 'qa/play.mjs · loops');
  const playChecks=[
    openWorld?'检查出生点附近能否发现兴趣点并自由换目标':'无说明首玩。第一下、世界回应和下一目标能否连成一条线？停住后给暗示，成功后收回。',
    '用小屏看主体、手指遮挡与可触面积。热区至少 48 CSS 像素。先用对象变化、点按、长按、拖动或滑动示意，输入后收回。去掉网页卡片和长说明后，操作是否仍然成立？',
    '失败后当场重试，暂停恢复，回访存档，核对状态、表现和重复结算。'
  ];
  if(growing)playChecks.push('核对命中归属、实际扣减和连击合计。追踪本局投入后下一轮动作的变化。失败、首胜、重复成功后重新进入，区分本局消耗与持久进度。');
  if(s.audio||film||size.audio||tags.has('phaser'))playChecks.push('原始自动播放策略下检查第一次手势、拒绝后重试、静音与切后台恢复。');
  if(tags.has('3d'))playChecks.push('走动和高负载战斗分别采样，检查像素预算、材质批次、纹理占用、远景裁剪，以及降档后目标和触控是否清晰。');
  if(heavy)playChecks.push('冷启动弱网、后台队列让路、断网恢复与首局资源，分开记录下载、解码和可操作时间。');
  if(film)playChecks.push('连续切段、抢切、回放、首帧与声音同步、后台恢复，核对同一播放器及拷贝量。');
  if(tags.has('sports')||tags.has('action'))playChecks.push('双指交叉、滑动后取消、命中与落空，对手反应、预警和再出招时机。');
  if(tags.has('map'))playChecks.push('连续跨区、瞬移、镜头旋转及边缘碰撞，核对近远景和帧负载。');
  if(tags.has('pixi'))playChecks.push('静帧、遮挡和暂停前后对比实际提交数，核对脏标记。');
  const textPlay=!!config.qa?.simulation||fs.existsSync(path.join(root,'qa/play.mjs'));
  const route=config.qa?.config??config.qa?.journey??(fs.existsSync(path.join(root,'qa/journey.json'))?'qa/journey.json':null);
  const advice=recommendRuntime({tags:[...tags],owners:source.owners,textPlay,route});
  return {schema:1,advice,display,openWorld,playChecks,tags:[...tags],size,source,checks,textPlay,route,probes:['startup','rotation','controls','frame-submissions','media-lifecycle','decode-copy'],
    observeMs:film||heavy?1600:scene?1050:650,
    scope:'仅依据源码调用与当前运行目录选项，缺少信号需复核，不能据此判断是否已启用。'};
}
