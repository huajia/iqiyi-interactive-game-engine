import test from 'node:test';import assert from 'node:assert/strict';
import {ContinuousSceneHost} from '../src/continuous-scene-host.mjs';
const fixture=()=>{
 const doc=new EventTarget(),view=Object.assign(new EventTarget(),{location:{href:'https://example.test/upload/a/index.html'}});
 let released=0;const media={controllers:new Map(),dispose(){released++;},snapshot:()=>({players:2})};
 return{doc,view,media,get released(){return released;}};
};
test('continuous scene routes stay in their explicit work directory and never intercept other links',()=>{
 const f=fixture(),host=new ContinuousSceneHost({...f,document:f.doc,window:f.view,routes:['index','second']});
 assert.equal(host.accepts(new URL('https://example.test/upload/a/second.html?from=index')),true);
 for(const url of['https://example.test/upload/b/second.html','https://example.test/upload/a/third.html','https://elsewhere.test/upload/a/second.html'])assert.equal(host.accepts(new URL(url)),false);
 host.dispose();assert.equal(f.released,1);
});
test('real document exit disposes the scene and persistent media exactly once, BFCache does not',()=>{
 const f=fixture(),host=new ContinuousSceneHost({...f,document:f.doc,window:f.view,routes:['index','second']});
 let retired=0,pagehide=0;host.scope.own(()=>retired++);f.view.addEventListener('pagehide',()=>pagehide++);
 const cached=new Event('pagehide');Object.defineProperty(cached,'persisted',{value:true});f.view.dispatchEvent(cached);assert.equal(retired,0);
 f.view.dispatchEvent(new Event('pagehide'));assert.equal(retired,1);assert.equal(f.released,1);assert.equal(pagehide,2);host.dispose();assert.equal(f.released,1);
 assert.equal(host.scope.signal.aborted,true);assert.equal(host.persistent.listeners.length,0);
});
