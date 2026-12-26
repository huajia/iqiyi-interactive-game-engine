// One task selects a complete sequence. Public entries contain no project history.
const qa='node tools/qa/cli.mjs ';
const test='node tools/engine.mjs qa --project PATH --focus ';
export const starter={
  entry:`import {createGame} from '@engine/game'
const canvas = document.querySelector('canvas')
const ctx = canvas.getContext('2d')
createGame({
  canvas, ctx, initial:'wait', controls:true,
  states:{wait:{on:{primary:g=>g.go('lit')}},lit:{on:{primary:g=>g.go('wait')}}},
  draw(g){
    ctx.fillStyle = g.state==='lit' ? '#c97d45' : '#142735'
    ctx.fillRect(0,0,g.layout.width,g.layout.height)
    canvas.dataset.scene=g.state
  }
})
`,
  page:`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{margin:0}canvas{display:block;width:100vw;height:100dvh;touch-action:none}</style>
<canvas></canvas><script src="./app.js"></script>
`
};
const blocks=[
  ['bundle',/^(?:bundle|game|new game|游戏|做游戏|游戏开发|新建游戏|游戏起步|游戏原型|开发游戏|做个游戏)$|esbuild|terser|单脚本|单文件试玩|静态试玩|免安装构建/i,
    '静态试玩','node tools/engine.mjs bundle src/main.mjs dist/app.js','start 生成示例页面和脚本，entry 只构建新脚本。两者都不执行发布 QA。',
    ['入口写 import {createGame} from "@engine/game"，按模块文件名导入，省略 .mjs。','用引擎 CLI 的实际路径调用，给出未占用的输出文件名。HTML 用相对地址加载这个脚本。','有 update 但不需要移动时，给该状态指定 hud:{move:false}。示例改完 main.mjs 后运行 refresh。出包前补 project.json 并执行 preview 和验收。']],
  ['role-draft',/桃豆|taodou|角色对话|选段|选稿|双稿|两稿|两段候选|候选稿|正史|涨粉/i,
    '角色对话与选稿','createRoleScene → draft → select 或 discard','先跑 node examples/role-draft-check.mjs。accept 只校验，draft.select(0) 返回 accepted 后才存档并结算。',
    ['普通对话用 reply。两段候选用一次 draft({input,scene})，显示 choices 让玩家选。','只在 draft 上选一次。result.turn 是轮次，result.entryId 是记录编号。退修用 draft.discard()。','采用模板看 examples/role-draft.mjs。用账号、故事分支、角色隔离存档，失败只重存同条记录。运行 node --test tests/role-scene.test.mjs 验证迟到、取消和重复采用。']],
  ['reward',/金币|奖励飞|飞行特效|到账|收益飞|拾取反馈/,
    '奖励反馈','g.fx.push({id,kind:"flight",at:g.ms,x,y,amount})','用唯一结算事件驱动画面，重播不发第二笔奖励。',
    ['先在玩法里结算并记录实际到账。绘制时从 g.fx.sample(g.ms,target) 取位置、大小和透明度。','旋转后重新测量目标。回退时间前清理特效，暂停时冻结游戏时钟。','用 text 验证重复领取和回访，用 visual 验证飞行轨迹和遮挡。']],
  ['playback',/单播放器|重复解码|画面复制|预取队列|媒体生命周期|自适应下载|播放资源/,
    '资源与播放','createMediaCache → createDecodePool 或 createVideoTrack','同一媒体避免重复解码，先让出首屏带宽。检查切段、暂停和后台恢复。',
    ['按版本和解码参数区分复用键，资源不用时释放租约。','视频优先预取字节，复用一个 video。只有确实同时显示两路才增加实例。','对照启动和媒体探针，复核首帧、重复请求、整帧复制、内存占用和解码次数。',test+'visual']],
  ['review',/指定模型|指定.{0,3}cli|AI复测|AI试玩|评审结果|测试意见/i,
    '试玩评审','tools/qa/review.mjs → triage 或 reviewWithCLI','核对本轮构建和证据，再按缺陷、困惑、偏好、风险处理。',
    ['默认当前 AI。明确指定时才调用对应 CLI 和模型。输入本轮 id、证据索引、任务和复测项。','缺陷先复现再修。困惑在操作位置补示意。审美意见按方向取舍，风险补证据。','修复后按原操作重跑，旧构建结论不能替代本轮复测。']],
  ['render',/帧监测|帧负载|启动探针|自适应画质|低端安卓|pixi.{0,5}(重绘|静止)|静帧重绘/i,
    '帧与画质','FrameHost + FrameMonitor → AdaptiveQuality','先定位提交、解码或填充压力。降画质时保留操作响应和模拟步长。',
    ['一块主画面只由一个循环驱动。Pixi 静止时跳过绘制，状态变化后 invalidate。','入口与核心就绪用 performance.mark("iae:entry-executed") 和 performance.mark("iae:core-ready")。可玩时间由实战路线的 ready 验证。','按真机持续帧时调整降档和恢复阈值。桌面结果不能代替安卓实测。',test+'visual']],
  ['phone',/扫码|真机试玩|二维码|局域网试玩|手机试玩|^qr$/i,
    '手机试玩','node tools/phone-preview.mjs interfaces','先跑同一构建的触控 QA，再验真机手感和持续帧时。',
    ['在可信网络上执行 node tools/phone-preview.mjs PATH IP。PATH 是 project.json，IP 是上一步列出的本机局域网地址。','只共享当前预览快照，二维码持有者可读。20 分钟后关闭，可用 Ctrl+C 提前结束。','对照首屏、双指、旋转、后台恢复和连续高负载，不以扫码成功代替实玩。']],
  ['copy',/文字导出|导出.{0,6}(文案|台词|对白|文字|文本)|文案|润色|改稿|校对|文本导出|text-(export|plan)/i,
    '文字改稿',qa+'copy --project PATH','只改 revision，再用同一入口加 --edited FILE 核对。检查占位符、漏行和源码变化。',
    ['首次导出得到独立目录，保留 catalog.json 作为基准。','编辑同目录 catalog.tsv 的 revision 列，FILE 指向这份表。','校验生成同目录 plan.json，不覆盖源码。按计划改完再测最窄屏的断行和遮挡。']],
  ['bindings',/节点|挂点|骨骼|骨架|绑骨|模型绑定|socket|anchor|bind.?node/i,
    '节点绑定','createGame({nodes,initial,states}) → g.node(id)','节点只绑定一次，切场后旧事件不能再生效。',
    ['在 src/game.mjs 注册 nodes 对象，状态里用 g.node(id) 取引用。','用 g.on 绑定信号，g.own 回收监听，异步任务传 g.signal。','切场和重进验证监听只触发一次，丢失节点直接报错。']],
  ['sound-edit',/音频剪|剪音|切音|循环音|音效剪|音频循环|音频拼|音频无缝|audio-loop/i,
    '音频剪辑',qa+'audio --project PATH --plan FILE','切段保留母版，循环点按样本复听。',
    ['FILE 是项目内剪辑计划，使用 QA_PYTHON 和 FFmpeg。','循环检查另用对应的循环计划执行 '+qa+'audio-loop --project PATH --plan FILE。','首次手势、退后台和循环边界分别复听。']],
  ['cuts',/衔接|跳帧|首尾帧|切镜|影游剪辑|视频剪辑|剪视频|剪片|转写|^cuts$/i,
    '视频接缝',test+'cuts','按真实播放边对照前后帧，保留转写时间和可回看的差异位置。',
    ['在 qa/cuts.json 声明真实分支、入点与出点，保留原片。','复核差异图和时间码，区别故意切镜、黑帧与姿态跳变。','用 '+test+'visual 验证预滚、点击时机、声音和单播放器切段。']],
  ['media-build',/打包|压缩|编码审计|fast.?start|包体|体积/i,
    '媒体打包','tools/prepare-media.mjs → prepareAsset(file,{work})','构建前处理，哈希生成后核对实际编码、索引位置和体积。',
    ['仅处理构建副本。使用返回字节计算版本和资源清单。','普通无清单目录可在审计前使用 prepareBuiltMedia(runtime,work)。',qa+'media-audit --project PATH','复核首播、寻址、透明度和体积。导包另走发布流程。']],
  ['map',/大地图|地图分块|地形分块|跨块|地图裁剪/,
    '地图与镜头','partitionTerrain → visibleTerrain','正交视图按三角形包围范围裁剪，透视视图用渲染器视锥。',
    ['块载入、碰撞与渲染分开管理。传送后丢弃过期请求。','跨块、急转、远近缩放和回头时检查接缝、遮挡和重复驻留。',test+'visual']],
  ['touch',/左手|右手|左侧移动|右侧滑|双指|双手|横竖屏|横屏|旋转屏幕|摇杆/,
    '手机操控','createGame → controlLayout + bindDualControls','按手指分配左右输入，旋转和取消时清理按压。',
    ['用同一视口计算画面与命中。HUD 先分配安全区和主操作位，示意在停滞时出现。','分别按下、交错抬起、拖出、取消，再旋转往返，确认移动不中断且不误发。',test+'visual']],
  ['keyboard',/输入法|键盘|输入框|数字输入/,
    '玩家输入','src/built-in-input.mjs → bindBuiltInInput','输入层置顶，数字输入用数字键盘。',['保留输入草稿，处理取消、退格、确认和旋转。','检查最窄屏遮挡、手势穿透与返回焦点。',test+'visual']]
];
export function selectBlock(task,expand=false){
  const selected=blocks.find(([id,match])=>id===task||(id!=='role-draft'||
    /选[段稿]|双稿|两稿|候选|正史|涨粉|改稿|采用|退修|重写|draft/i.test(task))&&match.test(task));
  if(!selected)return;
  let [topic,,block,entry,check,steps]=selected;
  let variant;
  if(topic==='bindings'){
    variant='logic';
    if(/3d|三维|模型|glb|gltf/i.test(task)){
      variant='model';
      entry='tools/asset-plan.mjs → openSceneAsset → scene.anchor(key)';
      check='核对实际节点、锚点与动画，卸载后不残留资源。';
      steps=['node tools/asset-plan.mjs PLAN.json NEW_DIRECTORY','核对 parts 和必需锚点，再由 src/scene-loader.mjs 加载。','用 scene.anchor(key) 取世界挂点。测试镜头变化、动画与 dispose。'];
    }else if(/骨|2d|二维|挂点|socket/i.test(task)){
      variant='rig';
      entry='createRig2D → rig.sample({pose}).sockets[id]';
      check='武器和特效共用骨骼挂点，验证转动、缩放和极限姿态。';
      steps=['src/rig-2d.mjs 的骨骼使用唯一 id 和 bind:[x,y]，只能有一个根。','声明 sockets:[{id,bone,offset:[x,y]}]，从同一次 sample 取坐标和矩阵。','切换姿态时核对画面边缘与碰撞点。'];
    }
  }
  const quick=topic==='bundle'?{start:'node tools/engine.mjs bundle --starter quick',open:'quick/index.html',edit:'quick/main.mjs',
    refresh:'node tools/engine.mjs bundle --refresh quick',phone:'node examples/phone-check.mjs quick/index.html primary=lit primary=wait',
    related:['--focus role-draft','--focus design','--focus qa'],
    ...(expand?{source:starter.entry,html:starter.page,rules:'examples/play-session/rules.mjs',test:'examples/play-session/play.mjs'}:{})}
    :topic==='role-draft'?{test:'node examples/role-draft-check.mjs',offline:'mock',module:'src/taodou-scene.mjs',starter:'--focus game'}:{};
  return {topic,block,variant,entry,...quick,check,...(expand?{steps}:{more:'--expand'})};
}
