import test from 'node:test';
import assert from 'node:assert/strict';
import { voiceCommand } from '../src/lib/voiceCommand.ts';

for (const [expected, examples] of [
  ['sleep', ['soja', 'Ultron, so ja!', 'सो जा।', 'लाइव सेशन बंद कर']],
  ['close_video', ['yeh vedeo band kar', 'ये वीडियो बंद करो', 'video roko']],
  ['close_active_window', ['bhai ye window band kar', 'विंडो बंद कर']],
  ['go_home', ['home par ja sab kuch band kar ke', 'सब कुछ बंद करके होम पर जा']],
  [undefined, ['window band mat kar', 'so ja nahi', 'video band karna kaise hai', 'sab kuch', 'home par ja']],
]) {
  for (const phrase of examples) test(phrase, () => assert.equal(voiceCommand(phrase), expected));
}
