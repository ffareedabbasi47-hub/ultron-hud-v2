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
  assert.match(first, /report|font/);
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
  assert.ok(bank.general.includes(requestedRoast('roast me')));
  setBanterFromSpeech('mazaak band');
  assert.equal(requestedRoast('personal roast'), undefined);
});
