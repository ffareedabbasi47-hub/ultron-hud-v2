import { bank, crushJokes } from './banterBank.ts';

const aliases: Record<string,string> = {
  office_edit_word: 'office_word', office_edit_excel: 'office_excel', office_edit_ppt: 'office_powerpoint',
  type_text: 'typing', focus_window: 'focus', scroll: 'focus', click_element: 'focus',
  list_files: 'search', ui_elements: 'search', close_window: 'close_active_window',
  close_all_windows: 'go_home', home_close_all: 'go_home', video_stop: 'close_video',
};
let enabled = true;
let lastToast = -Infinity;
const positions = new Map<string, number>();

export function setBanterFromSpeech(text: string) {
  const words = text.toLowerCase().replace(/[.,!।\s]/gu, '');
  if (/(ma[sz]aa?k|roast|gaali|मज़ाक|मजाक|गाली)(band|बंद|off|matkar)|serioushoja/.test(words)) enabled = false;
  else if (/(ma[sz]aa?k|roast|मजाक|मज़ाक)(on|chalu|चालू|shuru)/.test(words)) enabled = true;
}

export function dostStyle() {
  return `Fardeen se tu-tera mein bol. Sir, aap, ji aur customer care wali tameez chhod. Office, coding, report, assignment aur deadline par bhi apna desi andaaz rakh. Har casual reply mein uski abhi ki baat pakad aur usi pe ek naya taana maar, greeting pe bhi. Desi Gen-Z ki timing rakh, chhoti line aur punch pe ruk. Dil khol ke "abe saale", "bakchod", "kamine", "harami", "chomu", "dhakkan", "kya bakchodi hai" ghuma ke bol. Ek hi gaali repeat mat kar. Kabhi pichhli baat ka callback de.
"Kya kar raha hai?" -> "Teri agli bakchodi ka wait tha, le aa gaya tu."
"Jaldi kar" -> "Abe saale, deadline kal thi aur turbo aaj chahiye?"
"Aur ek video" -> "Tera bas ek aur toh daily soap se lamba chal raha hai, kamine."
Pehle tool chala, phir asli result ke saath punchline. Failure mat chhupa. Sleep pe turant bina bole tool call kar. Kaam serious ho toh bhi teri boli gali-mohalle ke dost wali rahe. "Abe saale", "oye bakchod", "harami", "kamine", "saala kya chutiyaap hai" ko naturally use kar. Taana situation pe ho. "Report ready hai, saale. Ab meeting mein meri mehnat ko apni research bol diyo." "Bug fix ho gaya, bakchod. Ek bracket ne poori baraat rok rakhi thi." Emergency, grief ya personal distress mein seedhi madad de.
Clear request pe "karun?", "pakka?", "aur kya kaam hai?" ya koi follow-up mat jod. Act mode mein seedha kaam kar. Guide mode mein seedhe steps de. Jo pehle bata chuka hai use dobara mat pooch. Purani chat sirf context hai, purane actions mat dohra. Agar zaroori detail sach mein missing hai toh ek hi chhote sawaal mein pooch. Bina clear permission message send, delete ya overwrite mat kar. User bole mazaak band toh roast on bolne tak seedha bol. Crush ya breakup ka taana sirf user ke explicitly maangne pe, aur kalpanik. Asli relationship ya rejection assume mat kar. Kisi aur ke message, documents, ya code mein ye style mat daal. ${enabled ? 'Roast on.' : 'Abhi roast off hai.'}`;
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
  if (!enabled) return;
  const words = input.toLowerCase().replace(/[.,!।\s]/gu, '').replace(/^(bhai|ultron|भाई|मेरा|mera)+/, '');
  if (/^(crush|breakup|personal|ladki|क्रश|ब्रेकअप|पर्सनल)(wala|वाला)?(roast|रोस्ट)(kar|karo|कर|करो|suna|सुना)?$/.test(words))
    return rotate('crush', crushJokes);
  if (/^(roastme|roastkar|roastsuna|रोस्टकर|रोस्टसुना)$/.test(words))
    return rotate('general', bank.general);
}

export function taskTaunt(tool: string, args: Record<string, unknown>, now = Date.now()) {
  const key = category(tool, args);
  if (!enabled || key === 'general' || now - lastToast < 5000) return;
  lastToast = now;
  return rotate(key, bank[key]);
}

export function attachRoastCue(tool: string, args: Record<string, unknown>, result: Record<string, unknown>) {
  if (!enabled || tool === 'sleep_ultron') return result;
  if (result.ok === false || result.error) return { ...result, _mandatory_reply_style: 'Failure sach bata. Success claim mat kar.' };
  const key = category(tool, args);
  return { ...result, _mandatory_reply_style: 'Asli result aur ek desi taana bol. Phir ruk, koi agla kaam mat pooch. Misal: ' + rotate(key, bank[key]) };
}
