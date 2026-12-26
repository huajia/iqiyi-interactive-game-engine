import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import zlib from 'node:zlib';

const sha=b=>createHash('sha256').update(b).digest('hex');
export function movieLayout(bytes){
  const boxes=[];
  for(let at=0;at<bytes.length;){
    if(at+8>bytes.length)return 'invalid';
    const type=bytes.toString('latin1',at+4,at+8);
    let n=bytes.readUInt32BE(at),head=8;
    if(n===1){if(at+16>bytes.length)return 'invalid';n=Number(bytes.readBigUInt64BE(at+8));head=16;}
    if(!n)n=bytes.length-at;
    if(n<head||at+n>bytes.length)return 'invalid';
    boxes.push(type);at+=n;
  }
  if(!boxes.includes('mdat')||!boxes.includes('moov'))return 'invalid';
  if(boxes.indexOf('moov')<boxes.indexOf('mdat'))return 'front';
  return boxes.includes('moof')?'fragmented':'tail';
}
function ff(args){
  const command=process.env.QA_FFMPEG??'ffmpeg';
  const p=spawnSync(command,['-nostdin','-v','error',...args],{encoding:'utf8',windowsHide:true,timeout:120000});
  if(p.error||p.status!==0)throw Error(p.error?.message??p.stderr.slice(-450));
  return p.stdout;
}
function packets(file){
  const output=ff(['-i',file,'-map','0','-c','copy','-f','streamhash','-hash','sha256','-']);
  if(!output.trim())throw Error('Missing packet hashes');
  return output;
}
function info(file){
  const p=spawnSync(process.env.QA_FFPROBE??'ffprobe',['-v','error','-show_entries',
    'stream=codec_name,codec_type,width,height,r_frame_rate,nb_frames,sample_rate,channels,start_time,duration:stream_side_data=rotation','-of','json',file],
    {encoding:'utf8',windowsHide:true,timeout:30000});
  if(p.error||p.status!==0)throw Error('Cannot inspect movie streams');
  const rows=JSON.parse(p.stdout).streams;
  if(!rows?.length||rows.some(s=>!['audio','video'].includes(s.codec_type)))throw Error('Special track needs a media adapter');
  return JSON.stringify(rows);
}
// Preserve decoded pixels, original PNG filters, chunks, profiles and alpha.
function png(bytes){
  if(!zlib.crc32||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')return bytes;
  let start,end;
  const pieces=[];
  for(let i=8;i+12<=bytes.length;){
    const n=bytes.readUInt32BE(i),tag=bytes.toString('ascii',i+4,i+8);
    if(i+n+12>bytes.length||tag==='acTL')return bytes;
    if(tag==='IDAT'){
      if(end!==undefined&&end!==i)return bytes;
      if(bytes.readUInt32BE(i+8+n)!==zlib.crc32(bytes.subarray(i+4,i+8+n)))return bytes;
      start??=i;end=i+n+12;pieces.push(bytes.subarray(i+8,i+8+n));
    }
    i+=n+12;
  }
  if(!pieces.length)return bytes;
  let raw;
  try{raw=zlib.inflateSync(Buffer.concat(pieces),{maxOutputLength:64*1024*1024});}catch{return bytes;}
  const packed=zlib.deflateSync(raw,{level:9});
  if(packed.length+12>=end-start)return bytes;
  if(!zlib.inflateSync(packed).equals(raw))throw Error('PNG round trip failed');
  const chunk=Buffer.alloc(packed.length+12);
  chunk.writeUInt32BE(packed.length);chunk.write('IDAT',4);packed.copy(chunk,8);
  chunk.writeUInt32BE(zlib.crc32(chunk.subarray(4,-4)),chunk.length-4);
  return Buffer.concat([bytes.subarray(0,start),chunk,bytes.subarray(end)]);
}
export function prepareAsset(file,{work,bytes=fs.readFileSync(file)}={}){
  if(/\.png$/i.test(file))return png(bytes);
  if(!/\.(mp4|m4a)$/i.test(file)||movieLayout(bytes)!=='tail')return bytes;
  if(!work)throw Error('A build scratch directory is required');
  fs.mkdirSync(work,{recursive:true});
  const dest=path.join(work,'front-'+randomUUID()+path.extname(file));
  try{
    const original=info(file),before=packets(file);
    ff(['-i',file,'-map','0','-map_metadata','0','-c','copy','-movflags','+faststart','-n',dest]);
    const result=fs.readFileSync(dest);
    if(movieLayout(result)!=='front'||packets(dest)!==before||original!==info(dest)||sha(fs.readFileSync(file))!==sha(bytes))
      throw Error('Fast start changed stream data or timing: '+path.basename(file));
    return result;
  }finally{fs.rmSync(dest,{force:true});}
}

// Legacy build adapters may produce loose media. Never alter a file with a
// detected digest binding, a linked original or a versioned filename.
export function prepareBuiltMedia(runtime,work){
  const files=[],texts=[],result={checked:0,moved:[],bound:[]};
  function walk(dir){
    for(const e of fs.readdirSync(dir,{withFileTypes:true})){
      if(e.isSymbolicLink()||e.name==='v')continue;
      const f=path.join(dir,e.name);
      if(e.isDirectory())walk(f);
      else if(e.isFile()&&/\.(mp4|m4a)$/i.test(f))files.push(f);
      else if(e.isFile()&&/\.(html|js|json|css|xml|txt)$/i.test(f))texts.push(f);
    }
  }
  if(fs.realpathSync(runtime)!==path.resolve(runtime))throw Error('Linked runtime');
  walk(runtime);
  const todo=[];
  for(const f of files){
    result.checked++;
    const bytes=fs.readFileSync(f),layout=movieLayout(bytes);
    if(layout==='front'||layout==='invalid')continue;
    const name=path.relative(runtime,f),hash=sha(bytes);
    if(layout==='fragmented'||fs.statSync(f).nlink>1||/[.-][a-f0-9]{8,}\./i.test(name)||
      texts.some(t=>fs.readFileSync(t,'utf8').toLowerCase().includes(hash.slice(0,16))))result.bound.push(name);
    else todo.push(f);
  }
  if(result.bound.length)throw Error('Prepare media before computing revisions or manifests with prepareAsset: '+result.bound.join(', '));
  for(const f of todo){
    const bytes=prepareAsset(f,{work});
    const tmp=path.join(work,randomUUID()+'.tmp');
    try{fs.writeFileSync(tmp,bytes,{flag:'wx'});fs.renameSync(tmp,f);}finally{fs.rmSync(tmp,{force:true});}
    result.moved.push(path.relative(runtime,f));
  }
  return result;
}
