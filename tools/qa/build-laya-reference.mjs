import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../',import.meta.url));

const dir=path.join(root,'work/renderer-reference/layaair/3.4.5');
const src=path.join(dir,'LayaAir-3.4.5/src/layaAir');
const modules={
  Laya:'Laya',Laya3D:'Laya3D',Config3D:'Config3D',Config:'Config',
  Component:'laya/components/Component',Scene3D:'laya/d3/core/scene/Scene3D',Camera:'laya/d3/core/Camera',
  DirectionLightCom:'laya/d3/core/light/DirectionLightCom',Sprite3D:'laya/d3/core/Sprite3D',
  Vector3:'laya/maths/Vector3',MeshSprite3D:'laya/d3/core/MeshSprite3D',PrimitiveMesh:'laya/d3/resource/models/PrimitiveMesh',
  Stage:'laya/display/Stage',Browser:'laya/utils/Browser',LayaGL:'laya/layagl/LayaGL',Laya3DRender:'laya/d3/RenderObjs/Laya3DRender',
  LengencyRenderEngine3DFactory:'laya/RenderDriver/DriverDesign/3DRenderPass/LengencyRenderEngine3DFactory',
  Web3DRenderModuleFactory:'laya/RenderDriver/RenderModuleData/WebModuleData/3D/Web3DRenderModuleFactory',
  WebUnitRenderModuleDataFactory:'laya/RenderDriver/RenderModuleData/WebModuleData/WebUnitRenderModuleDataFactory'
};
const boot=['laya/ModuleDef','laya/d3/ModuleDef',
  ...['Browser','Device','FileSystem','Font','Media','Storage','TextInput'].map(s=>'laya/platform/'+s+'Adapter'),
  'laya/RenderDriver/WebGLDriver/RenderDevice/WebGLRenderDeviceFactory',
  'laya/RenderDriver/WebGLDriver/2DRenderPass/WebGLRender2DProcess',
  'laya/RenderDriver/WebGLDriver/3DRenderPass/WebGL3DRenderPassFactory'];
const contents=[...boot.map(f=>"import './"+f+"';"),
  ...Object.entries(modules).map(([n,f])=>"import {"+n+"} from './"+f+"';"),
  "LayaGL.unitRenderModuleDataFactory=new WebUnitRenderModuleDataFactory();",
  "Laya3DRender.renderOBJCreate=new LengencyRenderEngine3DFactory();",
  "Laya3DRender.Render3DModuleDataFactory=new Web3DRenderModuleFactory();",
  "export default Object.assign(Laya,{"+Object.keys(modules).join(',')+"});"
].join('\n');
export const layaEntry={stdin:{contents,resolveDir:src,loader:'ts'},nodePaths:[src],bundle:true,format:'iife',charset:'utf8',
  treeShaking:true,target:'es2021',logLimit:5,tsconfig:path.join(src,'tsconfig.json'),
  loader:Object.fromEntries(['.vs','.fs','.glsl','.wgsl','.txt','.vert','.frag'].map(k=>[k,'text'])),
};
