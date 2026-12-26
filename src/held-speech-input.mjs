import {OfficialAudioInput} from './official-audio-input.mjs';

// One hold owns one official capture. It never retries permission requests,
// records files, uploads speech, or submits gameplay on silence.
export class HeldSpeechInput {
 constructor(capabilities,{makeInput=()=>new OfficialAudioInput(capabilities),constraints={echoCancellation:true,noiseSuppression:true,autoGainControl:false}}={}){
  this.makeInput=makeInput;this.constraints=constraints;this.ready=false;this.closed=true;
 }
 get stream(){return this.input?.stream;}
 async start({signal}={}){
  if(this.ready&&!this.closed)return this;
  if(this.pending)return this.pending;
  this.closed=false;this.ready=false;
  const controller=new AbortController(),input=this.makeInput();this.controller=controller;this.input=input;
  const cancel=()=>this.dispose();signal?.addEventListener('abort',cancel,{once:true});
  this.unlink=()=>signal?.removeEventListener('abort',cancel);
  if(signal?.aborted){cancel();throw signal.reason??new DOMException('Speech capture cancelled','AbortError');}
  const active=()=>!controller.signal.aborted&&this.input===input;
  let rejectStopped;
  const stopped=new Promise((_,reject)=>{rejectStopped=()=>reject(controller.signal.reason??new DOMException('Speech capture cancelled','AbortError'));controller.signal.addEventListener('abort',rejectStopped,{once:true});});
  const preparation=(async()=>{
   try{
    await input.start({signal:controller.signal});
    if(!active()){input.dispose();throw new DOMException('Speech capture cancelled','AbortError');}
    // Constraint support is optional; capture ownership and readiness are not.
    await Promise.all((input.stream?.getAudioTracks()||[]).map(track=>Promise.resolve().then(()=>track.applyConstraints?.(this.constraints)).catch(()=>{})));
    if(!active()){input.dispose();throw new DOMException('Speech capture cancelled','AbortError');}
    this.ready=true;return this;
   }catch(error){if(this.input===input)this.dispose();else input.dispose();throw error;}
  })();
  this.pending=Promise.race([preparation,stopped]).finally(()=>{
   controller.signal.removeEventListener('abort',rejectStopped);if(this.controller===controller)this.pending=null;
  });
  return this.pending;
 }
 sample(){return this.ready&&!this.closed?this.input.sample():0;}
 dispose(){
  this.closed=true;this.ready=false;this.unlink?.();this.unlink=null;
  this.controller?.abort();this.input?.dispose();this.input=null;this.pending=null;
 }
}

export function heldSpeechAccepted({cancelled=false,ready=false,voicedSeconds=0}={},minimumSeconds){
 if(!Number.isFinite(minimumSeconds)||minimumSeconds<0)throw new TypeError('Explicit minimum speech duration is required');
 return !cancelled&&ready&&Number.isFinite(voicedSeconds)&&voicedSeconds>=minimumSeconds;
}
