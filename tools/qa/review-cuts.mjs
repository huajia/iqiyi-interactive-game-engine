import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {outside} from './automatic.mjs';
export function cutPaths(root,config){
  const runtime=path.resolve(root,config.runtime);
  const out=outside(root,path.join(config.reports,'edit'),runtime);
  const usual=outside(root,config.qa?.cuts??'qa/cuts.json',runtime);
  const file=config.qa?.cuts||fs.existsSync(usual)?usual:outside(root,path.join(out,'cuts.json'),runtime);
  if(!fs.existsSync(file))return null;
  const data=JSON.parse(fs.readFileSync(file,'utf8'));
  const base=fs.realpathSync(path.resolve(root,data.root??'.'));
  if(base!==root&&!base.startsWith(root+path.sep))throw Error('Clip root outside project');
  if(!data.clips||!Array.isArray(data.edges))throw Error('Expected clips and playback edges');
  for(const row of Object.values(data.clips)){
    for(const key of ['file','audio'])if(row[key]){
      const f=fs.realpathSync(path.resolve(base,row[key]));
      if(!f.startsWith(base+path.sep))throw Error('Media outside clip root');
    }
  }
  return {file,out};
}
export function reviewCuts(root,config,required=false){
  const location=cutPaths(root,config);
  if(!location){
    if(required||config.qa?.cuts)throw Error('Missing qa/cuts.json. Supply real playback edges and trim points.');
    return null;
  }
  const {file,out}=location;
  const python=process.env.QA_PYTHON??'python';
  const cmd=fileURLToPath(new URL('film-cuts.py',import.meta.url));
  fs.mkdirSync(out,{recursive:true});
  if(process.env.QA_WHISPER_SMALL){
    const script=fileURLToPath(new URL('film-small.py',import.meta.url));
    const asr=spawnSync(python,['-X','utf8','-B',script,file,out],{cwd:root,encoding:'utf8',windowsHide:true,
      timeout:1800000,env:{...process.env,TEMP:out,TMP:out,TMPDIR:out}});
    if(asr.error||asr.status!==0)throw Error(asr.error?.message??asr.stderr.slice(-520));
  }
  const run=spawnSync(python,['-X','utf8','-B',cmd,file,out],{cwd:root,encoding:'utf8',windowsHide:true,
    timeout:1800000,env:{...process.env,TEMP:out,TMP:out,TMPDIR:out}});
  if(run.error||run.status!==0)throw Error(run.error?.message??run.stderr.slice(-520));
  const report=path.join(out,'index.html');
  return {mode:'cuts',passed:true,...JSON.parse(run.stdout),report,
    scope:'已对照所列片段。变化交给 AI 复核，叠化和交互时机还需检查实际播放。'};
}
