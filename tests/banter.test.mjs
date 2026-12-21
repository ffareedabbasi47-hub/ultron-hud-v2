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
import {bank, crushJokes} from '../src/lib/banterBank.ts';
import {requestedRoast} from '../src/lib/roast.ts';
test('2000 task combinations and 25 explicit fictional crush jokes', () => {
  setBanterFromSpeech('roast on');
  const all = Object.values(bank).flat();
  assert.equal(new Set(all).size, 2000);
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
  assert.equal(lines.filter(line => bank.open_app.includes(line)).length, 8);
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

import {liveBanter} from '../src/lib/roast.ts';
test('live roaster expands short answers, respects brief requests and leaves full answers alone', () => {
  setTone('mixed');
  assert.ok(liveBanter('hello', 'Hello!').split(' ').length > 7);
  assert.ok(bank.alarm_reminder.includes(liveBanter('alarm laga', 'Done.')));
  assert.ok(bank.play_video.includes(liveBanter('वीडियो चला', 'ठीक है।')));
  assert.equal(liveBanter('short answer please', 'OK'), '');
  assert.equal(liveBanter('alarm laga', 'What time?'), '');
  assert.equal(liveBanter('hey', 'Abe saale, bol!'), '');
  assert.equal(liveBanter('hello', 'Long detailed reply '.repeat(12)), '');
  setTone('off');
  assert.equal(liveBanter('bore ho raha hu', 'OK'), '');
});
test('ordinary annoyance does not change Gaalibaaz settings', () => {
  setTone('mixed');
  assert.equal(setBanterFromSpeech('main naraz hoon'), 'mixed');
  assert.equal(setBanterFromSpeech('serious ho ja'), 'mixed');
  assert.equal(setBanterFromSpeech('usne bola mazaak band'), 'mixed');
  assert.equal(setBanterFromSpeech('gaalibaaz off'), 'off');
});
import {DialogueDeck, BanterStreak} from '../src/lib/dialogueDeck.ts';
test('2000 sequential roast requests cover the whole bank before a repeat', () => {
  setTone('mixed');
  const results = Array.from({length:2000}, () => requestedRoast('roast me'));
  assert.deepEqual(new Set(results), new Set(Object.values(bank).flat()));
  const calls = Array.from({length:100}, () => requestedRoast('gaali de'));
  assert.equal(new Set(calls).size,100);
});
test('deck resumes across restarts, keeps opening and ending apart, saves only indices', () => {
  const data = new Map();
  globalThis.localStorage = {getItem:key => data.get(key), setItem:(key,v)=>data.set(key,v)};
  try {
    const pool = bank.open_app;
    const drawn = Array.from({length:100}, () => new DialogueDeck().take('open_app',pool));
    assert.equal(new Set(drawn).size,100);
    for(let i=0;i<100;i++) {
      const parts=drawn.slice(Math.max(0,i-7),i+1).map(line=>line.split(', '));
      for (const n of [0,1]) assert.equal(new Set(parts.map(p=>p[n])).size, parts.length);
    }
    assert.ok(!Array.from(data.values()).join('').includes('mouse'));
  } finally {delete globalThis.localStorage;}
});
test('playful streak resets on commands, distress or a long pause', () => {
  const s=new BanterStreak();
  for(const text of ['saale chrome khol','bakwas mat kar','haha I am sad','lol video chala']) {
    for(let i=0;i<4;i++) assert.equal(s.step(text),false);
  }
  assert.equal(s.step('haha',1),false);
  assert.equal(s.step('chal be',2),false);
  assert.equal(s.step('bakchod',100000),false);
  assert.equal(s.step('abe saale',100001),false);
  assert.equal(s.step('बकवास',100002),true);
  for(let i=0;i<5;i++) assert.equal(s.step('lol',100003+i),false);
});
test('live and chat share the personal trigger in mixed mode',()=>{
  setTone('off');setTone('mixed');
  styleReply('bhai bakwas', 'Haan be');
  liveBanter('abe saale','Abe kamine!');
  assert.ok(crushJokes.includes(liveBanter('hahaha','Haan be saale!')));
  setTone('off');
  assert.equal(liveBanter('haha','ok'),'');
});
