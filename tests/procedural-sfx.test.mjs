import test from 'node:test';
import assert from 'node:assert/strict';
import {renderProceduralSfx,encodePCM16Wav} from '../src/procedural-sfx.mjs';
test('short impact effect has a reproducible bounded PCM envelope',()=>{
  const recipe={layers:[{seconds:.04,noise:.8,frequency:100}]};
  const a=renderProceduralSfx(recipe,{seed:4}),b=renderProceduralSfx(recipe,{seed:4});
  assert.deepEqual(a.samples,b.samples);
  assert.ok(a.peak>0&&a.peak<=1);
  assert.equal(a.samples.at(-1),0);
  assert.equal(encodePCM16Wav(a.samples,a.sampleRate).length,44+2*a.samples.length);
});
