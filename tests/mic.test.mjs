import {test} from 'node:test';
import assert from 'node:assert/strict';
import {MicLeveler, detection, captureProcessor} from '../src/lib/mic.ts';

const tone = amplitude => Float32Array.from({length:256}, (_, i) => amplitude * Math.sin(i * 2*Math.PI*250/16000));
test('boosts very quiet input and clamps a sudden loud syllable immediately', () => {
  const leveler = new MicLeveler();
  for (let i=0; i<100; i++) assert.equal(leveler.process(tone(0),true,false,true).speaking,false);
  let frame;
  for (let i=0; i<8; i++) frame = leveler.process(tone(0.0006),true,false,true);
  assert.ok(frame.speaking && frame.gain > 15 && !frame.muted);
  assert.ok(leveler.process(tone(1),true,false,true).gain <= 0.92);
  assert.equal(leveler.process(tone(0.00001),true,false,true).muted,false);
});
test('barge-in respects the setting and does not mute soft speech during playback', () => {
  const leveler = new MicLeveler();
  assert.equal(leveler.process(tone(0.001), true,true,true).muted,false);
  assert.equal(leveler.process(tone(0.001), true,true,false).muted,true);
  assert.equal(leveler.process(tone(0.001), true,false,false).muted,false);
});
test('16 kHz worklet keeps sample order over irregular chunk boundaries', () => {
  let Mic;
  const frames=[];
  class Processor { port = {postMessage(samples){frames.push(...samples)}}; }
  new Function('AudioWorkletProcessor','registerProcessor',captureProcessor)(Processor,(_,m)=>{Mic=m});
  const mic=new Mic();
  const signal=Float32Array.from({length:16000}, (_,i)=>i/16000);
  for(let i=0;i<signal.length;i+=127) mic.process([[signal.slice(i,i+127)]]);
  assert.equal(frames.length,62*256);
  assert.deepEqual(frames,Array.from(signal.slice(0,frames.length)));
  assert.equal(mic.offset,128);
});
test('allows longer pauses with fast replies off',()=>{
  assert.equal(detection(true).silenceDurationMs,950);
  assert.equal(detection(false).silenceDurationMs,1500);
  for (const fast of [true,false]) {
    assert.equal(detection(fast).endOfSpeechSensitivity,'END_SENSITIVITY_LOW');
    assert.equal(detection(fast).startOfSpeechSensitivity,'START_SENSITIVITY_HIGH');
  }
  assert.ok(detection(false).silenceDurationMs > detection(true).silenceDurationMs);
});
