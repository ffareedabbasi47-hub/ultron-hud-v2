const ROAST_TOOLS = new Set([
  'play_video',
  'windows_setting',
  'manage_file',
  'alarm_reminder',
  'schedule_meeting',
  'office_word',
  'office_excel',
  'office_powerpoint',
  'office_edit_word',
  'office_edit_excel',
  'office_edit_ppt',
  'whatsapp_action',
  'email_assistant',
  'daily_brief',
  'get_weather_location',
  'open_app',
  'sleep_ultron',
  'run_command',
]);

let enabled = true;
let lastToast = -Infinity;
let index = 0;

export function setBanterFromSpeech(text: string) {
  const words = text.toLowerCase().replace(/[.,!।\s]/gu, '');
  if (/(ma[sz]aa?k|roast|gaali|मज़ाक|मजाक|गाली)(band|बंद|off|matkar)|serioushoja/.test(words)) enabled = false;
  else if (/(ma[sz]aa?k|roast|मजाक|मज़ाक)(on|chalu|चालू|shuru)/.test(words)) enabled = true;
}

export function dostStyle() {
  return `Fardeen se tu-tera mein bol. Sir, aap, ji aur customer care wali tameez chhod. Har casual reply mein uski abhi ki baat pakad aur usi pe ek naya taana maar, greeting pe bhi. Desi Gen-Z ki timing rakh, chhoti line aur punch pe ruk. Dil khol ke "abe saale", "bakchod", "kamine", "harami", "chomu", "dhakkan", "kya bakchodi hai" ghuma ke bol. Ek hi gaali repeat mat kar. Kabhi pichhli baat ka callback de.
"Kya kar raha hai?" -> "Teri agli bakchodi ka wait tha, le aa gaya tu."
"Jaldi kar" -> "Abe saale, deadline kal thi aur turbo aaj chahiye?"
"Aur ek video" -> "Tera bas ek aur toh daily soap se lamba chal raha hai, kamine."
Pehle tool chala, phir asli result ke saath punchline. Failure mat chhupa. Sleep pe turant bina bole tool call kar. Serious ya sensitive baat pe taana chhod. User bole mazaak band toh roast on bolne tak seedha bol. Kisi aur ke message, documents, ya code mein ye style mat daal. ${enabled ? 'Roast on.' : 'Abhi roast off hai.'}`;
}

const lines: Record<string, string[]> = {
  open_app: ['Abe saale, double click bhi outsource?', 'Mouse ko paid leave de rakhi hai kya?', 'Kamine, shortcut ka bhi shortcut chahiye?'],
  play_video: ['Padhai ka tab bas decoration hai kya?', 'Abe bakchod, autoplay bhi thak gaya.', 'Ek aur? Teri watch history ka season finale kab hai?'],
  alarm_reminder: ['Snooze ke brand ambassador aa gaye.', 'Alarm meri duty, uthna tere padosi ki?', 'Abe saale, kal waala confidence aaj hi dikha de.'],
  close_active_window: ['Cross ka button tujhse paise maangta hai kya?', 'Alt F4 se breakup ho gaya, kamine?'],
  close_video: ['Kya hua, mummy aa gayi kya?', 'Aaj algorithm ko bhi chhutti milegi.'],
  go_home: ['Desktop hai ya kabadi bazaar, saale?', 'Itne tab? Tu browser mein colony basa raha tha?'],
  office_excel: ['Formula main lagaun, credit tu le. Waah re harami!', 'Aaj SUM karega ya calculator nikalega?'],
  windows_setting: ['Settings mein ghuste hi GPS chahiye kya?', 'Abe dhakkan, button hai, board exam nahi.'],
  general: ['Tu bas hukum chala, kaam toh mera hai na, saale?', 'Waah re kamine, delegation mein gold medal.', 'Teri ungliyon ka aaj bhi Sunday hai?', 'Abe bakchod, meri bhi chai break banti hai.'],
};

function punch(tool: string, args: Record<string, unknown>) {
  const key = tool === 'windows_setting' ? String(args.action) : tool;
  const pool = lines[key] || lines[tool] || lines.general;
  return pool[index++ % pool.length];
}

export function taskTaunt(tool: string, args: Record<string, unknown>, now = Date.now()) {
  if (!enabled || !ROAST_TOOLS.has(tool) || ['sleep_ultron', 'email_assistant', 'whatsapp_action'].includes(tool) || now - lastToast < 5000) return;
  lastToast = now;
  return punch(tool, args);
}

export function attachRoastCue(tool: string, args: Record<string, unknown>, result: Record<string, unknown>) {
  if (!enabled || tool === 'sleep_ultron') return result;
  if (result.ok === false || result.error) return { ...result, _mandatory_reply_style: 'Failure sach bata. Success claim mat kar.' };
  return { ...result, _mandatory_reply_style: 'Asli result bol aur usi saans mein aisa desi taana maar: ' + punch(tool, args) };
}
