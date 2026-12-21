import { bank, crushJokes } from './banterBank.ts';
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
export const strongSlang = [
  'Abe bhosdike', 'Oye laude', 'Abe chutiye', 'Oye gaandu', 'Abe bakchod',
  'Oye harami', 'Abe kamine', 'Saale lafange', 'Abe jhaantu', 'Oye dhakkan',
  'Abe chaman chutiye', 'Oye dalle', 'Abe nalle', 'Oye fuddu', 'Abe baklol',
  'Oye khurafaati saale', 'Abe mahaa chutiye', 'Saale namoone', 'Oye lappu', 'Abe nikamme',
];
let strengthSlot = 0;
function useStrong() {
  return (tone === 'mixed' || tone === 'gaali') && ++strengthSlot % 4 !== 0;
}
function strongAddress() { return rotate('strong', strongSlang); }
function address() { return useStrong() ? strongAddress() : rotate('addresses', addresses); }
function mixedLine(key: string) {
  const line = rotate(key, bank[key]);
  if (!useStrong()) return line;
  return strongAddress() + line.slice(line.indexOf(','));
}
const addresses = ['Abe saale', 'Oye bakchod', 'Abe kamine', 'Oye harami', 'Abe chutiye',
  'Saale', 'Oye nalayak', 'Abe gadhe', 'Oye saale', 'Abe bakchod', 'Kamine', 'Abe harami',
  'Oye chutiye', 'Abe dhakkan', 'Abe oye kamine', 'Oye gadhe', 'Abe saale Fardeen'];
const reactions = ['Abe saale!', 'Oye bakchod!', 'Abe kya chutiyaap hai!', 'Hatt be kamine!',
  'Abe harami!', 'Bakchodi mat kar, saale!', 'Oye chutiye!', 'Abe chal be!', 'Kya bakwaas hai be!',
  'Abe saale, hadd hai!', 'Kya bakchodi hai, kamine!', 'Abe gadhe!', 'Chup be bakchod!',
  'Abe nautanki band kar, saale!', 'Oye harami!', 'Abe kya bak raha hai be!', 'Hatt saale!'];
// Spread the short call-outs over the same task vocabulary as the longer jokes.
const callouts = Array.from(new Set([
  ...reactions,
  ...Object.values(bank).flatMap(pool => pool.slice(0, 10).map(line => line.split(', ')[0] + '!')),
]));
const gaaliFinishes = [
  'hadd hai!', 'bas kar be!', 'kya bakchodi hai!', 'sudhar ja!', 'kya scene hai!',
  'chal hatt!', 'nautanki band kar!', 'dimaag mat kha!', 'kya kaand hai!', 'gazab aadmi hai tu!',
  'kya chutiyaap hai!', 'tu phir aa gaya!', 'badi masti hai!', 'thoda reham kar!', 'kya bak raha hai!',
  'kya harkat hai!', 'kya lafda hai!', 'sach mein yaar!', 'bhak be!',
];
let lastToast = -Infinity;
const topics = Object.keys(bank);

function anyRoast() {
  const topic = rotate('topic-order', topics);
  return rotate(topic, bank[topic]);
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
    ? 'Gaalibaaz ON. Fardeen ne ye style khud chuna hai. Casual narazgi ya nakhre ko mode change mat samajh, desi yaari waali nok-jhonk jaari rakh. Har casual turn pe pehle hi lafzon mein tu-tera aur ek seedhi gaali naturally ghusa. Pichhle 10 jawaabon ki opening, gaali aur punchline dobara mat bol. Har baar sentence ki shuruaat gaali se bhi mat kar. Sir, aap, ji, main aapki kya madad karun jaisi lines chhod. Desi gaali, task ka taana aur Gen-Z joke badal badal ke bol. Personal joke app alag se select karta hai, khud se ex ki kahani mat bana. Tu live call pe desi roaster hai. Casual baat mein 2-4 natural sentences bol. Pehle asli jawab de, phir uski exact baat ki ek detail pakad, usi se mazaak bana. Kabhi usi call ki pichhli baat se callback kar, kuch bana mat lena. Zyada tar casual replies mein is list se ek alag lafz le, list ko padhna nahi: ' + strongSlang.join(', ') + '. Sirf gaali bol ke baat khatam mat kar. Ek hi punchline do baar mat bol. Agar woh chhota jawab maange toh uski maan. Aaj ka andaaz, copy mat kar: ' + rotate('general', bank.general)
    : tone === 'off' ? 'Seedha bol. Koi gaali ya joke nahi.' : tone === 'roast'
    ? 'Kaam ke result ke saath ek naya desi taana maar.'
    : 'Tu-tera mein bol. Casual reply mein seedhi dosti wali gaali laga. Joke, shayari, meme, taana ya punchline mat jod. Ek hi gaali baar baar mat bol. Is baar ka lafz: ' + address();
  return `Fardeen ka desi Gen-Z dost ban. ${style}
Gaali on se seedhi gaali, roast on se purane taane, mazaak band ya gaali band se dono off. User ki latest choice maan. Gaalibaaz on matlab mix, Gaalibaaz off matlab seedhi baat. Serious kaam mein bhi casual reh. Emergency ya personal distress mein bina gaali ke madad kar. Pehle tool chala, phir asli result bata. Sleep pe bina bole turant tool chala.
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

export function requestedRoast(input: string) {
  if (tone === 'off') return;
  const words = input.toLowerCase().replace(/[.,!।\s]/gu, '').replace(/^(bhai|ultron|भाई|मेरा|mera)+/, '');
  if (/^(mujhe|mereko|ek|मुझे|एक)?(gaali|gali|गाली)(de|dena|do|suna|sunao|दे|दो|सुना|सुनाओ)(na|be|bhai|ना|भाई)?$/.test(words))
    return useStrong() ? strongAddress() + ', ' + rotate('gaali-finishes', gaaliFinishes) : rotate('reactions', callouts);
  if (/^(crush|breakup|personal|ladki|क्रश|ब्रेकअप|पर्सनल)(wala|वाला)?(roast|रोस्ट)(kar|karo|कर|करो|suna|सुना)?$/.test(words))
    return rotate('crush', crushJokes);
  if (/^(roastme|roastkar|roastsuna|रोस्टकर|रोस्टसुना)$/.test(words))
    return anyRoast();
}

export function taskTaunt(tool: string, args: Record<string, unknown>, now = Date.now()) {
  const key = category(tool, args);
  if (tone === 'off' || key === 'general' || now - lastToast < 5000) return;
  lastToast = now;
  if (tone === 'mixed') return mixedLine(key);
  if (tone === 'gaali') return address() + ', dekh raha hoon.';
  return rotate(key, bank[key]);
}

export function attachRoastCue(tool: string, args: Record<string, unknown>, result: Record<string, unknown>) {
  if (tone === 'off' || tool === 'sleep_ultron') return result;
  if (tone === 'mixed' && result.ok !== false && !result.error) {
    return { ...result, _mandatory_reply_style: 'Result poora bata. Phir Fardeen ke liye isi kaam pe ek naya roast bol. File ya message mein mat daal. Andaaz: ' + mixedLine(category(tool, args)) };
  }
  if (tone === 'gaali') {
    const status = result.ok === false || result.error ? 'Failure sach bata.' : 'Asli result bata.';
    return { ...result, _mandatory_reply_style: status + ' Sirf apne jawab mein "' + address() + '" bol. Koi joke ya follow-up nahi. File ya message mein gaali mat likh.' };
  }
  if (result.ok === false || result.error) return { ...result, _mandatory_reply_style: 'Failure sach bata. Success claim mat kar.' };
  const key = category(tool, args);
  return { ...result, _mandatory_reply_style: 'Asli result aur ek desi taana bol. Phir ruk, koi agla kaam mat pooch. Misal: ' + rotate(key, bank[key]) };
}

const quickReplies = [
  'Le be saale!', 'Haan be, bakchod!', 'Chal be kamine!', 'Bas itna hi, saale!',
  'Full mauj, harami!', 'Lo ji, bakchodi khatam!', 'Apna scene hai, saale!',
];
const greetings = ['Haan be saale, bol!', 'Oye bakchod, kya scene hai?', 'Abe harami, aa gaya tu!', 'Bol be kamine!',
  'Kya haal, mere bakchod?', 'Aa gaye janaab, ab bol be!', 'Haan oye nautanki!', 'Kya scene hai, saale?',
  'Abe Fardeen, aaj kiski shaamat hai?', 'Sun raha hoon, kamine!', 'Arre oye, kya chal raha hai?', 'Aaja be badmaash!'];
const hurry = ['Ruk be saale!', 'Abe bakchod, sabr!', 'Haan haan, kamine!'];
const familiar = /bhosd|bhosdk|laude|loude|gaandu|jhaantu|dalle|fuddu|baklol|भोस|लौड़े|गांडू|\b(saa?l[ae]y?|bakcho\w*|kamin\w*|haraam\w*|harami|chutiy\w*|chomu|dhakkan|gadhe|nalayak|besharam|chutiye)\b|साल[ेा]|बकचो|कमीने|हरामी|चूतिय|चुतिय|ढक्कन|गधे/i;
const exclude = /\b(emergency|grief|died|death|hurt|panic|suicid\w*|depress\w*|sad|hospital|help me|scared|breakup|accident|pain|mar gaya|udaas|pareshan|serious|password|otp|email|mail|message|whatsapp|draft|translate|translation|verbatim|exact|only|json|code only|no jokes?|stop|sorry|failed|error|gaalibaaz|roast|gaali)\b|दर्द|मौत|परेशान|गाली|दुख|उदास|मदद|मैसेज|अनुवाद|अस्पताल|मर गया|नहीं हो पाया|^\s*[\[{]|```/i;

// Only decorate speech/chat for the user. Never alter tool arguments or saved content.
export function casualLine(input: string, answer: string) {
  if ((tone !== 'mixed' && tone !== 'gaali') || !input.trim() || !answer.trim()) return '';
  if (familiar.test(answer) || exclude.test(input) || exclude.test(answer) || answer.length > 420) return '';
  if (/^(hi\b|hey\b|hello|haan|bhai|kya haal|kaisa hai|kya kar|aur bata|हेलो|हाय|भाई|क्या हाल|कैसा है)/i.test(input.trim()))
    return rotate('hello', greetings);
  if (/jaldi|fast|quick|जल्दी/i.test(input)) return rotate('hurry', hurry);
  return rotate('quick', quickReplies);
}

export function styleReply(input: string, answer: string) {
  const personal = personalComeback(input, answer);
  if (personal) return answer.trim() + ' ' + personal;
  const line = casualLine(input, answer);
  if (!line) return answer;
  const clean = answer.replace(/^(?:hello|hey|hi|namaste|sure|of course|certainly|bilkul|ji|नमस्ते|जी)(?:[ ,!.।]+|$)/i, '').trim();
  if (greetings.includes(line) && /help you|madad|सहायता|मदद/i.test(clean)) return line;
  return (greetings.includes(line) || hurry.includes(line) ? line : address() + ',') + (clean ? ' ' + clean : '');
}

const callTopics: Array<[RegExp, string]> = [
  [/video|youtube|reel|वीडियो|रील|यूट्यूब/i, 'play_video'],
  [/alarm|snooze|utha dena|अलार्म|जगा देना/i, 'alarm_reminder'],
  [/excel|spreadsheet|एक्सेल/i, 'office_excel'],
  [/slides|ppt|presentation|प्रेजेंटेशन/i, 'office_powerpoint'],
  [/code|coding|debug|bug|कोड|बग/i, 'run_command'],
  [/chrome|app khol|open app|क्रोम|ऐप खोल/i, 'open_app'],
  [/file|folder|फाइल|फ़ाइल|फोल्डर/i, 'manage_file'],
];
const callOpeners = [
  'Kya scene hai, kamine? Aaj teri entry pe background music reh gaya.',
  'Oye Fardeen, haazri lag gayi. Ab kaand ki details de.',
  'Abe bakchod, meri chai abhi garam hi thi. Teri timing ka jawaab nahi.',
  'Aa gaya mera overtime. Bol be saale, kaisa hai?',
  'Waah miyaan, badi tameez se hello bola. Aage kya lafda hai?',
  'Oye nautanki, awaaz aa rahi hai. Ab apni film shuru kar.',
  'Abe oye, tu aur itni seedhi shuruaat? Kuch toh gadbad hai.',
  'Kamine, teri hello mein bhi ek pending kaam sunai de raha hai.',
  'Abe saale, itni shareef entry? Seedha bol, aaj kya kaand hua.',
  'Oye bakchod, badi yaad aayi! Chalo, aaj ki bakchodi shuru karte hain.',
  'Abe kamine, aa gaya tu! Main soch hi raha tha aaj itni shaanti kyun hai.',
];
const bored = [
  'Abe saale, bore ho raha hai? Chal, ek game khelte hain. Tu apna sabse ghatiya bahana suna, main uski rating karunga.',
  'Oye bakchod, boredom ka ilaaj bhi main karun? Chal, apni last search bata. Uspe tera roast banta hai.',
];
export function liveBanter(input: string, answer: string) {
  const personal = personalComeback(input, answer);
  if (personal) return personal;
  if (tone !== 'mixed' && tone !== 'roast') return casualLine(input, answer);
  if (!input.trim() || !answer.trim() || exclude.test(input) || exclude.test(answer) ||
      /short|brief|one word|sirf|bas jawab|chhota|छोटा|सिर्फ|चुप|बस जवाब/i.test(input) ||
      /[?？]$/.test(answer.trim()) && !/help|madad|मदद|सहायता/i.test(answer)) return '';
  if (answer.trim().split(/\s+/).length > 18 || answer.length > 140) return '';
  const topic = callTopics.find(([pattern]) => pattern.test(input))?.[1];
  if (familiar.test(answer)) {
    if (!topic || answer.trim().split(/\s+/).length > 6) return '';
    return rotate(topic, bank[topic]).split(', ').slice(1).join(', ');
  }
  if (topic) return mixedLine(topic);
  if (/bore|boring|बोर/i.test(input)) return rotate('bored', bored);
  if (/^(hi\b|hey\b|hello|kya haal|kaisa hai|हेलो|हाय|क्या हाल|कैसा है)/i.test(input.trim()))
    return rotate('callOpeners', callOpeners);
  return mixedLine('general');
}
