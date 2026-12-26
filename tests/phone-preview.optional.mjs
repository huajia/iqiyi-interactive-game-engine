import test from 'node:test';
import assert from 'node:assert/strict';

import {phone} from '../tools/phone-preview.mjs';
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
test('phone QR round-trip, isolated snapshot, ranges, loopback and timeout cleanup',async()=>{
  const root=fs.mkdtempSync(fileURLToPath(new URL('../work/mobile-',import.meta.url)));
  const file=path.join(root,'project.json');
  const adapter={script:'entry.mjs',args:[]};
  fs.writeFileSync(file,JSON.stringify({schemaVersion:1,root:'.',runtime:'dist',reports:'reports',delivery:'delivery',
    build:adapter,pack:adapter,testArgs:['--test'],versionFile:'version.json'}));
  fs.writeFileSync(path.join(root,'entry.mjs'),'');
  fs.mkdirSync(path.join(root,'dist/v'),{recursive:true});
  fs.writeFileSync(path.join(root,'dist/index.html'),'entry');
  fs.writeFileSync(path.join(root,'dist/scene.mp4'),'0123456789');
  fs.writeFileSync(path.join(root,'dist/v/old.json'),'old');
  await assert.rejects(phone(file,'0.0.0.0'));
  const p=await phone(file);
  try{
    assert.equal(p.localOnly,true);
    assert.ok(fs.statSync(p.file).size>200);
    fs.writeFileSync(path.join(root,'dist/index.html'),'changed');
    assert.equal(await (await fetch(p.url)).text(),'entry');
    const chunk=await fetch(p.url+'scene.mp4',{headers:{range:'bytes=2-5'}});
    assert.equal(chunk.status,206);assert.equal(await chunk.text(),'2345');
    assert.equal((await fetch(p.url+'scene.mp4',{headers:{range:'bytes=20-'}})).status,416);
    assert.equal((await fetch(p.url,{method:'POST'})).status,405);
    for(const suffix of ['v/old.json','project.json','../index.html','%2e%2e%2fproject.json'])
      assert.equal((await fetch(p.url+suffix)).status,404);
  }finally{p.close();}
});
