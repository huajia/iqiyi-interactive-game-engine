import test from 'node:test';import assert from 'node:assert/strict';
import {ContinuousMediaSession} from '../src/continuous-media-session.mjs';
class Media extends EventTarget{
 constructor(){super();this.attrs=new Map();this.muted=false;this.plays=0;this.pauses=0;this.loads=0;}
 get attributes(){return[...this.attrs].map(([name,value])=>({name,value}));}
 setAttribute(n,v){this.attrs.set(n,v);}removeAttribute(n){this.attrs.delete(n);}replaceWith(other){this.replacedBy=other;}
 play(){this.plays++;return Promise.resolve();}pause(){this.pauses++;}load(){this.loads++;}
}
class Doc extends EventTarget{
 constructor(){super();this.nodes=[new Media()];this.body={append(){}};}
 querySelectorAll(){return this.nodes;}createElement(){return new Media();}
}
const make=options=>new ContinuousMediaSession({document:new Doc(),activationURL:'https://local.test/activation.mp4',makeAudio:()=>new Media(),...options});

test('trusted input starts all pooled elements synchronously; repeated adoption keeps exact elements',async()=>{
 const session=make(),players=session.pool.slice();session.activate({isTrusted:false});assert.equal(players[0].plays,0);
 session.activate({isTrusted:true});assert.ok(players.every(p=>p.plays===1));
 await Promise.all(players.map(p=>session.waitActivation(p)));assert.equal(session.snapshot().activated,2);
 const nodes=[new Media(),new Media()];session.adopt({querySelectorAll:()=>nodes});
 assert.equal(nodes[0].replacedBy,players[0]);assert.equal(nodes[1].replacedBy,players[1]);assert.deepEqual(session.pool,players);
 session.dispose();
});
test('late activation cannot reprepare a disposed controller or mark a closed session ready',async()=>{
 const session=make();let resolve,after=0;session.pool[0].play=()=>new Promise(r=>{resolve=r;});
 const controller={beforeActivation(){},afterActivation(){after++;},dispose(){}};
 session.attach(session.pool[0],controller);session.activate({isTrusted:true});const pending=session.waitActivation(session.pool[0]);
 session.dispose();resolve();await pending;assert.equal(after,0);assert.equal(session.snapshot().activated,0);
});
test('claim release is idempotent and a subsequent scene reuses the same audio element',()=>{
 const session=make({audioCount:1}),a=session.claimAudio({}),media=a.audio;
 assert.throws(()=>session.claimAudio({}),/exhausted/);a.release();a.release();
 const b=session.claimAudio({});assert.equal(b.audio,media);session.dispose();assert.throws(()=>session.claimAudio({}),/disposed/);
});
test('trusted input does not call play repeatedly on already playing video or dialogue',()=>{
 const session=make(),owner={state:'playing',paused:false,attempt(){throw Error('must not restart speech');}},claim=session.claimAudio(owner);owner.current=claim.audio;
 session.attach(session.pool[0],{active:true,state:'playing',unlock(){throw Error('must not disturb playing video');},dispose(){}});
 session.activate({isTrusted:true});assert.equal(owner.current.plays,0);session.dispose();
});
