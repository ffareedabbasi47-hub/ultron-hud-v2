const test = require('node:test');
const assert = require('node:assert/strict');
const {buildSync} = require('esbuild');
const [bundle] = buildSync({entryPoints:['src/lib/liveEngine.ts'],bundle:true,platform:'node',write:false}).outputFiles;
const mod = {exports:{}};
new Function('module','exports',bundle.text)(mod,mod.exports);
test('live fallback waits for audio, runs once and cancels on stop', () => {
  const spoken = [], transcript = [];
  global.window = {setTimeout, clearTimeout, speechSynthesis: {
    cancel(){}, getVoices(){return []}, speak(u){spoken.push(u)}
  }};
  global.SpeechSynthesisUtterance = class {constructor(text){this.text=text}};
  const engine = new mod.exports.GeminiLiveEngine({
    onState(){}, onAudioLevel(){}, onTranscript(_,text){transcript.push(text.trim())}
  });
  engine.ws = {};
  engine.extraTurn = {input:'hello',answer:'Hello!'};
  engine.playSources = [{}];
  engine.playExtra();
  assert.equal(spoken.length,0);
  engine.playSources = [];
  engine.playExtra();
  engine.playExtra();
  assert.equal(spoken.length,1);
  assert.equal(transcript[0], spoken[0].text);
  engine.clearAudioQueue();
  assert.equal(engine.extraTimer,undefined);
  engine.extraTurn = {input:'hello',answer:'Haan be saale!'};
  engine.playExtra();
  assert.equal(spoken.length,1);
});
