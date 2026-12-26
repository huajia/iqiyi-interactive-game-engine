import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {randomBytes,createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readProject} from './engine.mjs';
import {projectPath} from './qa/run.mjs';
import {outside} from './qa/automatic.mjs';

const mime={html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css',json:'application/json',
  png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',svg:'image/svg+xml',
  webm:'video/webm',mp4:'video/mp4',m4a:'audio/mp4',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',
  woff2:'font/woff2',woff:'font/woff',glb:'model/gltf-binary',wasm:'application/wasm',bin:'application/octet-stream'};
const local=()=>Object.values(os.networkInterfaces()).flat().filter(a=>a.family==='IPv4'&&!a.internal&&
  /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)).map(a=>a.address);
const qrCode=fileURLToPath(new URL('./phone-qr.py',import.meta.url));
const hash=data=>createHash('sha256').update(data).digest('hex');
export async function phone(project,host='127.0.0.1'){
  if(host!=='127.0.0.1'&&!local().includes(host))throw Error('Select a local private IPv4 address');
  const {config,root}=readProject(project);
  const runtime=projectPath(root,config.runtime), manifest=new Map();
  if(fs.realpathSync(runtime)!==runtime)throw Error('Linked runtime');
  // Only the built, client-facing files are served. Pin bytes in memory so a
  // rebuild cannot swap assets during a playtest or expose later files.
  let total=0;
  function walk(dir){
    for(const e of fs.readdirSync(dir,{withFileTypes:true})){
      if(e.name.startsWith('.')||e.isSymbolicLink()||/^(v|node_modules|reports|work)$/i.test(e.name))continue;
      const file=path.join(dir,e.name);
      if(e.isDirectory()){walk(file);continue;}
      const type=path.extname(e.name).slice(1).toLowerCase();
      if(!e.isFile()||!Object.hasOwn(mime,type))continue;
      total+=fs.statSync(file).size;
      if(total>200*1048576||manifest.size>=2000)throw Error('Preview exceeds memory budget');
      manifest.set(path.relative(runtime,file).split(path.sep).join('/'),{type:mime[type],bytes:fs.readFileSync(file)});
    }
  }
  walk(runtime);
  if(!manifest.has('index.html'))throw Error('Missing built entry');
  const id=hash(JSON.stringify([...manifest].map(([name,item])=>[name,hash(item.bytes)])));
  const prefix='/'+randomBytes(16).toString('hex')+'/';
  const server=http.createServer((req,res)=>{
    const fail=status=>{res.writeHead(status);res.end();};
    if(!['GET','HEAD'].includes(req.method))return fail(405);
    if(!req.url.startsWith(prefix))return fail(404);
    let resource;
    try{resource=decodeURIComponent(req.url.split('?')[0].slice(prefix.length));}catch{return fail(400);}
    const item=manifest.get(resource||'index.html');
    if(!item)return fail(404);
    const {bytes,type}=item;
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Accept-Ranges','bytes');
    res.setHeader('Content-Type',type);
    let start=0,end=bytes.length-1;
    if(req.headers.range){
      const match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      res.setHeader('Content-Range','bytes */'+bytes.length);
      if(!match||(!match[1]&&!match[2]))return fail(416);
      if(!match[1])start=Math.max(0,bytes.length-Number(match[2]));
      else{start=Number(match[1]);if(match[2])end=Math.min(end,Number(match[2]));}
      if(start>end)return fail(416);
      res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+bytes.length);
      res.statusCode=206;
    }
    res.setHeader('Content-Length',end-start+1);
    res.end(req.method==='HEAD'?undefined:bytes.subarray(start,end+1));
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,host,resolve));
  const close=()=>{clearTimeout(timer);server.close();server.closeAllConnections();};
  const timer=setTimeout(close,20*60000);
  try{
    const url='http://'+host+':'+server.address().port+prefix;
    const file=outside(root,path.join(config.reports,'phone','preview.png'),runtime);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    const r=spawnSync(process.env.QA_PYTHON??'python',['-B',qrCode],
      {input:url,windowsHide:true,timeout:20000,cwd:path.dirname(file)});
    if(r.status!==0||!r.stdout?.length)throw Error('Local QR round-trip failed');
    fs.writeFileSync(file,r.stdout);
    return {url,file,id,close,bytes:total,localOnly:host==='127.0.0.1'};
  }catch(e){close();throw e;}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [project,ip]=process.argv.slice(2);
  if(project==='interfaces')console.log(local());
  else{
    const p=await phone(project,ip);
    console.log(p.localOnly?'仅本机检查，手机试用需指定本机局域网 IP':'仅在可信网络分享二维码，持码者可读取当前预览');
    console.log(p.file,p.id,'20 分钟后关闭，Ctrl+C 可提前结束');
    process.once('SIGINT',p.close);
  }
}
