import test from 'node:test';
import assert from 'node:assert/strict';
import {HeldSpeechInput,heldSpeechAccepted} from '../src/held-speech-input.mjs';
import {bindHoldToSpeak} from '../src/hold-to-speak.mjs';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
class Button extends EventTarget{disabled=false;hidden=false;setPointerCapture(){}}
const fire=(target,type,props={})=>{const e=new Event(type,{cancelable:true});Object.assign(e,props);target.dispatchEvent(e);};
test('capture waits for official authorization and constraints, samples only when ready and releases once hold ends',async()=>{
 let constraints=0,opens=0,stops=0;
 const input={start:async()=>{opens++;},sample:()=>.4,dispose:()=>stops++,stream:{getAudioTracks:()=>[{applyConstraints:async c=>{assert.equal(c.echoCancellation,true);constraints++;}}]}};
 const capture=new HeldSpeechInput(null,{makeInput:()=>input});assert.equal(capture.sample(),0);
 await capture.start();assert.equal(capture.ready,true);assert.equal(capture.sample(),.4);assert.equal(capture.stream,input.stream);
 await capture.start();assert.equal(opens,1);assert.equal(constraints,1);capture.dispose();assert.equal(capture.sample(),0);assert.ok(stops>=1);
});
test('release during pending permission returns promptly; a late official stream is stopped and never becomes ready',async()=>{
 let grant,stops=0;const input={start:()=>new Promise(resolve=>grant=resolve),dispose:()=>stops++,sample:()=>1};
 const capture=new HeldSpeechInput(null,{makeInput:()=>input});const opening=capture.start();capture.dispose();
 await assert.rejects(opening,{name:'AbortError'});grant();await tick();assert.equal(capture.ready,false);assert.equal(capture.sample(),0);assert.ok(stops>=2);
});
test('permission errors never retry themselves and unsupported constraints do not block an authorized stream',async()=>{
 let calls=0;const denied=new HeldSpeechInput(null,{makeInput:()=>({start:async()=>{calls++;throw Error('denied');},dispose(){}})});
 await assert.rejects(denied.start());assert.equal(calls,1);assert.equal(denied.ready,false);
 const input={start:async()=>{},dispose(){},sample:()=>.2,stream:{getAudioTracks:()=>[{applyConstraints:()=>{throw Error('unsupported');}}]}};
 const granted=new HeldSpeechInput(null,{makeInput:()=>input});await granted.start();assert.equal(granted.sample(),.2);granted.dispose();
});
test('external cancellation while configuring a stream never leaks ready state into a later hold',async()=>{
 let finish;const controller=new AbortController(),capture=new HeldSpeechInput(null,{makeInput:()=>({start:async()=>{},dispose(){},sample:()=>1,stream:{getAudioTracks:()=>[{applyConstraints:()=>new Promise(resolve=>finish=resolve)}]}})});
 const starting=capture.start({signal:controller.signal});await tick();controller.abort();await assert.rejects(starting,{name:'AbortError'});finish();await tick();assert.equal(capture.ready,false);
});
test('held submission requires explicit minimum voiced duration, readiness and release without cancellation',()=>{
 assert.equal(heldSpeechAccepted({ready:true,voicedSeconds:.3},.28),true);
 for(const params of[{ready:false,voicedSeconds:1},{ready:true,voicedSeconds:0},{ready:true,voicedSeconds:NaN},{ready:true,voicedSeconds:1,cancelled:true}])assert.equal(heldSpeechAccepted(params,.28),false);
 assert.throws(()=>heldSpeechAccepted({ready:true,voicedSeconds:1}),/Explicit/);
});
test('clicks and short taps never start capture; one upward swipe simulates exactly one explicit response',async()=>{
 const button=new Button(),surface=new Button(),events=[];
 const binding=bindHoldToSpeak(button,{surface,start:()=>events.push('start'),end:e=>events.push(e.cancelled?'cancel':'end'),swipe:()=>events.push('swipe')});
 fire(button,'click');fire(button,'pointerdown',{pointerId:1,clientX:10,clientY:90});fire(button,'pointerup',{pointerId:1,clientX:10,clientY:90});assert.deepEqual(events,[]);
 fire(surface,'pointerdown',{pointerId:2,clientX:10,clientY:90});fire(surface,'pointermove',{pointerId:2,clientX:11,clientY:30});fire(surface,'pointerup',{pointerId:2,clientX:11,clientY:20});assert.deepEqual(events,['swipe']);binding.dispose();
});
test('long hold cancels on pointer loss or window blur; keyboard swipe does not submit twice',async()=>{
 const button=new Button(),environment=new EventTarget(),events=[];
 const binding=bindHoldToSpeak(button,{environment,start:()=>events.push('start'),end:e=>events.push(e.cancelled?'cancel':'end'),swipe:()=>events.push('swipe'),holdDelayMs:0});
 fire(button,'pointerdown',{pointerId:1,clientX:0,clientY:0});await new Promise(resolve=>setTimeout(resolve,5));fire(environment,'blur');assert.deepEqual(events,['start','cancel']);
 fire(button,'keydown',{key:'Enter'});fire(button,'keydown',{key:'ArrowUp'});fire(button,'keydown',{key:'ArrowUp'});fire(button,'keyup',{key:'Enter'});assert.deepEqual(events,['start','cancel','start','cancel','swipe']);binding.dispose();
});
