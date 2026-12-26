import fs from 'node:fs';
import {selectBlock} from './engine-blocks.mjs';
import {recommendRuntime} from './qa/quality-plan.mjs';

const manual='docs/guide/AI游戏开发入口.md';
const topics=[
  ['role',/桃豆|taodou|角色对话|角色记忆|自由聊天|AI聊天|酒馆/i,'桃豆对话','createRoleScene 复用官方桥接，核对角色编号和名称，审核通过后只发一次。仅 accepted 写入记忆和结算。'],
  ['design',/设定|探讨|讨论|参考|主线|策划|玩法深度|游戏架构|设计稿|选择后果|contrasts/i,'先决定玩家','先推演第一分钟、代价和后续机会。用相同开局只改一次操作，验证稍后能做什么。讨论时不开工。'],
  ['ui',/手机按钮|摇杆|手势|按钮|按键|操作示意|控件|触控|热区|手指|\bHUD\b|界面|\bUI\b/i,'手机上','用 hud 定义热区和反馈，hint 只在停滞时示意。用小屏偏心点按、拖出和旋转验证。'],
  ['hit',/命中|飘字|战斗|成长|回访|连击|三个循环|伤害数字/,'让一次操作','g.impacts.record 读取实际差值，按对象与阶段合并。用 instant、round、return 核对适用范围。'],
  ['vendor',/外部引擎|静态模块|phaser|playcanvas|babylon|layaair|eval|上游|别名/i,'外部引擎','只用 mobile-engine 与 profile.renderer，先查所选版本的别名。Pixi 沿用工场版。'],
  ['film',/剪辑|切镜|衔接|影游|视频|转写|对白|打包|压缩|fast.?start|cuts/i,'影游衔接','保留原片，检查真实分支和预滚。MP4 索引与无损优化在哈希生成前做。'],
  ['qa',/QA|测试|复测|平衡|数值|胜率|回归|文本|visual|text/i,'按改动选择','数值先跑 text，手机观感跑 visual。缺少用例时先补真实操作和预期结果。'],
  ['perf',/性能|负载|掉帧|解码|帧率|缓存|pixi|大地图|分块|低端/i,'需要时再打开','先测哪一步耗时。保留一个帧循环，检查重复解码、复制和静帧重绘。'],
  ['audio',/声音|音效|音频|解锁|自动播放/,'写玩法','把同一个 AudioContext 交给 audio.context，测试首次真实手势、静音和后台恢复。'],
  ['code',/状态机|信号|玩法逻辑|定时器|节点|createGame/i,'写玩法','从 createGame 和 examples/play-session/rules.mjs 开始，按状态管理事件和计时。'],
  ['choose',/选型|webgpu|compute|3d|渲染器/i,'先看一条','先匹配当前工程与关键动作。只有实测需要时才引入成熟后端。']
];
function topicFor(focus,plan){
  const exact=topics.find(([id])=>id===focus);
  const match=exact??topics.find(([,re])=>re.test(focus));
  if(match)return match;
  const id=focus?'choose':plan?.tags.includes('film')?'film':plan?.tags.includes('3d')?'choose':plan?.tags.includes('action')?'ui':'code';
  return topics.find(t=>t[0]===id);
}
function infer(focus){
  const tags=[];
  for(const [re,tag] of [[/3d|三维/i,'3d'],[/材质|三维物理/,'complex-materials'],[/WebGPU|Compute|并行计算/i,'compute'],
    [/剧情视频|影游|剪辑/,'film'],[/像素精灵|大量精灵|pixi/i,'sprites'],[/二维场景|2D场景/i,'scene-2d']])if(re.test(focus))tags.push(tag);
  const preferred=/\b(layaair|phaser|babylon|playcanvas)\b/i.exec(focus)?.[1]?.toLowerCase();
  const result=recommendRuntime({tags,owners:preferred?[preferred]:[]});
  if(preferred)result.reason='按当前任务指明的候选模块核对能力与静态构建';
  return result;
}
export function engineBrief({quality,ready,dependencyCheck}={},focus='',expand=false){
  if(/^(当前任务|任务|task|TASK|当前需求|你的任务)$/.test(focus.trim()))return {mode:'doctor',topic:'start',replace:'--focus <actual task>',examples:['--focus design','--focus role-draft','--focus bundle','--focus ui','--focus qa'],powershell:'| ConvertFrom-Json'};
  const block=selectBlock(focus,expand);
  if(block)return {mode:'doctor',ready,...(ready===false?{blocker:dependencyCheck?.issues?.slice(0,2)}:{}),...block};
  const [topic,,heading,tip]=topicFor(focus,quality);
  const manualText=fs.readFileSync(new URL('../'+manual,import.meta.url),'utf8').replaceAll('\r','');
  const sections=manualText.split(/^(?=#{2,3} )/m);
  const section=sections.find(s=>s.replace(/^#+ /,'').startsWith(heading));
  if(!section)throw Error('Missing guide section '+heading);
  const line=manualText.slice(0,manualText.indexOf(section)).split('\n').length;
  const result={mode:'doctor',ready,topic};
  if(ready===false)result.blocker=dependencyCheck?.issues?.slice(0,2)??['检查构建依赖'];
  if(quality||['choose','vendor'].includes(topic)){
    const advice=quality?.advice??infer(focus);
    const compute=/compute|webgpu|并行计算/i.test(focus)?infer(focus).compute:advice.compute;
    result.advice={...advice,compute};
  }
  if(topic==='role')result.pair='--focus role-draft';
  result.tip=tip;
  result.read=manual+'#L'+line;
  if(expand)result.section=section.trim();
  else result.more='--expand';
  return result;
}
