const test = require('node:test');
const assert = require('node:assert/strict');
const {buildSync} = require('esbuild');
const [bundle] = buildSync({stdin:{contents:"export * from './src/lib/liveEngine'; export * from './src/lib/onlineVoice';", resolveDir:process.cwd()},bundle:true,platform:'node',write:false}).outputFiles;
const mod = {exports:{}};
new Function('module','exports',bundle.text)(mod,mod.exports);
const {GeminiLiveEngine, configureVoice, speakOutLoud, stopSpeaking, mainAudio} = mod.exports;
const sockets = [];
const sources = [];
global.window = {setTimeout,clearTimeout};
Object.defineProperty(window,'speechSynthesis',{get(){throw Error('Offline voice accessed')}});
global.WebSocket = class {
  constructor(){this.sent=[]; sockets.push(this);}
  send(data){this.sent.push(JSON.parse(data))}
  receive(data){this.onmessage({data:JSON.stringify(data)})}
  close(){this.closed=true}
};
global.AudioContext = class {
  currentTime = 0;
  resume(){return Promise.resolve()}
  close(){return Promise.resolve()}
  createBuffer(){return {getChannelData(){return new Float32Array(1)},duration:0.1}}
  createBufferSource(){const src={connect(){},start(){}};sources.push(src);return src;}
};
test('online-only readback waits for live audio, shares Charon and stops cleanly', () => {
  configureVoice('mock','gemini-live-1');
  const transcript=[];
  const engine=new GeminiLiveEngine({onState(){},onAudioLevel(){},onTranscript(_,t){transcript.push(t)}});
  engine.ws={};
  engine.playReminder();
  assert.equal(sockets.length,0);
  engine.playSources=[{}];
  engine.readReminder('Meeting');
  assert.equal(sockets.length,0);
  engine.playSources=[];
  engine.playReminder();
  engine.playReminder();
  assert.equal(sockets.length,1);
  const ws=sockets[0];
  ws.onopen();
  const setup=ws.sent[0].setup;
  assert.deepEqual(setup.generationConfig,mainAudio);
  assert.equal(mainAudio.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName,'Charon');
  assert.equal(setup.tools,undefined);
  assert.match(setup.systemInstruction.parts[0].text,/whisper/);
  ws.receive({setupComplete:{}});
  assert.equal(transcript.length,0);
  ws.receive({serverContent:{modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm;rate=24000',data:'AAA='}}]},turnComplete:true}});
  assert.equal(transcript.length,0);
  assert.equal(JSON.parse(ws.sent[1].realtimeInput.text).passage,'Meeting');
  sources[0].onended();
  assert.equal(engine.extraTimer,undefined);
  engine.readReminder('Meeting');
  engine.clearAudioQueue();
  assert.equal(sockets.at(-1).closed,true);
  assert.equal(engine.extraTimer,undefined);
});
test('missing key and connection error never use Windows speech',()=>{
  let errors=0,ends=0;
  const options={onError:()=>errors++,onEnd:()=>ends++};
  configureVoice('','');
  speakOutLoud('hello',options);
  configureVoice('mock','gemini-live-1');
  speakOutLoud('hi',options);
  sockets.at(-1).onerror();
  sockets.at(-1).onerror();
  stopSpeaking();
  assert.deepEqual([errors,ends],[2,2]);
});
test('first scheduled response includes the playback lead and device estimates',()=>{
  let timing;
  const engine = new GeminiLiveEngine({onAudioLevel(){},onLatency(ms){timing=ms}});
  engine.playCtx = new AudioContext();
  engine.playCtx.outputLatency = 0.012;
  engine.playCtx.baseLatency = 0.005;
  engine.awaitingFirstAudio = true;
  engine.lastUserSpeechAt = performance.now();
  engine.enqueuePcm24('AAA=');
  assert.ok(timing>=51 && timing<180);
  assert.ok(Math.abs(engine.nextPlayTime-0.135)<0.00001);
  engine.enqueuePcm24('AAA=');
  assert.ok(Math.abs(engine.nextPlayTime-0.235)<0.00001);
});

test('screen sharing skips overlapping captures and never sends a stale frame during speech', async () => {
  let tick, resolve, calls=0;
  window.setInterval=fn=>{tick=fn;return 1};
  window.ultronNative={captureScreen:()=>{calls++;return new Promise(r=>resolve=r)}};
  WebSocket.OPEN=1;
  const engine=new GeminiLiveEngine({});
  const socket=engine.ws=new WebSocket();
  socket.readyState=1;
  socket.bufferedAmount=0;
  engine.lastUserSpeechAt=-2000;
  engine.startScreenStreaming();
  const first=tick();
  await tick();
  assert.equal(calls,1);
  engine.awaitingFirstAudio=true;
  resolve('data:image/jpeg;base64,AAA=');
  await first;
  assert.equal(socket.sent.length,0);
  engine.awaitingFirstAudio=false;
  socket.bufferedAmount=60000;
  await tick();
  assert.equal(calls,1);
  socket.bufferedAmount=0;
  const next=tick();
  resolve('data:image/jpeg;base64,AAA=');
  await next;
  assert.equal(socket.sent.length,1);
});

test('sustained quiet speech cancels a playing reminder before cloud transcription', async ()=>{
  const engine=new GeminiLiveEngine({onAudioLevel(){}});
  WebSocket.OPEN=1;
  engine.ws=new WebSocket();
  engine.ws.readyState=1;
  engine.setupDone=true;
  engine.micStream={};
  const node=()=>({connect(other){return other},gain:{},frequency:{}});
  engine.micCtx={sampleRate:16000,createMediaStreamSource:node,createGain:node,
    createBiquadFilter:node,createScriptProcessor:node};
  window.setInterval=()=>1;
  await engine.attachMicPump();
  engine.extraTimer=setTimeout(()=>{},1000);
  const feed=amp=>engine.micNode.onaudioprocess({inputBuffer:{getChannelData:()=>new Float32Array(256).fill(amp)}});
  feed(.001);
  feed(0);
  for(let i=0;i<5;i++) feed(.001);
  assert.ok(engine.extraTimer);
  feed(.001);
  assert.equal(engine.extraTimer,undefined);
  assert.equal(engine.ws.sent.length,8);
  engine.playLine('online reply',false,['AAA=']);
  for(let i=0;i<12;i++) feed(.001);
  assert.ok(engine.extraTimer);
  engine.cancelReminder();
});

test('Fast mode streams before completion without a second voice, checked mode waits',async()=>{
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[]})}});
  const initial=sources.length;
  for(const fastReply of [true,false,true]){
    const engine=new GeminiLiveEngine({onState(){},onAudioLevel(){},onTranscript(){},onError(msg){throw Error(msg)}});
    await engine.connect({apiKey:'mock',model:'mock',mode:'act',streamScreen:false,fastReply});
    const ws=engine.ws;
    const before=sources.length, sessions=sockets.length;
    const packet={modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm',data:'AAA='}}]}};
    const valid=fastReply && before===initial;
    ws.receive({serverContent:{...packet,outputTranscription:{text:valid?'Gaan':'Hello!'}}});
    assert.equal(sources.length-before,0);
    ws.receive({serverContent:{...packet,outputTranscription:{text:valid?'du, bol!':' Bol!'}}});
    assert.equal(sources.length-before,valid?2:0);
    ws.receive({serverContent:{turnComplete:true}});
    assert.equal(sockets.length-sessions,valid?0:1);
    assert.equal(sources.length-before,valid?2:0);
    engine.disconnect();
  }
});

test('prepared reader sends no passage until validation and reuses its socket exactly once',()=>{
  const {prepareReader,discardReader}=mod.exports;
  configureVoice('mock','gemini-live-1');
  const count=sockets.length;
  prepareReader(false);
  prepareReader(false);
  const socket=sockets.at(-1);
  socket.onopen();
  socket.receive({setupComplete:{}});
  assert.equal(socket.sent.length,1);
  assert.equal(socket.sent[0].setup.tools,undefined);
  speakOutLoud('Validated reply',{fast:true});
  assert.equal(sockets.length,count+1);
  assert.equal(socket.sent.length,2);
  assert.equal(JSON.parse(socket.sent[1].realtimeInput.text).passage,'Validated reply');
  discardReader();
  assert.ok(!socket.closed);
  stopSpeaking();
  assert.ok(socket.closed);
});

test('interruption discards speculative setup and an unavailable reader can reconnect',()=>{
  const {prepareReader,discardReader}=mod.exports;
  prepareReader(false);
  const first=sockets.at(-1);
  discardReader();
  assert.ok(first.closed);
  assert.equal(first.sent.length,0);
  prepareReader(false);
  const failed=sockets.at(-1);
  failed.onerror();
  speakOutLoud('Fresh',{fast:true});
  const fresh=sockets.at(-1);
  assert.notEqual(failed,fresh);
  fresh.onopen();
  fresh.receive({setupComplete:{}});
  assert.equal(fresh.sent.length,2);
  stopSpeaking();
});

test('failed correction plays the buffered online audio once and cancellation stays silent',()=>{
  configureVoice('mock','gemini-live-1');
  const engine=new GeminiLiveEngine({onState(){},onAudioLevel(){},onError:assert.fail});
  engine.ws={};
  engine.playCtx=new AudioContext();
  const before=sources.length;
  engine.playLine('first',false,['AAA=']);
  sockets.at(-1).onerror();
  assert.equal(sources.length,before+1);
  assert.equal(engine.extraTimer,undefined);
  engine.playLine('second',false,['AAA=']);
  engine.cancelReminder();
  sockets.at(-1).onerror();
  assert.equal(sources.length,before+1);
});
test('no replay after the online reader has already started',()=>{
  configureVoice('mock','gemini-live-1');
  let errors=0;
  const engine=new GeminiLiveEngine({onState(){},onAudioLevel(){},onError(){errors++}});
  engine.ws={};
  engine.playCtx=new AudioContext();
  const before=sources.length;
  engine.playLine('test',false,['AAA=']);
  const socket=sockets.at(-1);
  socket.onopen();
  socket.receive({setupComplete:{}});
  socket.receive({serverContent:{modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm',data:'AAA='}}]}}});
  socket.onerror();
  assert.equal(sources.length,before+1);
  assert.equal(errors,1);
});

test('Fast replies validate once as soon as both final signals arrive, in either order',async()=>{
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[]})}});
  for (const audioFirst of [true,false]) {
    const transcript=[],timings=[];
    const engine=new GeminiLiveEngine({onState(){},onAudioLevel(){},onLatency:ms=>timings.push(ms),
      onTranscript:(role,text)=>transcript.push(text),onError:assert.fail});
    await engine.connect({apiKey:'mock',model:'mock',mode:'act',streamScreen:false,fastReply:true});
    const ws=engine.ws;
    engine.lastUserSpeechAt=performance.now();
    engine.awaitingFirstAudio=true;
    const frame={modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm',data:'AAA='}}]}};
    ws.receive({serverContent:{...frame,outputTranscription:{text:'Hello!'}}});
    const reader=sockets.at(-1);
    reader.onopen();
    reader.receive({setupComplete:{}});
    const signals=[{generationComplete:true},{outputTranscription:{finished:true}}];
    if(!audioFirst) signals.reverse();
    ws.receive({serverContent:signals[0]});
    assert.equal(reader.sent.length,1);
    ws.receive({serverContent:signals[1]});
    assert.equal(reader.sent.length,2);
    assert.equal(transcript.length,1);
    reader.receive({serverContent:{...frame,turnComplete:true}});
    assert.equal(timings.length,1);
    assert.ok(timings[0]>=45);
    ws.receive({serverContent:{turnComplete:true}});
    assert.equal(transcript.length,1);
    assert.equal(reader.sent.length,2);
    engine.disconnect();
  }
});

test('ordinary Fast chat starts in one Live session and keeps the next word across reconnects',async()=>{
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[]})}});
  window.ultronNative={pcExec:()=>assert.fail('unexpected PC action')};
  WebSocket.OPEN=1;
  const words='gaandu bhosdk jhaatu gandmare loude saale chutiye bakchod kamine dalle'.split(' ');
  let previous;
  for(let n=0;n<2;n++){
    const engine=new GeminiLiveEngine({onState(){},onAudioLevel(){},onTranscript(){},onError:assert.fail});
    await engine.connect({apiKey:'mock',model:'mock',mode:'act',streamScreen:false,fastReply:true});
    const ws=engine.ws;
    ws.readyState=1;
    await ws.onopen();
    const setup=ws.sent[0].setup;
    const prompt=setup.systemInstruction.parts[0].text;
    assert.match(prompt,/bina tool ke/);
    assert.doesNotMatch(prompt,/casual ek baar bula/);
    const first=prompt.match(/agla lafz ho: (\w+)/)[1];
    if(previous) assert.equal(first,words[(words.indexOf(previous)+1)%10]);
    previous=first;
    const before=sources.length, connections=sockets.length;
    ws.receive({serverContent:{inputTranscription:{text:'hello'}}});
    ws.receive({serverContent:{outputTranscription:{text:first+', bol!'},modelTurn:{parts:[{inlineData:{mimeType:'audio/pcm',data:'AAA='}}]}}});
    assert.equal(sources.length,before+1);
    assert.equal(sockets.length,connections);
    assert.equal(ws.sent.length,1);
    ws.receive({serverContent:{turnComplete:true}});
    engine.disconnect();
  }
});
