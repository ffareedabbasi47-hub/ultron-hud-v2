// Match only complete imperatives. Ignore questions, quoted instructions and negations.
export function voiceCommand(input: string) {
  const s = input.toLowerCase().replace(/[.,!।\s]/gu, '')
    .replace(/^(ultron|अल्ट्रॉन|अल्ट्रोन|bhai|भाई|please|ab|अब)+/, '')
    .replace(/(bhai|भाई|please|yaar|यार)$/, '')
    .replace(/^(yeh?|यह|ये|is|इस)/, '')
    .replace(/बंद|बन्द/g, 'band').replace(/करो|कर/g, 'kar')
    .replace(/होम/g, 'home').replace(/पर|पे/g, 'par').replace(/जा/g, 'ja')
    .replace(/सब/g, 'sab').replace(/कुछ/g, 'kuch').replace(/के/g, 'ke')
    .replace(/karo/g, 'kar');
  if (/^(soja|सोja|sojao|goodnightultron|gotosleep|(live|लाइव)(session|सेशन)?bandkar)$/.test(s)) return 'sleep';
  if (/^(window|विंडो|खिड़की)(ko|को)?(band|close|क्लोज)kar$/.test(s)) return 'close_active_window';
  if (/^(video|vedeo|वीडियो|विडियो)(ko|को)?(bandkar|roko|रोको|stopkar)$/.test(s)) return 'close_video';
  if (/^(home(par|pe)?jasab(kuch)?bandkar(ke)?|sab(kuch)?bandkar(ke)?(home(par|pe)?ja)?)$/.test(s)) return 'go_home';
}
