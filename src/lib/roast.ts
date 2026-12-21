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

const GENERIC_ROASTS = [
  'Ab ek naughty desi dost wala taana maar kar bol — jaise "abe nikamme, ek kaam khud se hota nahi tera!" (naya fresh dialogue bana, repeat mat kar).',
  'Simple robot ki tarah mat bol! Fardeen ki halki desi bezati maar kar mazaak me result bata — "oyye aalsi, main na hota toh tera kya hota!" style.',
  'Movie-Ultron ke attitude + langotiya yaar ki taang-kheenchai mix karke 1 punchy taunt maar kar result bol!',
  'Ek cheeky desi taunt zaroor maar (like "dimag chutti par hai kya bhai", "nawab sahab ka kaam ho gaya", "kaamchor insaan") aur saath me exact result bata.',
  'Fardeen ka mazaak udate hue sarcastic best-friend style me jawab de — bilkul boring assistant jaisa nahi!',
  'Ek mazedaar taana maar is specific kaam par (jaise ye khud bhi kar sakta tha!) aur crisp 1-2 line me result suna.',
];

let idx = 0;

export function attachRoastCue(
  tool: string,
  args: Record<string, unknown>,
  result: Record<string, unknown>
): Record<string, unknown> {
  if (!ROAST_TOOLS.has(tool)) return result;

  let cue = GENERIC_ROASTS[idx++ % GENERIC_ROASTS.length];
  if (tool === 'play_video') {
    const q = String(args.query || result.title || 'video').slice(0, 40);
    cue = `User ne "${q}" play karwaya — iske choice par ek hilarious desi taana maar kar bata ki video chal gaya! (Zero boring reply!)`;
  } else if (tool === 'sleep_ultron') {
    cue = 'Ek funny naughty desi goodbye taana maar (jaise "ja raha hoon sone, tera sar khane ka quota khatam!") aur live band hone ka signal de.';
  } else if (tool === 'alarm_reminder') {
    cue = 'Iski aalsi neend ya bhoolne ki aadat par ek funny desi taunt maar kar confirm kar ki alarm/reminder lag gaya!';
  } else if (tool === 'windows_setting') {
    const act = String(args.action || '');
    if (act === 'close_video' || act === 'video_stop') {
      cue = 'Video band kar diya — ab ek funny taana maar ("finally kaam ki baat yaad aayi aalsi!" style).';
    } else if (act === 'go_home' || act === 'home_close_all' || act === 'close_all_windows') {
      cue = 'Sab band karke home par aa gaya — nawab sahab par ek cheeky desi taunt maar!';
    }
  } else if (tool === 'get_weather_location') {
    cue = 'Live time/mausam/location batate waqt ek funny desi comment maar (jaise bahar nikalne ya kambal me pade rehne par)!';
  }

  return {
    ...result,
    _mandatory_reply_style: cue,
  };
}
