import test from 'node:test';import assert from 'node:assert/strict';
import {CinematicPlayer} from '../src/cinematic-player.mjs';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
class Video extends EventTarget{
 currentTime=0;readyState=2;videoWidth=16;videoHeight=16;hidden=true;loads=0;plays=0;muted=false;
 style={setProperty:(name,value)=>{this.style[name]=value;}};frames=new Map();nextFrame=0;
 constructor(){super();this.ownerDocument=Object.assign(new EventTarget(),{hidden:false,createElement:()=>({style:{},setAttribute(){},getContext:()=>({drawImage(){}}),remove(){this.isConnected=false;}})});}
 after(canvas){canvas.isConnected=true;}pause(){}removeAttribute(){}load(){}
 play(){this.plays++;return Promise.resolve();}
 requestVideoFrameCallback(fn){const id=++this.nextFrame;this.frames.set(id,fn);return id;}
 cancelVideoFrameCallback(id){this.frames.delete(id);}
 frame(time){this.currentTime=time;for(const[id,fn]of[...this.frames]){this.frames.delete(id);fn(0,{mediaTime:time});}}
}
const fixture=options=>{const video=new Video();let loads=0;const player=new CinematicPlayer(video,{sourceFor:()=> 'blob:verified',prepare:async()=>{loads++;return true;},...options});return{video,player,loads:()=>loads};};
function layout(t){const old=globalThis.getComputedStyle;globalThis.getComputedStyle=()=>({objectFit:'cover',objectPosition:'50% 50%',zIndex:'3'});t.after(()=>{globalThis.getComputedStyle=old;});}

test('prepared bytes and resolved play promise are not a presented frame',async t=>{
 layout(t);const {video,player}=fixture();await player.prepareRequired('scene.mp4');const start=player.start();await flush();
 assert.equal(player.state,'starting');assert.equal(video.style.opacity,'0');assert.equal(player.cover.isConnected,true);
 video.frame(.04);assert.equal(await start,true);assert.equal(player.state,'playing');assert.equal(video.style.opacity,'1');assert.equal(player.cover.isConnected,false);player.dispose();
});
test('pending autoplay retries muted without decoder reload or premature completion',async t=>{
 layout(t);t.mock.timers.enable({apis:['setTimeout']});const {video,player,loads}=fixture();
 video.play=function(){this.plays++;return this.muted?Promise.resolve():new Promise(()=>{});};
 await player.prepareRequired('scene.mp4');const start=player.start();await flush();t.mock.timers.tick(1600);await flush();
 assert.equal(loads(),1);assert.equal(player.state,'awaiting-play');assert.equal(player.cover.isConnected,true);
 video.frame(.04);assert.equal(await start,true);assert.equal(video.plays,2);player.dispose();
});
test('paused or reset presentation callbacks cannot reveal an old scene',async t=>{
 layout(t);const {video,player}=fixture();await player.prepareRequired('scene.mp4');const start=player.start();await flush();
 const old=[...video.frames.values()][0];player.setPaused(true);assert.equal(await start,false);
 old(0,{mediaTime:.04});assert.equal(video.style.opacity,'0');assert.equal(player.state,'paused');player.reset();player.dispose();
});
test('a genuine decoder error freezes the last frame and resumes its exact position',async t=>{
 layout(t);const {video,player,loads}=fixture();await player.prepareRequired('scene.mp4');const start=player.start();await flush();video.frame(2);await start;
 video.dispatchEvent(new Event('timeupdate'));video.dispatchEvent(new Event('error'));await flush();
 assert.equal(loads(),2);assert.equal(player.cover.isConnected,true);assert.equal(video.currentTime,2);
 video.frame(2.04);assert.equal(player.state,'playing');assert.equal(player.cover.isConnected,false);player.dispose();
});
test('only native ended after presented playback grants story completion',async t=>{
 layout(t);let finishes=0;const {video,player}=fixture({onFinish:()=>finishes++});await player.prepareRequired('scene.mp4');const start=player.start();await flush();
 video.dispatchEvent(new Event('ended'));assert.equal(finishes,0);video.frame(.04);await start;
 video.dispatchEvent(new Event('ended'));video.dispatchEvent(new Event('ended'));assert.equal(finishes,1);assert.equal(player.cover.isConnected,true);player.dispose();
});
test('unready required media rejects preparation; reset cancels a pending start',async t=>{
 layout(t);const {player}=fixture({prepare:async()=>false});await assert.rejects(player.prepareRequired('scene.mp4'));player.dispose();
 const f=fixture();await f.player.prepareRequired('scene.mp4');const pending=f.player.start();await flush();f.player.reset();assert.equal(await pending,false);assert.equal(f.video.frames.size,0);f.player.dispose();
});
test('a frame discarded after preparation recovers and notifies story start exactly once',async t=>{
 layout(t);let starts=0;const {video,player}=fixture({onStart:()=>starts++,prepare:async(v)=>{v.readyState=2;return true;}});
 await player.prepareRequired('scene.mp4');video.readyState=1;
 const pending=player.start();await flush();assert.equal(starts,1);
 video.frame(.04);assert.equal(await pending,true);video.dispatchEvent(new Event('error'));await flush();video.frame(.08);
 assert.equal(starts,1);player.dispose();
});
