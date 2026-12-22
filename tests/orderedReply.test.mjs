import {test} from 'node:test';
import assert from 'node:assert/strict';
import {orderedReply, styleReply, LiveCue, setTone, attachRoastCue} from '../src/lib/roast.ts';

test('only completed replies consume a word in the specified order',()=>{
  setTone('gaali');
  const cues=new LiveCue();
  const words='Gaandu Bhosdk Jhaatu Gandmare Loude Saale Chutiye Bakchod Kamine Dalle'.split(' ');
  for(let i=0;i<30;i++) {
    const target=words[i%10];
    assert.equal(cues.take(String(i),'hello').opening,target);
    attachRoastCue('open_app',{}, {ok:true});
    assert.equal(styleReply('email draft','Hi!'),'Hi!');
    const result=i%2 ? orderedReply('hello','Abe saale, oye kamine, sun!') : styleReply('aur gaali de','sun!');
    assert.equal(result,target+', sun!');
  }
  setTone('off');
  assert.equal(orderedReply('hello','Hi!'),'Hi!');
});

test('Fast playback waits for the complete expected word and recognizes Hindi',async()=>{
  const {readyToStream}=await import('../src/lib/roast.ts');
  setTone('mixed');
  assert.equal(readyToStream('Gaan'),false);
  assert.equal(readyToStream('Gaandu'),false);
  assert.equal(readyToStream('Saale, bol!'),false);
  assert.equal(readyToStream('Gaandu, saale!'),false);
  assert.equal(readyToStream('गांडू, बोल!'),true);
  assert.equal(readyToStream('Gaandu, bol!'),true);
});
