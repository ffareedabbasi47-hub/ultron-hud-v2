import { bank, crushJokes, slangGroups } from './banterBank.ts';
import { DialogueDeck, BanterStreak } from './dialogueDeck.ts';
const deck = new DialogueDeck();
const streak = new BanterStreak();

const aliases: Record<string,string> = {
  office_edit_word: 'office_word', office_edit_excel: 'office_excel', office_edit_ppt: 'office_powerpoint',
  type_text: 'typing', focus_window: 'focus', scroll: 'focus', click_element: 'focus',
  list_files: 'search', ui_elements: 'search', close_window: 'close_active_window',
  close_all_windows: 'go_home', home_close_all: 'go_home', video_stop: 'close_video',
};
export type Tone = 'mixed' | 'gaali' | 'roast' | 'off';
let tone: Tone = 'mixed';

export function setTone(next: Tone) {
  if (next !== tone) { lastToast = -Infinity; streak.reset(); }
  tone = next;
}
// Nonliteral slang for opted-in banter only. Keep drafts and tool arguments clean.
const families = slangGroups.map((_, i) => String(i));
const roasts = Object.values(bank).flat();
let lastToast = -Infinity;

function nextSlang() {
  const family = rotate('families', families);
  return rotate('slang-' + family, slangGroups[Number(family)]);
}
// HUD notices must not advance the spoken rotation. Explicit requests still
// draw from the full 150-line bank.
const words = ['gaandu', 'bhosdk', 'jhaatu', 'gandmare', 'loude', 'saale', 'chutiye', 'bakchod', 'kamine', 'dalle'];
const cursorKey = 'ultron.orderedTen.v1';
let cursor = 0;
try {
  const saved = Number(localStorage.getItem(cursorKey));
  if (Number.isInteger(saved) && saved >= 0 && saved < words.length) cursor = saved;
} catch { /* memory only */ }

// Tools and retries preview the word. Only the final reply consumes it.
function address(channel = 'reply') {
  const word = channel === 'hud' ? rotate('hud-ten', words) : words[cursor];
  return word[0].toUpperCase() + word.slice(1);
}
function mixedLine(key: string, channel = 'reply') {
  const line = rotate(key, bank[key]);
  return address(channel) + line.slice(line.indexOf(','));
}

function personalComeback(input: string, answer: string) {
  if (tone !== 'mixed' || answer.length > 420 || /short|brief|sirf|सिर्फ|छोटा/i.test(input) || !answer.trim() || exclude.test(input) || exclude.test(answer) ||
      /crush|breakup|chhod|chod kar|छोड़|ब्रेकअप|serious|distress|sorry|गलती/i.test(answer)) {
    return '';
  }
  return streak.step(input) ? rotate('crush', crushJokes) : '';
}

export function setBanterFromSpeech(text: string) {
  const words = text.toLowerCase().replace(/[.,!।\s]/gu, '').replace(/^(ultron|bhai|please|भाई|अल्ट्रॉन)+/, '');
  if (/^(gaalibaaz|galibaaz|गालीबाज|गालीबाज़)(mode|मोड)?(on|ऑन|chalu|चालू)$/.test(words)) setTone('mixed');
  else if (/^(gaalibaaz|galibaaz|गालीबाज|गालीबाज़)(mode|मोड)?(off|band|बंद)$/.test(words)) setTone('off');
  else if (/^(ma[sz]aa?k|roast|gaali|gali|मज़ाक|मजाक|गाली)(band|बंद|off|matkar|matde|मतदे)$/.test(words)) setTone('off');
  else if (/^(gaali|gali|गाली)(mode|मोड)?(on|ऑन|chalu|चालू|shuru)$/.test(words)) setTone('gaali');
  else if (/^(ma[sz]aa?k|roast|मजाक|मज़ाक|रोस्ट)(mode|मोड)?(on|ऑन|chalu|चालू|shuru)$/.test(words)) setTone('roast');
  return tone;
}

export function dostStyle() {
  const style = tone === 'mixed'
    ? 'Gaalibaaz ON. Fardeen ne ye style khud chuna hai. Casual narazgi ya nakhre ko mode change mat samajh, desi yaari waali nok-jhonk jaari rakh. Har casual reply mein ek desi gaali bol, hello ya haal-chaal mein bhi. User ke maangne ka wait mat kar. Sir, aap, ji, main aapki kya madad karun jaisi lines chhod. Sawaal ke kisi khaas lafz ya detail par naya joke bana. Gaali har casual reply mein rakh, joke badalta reh. Personal joke app alag se select karta hai, khud se ex ki kahani mat bana. Tu live call pe desi roaster hai. Casual baat mein 2-4 natural sentences bol. Asli jawab mein hi mazaak piro. Alag punchline ya doosri opening mat jod. Kabhi usi call ki pichhli baat se callback kar, kuch bana mat lena. Short answer maange toh chhota bol.'
    : tone === 'off' ? 'Seedha bol. Koi gaali ya joke nahi.' : tone === 'roast'
    ? 'Kaam ke result ke saath ek naya desi taana maar.'
    : 'Tu-tera mein bol. Casual reply mein seedhi dosti wali gaali laga. Joke, shayari, meme, taana ya punchline mat jod. Ek hi gaali baar baar mat bol. Har casual turn mein ek gaali bol.';
  return `Fardeen ka desi Gen-Z dost ban. ${style}
Gaali on se seedhi gaali, roast on se purane taane, mazaak band ya gaali band se dono off. User ki latest choice maan. Gaalibaaz on matlab mix, Gaalibaaz off matlab seedhi baat. Serious kaam mein bhi casual reh. Emergency ya personal distress mein bina gaali ke madad kar. PC action ke liye pehle tool chala, phir asli result bata. Sleep pe bina bole turant tool chala.
Clear request pe "karun?", "pakka?", "aur kya kaam hai?" ya koi follow-up mat jod. Act mode mein seedha kaam kar. Guide mode mein seedhe steps de. Jo pehle bata chuka hai use dobara mat pooch. Purani chat sirf context hai, purane actions mat dohra. Agar zaroori detail sach mein missing hai toh ek hi chhote sawaal mein pooch. Bina clear permission message send, delete ya overwrite mat kar. Gaalibaaz mode ke bahar crush joke sirf maangne pe. Asli relationship ya rejection assume mat kar. Kisi aur ke message, documents, ya code mein ye style mat daal. `;
}


function rotate(key: string, pool: string[]) {
  return deck.take(key, pool);
}

function category(tool: string, args: Record<string, unknown>) {
  const key = tool === 'windows_setting' ? String(args.action) : tool;
  const alias = Object.hasOwn(aliases, key) ? aliases[key] : key;
  if (Object.hasOwn(bank, alias)) return alias;
  return tool === 'windows_setting' ? 'windows_setting' : 'general';
}

export function liveSlangRule(fast = false) {
  if (tone !== 'mixed' && tone !== 'gaali') return '';
  if (fast) {
    const order = [...words.slice(cursor), ...words.slice(0, cursor)].join(' → ');
    const personal = tone === 'mixed'
      ? 'Sawaal ki specific detail se ek naya taana bana. Har teesre ya chauthe casual jawab par hi requested_roast style casual bula aur uska crushTheme isi baat mein piro. Supplied opening se sequence sync kar.'
      : 'Koi joke nahi.';
    return 'Ordinary casual chat mein bina tool ke seedha bol. Har jawab ka pehla lafz is cycle ka agla lafz ho: ' + order +
      '. Ek baar mein ek hi lafz, list mat padh. Task result ki opening bhi cycle mein count kar. ' + personal +
      ' Emergency, distress, drafts, exact output aur sleep ko skip kar. Mode off par ye rule band.';
  }
  return 'Har casual jawab mein ek seedhi dosti wali gaali zaroor bol. Joke optional hai, gaali usse independent hai. Har casual reply se pehle silently requested_roast style casual ek baar bula. Jawab ka pehla lafz supplied opening ho. Usi jawab mein doosri gaali mat jod. User ki abhi ki baat ki ek specific detail pakad. Joke ka subject user ka sawaal hai. Theme se sirf andaaz le, uska topic ya line copy mat kar. Pichhla joke, setup ya punchline rephrase karke bhi mat dohra. Crush joke sirf crushTheme milne par usi detail se jod. Emergency, distress, drafts aur sleep mein ye rule band.';
}

const topics: [RegExp, string[]][] = [
  [/alarm|snooze|utha dena|neend|अलार्म|नींद|जगा/, ['snooze ki aadat','alarm aur uthne ke time ka farq','takiye se negotiation']],
  [/exam|revision|padhai|padhne|homework|syllabus|पढ़ाई|परीक्षा/, ['last minute revision','syllabus aur bache hue time ka farq','notes ka pahaad']],
  [/game|gaming|match|rank|गेम|मैच/, ['match ka score','rank ka pressure','lag ka bahana']],
  [/youtube|video|reel|वीडियो|रील/, ['ek aur video ka loop','watch history','autoplay']],
  [/laptop|battery|charger|लैपटॉप|बैटरी/, ['battery aur energy','charger ki talaash','khule tabs']],
  [/weather|mausam|baarish|मौसम|बारिश/, ['forecast aur bahar ka plan','chhatri ki timing','khidki se live update']],
  [/code|coding|debug|bug|कोड|बग/, ['bug ka hide and seek','missing bracket','debugging ka waqt']],
];
function jokeAngle(input: string) {
  const index = topics.findIndex(([pattern]) => pattern.test(input.toLowerCase()));
  return index < 0 ? 'Sawaal mein jo specific cheez ya action hai usi par wordplay kar' :
    rotate('angle-' + index, topics[index][1]);
}

// One draw per conversational turn, even if the model retries with a new call ID.
export class LiveCue {
  private lastTurn = '';
  private cue: { instruction?: string; angle?: string; opening?: string; theme?: string; crushTheme?: string } = {};
  take(turn: string, input: string, scheduled = false) {
    if ((tone !== 'mixed' && tone !== 'gaali') || exclude.test(input) || /short answer|one word|sirf|सिर्फ/i.test(input)) return {};
    if (this.lastTurn === turn) return this.cue;
    this.lastTurn = turn;
    const opening = address();
    const instruction = 'Jawab ke pehle lafz ke taur par "' + opening + '" ek baar jaisa hai waisa bol. ';
    if (tone === 'gaali') return this.cue = { opening, instruction: instruction + 'Joke mat jod.' };
    const base = { opening, angle: jokeAngle(input), instruction: instruction +
      'Sahi jawab dete hue isi sawaal ki detail pe ek naya taana bana. Angle tabhi use kar jab fit ho. Koi fact invent mat kar.' };
    if ((scheduled && !exclude.test(input)) || (!scheduled && streak.step(input))) return this.cue = { ...base, crushTheme: rotate('crush', crushJokes) };
    const line = nextSlang();
    const theme = line.slice(line.indexOf(',') + 1).trim();
    return this.cue = { ...base, theme };
  }
}

export function requestedRoast(input: string) {
  if (tone === 'off') return;
  const words = input.toLowerCase().replace(/[.,!।\s]/gu, '').replace(/^(bhai|ultron|भाई|मेरा|mera)+/, '');
  if (/^(mujhe|mereko|ek|मुझे|एक)?(gaali|gali|गाली)(de|dena|do|suna|sunao|दे|दो|सुना|सुनाओ)(na|be|bhai|ना|भाई)?$/.test(words))
    return nextSlang();
  if (/^(crush|breakup|personal|ladki|क्रश|ब्रेकअप|पर्सनल)(wala|वाला)?(roast|रोस्ट)(kar|karo|कर|करो|suna|सुना)?$/.test(words))
    return rotate('crush', crushJokes);
  if (/^(roastme|roastkar|roastsuna|रोस्टकर|रोस्टसुना)$/.test(words))
    return rotate('all-roasts', roasts);
}

export function taskTaunt(tool: string, args: Record<string, unknown>, now = Date.now()) {
  const key = category(tool, args);
  if (tone === 'off' || key === 'general' || now - lastToast < 5000) return;
  lastToast = now;
  if (tone === 'mixed') return mixedLine(key, 'hud');
  if (tone === 'gaali') return address('hud') + ', dekh raha hoon.';
  return rotate(key, bank[key]);
}

export function attachRoastCue(tool: string, args: Record<string, unknown>, result: Record<string, unknown>) {
  if (tone === 'off' || tool === 'sleep_ultron') return result;
  if (tone === 'mixed' && result.ok !== false && !result.error) {
    const key = category(tool, args);
    const line = rotate('task-style-' + key, ['context','fresh','fresh','fresh']) === 'context' ? mixedLine(key) : address() + ', ' + jokeAngle(key.replaceAll('_', ' '));
    const [opening, ...theme] = line.split(', ');
    return { ...result, _mandatory_reply_style: 'Apne jawab mein "' + opening + '" ek baar zaroor bol. Result aur taana ek hi natural sentence mein bol. File ya message mein mat daal. Actual result se naya taana bana. Misal copy mat kar: ' + theme.join(', ') };
  }
  if (tone === 'gaali') {
    const status = result.ok === false || result.error ? 'Failure sach bata.' : 'Asli result bata.';
    return { ...result, _mandatory_reply_style: status + ' Sirf apne jawab mein "' + address() + '" bol. Koi joke ya follow-up nahi. File ya message mein gaali mat likh.' };
  }
  if (result.ok === false || result.error) return { ...result, _mandatory_reply_style: 'Failure sach bata. Success claim mat kar.' };
  const key = category(tool, args);
  return { ...result, _mandatory_reply_style: 'Asli result aur ek desi taana bol. Phir ruk, koi agla kaam mat pooch. Misal: ' + rotate(key, bank[key]) };
}

const familiar = /nalle|nikamme|bhosd|laude|loude|gaandu|jhaa?ntu|jhaatu|gandmare|गांडमारे|झाटू|झांटू|दल्ले|dalle|fuddu|baklol|भोस|लौड़े|गांडू|\b(saa?l[ae]y?|bakcho\w*|kamin\w*|haraam\w*|harami|chutiy\w*|chomu|dhakkan|gadhe|nalayak|besharam|chutiye)\b|साल[ेा]|बकचो|कमीने|हरामी|चूतिय|चुतिय|ढक्कन|गधे/i;
const exclude = /\b(emergency|grief|died|death|hurt|panic|suicid\w*|depress\w*|sad|hospital|help me|scared|breakup|accident|pain|mar gaya|udaas|pareshan|serious|password|otp|email|mail|message|whatsapp|draft|translate|translation|verbatim|exact|only|json|code only|no jokes?|stop|sorry|failed|error|gaalibaaz|roast|gaali)\b|दर्द|मौत|परेशान|गाली|दुख|उदास|मदद|मैसेज|अनुवाद|अस्पताल|मर गया|नहीं हो पाया|^\s*[\[{]|```/i;

// Only decorate speech/chat for the user. Never alter tool arguments or saved content.
export function casualLine(input: string, answer: string) {
  if ((tone !== 'mixed' && tone !== 'gaali') || !input.trim() || !answer.trim()) return '';
  if (familiar.test(answer) || exclude.test(input) || exclude.test(answer) || answer.length > 420) return '';
  return address() + ',';
}

export function orderedMode() { return tone === 'mixed' || tone === 'gaali'; }

function protectedReply(input: string, answer: string) {
  const ordinary = (text: string) => text.replace(/\b(?:gaali|gaalibaaz|roast)\b|गाली/gi, '');
  return exclude.test(ordinary(input)) || exclude.test(ordinary(answer)) || /(^|\s)(code|quote|copy exactly|verbatim)(\s|$)/i.test(input);
}

const callout = /(?<![\p{L}\p{M}\p{N}_])(?:(?:abe|are|oye|arre|sun be|अबे|ओये) +)?(?:ga+ndu|bhosd(?:k|ike)|jhaa?ntu|jhaatu|gandmare|l[ao]ude|saale|chutiye|bakchod|kamine|dalle|hara+mi|nalle|nikamme|fuddu|baklol|gadhe|dhakkan|गांडू|गाँडू|भोसड़ीके|भोसडीके|भोसडिके|झाटू|झांटू|गांडमारे|लौड़े|साले|चूतिये|चूतिए|बकचोद|कमीने|दल्ले|हरामी)(?![\p{L}\p{M}\p{N}_])/giu;

function advanceAddress() {
  cursor = (cursor + 1) % words.length;
  try { localStorage.setItem(cursorKey, String(cursor)); } catch { /* memory only */ }
}

const spokenAliases: Record<string,string> = {
  'गांडू':'gaandu','गाँडू':'gaandu','गांडमारे':'gandmare','भोसड़ीके':'bhosdk','भोसडीके':'bhosdk','भोसडिके':'bhosdk',
  'झाटू':'jhaatu','झांटू':'jhaatu','लौड़े':'loude','साले':'saale','चूतिये':'chutiye','चूतिए':'chutiye',
  'बकचोद':'bakchod','कमीने':'kamine','दल्ले':'dalle', laude:'loude', jhaantu:'jhaatu', bhosdike:'bhosdk', gandu:'gaandu',
};

function matchesAddress(text: string) {
  const hits = Array.from(text.matchAll(callout));
  if (hits.length !== 1) return false;
  const word = hits[0][0].toLowerCase().replace(/^(?:abe|are|oye|arre|sun be|अबे|ओये) +/, '');
  return (spokenAliases[word] ?? word) === words[cursor];
}

// A transcript fragment may end halfway through a word. Wait for a delimiter.
export function readyToStream(text: string) {
  const boundary = text.search(/[\s,.!?।:]+[^\s,.!?।:]*$/u);
  return boundary > 0 && matchesAddress(text) && matchesAddress(text.slice(0, boundary));
}

export function finishStream(input: string, text: string, explicit: boolean) {
  if (orderedMode() && (explicit || !protectedReply(input, text))) advanceAddress();
}

export function orderedReply(input: string, answer: string, explicit = false) {
  if (!orderedMode() || !answer.trim()) return answer;
  if (!explicit && protectedReply(input, answer)) return answer;
  const word = address();
  const correct = matchesAddress(answer);
  advanceAddress();
  if (correct) return answer;
  const body = answer.replace(callout, '').replace(/^[ ,.!?।]+/, '').replace(/ +([,.!?।])/g, '$1').replace(/,\s*,/g, ',').replace(/ {2,}/g,' ').trim();
  return body ? word + ', ' + body : word + '!';
}

export function styleReply(input: string, answer: string) {
  if (!orderedMode() || !answer.trim() || protectedReply(input, answer)) return answer;
  const personal = personalComeback(input, answer);
  if (/^(hi\b|hello|hey|हेलो|हाय)/i.test(input) && /help you|madad|सहायता|मदद/i.test(answer)) answer = 'bol, kya scene hai?';
  return orderedReply(input, personal ? answer.trim() + ' ' + personal : answer);
}
