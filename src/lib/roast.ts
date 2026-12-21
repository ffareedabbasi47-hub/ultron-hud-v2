import { bank, crushJokes } from './banterBank.ts';

const aliases: Record<string,string> = {
  office_edit_word: 'office_word', office_edit_excel: 'office_excel', office_edit_ppt: 'office_powerpoint',
  type_text: 'typing', focus_window: 'focus', scroll: 'focus', click_element: 'focus',
  list_files: 'search', ui_elements: 'search', close_window: 'close_active_window',
  close_all_windows: 'go_home', home_close_all: 'go_home', video_stop: 'close_video',
};
export type Tone = 'mixed' | 'gaali' | 'roast' | 'off';
let tone: Tone = 'mixed';
let mixIndex = 0;
export function setTone(next: Tone) {
  if (next !== tone) { lastToast = -Infinity; mixIndex = 0; }
  tone = next;
}
function mixedLine(key: string) {
  const n = mixIndex++ % 8;
  if (n === 4) return rotate('crush', crushJokes);
  if (n === 0 || n === 3 || n === 6) return rotate('reactions', reactions);
  return rotate(key, bank[key]);
}
const addresses = ['Abe saale', 'Oye bakchod', 'Abe kamine', 'Oye harami', 'Abe chutiye',
  'Saale', 'Oye nalayak', 'Abe gadhe', 'Oye saale', 'Abe bakchod', 'Kamine', 'Abe harami',
  'Oye chutiye', 'Abe dhakkan', 'Abe oye kamine', 'Oye gadhe', 'Abe saale Fardeen'];
const reactions = ['Abe saale!', 'Oye bakchod!', 'Abe kya chutiyaap hai!', 'Hatt be kamine!',
  'Abe harami!', 'Bakchodi mat kar, saale!', 'Oye chutiye!', 'Abe chal be!', 'Kya bakwaas hai be!',
  'Abe saale, hadd hai!', 'Kya bakchodi hai, kamine!', 'Abe gadhe!', 'Chup be bakchod!',
  'Abe nautanki band kar, saale!', 'Oye harami!', 'Abe kya bak raha hai be!', 'Hatt saale!'];
let lastToast = -Infinity;
const positions = new Map<string, number>();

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
    ? 'Gaalibaaz ON. Fardeen ne ye style khud chuna hai. Casual narazgi ya nakhre ko mode change mat samajh, desi yaari waali nok-jhonk jaari rakh. Har casual turn pe pehle hi lafzon mein tu-tera aur ek seedhi gaali naturally ghusa. Hello pe "Haan be saale, bol", jaldi pe "Ruk be bakchod, kar raha hoon", kaam khatam pe "Le kamine, ho gaya". Sir, aap, ji, main aapki kya madad karun jaisi lines chhod. Bina pooche desi gaali, kaam ka taana, Gen-Z joke aur kabhi kabhi fictional crush ya breakup joke khud badal badal ke bol. Tu live call pe desi roaster hai. Casual baat mein 2-4 natural sentences bol. Pehle asli jawab de, phir uski exact baat ki ek detail pakad, usi se mazaak bana. Kabhi usi call ki pichhli baat se callback kar, kuch bana mat lena. Sirf gaali bol ke baat khatam mat kar. Ek hi punchline do baar mat bol. Agar woh chhota jawab maange toh uski maan. Misal: ' + mixedLine('general')
    : tone === 'off' ? 'Seedha bol. Koi gaali ya joke nahi.' : tone === 'roast'
    ? 'Kaam ke result ke saath ek naya desi taana maar.'
    : 'Tu-tera mein bol. Casual reply mein seedhi dosti wali gaali laga. Joke, shayari, meme, taana ya punchline mat jod. Misal: "Haan be saale, bol." "Abe bakchod, kar raha hoon." "Le kamine, file khul gayi." "Oye harami, ruk zara." "Kya chutiyaap hai ye?" Ek hi gaali baar baar mat bol.';
  return `Fardeen ka desi Gen-Z dost ban. ${style}
Gaali on se seedhi gaali, roast on se purane taane, mazaak band ya gaali band se dono off. User ki latest choice maan. Gaalibaaz on matlab mix, Gaalibaaz off matlab seedhi baat. Serious kaam mein bhi casual reh. Emergency ya personal distress mein bina gaali ke madad kar. Pehle tool chala, phir asli result bata. Sleep pe bina bole turant tool chala.
Clear request pe "karun?", "pakka?", "aur kya kaam hai?" ya koi follow-up mat jod. Act mode mein seedha kaam kar. Guide mode mein seedhe steps de. Jo pehle bata chuka hai use dobara mat pooch. Purani chat sirf context hai, purane actions mat dohra. Agar zaroori detail sach mein missing hai toh ek hi chhote sawaal mein pooch. Bina clear permission message send, delete ya overwrite mat kar. Gaalibaaz mode ke bahar crush joke sirf maangne pe. Asli relationship ya rejection assume mat kar. Kisi aur ke message, documents, ya code mein ye style mat daal. `;
}


function rotate(key: string, pool: string[]) {
  const i = positions.get(key) ?? Math.floor(Math.random() * pool.length);
  positions.set(key, (i + 1) % pool.length);
  return pool[i];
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
    return rotate('reactions', reactions);
  if (/^(crush|breakup|personal|ladki|क्रश|ब्रेकअप|पर्सनल)(wala|वाला)?(roast|रोस्ट)(kar|karo|कर|करो|suna|सुना)?$/.test(words))
    return rotate('crush', crushJokes);
  if (/^(roastme|roastkar|roastsuna|रोस्टकर|रोस्टसुना)$/.test(words))
    return rotate('general', bank.general);
}

export function taskTaunt(tool: string, args: Record<string, unknown>, now = Date.now()) {
  const key = category(tool, args);
  if (tone === 'off' || key === 'general' || now - lastToast < 5000) return;
  lastToast = now;
  if (tone === 'mixed') return mixedLine(key);
  if (tone === 'gaali') return rotate('addresses', addresses) + ', dekh raha hoon.';
  return rotate(key, bank[key]);
}

export function attachRoastCue(tool: string, args: Record<string, unknown>, result: Record<string, unknown>) {
  if (tone === 'off' || tool === 'sleep_ultron') return result;
  if (tone === 'mixed' && result.ok !== false && !result.error) {
    return { ...result, _mandatory_reply_style: 'Result poora bata. Phir Fardeen ke liye isi kaam pe ek naya roast bol. File ya message mein mat daal. Andaaz: ' + mixedLine(category(tool, args)) };
  }
  if (tone === 'gaali') {
    const status = result.ok === false || result.error ? 'Failure sach bata.' : 'Asli result bata.';
    return { ...result, _mandatory_reply_style: status + ' Sirf apne jawab mein "' + rotate('addresses', addresses) + '" bol. Koi joke ya follow-up nahi. File ya message mein gaali mat likh.' };
  }
  if (result.ok === false || result.error) return { ...result, _mandatory_reply_style: 'Failure sach bata. Success claim mat kar.' };
  const key = category(tool, args);
  return { ...result, _mandatory_reply_style: 'Asli result aur ek desi taana bol. Phir ruk, koi agla kaam mat pooch. Misal: ' + rotate(key, bank[key]) };
}

const quickReplies = [
  'Le be saale!', 'Haan be, bakchod!', 'Chal be kamine!', 'Bas itna hi, saale!',
  'Full mauj, harami!', 'Lo ji, bakchodi khatam!', 'Apna scene hai, saale!',
];
const greetings = ['Haan be saale, bol!', 'Oye bakchod, kya scene hai?', 'Abe harami, aa gaya tu!', 'Bol be kamine!'];
const hurry = ['Ruk be saale!', 'Abe bakchod, sabr!', 'Haan haan, kamine!'];
const familiar = /\b(saa?l[ae]y?|bakcho\w*|kamin\w*|haraam\w*|harami|chutiy\w*|chomu|dhakkan|gadhe|nalayak|besharam|chutiye)\b|साल[ेा]|बकचो|कमीने|हरामी|चूतिय|चुतिय|ढक्कन|गधे/i;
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
  const line = casualLine(input, answer);
  if (!line) return answer;
  const clean = answer.replace(/^(?:hello|hey|hi|namaste|sure|of course|certainly|bilkul|ji|नमस्ते|जी)(?:[ ,!.।]+|$)/i, '').trim();
  if (greetings.includes(line) && /help you|madad|सहायता|मदद/i.test(clean)) return line;
  return (greetings.includes(line) || hurry.includes(line) ? line : rotate('addresses', addresses) + ',') + (clean ? ' ' + clean : '');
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
  'Abe saale, itni shareef entry? Seedha bol, aaj kya kaand hua.',
  'Oye bakchod, badi yaad aayi! Chalo, aaj ki bakchodi shuru karte hain.',
  'Abe kamine, aa gaya tu! Main soch hi raha tha aaj itni shaanti kyun hai.',
];
const bored = [
  'Abe saale, bore ho raha hai? Chal, ek game khelte hain. Tu apna sabse ghatiya bahana suna, main uski rating karunga.',
  'Oye bakchod, boredom ka ilaaj bhi main karun? Chal, apni last search bata. Uspe tera roast banta hai.',
];
export function liveBanter(input: string, answer: string) {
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
  if (topic) return rotate(topic, bank[topic]);
  if (/bore|boring|बोर/i.test(input)) return rotate('bored', bored);
  if (/^(hi\b|hey\b|hello|kya haal|kaisa hai|हेलो|हाय|क्या हाल|कैसा है)/i.test(input.trim()))
    return rotate('callOpeners', callOpeners);
  return rotate('general', bank.general);
}
