import fs from 'node:fs';
import path from 'node:path';
import {outside} from './automatic.mjs';
import {writeTextCatalog,exportText,planTextEdits,parseTsv} from './text-catalog.mjs';

// A fresh directory per revision keeps all previous drafts intact.
export function copyReview({root,config,qa,edited}){
  const runtime=path.resolve(root,config.runtime);
  const local=p=>outside(root,p,runtime);
  if(!edited){
    const base=local('work/text-catalog');
    fs.mkdirSync(base,{recursive:true});
    const dir=fs.mkdtempSync(path.join(base,'review-'));
    const catalog=exportText(root,{sources:qa.textSources??['src','index.html']});
    writeTextCatalog(catalog,dir);
    return {passed:!catalog.parseErrors.length,entries:catalog.entries.length,parseErrors:catalog.parseErrors,
      edited:path.relative(root,path.join(dir,'catalog.tsv')).replaceAll('\\','/'),next:'只改 revision，原命令加 --edited 和这份表的相对路径。'};
  }
  const file=local(edited),dir=path.dirname(file);
  if(!dir.startsWith(local('work/text-catalog')+path.sep)||path.basename(file)!=='catalog.tsv')
    throw Error('Use the exported work/text-catalog review table');
  const catalog=JSON.parse(fs.readFileSync(local(path.join(dir,'catalog.json')),'utf8'));
  const plan=planTextEdits(root,catalog,parseTsv(fs.readFileSync(file,'utf8')));
  const out=local(path.join(dir,'plan.json'));
  fs.writeFileSync(out,JSON.stringify(plan,null,2)+'\n');
  return {passed:plan.passed,edits:plan.edits.length,findings:plan.findings,applied:false,out};
}
