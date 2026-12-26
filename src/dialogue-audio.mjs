const filter=(context,type,frequency,q=.707)=>{const node=context.createBiquadFilter();node.type=type;node.frequency.value=frequency;node.Q.value=q;return node;};
export function createEarpieceAudio(context,destination){
 const high=filter(context,'highpass',420),presence=filter(context,'peaking',1700,1.1),low=filter(context,'lowpass',3200),compressor=context.createDynamicsCompressor(),output=context.createGain();
 presence.gain.value=2.5;compressor.threshold.value=-23;compressor.knee.value=15;compressor.ratio.value=3.2;compressor.attack.value=.006;compressor.release.value=.11;
 output.gain.value=.42;high.connect(presence).connect(low).connect(compressor).connect(output).connect(destination);
 return{input:high,dispose(){for(const node of[high,presence,low,compressor,output])node.disconnect();}};
}
export function createMuffledDoorAudio(context,{baked=false}={}){
 // Processed tracks already contain the door occlusion. Keep spatial gain and
 // panning live without applying the same low-pass filters a second time.
 if(baked){const input=context.createGain();return{input,output:input,filters:[],dispose(){input.disconnect();}};}
 const high=filter(context,'highpass',140),low=filter(context,'lowpass',1100),second=filter(context,'lowpass',1550);
 high.connect(low).connect(second);
 return{input:high,output:second,filters:[high,low,second],dispose(){for(const node of[high,low,second])node.disconnect();}};
}
export function approachDoorGain(previous,target,dt){
 const seconds=target>previous ? .42 : .32;
 const value=target+(previous-target)*Math.exp(-Math.max(0,dt)/seconds);
 return target===0&&value<.0005?0:value;
}
