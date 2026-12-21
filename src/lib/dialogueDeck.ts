// Store only bank indices, never microphone transcripts or user messages.
type Deck = { order: number[]; at: number };

function shuffle(size: number) {
  const ids = Array.from({length: size}, (_,i) => i);
  for (let i = size - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

function makeOrder(size: number) {
  if (size !== 100) return shuffle(size);
  // The bank stores ten openings x ten endings in diagonal order.
  // Permute both axes. Keep at least eight other endings between uses.
  const starts = shuffle(10), ends = shuffle(10);
  return Array.from({length:100}, (_,i) => {
    const start = starts[i % 10];
    const end = ends[(i + Math.floor(i / 10)) % 10];
    return ((end - start + 10) % 10) * 10 + start;
  });
}

export class DialogueDeck {
  private decks = new Map<string, Deck>();
  private part(key: string, size: number) {
    const name = 'ultron.banter.v2.' + key;
    let deck = this.decks.get(key);
    if (!deck) {
      try {
        const saved = JSON.parse(localStorage.getItem(name) || 'null');
        if (Array.isArray(saved?.order) && saved.order.length === size &&
            new Set(saved.order).size === size && saved.order.every((v:number) => Number.isInteger(v) && v>=0 && v<size) &&
            Number.isInteger(saved.at) && saved.at >= 0 && saved.at <= size) deck = saved;
      } catch { /* Memory-only when storage is unavailable. */ }
    }
    if (!deck || deck.order.length !== size) deck = {order:makeOrder(size),at:0};
    // Repeat the same shuffled cycle so a new cycle cannot replay yesterday's last lines.
    const id = deck.order[deck.at % size];
    deck.at = (deck.at + 1) % size;
    this.decks.set(key, deck);
    try { localStorage.setItem(name, JSON.stringify(deck)); } catch { /* Keep in memory. */ }
    return id;
  }
  take(key: string, pool: string[]) {
    return pool[this.part(key, pool.length)];
  }
}

// Only count consecutive playful turns. Repeating a real command is not teasing.
export class BanterStreak {
  private count = 0;
  private last = -Infinity;
  private cooldown = 0;
  reset() { this.count = 0; this.last = -Infinity; }
  step(input: string, now = Date.now()) {
    if (now - this.last > 90000) this.reset();
    this.last = now;
    if (this.cooldown > 0) { this.cooldown--; return false; }
    const playful = /\b(bakwas|bakwaas|bakchodi|bakchod|saale|kamine|harami|chomu|pagal|nautanki|chutiya|chutiye|lol|lmao|hahaha|haha|chal be|hat be|hatt be|kuch bhi|aur suna|mazaak|masti)\b|बकवास|बकचो|साले|कमीने|हरामी|नौटंकी|पागल|हाहा|😂|🤣/iu;
    const skip = /\b(mat|nahi|stop|bas|band|serious|help|hurt|sad|upset|breakup|ex|crush|relationship|dard|pareshan|open|close|delete|khol|bhej|likh|send|call|install|bana|code|file|alarm|message|translate|explain|sorry|video|music|app|window|chrome|chalana|chala|kar de|karo|study|padhai|galat suna|baja)\b|छोड़|दुख|ब्रेकअप|परेशान|मदद|बंद|मत |नहीं|खोल|भेज|लिख|दर्द|चला|वीडियो|खिड़की|बजा/iu;
    if (input.length > 100 || skip.test(input) || !playful.test(input)) {
      this.count = 0;
      return false;
    }
    if (++this.count < 3) return false;
    this.count = 0;
    this.cooldown = 5;
    return true;
  }
}
