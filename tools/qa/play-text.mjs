import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {checkContrasts,compareChoices} from './contrasts.mjs';
import {outside} from './automatic.mjs';

export function chooseQA(focus='auto',available=false){
  if(!focus||focus==='auto'||focus==='all')return available?'both':'visual';
  if(['text','visual','both'].includes(focus))return focus;
  if(/镜头|画面|布局|按钮|手势|飘字|伤害数字|动效|旋转|触控|音频|手感|遮挡|帧率|掉帧|性能|音画|首屏|UI|视频|素材|美术|渲染|视觉/i.test(focus))return available?'both':'visual';
  if(available&&/数值|胜率|平衡|概率|剧情分支|关卡逻辑|经济|结算|奖励|掉落|状态机|冷却|伤害|升级费用|存档/.test(focus))return 'text';
  return available?'both':'visual';
}
export function textRoute(root,config){
  const file=outside(root,config.qa?.simulation??'qa/play.mjs',path.resolve(root,config.runtime));
  return fs.existsSync(file)?file:null;
}
const windows=['instant','round','return'];
export async function playText({create,cases,loops=[],contrasts=[],choiceGrid}){
  if(typeof create!=='function'||!Array.isArray(cases)||!cases.length)throw Error('Expected create(seed) and cases');
  if(!Array.isArray(loops)||loops.some(label=>!windows.includes(label)))throw Error('Unknown loop');
  const runs=[],evidence=[];
  for(const test of cases){
    const row={name:test.name,seed:test.seed??1,steps:[],passed:false};
    runs.push(row);
    let game;
    try{
      let sim=await create(row.seed);game=sim.round??sim.game;
      let reopened=false;
      if(!Array.isArray(test.steps)||!test.steps.length)throw Error('Missing player actions');
      for(const step of test.steps){
        if(step.reopen){
          if(!sim.save)throw Error('Provide a save adapter before reopening');
          const data=structuredClone(await sim.save());
          const previous=game;game.dispose();game=null;
          sim=await create(row.seed,data);game=sim.round??sim.game;
          if(!game||previous===game)throw Error('Reopen must create a new instance');
          reopened=true;
        }
        const seconds=step.wait??0;
        if(!Number.isFinite(seconds)||seconds<0||seconds>3600)throw Error('Invalid wait');
        if(step.pause!==undefined)game.pause(step.pause);
        const accepted=step.send?game.emit(step.send,step.value):null;
        if(step.move)game.moveTo(...step.move);
        for(let i=0;i<Math.round(seconds*60);i++)game.step(1/60);
        const actual=structuredClone({...sim.read?.(),state:game.state,ms:Math.round(game.ms),cue:!!game.cue,paused:game.paused,accepted});
        const diffs=[];
        for(const [key,expected] of Object.entries(step.expect??{})){
          if(!Object.hasOwn(actual,key)||!isDeepStrictEqual(actual[key],expected))diffs.push({key,expected,actual:actual[key]});
        }
        row.steps.push({action:step,actual,diffs});
        if(step.loop){
          const keys=Object.keys(step.expect??{}).filter(k=>!['ms','paused','cue','accepted'].includes(k));
          if(!windows.includes(step.loop)||!keys.length)throw Error('Loop evidence needs a rule assertion');
          if(step.loop==='return'&&!reopened)throw Error('Return evidence requires reopening');
          if(!diffs.length)evidence.push({loop:step.loop,case:test.name,step:row.steps.length,keys,observed:Object.fromEntries(keys.map(k=>[k,actual[k]]))});
        }
        if(diffs.length)throw Error('Unexpected '+diffs.map(d=>d.key).join(', ')+' at step '+row.steps.length);
      }
      if(!test.steps.some(s=>Object.keys(s.expect??{}).length))throw Error('No assertions');
      row.passed=true;
    }catch(e){row.error=e.message;}
    finally{game?.dispose();}
  }
  const missing=loops.filter(k=>!evidence.some(e=>e.loop===k));
  const comparisons=checkContrasts(runs,contrasts);
  const grid=choiceGrid===undefined?undefined:compareChoices(await choiceGrid());
  return {mode:'text',passed:!missing.length&&runs.every(r=>r.passed)&&comparisons.every(r=>r.passed),contrasts:comparisons,...(grid?{choiceGrid:grid}:{}),runs,loops:{evidence,missing},scope:'只测玩法状态与断言，不启动浏览器，不代表触控、画面、音频、性能或真机通过。'};
}
export async function runText(root,config){
  const entry=textRoute(root,config);
  if(!entry)throw Error('Add qa/play.mjs with create(seed) and cases for text play');
  const result=await playText(await import(pathToFileURL(entry).href));
  const file=outside(root,path.join(config.reports,'text/report.json'),path.resolve(root,config.runtime));
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,JSON.stringify(result,null,2)+'\n');
  return {mode:'text',passed:result.passed,cases:result.runs.length,loops:result.loops,contrasts:result.contrasts,...(result.choiceGrid?{choiceGrid:result.choiceGrid}:{}),
    failures:result.runs.filter(r=>!r.passed).map(r=>({name:r.name,seed:r.seed,error:r.error,step:r.steps.at(-1)})),
    scope:result.scope,report:file};
}
