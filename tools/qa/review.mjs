import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const feedbackTypes=['bug','confusion','taste','risk'];
const message={
 bug:'核对证据，复现后修复，补回归并重跑原路线',
 confusion:'在玩家犹豫的位置补动作、目标或因果暗示，用无说明的新手路线复测',
 taste:'记录理由与取舍，保持已确认的方向，避免照单全改',
 risk:'列出缺失证据，补实验，不把猜测报作缺陷'
};
export function triage(review,run){
  if(!run.id||review.id!==run.id)throw Error('Review and runtime differ');
  if(!Array.isArray(review.items)||!review.reviewer?.trim())throw Error('Expected attributed review');
  return review.items.map(item=>{
    if(!feedbackTypes.includes(item.kind)||!item.observation?.trim()||!item.evidence?.length||
      !Array.isArray(item.evidence)||!item.evidence.every(id=>run.evidence.some(e=>e.key===id)))
      throw Error('Feedback requires a known type and evidence references');
    return {...item,reviewer:review.reviewer,action:message[item.kind]};
  });
}

// Only the caller selects the executable and model. No automatic retries or model changes.
export function reviewWithCLI(run,{root,executable,args=[]}){
  if(!run.id||!Array.isArray(run.evidence)||!run.evidence.length)throw Error('Missing review evidence');
  if(!path.isAbsolute(executable)||!fs.statSync(executable).isFile())throw Error('Specify the selected CLI executable');
  const request={id:run.id,instructions:run.instructions,advice:run.plan?.advice,evidence:run.evidence,loops:run.loops,moments:run.moments,needs:run.needs,retest:run.retest,
    output:'JSON only: {id,reviewer,items:[{kind,observation,evidence:[key]}]}',kinds:feedbackTypes};
  const result=spawnSync(executable,args,{input:JSON.stringify(request),encoding:'utf8',cwd:root,
    shell:false,windowsHide:true,timeout:600000,maxBuffer:1024*1024});
  if(result.error||result.status!==0)throw Error('Selected review CLI failed, no substitute used');
  const review=JSON.parse(result.stdout);triage(review,run);review.reviewer=path.basename(executable)+' / '+review.reviewer;
  return review;
}
