import {test} from 'node:test';
import assert from 'node:assert/strict';
import { taskTaunt, setBanterFromSpeech, attachRoastCue } from '../src/lib/roast.ts';
test('task banter, cooldown, failure and quiet mode', () => {
  assert.ok(taskTaunt('open_app', {}, 0));
  assert.equal(taskTaunt('open_app', {}, 100), undefined);
  assert.equal(taskTaunt('sleep_ultron', {}, 6000), undefined);
  assert.match(attachRoastCue('open_app', {}, {ok:false})._mandatory_reply_style, /Failure/);
  setBanterFromSpeech('mazaak band');
  assert.equal(taskTaunt('open_app', {}, 8000), undefined);
  assert.deepEqual(attachRoastCue('open_app', {}, {ok:true}), {ok:true});
  setBanterFromSpeech('roast on');
  assert.ok(taskTaunt('windows_setting', {action:'go_home'}, 9000));
});
test('office tasks rotate contextual jokes and finish without a follow-up', () => {
  setBanterFromSpeech('roast on');
  const cue = () => attachRoastCue('office_edit_word', {}, {ok:true})._mandatory_reply_style;
  const first = cue();
  assert.match(first, /agla kaam mat pooch/);
  assert.ok(bank.office_word.some(line => first.endsWith(line)));
  assert.notEqual(first, cue());
});
import {bank, crushJokes, slangGroups} from '../src/lib/banterBank.ts';
import {requestedRoast} from '../src/lib/roast.ts';
test('200 unique lines including 25 fictional crush jokes', () => {
  setBanterFromSpeech('roast on');
  const all = Object.values(bank).flat();
  assert.equal(new Set([...all,...slangGroups.flat(),...crushJokes]).size, 200);
  assert.ok(all.every(x => !x.includes('undefined')));
  assert.equal(new Set(crushJokes).size, 25);
  assert.equal(requestedRoast('mera breakup hua'), undefined);
  assert.equal(new Set(Array.from({length:25}, () => requestedRoast('crush roast'))).size, 25);
  assert.ok(crushJokes.includes(requestedRoast('ब्रेकअप रोस्ट कर')));
  assert.ok(Object.values(bank).flat().includes(requestedRoast('roast me')));
  setBanterFromSpeech('mazaak band');
  assert.equal(requestedRoast('personal roast'), undefined);
});
test('direct gaali requests rotate separately from roasts and obey off', () => {
  setBanterFromSpeech('gaali on');
  const first = requestedRoast('bhai gaali de');
  assert.ok(first);
  assert.notEqual(first, requestedRoast('गाली दे'));
  assert.equal(requestedRoast('gaali mat de'), undefined);
  assert.match(attachRoastCue('office_word', {}, {ok:true})._mandatory_reply_style, /Koi joke/);
  assert.ok(Object.values(bank).flat().includes(requestedRoast('roast me')));
  setBanterFromSpeech('गाली बंद');
  assert.equal(requestedRoast('gaali de'), undefined);
  assert.equal(taskTaunt('open_app', {}, 50000), undefined);
});
import {dostStyle, setTone} from '../src/lib/roast.ts';
test('Gaalibaaz keeps ordinary task feedback contextual and switches back to plain', () => {
  setTone('off');
  assert.equal(setBanterFromSpeech('gaalibaaz on'), 'mixed');
  const lines = Array.from({length:8}, (_,i) => taskTaunt('open_app', {}, 60000 + i*6000));
  assert.equal(lines.filter(line => crushJokes.includes(line)).length, 0);
  assert.ok(lines.every(line => bank.open_app.some(x => x.slice(x.indexOf(',')) === line.slice(line.indexOf(',')))));
  assert.equal(new Set(lines).size, 8);
  assert.match(dostStyle(), /Gaalibaaz ON/);
  assert.equal(setBanterFromSpeech('Gaalibaaz off'), 'off');
  assert.equal(taskTaunt('open_app', {}, 200000), undefined);
  assert.deepEqual(attachRoastCue('open_app', {}, {ok:true}), {ok:true});
  assert.equal(setBanterFromSpeech('गालीबाज ऑन'), 'mixed');
});
import {casualLine, styleReply} from '../src/lib/roast.ts';
test('plain chat gets slang without double roasting or changing a requested draft', () => {
  setTone('mixed');
  assert.notEqual(styleReply('hello', 'Hello! How can I help you?'), 'Hello! How can I help you?');
  assert.match(styleReply('chrome khol', 'Chrome khul gaya.'), /, Chrome khul gaya\.$/);
  assert.equal(casualLine('hello', 'Haan be saale, bol.'), '');
  assert.equal(casualLine('hello', 'हाँ साले बोल'), '');
  assert.equal(casualLine('email draft kar', 'Dear Sir'), '');
  assert.equal(casualLine('I am sad', 'Talk to me'), '');
  assert.equal(casualLine('kuch bol', 'Error: failed'), '');
  setTone('off');
  assert.equal(styleReply('hello', 'Hello.'), 'Hello.');
});

test('ordinary annoyance does not change Gaalibaaz settings', () => {
  setTone('mixed');
  assert.equal(setBanterFromSpeech('main naraz hoon'), 'mixed');
  assert.equal(setBanterFromSpeech('serious ho ja'), 'mixed');
  assert.equal(setBanterFromSpeech('usne bola mazaak band'), 'mixed');
  assert.equal(setBanterFromSpeech('gaalibaaz off'), 'off');
});
import {DialogueDeck, BanterStreak} from '../src/lib/dialogueDeck.ts';
test('cover 150 slang lines and 25 roasts before cycling', () => {
  setTone('mixed');
  const draw = (n,cmd) => Array.from({length:n},()=>requestedRoast(cmd));
  assert.deepEqual(new Set(draw(25,'roast me')), new Set(Object.values(bank).flat()));
  const lines = draw(150,'gaali de');
  assert.deepEqual(new Set(lines), new Set(slangGroups.flat()));
  assert.ok(lines.some(x=>x.startsWith('Are saale,')));
  assert.ok(lines.some(x=>x.startsWith('Bhosdk,')));
  const ids = lines.map(x=>slangGroups.findIndex(group=>group.includes(x)));
  for(let i=14;i<150;i++) assert.equal(new Set(ids.slice(i-14,i+1)).size,15);
});
test('deck resumes across restarts and stores only indices', () => {
  const data = new Map();
  globalThis.localStorage = {getItem:key => data.get(key), setItem:(key,v)=>data.set(key,v)};
  try {
    const drawn = slangGroups[0].map(()=>new DialogueDeck().take('first',slangGroups[0]));
    assert.equal(new Set(drawn).size,10);
    assert.ok(!Array.from(data.values()).join('').includes('Bhosdk'));
  } finally {delete globalThis.localStorage;}
});
test('ten spoken words rotate across Live and chat independently of HUD notices',()=>{
  setTone('gaali');
  const cues = new LiveCue();
  const expected = 'gaandu bhosdk jhaatu gandmare loude saale chutiye bakchod kamine dalle'.split(' ').sort();
  const lines = Array.from({length:100},(_,i)=>{
    taskTaunt('open_app',{},900000+i*6000);
    const line = i%2 ? styleReply('hello','Oye harami, bol!') : orderedReply('hello',cues.take(String(i),'hello').opening + ', bol!');
    return line.split(',')[0].toLowerCase().split(' ').at(-1);
  });
  for(let i=0;i<=90;i++) assert.deepEqual(lines.slice(i,i+10).sort(),expected);
  assert.equal(styleReply('translate verbatim','Harami, bol!'),'Harami, bol!');
});
test('personal joke every 3 to 4 casual replies and never on commands',()=>{
  const s=new BanterStreak();
  for(const text of ['saale chrome khol','bakwas mat kar','haha I am sad','lol video chala']) {
    for(let i=0;i<8;i++) assert.equal(s.step(text),false);
  }
  let gap=0;
  for(let i=0;i<500;i++){
    gap++;
    const hit=s.step('aur suna');
    assert.ok(gap<=4);
    if(hit){assert.ok(gap>=3);gap=0;}
  }
});
test('mixed chat retains personal jokes',()=>{
  setTone('off');setTone('mixed');
  const lines=Array.from({length:5},()=>styleReply('aur suna','Haan be'));
  assert.equal(lines.filter(line=>crushJokes.some(j=>line.endsWith(j))).length,1);
  setTone('off');
  assert.equal(styleReply('haha','ok'),'ok');
});

import {LiveCue,liveSlangRule,orderedReply} from '../src/lib/roast.ts';
test('Live cycles all 150 themes and 25 crush jokes with one draw per turn',()=>{
  setTone('off'); setTone('mixed');
  assert.match(liveSlangRule(),/casual/);
  let cues=new LiveCue(), gap=0;
  const crush=[], themes=[];
  for(let i=0;i<230;i++){
    if(i===40) cues=new LiveCue();
    const key=String(i);
    const cue=cues.take(key,'aur suna');
    assert.deepEqual(cues.take(key,'aur suna'),cue);
    assert.ok(cue.opening);
    gap++;
    if(cue.crushTheme){
      assert.ok(gap===3 || gap===4);
      gap=0;
      crush.push(cue.crushTheme);
    } else themes.push(cue.theme);
  }
  assert.deepEqual(new Set(crush.slice(0,25)),new Set(crushJokes));
  assert.equal(new Set(themes.slice(0,150)).size,150);
  assert.deepEqual(cues.take('draft','email draft kar'),{});
  setTone('off');
  assert.deepEqual(cues.take('end','hello'),{});
});

test('Live keeps the opening independent of the joke and rotates angles by question',()=>{
  setTone('mixed');
  const cues=new LiveCue();
  const alarms=Array.from({length:3},(_,i)=>cues.take(String(i),'alarm kitne baje hai'));
  assert.equal(new Set(alarms.map(x=>x.angle)).size,3);
  for(const cue of alarms) {
    assert.ok(cue.instruction.includes(cue.opening));
    assert.match(cue.angle,/alarm|snooze|takiye/);
  }
  assert.match(cues.take('game','गेम kaise jeetu').angle,/match|lag|rank/);
  assert.match(cues.take('study','exam ki taiyari').angle,/revision|syllabus|notes/);
  setTone('gaali');
  assert.equal(cues.take('no-jokes','alarm').angle,undefined);
  setTone('off');
});
