import test from 'node:test';
import assert from 'node:assert/strict';
import {createMediaCache} from '../src/media-cache.mjs';
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('two background cache downloads preserve a foreground slot and wait for all bytes',async()=>{
 const starts=[],release=new Map();
 const cache=createMediaCache({files:{}},{namespace:'concurrency-check',baseURL:'https://example.test/',cacheStorage:null,concurrency:3,backgroundConcurrency:2,fetcher:async file=>{
  starts.push(file);await new Promise(resolve=>release.set(file,resolve));return new Response('ready');
 }});
 const pending=['a','b','c'].map(file=>cache.ensure(file,{priority:10}));
 await tick();assert.deepEqual(starts,['a','b']);
 const current=cache.ensure('current',{priority:0});
 await tick();assert.deepEqual(starts,['a','b','current']);
 release.get('a')();await tick();await tick();assert.ok(starts.includes('c'));
 for(const file of ['b','c','current'])release.get(file)();
 await Promise.all([...pending,current]);cache.dispose();
});

test('cache uses adaptive background downloads by default and rejects configurations without a foreground slot',()=>{
 const cache=createMediaCache({files:{}},{namespace:'default',cacheStorage:null});
 assert.equal(cache.pipeline.backgroundConcurrency,2);assert.equal(cache.pipeline.concurrency,3);assert.ok(cache.snapshot().adaptiveDownloads);cache.dispose();
 assert.throws(()=>createMediaCache({files:{}},{namespace:'bad',concurrency:3,backgroundConcurrency:3}),/Invalid resource concurrency/);
});

test('runtime limit changes start more work and a reduction leaves active transfers intact',async()=>{
 const starts=[],release=new Map();
 const cache=createMediaCache({files:{}},{namespace:'adaptive-concurrency-check',baseURL:'https://example.test/',cacheStorage:null,adaptiveDownloads:false,fetcher:async file=>{
  starts.push(file);await new Promise(resolve=>release.set(file,resolve));return new Response('ready');
 }});
 const pending=['a','b','c','d'].map(file=>cache.ensure(file,{priority:10}));
 await tick();assert.deepEqual(starts,['a']);
 cache.pipeline.setConcurrency({concurrency:4,backgroundConcurrency:3});await tick();
 assert.deepEqual(starts,['a','b','c']);
 cache.pipeline.setConcurrency({concurrency:3,backgroundConcurrency:1});
 release.get('a')();release.get('b')();await tick();await tick();assert.equal(starts.length,3);
 release.get('c')();await tick();await tick();assert.equal(starts.at(-1),'d');
 release.get('d')();await Promise.all(pending);cache.dispose();
});

test('transfer telemetry measures network attempts and excludes reusable memory hits',async()=>{
 const rows=[];
 const cache=createMediaCache({files:{}},{namespace:'network-telemetry-check',baseURL:'https://example.test/',cacheStorage:null,onTransfer:r=>rows.push(r),fetcher:async()=>new Response('ready')});
 await cache.ensure('a',{priority:10});await cache.ensure('a',{priority:10});
 assert.deepEqual(rows.map(r=>r.phase),['start','complete']);
 assert.equal(rows[1].bytes,5);assert.equal(rows[1].priority,10);assert.ok(rows[1].elapsedMs>=0);cache.dispose();
});
