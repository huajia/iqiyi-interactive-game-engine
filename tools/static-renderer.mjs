import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {mobileNames,phaserDevice,touchSources} from './renderer-names.mjs';
import {layaEntry} from './qa/build-laya-reference.mjs';
import {findDynamicExecution,findUnsupportedWorkers} from './dynamic-execution-check.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
const folder=rel=>path.resolve(root,'work/renderer-reference',rel);
const emitter=folder('eventemitter3/5.0.4/package/index.js');
const configs={
  phaser:{dir:folder('../phaser-reference/package/src'),entries:{},source:"import P from './phaser-core.js';export default P;"},
  babylon:{dir:folder('@babylonjs/core/9.40.0/package'),entries:{
    Engine:'Engines/engine',Scene:'scene',FreeCamera:'Cameras/freeCamera',HemisphericLight:'Lights/hemisphericLight',
    Vector3:'Maths/math.vector',CreateBox:'Meshes/Builders/boxBuilder',Mesh:'Meshes/mesh',StandardMaterial:'Materials/standardMaterial',
    Color3:'Maths/math.color',Texture:'Materials/Textures/texture'
  }},
  playcanvas:{dir:folder('playcanvas/2.25.0/package/build/playcanvas/src'),entries:{
    AppBase:'framework/app-base',AppOptions:'framework/app-options',RenderComponentSystem:'framework/components/render/system',
    CameraComponentSystem:'framework/components/camera/system',LightComponentSystem:'framework/components/light/system',
    WebglGraphicsDevice:'platform/graphics/webgl/webgl-graphics-device',Color:'core/math/color',Entity:'framework/entity',
    RESOLUTION_FIXED:'framework/constants',StandardMaterial:'scene/materials/standard-material'
  }},
  layaair:{dir:layaEntry.stdin.resolveDir}
};
export const rendererKinds=Object.freeze(Object.keys(configs));

function entry({source,entries}){
  return source??Object.entries(entries).map(([name,file])=>"import {"+name+"} from './"+file+".js';").join('\n')+
    '\nexport default {'+Object.keys(entries).join(',')+'};';
}
const disabled="throw new Error('Script loading disabled in static build')";
function adapt(kind){
  return {name:'static-source',setup(build){
    touchSources(kind,build);
    if(kind==='phaser'){
      build.onResolve({filter:/^eventemitter3$/},()=>({path:emitter}));
      build.onLoad({filter:/\.js$/},({path:file})=>{
        if(file===emitter)return;
        let s=fs.readFileSync(file,'utf8');
        if(/[/\\]device[/\\]/.test(file))s=phaserDevice(path.basename(file),s);
        if(/[/\\]input[/\\]index\.js$/.test(file))s=s.replace("Gamepad: require('./gamepad'),","");
        if(path.basename(file)==='phaser-core.js'){
          s=s.replace(/^\s*(?:PluginFile|ScriptFile): require\([^\n]+\n/gm,'\n')
             .replace('global.Phaser = Phaser;','');
        }
        if(/[/\\]loader[/\\]filetypes[/\\](?:MultiScript|Script|Scene|ScenePlugin|Plugin)File\.js$/.test(file))
          throw Error('Unsupported script loader '+file);
        return {contents:s.replace(/\btypeof (CANVAS_RENDERER|WEBGL_RENDERER|FEATURE_SOUND|WEBGL_DEBUG|PLUGIN_FBINSTANT)\b/g,
          (_,flag)=>['WEBGL_DEBUG','PLUGIN_FBINSTANT'].includes(flag)?'false':'true')};
      });
    }
    if(kind==='babylon')build.onLoad({filter:/[/\\]Misc[/\\]tools\.pure\.js$/},({path:file})=>{
      const s=fs.readFileSync(file,'utf8');
      const a=s.indexOf('    static _LoadScriptNative('),b=s.indexOf('    static async LoadScriptAsync(',a);
      if(a<0||b<a)throw Error('Review upstream script loaders');
      return {contents:s.slice(0,a)+'static _LoadScriptNative(){'+disabled+'}\nstatic _LoadScriptWeb(){'+disabled+'}\n'+s.slice(b)};
    });
    if(kind==='babylon')build.onLoad({filter:/[/\\]textureLoaderManager\.js$/},({path:file})=>{
      const source=fs.readFileSync(file,'utf8');
      return {contents:source.replace(/^\s*registerTextureLoader\("\.(?:basis|ktx2?)",.*$/gm,
        " throw Error('Preconvert this texture before packaging');")};
    });
    if(kind==='layaair')build.onLoad({filter:/[/\\]utils[/\\]Browser\.ts$/},({path:file})=>{
      const source=fs.readFileSync(file,'utf8');
      return {contents:source.replace(/let reg = new RegExp\("\(\^\|&\)"[\s\S]*?return null;/,'return new URLSearchParams(Browser.window.location.search).get(name);').replace(/static loadLib\([\s\S]+?\n    \}/,'static loadLib(){'+disabled+'}'),loader:'ts'};
    });
    if(kind==='layaair')build.onLoad({filter:/[/\\]net[/\\]WorkerLoader\.ts$/},()=>({
      contents:"export class WorkerLoader {static workerSupported(){return false} static get enable(){return false} static set enable(v){if(v)throw Error('Use page loader')} static load(){return Promise.reject(Error('Use page loader'))}}",loader:'ts'
    }));
  }};
}
export function assertStaticRenderer(source){
  const file='static-renderer.js';
  const hits=[...findDynamicExecution(source,{file}),...findUnsupportedWorkers(source,{file})];
  if(hits.length)throw Error(JSON.stringify(hits.slice(0,3)));
  const tree=require('acorn').parse(source,{ecmaVersion:'latest',sourceType:'module'});
  const pending=[tree];
  while(pending.length){
    const n=pending.pop();
    if(n.type==='ImportExpression'||n.type==='ImportDeclaration'||n.type==='CallExpression'&&
      (n.callee.name==='importScripts'||n.callee.property?.name==='createElement'&&n.arguments[0]?.value==='script'))
      throw Error('Runtime script loading: '+source.slice(n.start,n.start+100));
    for(const value of Object.values(n))if(Array.isArray(value)){for(const x of value)if(x?.type)pending.push(x);}
    else if(value?.type)pending.push(value);
  }
}
export async function buildStaticRenderer(kind){
  if(!rendererKinds.includes(kind))throw Error('Unknown renderer');
  const config=configs[kind];
  const options=kind==='layaair'?layaEntry:{stdin:{contents:entry(config),resolveDir:config.dir}};
  const result=await require('esbuild').build({...options,write:false,bundle:true,treeShaking:true,metafile:true,
    logLevel:'silent',format:'esm',target:['chrome110','safari15.4'],plugins:[adapt(kind)],legalComments:'inline'});
  const {code,aliases}=await mobileNames(kind,result.outputFiles[0].text);
  assertStaticRenderer(code);
  fs.mkdirSync(path.join(root,'work/renderer-aliases'),{recursive:true});
  fs.writeFileSync(path.join(root,'work/renderer-aliases',kind+'.json'),JSON.stringify(aliases,null,2));
  return code;
}
export function rendererImportGuard(){
  return {name:'use-static-renderer',setup(build){
    build.onResolve({filter:/.*/},({path:request})=>{
      const name=request.replaceAll('\\','/');
      if(/^(?:phaser|@babylonjs\/core|babylonjs|playcanvas|layaair)(?:\/|$)/i.test(name)||
         /\/(?:phaser-reference|renderer-reference)\/|\/node_modules\/(?:phaser|@babylonjs\/core|babylonjs|playcanvas|layaair)\//i.test(name))
        throw Error("Use the static mobile-engine import and profile.renderer");
    });
  }};
}
export function staticRendererPlugin(kind){
  if(!rendererKinds.includes(kind))throw Error('Unknown renderer');
  return {name:'static-renderer',setup(build){
    build.onResolve({filter:/^mobile-engine$/},()=>({path:kind,namespace:'static-engine'}));
    build.onLoad({filter:/.*/,namespace:'static-engine'},async()=>({contents:await buildStaticRenderer(kind)}));
  }};
}
