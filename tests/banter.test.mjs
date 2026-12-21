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
