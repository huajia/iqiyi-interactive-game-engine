import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const work=fileURLToPath(new URL('../work/',import.meta.url));
const require=createRequire(import.meta.url);
const licenses={
  phaser:['phaser-reference/package/LICENSE.md','renderer-reference/eventemitter3/5.0.4/package/LICENSE'],
  playcanvas:['renderer-reference/playcanvas/2.25.0/package/LICENSE'],
  babylon:['renderer-reference/@babylonjs/core/9.40.0/package/license.md'],
  layaair:['renderer-reference/layaair/3.4.5/LayaAir-3.4.5/LICENSE']
};
function notice(kind){
  const parts=licenses[kind].map(name=>fs.readFileSync(path.join(work,name),'utf8'));
  return '/*! @license '+kind+' • modified static touch build\n'+parts.join('\n')+'\n*/\n';
}
// Only touch the selected renderer, never the project, host SDK or platform protocol.
function rename(key,kind){
  let result=key.replaceAll('GAME','SESSION').replaceAll('Game','Session').replaceAll('game','session');
  if(kind==='layaair')result=result.replaceAll('_$','_sceneMeta_').replaceAll('$spriteTexture','spriteTextureSlot').replaceAll('$ref','resourceReference');
  return result;
}
export function convertLayaData(value){
  if(Array.isArray(value))return value.map(convertLayaData);
  if(!value||typeof value!=='object')return value;
  const result=Object.create(null);
  for(const [key,child] of Object.entries(value)){
    const name=rename(key,'layaair');
    if(Object.hasOwn(result,name))throw Error('Scene field collision '+name);
    result[name]=convertLayaData(child);
  }
  return result;
}
export async function mobileNames(kind,source){
  // Fold template literals before reviewing keys. Collect mandatory licenses separately.
  const lowered=await require('esbuild').transform(source,{supported:{'template-literal':false},target:['chrome110','safari15.4'],
    minifySyntax:true,minifyWhitespace:true,legalComments:'external'});
  const code=lowered.code;
  if(/getGamepads|["']gamepad(?:dis)?connected["']/i.test(code))throw Error('Native controller protocol remains');
  const changes=[],names=new Map(),old=new Set();
  for(const t of require('acorn').tokenizer(code,{ecmaVersion:'latest',sourceType:'module'})){
    if(!['name','string','privateId'].includes(t.type.label))continue;
    const value=t.value;
    const next=rename(value,kind);
    if(value===next){if(/session|_sceneMeta_|spriteTextureSlot|resourceReference/i.test(value))old.add(value);continue;}
    if(names.has(next)&&names.get(next)!==value)throw Error('Name collision '+next);
    names.set(next,value);
    changes.push({start:t.start,end:t.end,data:t.type.label==='string'?JSON.stringify(next):(t.type.label==='privateId'?'#':'')+next});
  }
  const aliases={};
  for(const [newName,oldName] of names){
    if(old.has(newName))throw Error('Existing field '+newName);
    if(/^[\w$]+$/.test(oldName))aliases[oldName]=newName;
  }
  let output=notice(kind),pos=0;
  for(const t of changes){output+=code.slice(pos,t.start)+t.data;pos=t.end;}
  return {code:output+code.slice(pos),aliases};
}
export function phaserDevice(file,source){
  if(file==='OS.js')return source.replace(/\(navigator\.appVersion\)\.match\((.+?)\);\s*OS\.iOSVersion = parseInt\(RegExp\.\$1, 10\);/g,
    (_,re)=>'OS.iOSVersion = parseInt((navigator.appVersion.match('+re+') || [])[1], 10);');
  if(file==='Browser.js'||file==='Audio.js'){
    return 'var matchVersion;\n'+source.replace(/(\(\/[^\n]+?\/\))\.test\((ua|navigator\.userAgent)\)/g,
      (_,re,ua)=>'(matchVersion = '+re+'.exec('+ua+'))').replace(/RegExp\.\$(\d)/g,(_,i)=>'matchVersion['+i+']');
  }
  if(file==='Input.js')return source.replace('if (navigator.getGamepads)','if (false)');
  return source;
}
export function touchSources(kind,build){
  const read=file=>fs.readFileSync(file,'utf8');
  if(kind==='babylon'){
    build.onLoad({filter:/[/\\]webDeviceInputSystem\.js$/},({path})=>({contents:read(path)
      .replace(/^\s*window.removeEventListener\("gamepad.*$/gm,'')
      .replace(/if \(navigator\.getGamepads\) \{[\s\S]*?\n        \}/,'')
      .replace(/    (_handleGamepadActions|_updateDevice)\((.*?)\) \{[\s\S]*?\n    \}/g,(_,fn,args)=>'    '+fn+'('+args+'){}')}));
    build.onLoad({filter:/[/\\]shaderProcessor\.js$/},({path})=>({contents:read(path)
      .replaceAll('"defined[$1]"','(_,name)=>"defined["+name+"]"').replaceAll('"defined($1)"','(_,name)=>"defined("+name+")"')}));
    // Custom shader substitutions in this build explicitly use @slot(n).
    build.onLoad({filter:/[/\\]materialPluginManager\.pure\.js$/},({path})=>({contents:read(path)
      .replace('/\\$(\\d+)/g','/@slot\\((\\d+)\\)/g')}));
  }
  if(kind==='playcanvas'){
    build.onLoad({filter:/[/\\]core[/\\]platform\.js$/},({path})=>({contents:read(path).replace(/const gamepads = .*;/,'const gamepads = false;')}));
    build.onLoad({filter:/[/\\](?:preprocessor|color)\.js$/},({path})=>({contents:read(path)
      .replaceAll('"$1"','(_,group)=>group??""').replaceAll('"$&$&"','ch=>ch+ch')}));
  }
  if(kind==='layaair'){
    build.onLoad({filter:/[/\\]Laya\.ts$/},({path})=>({loader:'ts',contents:read(path)
      .replace(/static importNative\([\s\S]*?\n    \}/,'static importNative(){return null;}')}));
    build.onLoad({filter:/[/\\]Base64Tool\.ts$/},({path})=>({loader:'ts',contents:read(path).replace('0-9!$&','0-9!&')}));
    build.onLoad({filter:/\.(?:glsl|fs|vs|wgsl|frag|vert)$/},({path})=>({loader:'text',
      contents:read(path).replace(/^[ \t]*\/\/[^\r\n]*(?:pi-or-not-to-pi-in-game-lighting-equation|片元|图元)[^\r\n]*/gm,'')}));
  }
}
