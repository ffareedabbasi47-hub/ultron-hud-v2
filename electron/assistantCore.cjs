const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const http = require('http');
const { execFile } = require('child_process');
const { Notification, shell } = require('electron');

const WMO_CODES = {
  0: 'Clear sky',
  1: 'Mainly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Foggy',
  48: 'Icy fog',
  51: 'Light drizzle',
  53: 'Drizzle',
  55: 'Heavy drizzle',
  56: 'Freezing drizzle',
  57: 'Heavy freezing drizzle',
  61: 'Light rain',
  63: 'Rain',
  65: 'Heavy rain',
  66: 'Freezing rain',
  67: 'Heavy freezing rain',
  71: 'Light snow',
  73: 'Snowfall',
  75: 'Heavy snow',
  77: 'Snow grains',
  80: 'Rain showers',
  81: 'Moderate showers',
  82: 'Heavy showers',
  85: 'Snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm w/ hail',
  99: 'Severe thunderstorm',
};

function fetchJson(url, timeoutMs = 4500) {
  return new Promise((resolve) => {
    const lib = url.startsWith('https:') ? https : http;
    let done = false;
    const fin = (val) => {
      if (done) return;
      done = true;
      resolve(val);
    };
    const req = lib.get(
      url,
      { headers: { 'User-Agent': 'ULTRON-Desktop/6.7', Accept: 'application/json' } },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          return fetchJson(res.headers.location, timeoutMs).then(fin);
        }
        let body = '';
        res.on('data', (c) => {
          body += c;
          if (body.length > 200000) res.destroy();
        });
        res.on('end', () => {
          try {
            fin(JSON.parse(body));
          } catch {
            fin(null);
          }
        });
      }
    );
    req.setTimeout(timeoutMs, () => {
      req.destroy();
      fin(null);
    });
    req.on('error', () => fin(null));
  });
}

function getLocalClock() {
  const now = new Date();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  const timeStr = now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
    timeZone: tz,
  });
  const dateStr = now.toLocaleDateString('en-IN', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: tz,
  });
  return {
    iso: now.toISOString(),
    timestamp: now.getTime(),
    time: timeStr,
    date: dateStr,
    timezone: tz,
    hour: now.getHours(),
    minute: now.getMinutes(),
    dayOfWeek: now.toLocaleDateString('en-IN', { weekday: 'long', timeZone: tz }),
  };
}

let cachedLoc = null;
let cachedLocAt = 0;
let cachedWeather = null;
let cachedWeatherAt = 0;

async function detectLocation(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedLoc && now - cachedLocAt < 30 * 60 * 1000) return cachedLoc;

  // 1) ipwho.is (HTTPS, zero key, clean JSON)
  const a = await fetchJson('https://ipwho.is/', 4500);
  if (a && a.success !== false && a.city && Number.isFinite(Number(a.latitude))) {
    cachedLoc = {
      city: String(a.city),
      region: String(a.region || ''),
      country: String(a.country || ''),
      countryCode: String(a.country_code || ''),
      lat: Number(a.latitude),
      lon: Number(a.longitude),
      timezone: String(a.timezone?.id || Intl.DateTimeFormat().resolvedOptions().timeZone || ''),
      source: 'ipwho.is',
    };
    cachedLocAt = now;
    return cachedLoc;
  }

  // 2) ipapi.co fallback
  const b = await fetchJson('https://ipapi.co/json/', 4500);
  if (b && b.city && Number.isFinite(Number(b.latitude))) {
    cachedLoc = {
      city: String(b.city),
      region: String(b.region || ''),
      country: String(b.country_name || b.country || ''),
      countryCode: String(b.country_code || ''),
      lat: Number(b.latitude),
      lon: Number(b.longitude),
      timezone: String(b.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || ''),
      source: 'ipapi.co',
    };
    cachedLocAt = now;
    return cachedLoc;
  }

  // 3) ip-api.com fallback
  const c = await fetchJson('http://ip-api.com/json/?fields=status,country,countryCode,regionName,city,lat,lon,timezone', 4000);
  if (c && c.status === 'success' && c.city) {
    cachedLoc = {
      city: String(c.city),
      region: String(c.regionName || ''),
      country: String(c.country || ''),
      countryCode: String(c.countryCode || ''),
      lat: Number(c.lat),
      lon: Number(c.lon),
      timezone: String(c.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone || ''),
      source: 'ip-api.com',
    };
    cachedLocAt = now;
    return cachedLoc;
  }

  // 4) Offline timezone fallback
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  const guessCity = tz.includes('/') ? tz.split('/').pop().replace(/_/g, ' ') : tz;
  return {
    city: guessCity,
    region: '',
    country: tz.includes('Kolkata') ? 'India' : '',
    lat: null,
    lon: null,
    timezone: tz,
    source: 'timezone-fallback',
  };
}

async function fetchWeatherByCoords(lat, lon, tz = 'auto') {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
    `&forecast_days=2&timezone=${encodeURIComponent(tz || 'auto')}`;
  const data = await fetchJson(url, 5000);
  if (!data || !data.current) return null;
  const cur = data.current;
  const d = data.daily || {};
  const code = Number(cur.weather_code ?? 0);
  return {
    tempC: Math.round(Number(cur.temperature_2m) * 10) / 10,
    feelsLikeC: Math.round(Number(cur.apparent_temperature) * 10) / 10,
    humidityPct: Number(cur.relative_humidity_2m ?? 0),
    windKmh: Math.round(Number(cur.wind_speed_10m ?? 0) * 10) / 10,
    precipitationMm: Number(cur.precipitation ?? 0),
    isDay: Boolean(cur.is_day),
    condition: WMO_CODES[code] || `Code ${code}`,
    weatherCode: code,
    todayMaxC: Array.isArray(d.temperature_2m_max) ? Math.round(Number(d.temperature_2m_max[0])) : null,
    todayMinC: Array.isArray(d.temperature_2m_min) ? Math.round(Number(d.temperature_2m_min[0])) : null,
    rainChancePct: Array.isArray(d.precipitation_probability_max) ? Number(d.precipitation_probability_max[0] ?? 0) : null,
    tomorrowCondition: Array.isArray(d.weather_code) && d.weather_code.length > 1 ? (WMO_CODES[Number(d.weather_code[1])] || '') : '',
    tomorrowMaxC: Array.isArray(d.temperature_2m_max) && d.temperature_2m_max.length > 1 ? Math.round(Number(d.temperature_2m_max[1])) : null,
    tomorrowMinC: Array.isArray(d.temperature_2m_min) && d.temperature_2m_min.length > 1 ? Math.round(Number(d.temperature_2m_min[1])) : null,
    source: 'open-meteo',
  };
}

async function geocodeCity(cityQuery) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cityQuery)}&count=1&language=en&format=json`;
  const data = await fetchJson(url, 4500);
  const hit = data?.results?.[0];
  if (!hit) return null;
  return {
    city: hit.name,
    region: hit.admin1 || '',
    country: hit.country || '',
    lat: hit.latitude,
    lon: hit.longitude,
    timezone: hit.timezone || 'auto',
    source: 'open-meteo-geocoding',
  };
}

async function getWeatherAndLocation({ city = '', forceRefresh = false } = {}) {
  const clock = getLocalClock();
  const customCity = String(city || '').trim();

  let loc = null;
  if (customCity) {
    loc = await geocodeCity(customCity);
    if (!loc) return { ok: false, error: `City not found: ${customCity}`, clock };
  } else {
    loc = await detectLocation(forceRefresh);
  }

  let weather = null;
  if (Number.isFinite(loc.lat) && Number.isFinite(loc.lon)) {
    const cacheFresh = !customCity && !forceRefresh && cachedWeather && Date.now() - cachedWeatherAt < 10 * 60 * 1000;
    if (cacheFresh) {
      weather = cachedWeather;
    } else {
      weather = await fetchWeatherByCoords(loc.lat, loc.lon, loc.timezone || clock.timezone);
      if (weather && !customCity) {
        cachedWeather = weather;
        cachedWeatherAt = Date.now();
      }
    }
  }

  const placeLabel = [loc.city, loc.region, loc.country].filter(Boolean).join(', ');
  const summary = weather
    ? `${placeLabel} | ${weather.tempC}°C (feels ${weather.feelsLikeC}°C), ${weather.condition}, Humidity ${weather.humidityPct}%, Wind ${weather.windKmh} km/h, High/Low ${weather.todayMaxC}°/${weather.todayMinC}°C${weather.rainChancePct != null ? `, Rain ${weather.rainChancePct}%` : ''}`
    : `${placeLabel} (weather unavailable offline)`;

  return {
    ok: true,
    clock,
    location: loc,
    weather,
    summary,
  };
}

// =========================================================================
// PERSISTENT ALARMS, REMINDERS & MEETING SCHEDULER (Real Timers + Toast!)
// =========================================================================
function parseWhenToTimestamp(input, minutesFallback = 0) {
  const now = new Date();
  const mins = Number(minutesFallback);
  if (Number.isFinite(mins) && mins > 0) {
    return now.getTime() + Math.round(mins * 60 * 1000);
  }
  const raw = String(input || '').trim();
  if (!raw) return null;

  // Relative Hindi/English: "in 10 min", "10 minute", "2 hours", "30 sec", "1 ghante"
  const relM = raw.match(/(?:in\s+|after\s+)?(\d+(?:\.\d+)?)\s*(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|ghanta|ghante|d|day|days)\b/i);
  if (relM && !raw.includes(':') && !/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const n = Number(relM[1]);
    const u = relM[2].toLowerCase();
    const mult =
      u.startsWith('s') ? 1000
      : u.startsWith('m') ? 60000
      : u.startsWith('h') || u.startsWith('g') ? 3600000
      : 86400000;
    return now.getTime() + Math.round(n * mult);
  }

  // ISO / standard Date parse
  const parsed = Date.parse(raw);
  if (Number.isFinite(parsed) && parsed > now.getTime() - 60000) {
    return parsed;
  }

  // Natural time: "7:30 am", "7:30pm", "19:45", "tomorrow 8 am", "kal 9:15 am", "subah 6 baje"
  const low = raw.toLowerCase();
  const isTomorrow = /\b(tomorrow|kal)\b/.test(low);
  const timeM = low.match(/(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|baje|subah|raat|shaam|dopahar)?/);
  if (timeM) {
    let hh = Number(timeM[1]);
    const mm = Number(timeM[2] || 0);
    const mod = (timeM[3] || '').replace(/\./g, '');
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      if (mod === 'pm' || /\b(shaam|raat|evening|night)\b/.test(low)) {
        if (hh < 12) hh += 12;
      } else if (mod === 'am' || /\b(subah|morning)\b/.test(low)) {
        if (hh === 12) hh = 0;
      }
      const d = new Date(now);
      d.setHours(hh, mm, 0, 0);
      if (isTomorrow || d.getTime() <= now.getTime() + 1000) {
        d.setDate(d.getDate() + 1);
      }
      return d.getTime();
    }
  }
  return null;
}

function playAlarmSound(isAlarm = false) {
  const cmd = isAlarm
    ? `1..3 | ForEach-Object { [System.Media.SystemSounds]::Exclamation.Play(); [console]::Beep(880,220); Start-Sleep -Milliseconds 120 }`
    : `[System.Media.SystemSounds]::Asterisk.Play(); [console]::Beep(660,180)`;
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', cmd], { windowsHide: true }, () => {});
}

function toIcsDateUtc(ms) {
  return new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function createAssistantCore({ app, logLine, onAlert }) {
  const storePath = path.join(app.getPath('userData'), 'reminders.json');
  let items = [];
  let timer = null;

  function load() {
    try {
      if (fs.existsSync(storePath)) {
        const parsed = JSON.parse(fs.readFileSync(storePath, 'utf-8'));
        if (Array.isArray(parsed)) items = parsed;
      }
    } catch {
      items = [];
    }
  }

  function save() {
    try {
      fs.mkdirSync(path.dirname(storePath), { recursive: true });
      fs.writeFileSync(storePath, JSON.stringify(items, null, 2), 'utf-8');
    } catch (err) {
      logLine?.(`Reminder save err: ${err.message}`);
    }
  }

  function formatItem(it) {
    return {
      ...it,
      triggerLocal: new Date(it.triggerAt).toLocaleString('en-IN', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }),
      remainingMin: Math.max(0, Math.round((it.triggerAt - Date.now()) / 60000)),
    };
  }

  function fireItem(it) {
    it.fired = true;
    it.firedAt = Date.now();
    save();
    const isAlarm = it.type === 'alarm';
    const title = isAlarm ? `⏰ ULTRON Alarm: ${it.label}` : it.type === 'meeting' ? `📅 Meeting Soon: ${it.label}` : `🔔 Reminder: ${it.label}`;
    const body = it.note || (isAlarm ? 'Uth ja bhai, time ho gaya!' : `Scheduled for ${new Date(it.triggerAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })}`);
    logLine?.(`ALERT_FIRED type=${it.type} id=${it.id} label=${it.label}`);

    playAlarmSound(isAlarm);
    try {
      if (Notification.isSupported()) {
        const n = new Notification({ title, body, urgency: isAlarm ? 'critical' : 'normal' });
        n.show();
      }
    } catch {}
    onAlert?.({ id: it.id, type: it.type, label: it.label, title, body, triggerAt: it.triggerAt });
  }

  function startScheduler() {
    load();
    if (timer) return;
    timer = setInterval(() => {
      const now = Date.now();
      for (const it of items) {
        if (!it.fired && it.triggerAt <= now) {
          // Don't fire super-old stale items (>24h missed while PC off)
          if (now - it.triggerAt < 24 * 3600 * 1000) {
            fireItem(it);
          } else {
            it.fired = true;
            save();
          }
        }
      }
    }, 1000);
  }

  function stopScheduler() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function handleAlarmReminder(args = {}) {
    const act = String(args.action || 'set_reminder').toLowerCase().trim();
    if (act === 'list') {
      const active = items.filter((i) => !i.fired).sort((a, b) => a.triggerAt - b.triggerAt).map(formatItem);
      return { ok: true, count: active.length, items: active };
    }
    if (act === 'clear') {
      const before = items.length;
      items = [];
      save();
      return { ok: true, cleared: before };
    }
    if (act === 'delete' || act === 'cancel') {
      const id = String(args.id || '').trim();
      const match = String(args.match || args.label || args.text || '').toLowerCase().trim();
      const before = items.length;
      items = items.filter((i) => {
        if (id && i.id === id) return false;
        if (match && String(i.label || '').toLowerCase().includes(match)) return false;
        return true;
      });
      save();
      return { ok: true, removed: before - items.length, remaining: items.filter((i) => !i.fired).length };
    }

    const type = act.includes('alarm') ? 'alarm' : act.includes('meeting') ? 'meeting' : 'reminder';
    const label = String(args.label || args.text || args.title || (type === 'alarm' ? 'Alarm' : 'Reminder')).trim();
    const triggerAt = parseWhenToTimestamp(args.when || args.time || '', args.minutes || 0);
    if (!triggerAt) {
      return { ok: false, error: `Could not understand time "${args.when || args.time || ''}". Use e.g. "in 10 min", "7:30 am", "tomorrow 9:00 am", or ISO datetime.` };
    }
    const entry = {
      id: `${type}_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      type,
      label,
      note: String(args.note || '').trim(),
      triggerAt,
      createdAt: Date.now(),
      fired: false,
    };
    items.push(entry);
    save();
    return { ok: true, action: act, item: formatItem(entry) };
  }

  async function scheduleMeeting(args = {}) {
    const title = String(args.title || args.summary || 'ULTRON Meeting').trim();
    const startMs = parseWhenToTimestamp(args.start || args.when || args.time || '', args.inMinutes || 0);
    if (!startMs) {
      return { ok: false, error: `Could not parse meeting start time "${args.start || args.when || ''}". Use e.g. "tomorrow 4:00 pm", "2026-12-22T16:00", or "in 60 min".` };
    }
    const durationMin = Math.max(5, Math.min(480, Number(args.durationMin) || 30));
    const endMs = startMs + durationMin * 60000;
    const location = String(args.location || 'Online / Google Meet').trim();
    const description = String(args.description || args.body || args.notes || 'Scheduled by ULTRON').trim();
    const attendees = Array.isArray(args.attendees) ? args.attendees.filter(Boolean) : [];

    // 1) Create real RFC-5545 .ics calendar file on Desktop!
    const safeFile = title.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'Meeting';
    const icsDir = path.join(os.homedir(), 'Desktop');
    fs.mkdirSync(icsDir, { recursive: true });
    const icsPath = path.join(icsDir, `${safeFile}.ics`);
    const uid = `ultron-${Date.now()}@local`;
    const esc = (s) => String(s || '').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//ULTRON Desktop AI//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${toIcsDateUtc(Date.now())}`,
      `DTSTART:${toIcsDateUtc(startMs)}`,
      `DTEND:${toIcsDateUtc(endMs)}`,
      `SUMMARY:${esc(title)}`,
      `LOCATION:${esc(location)}`,
      `DESCRIPTION:${esc(description)}`,
      ...attendees.map((a) => `ATTENDEE;RSVP=TRUE:mailto:${String(a).trim()}`),
      'BEGIN:VALARM',
      'TRIGGER:-PT10M',
      'ACTION:DISPLAY',
      `DESCRIPTION:Meeting starting soon: ${esc(title)}`,
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR',
    ];
    fs.writeFileSync(icsPath, lines.join('\r\n'), 'utf-8');

    // 2) Auto-set a live ULTRON reminder 10 minutes before the meeting (or at start if < 10 min away)
    const remindAt = startMs - Date.now() > 12 * 60000 ? startMs - 10 * 60000 : startMs;
    const reminderEntry = {
      id: `meeting_${Date.now()}_${Math.floor(Math.random() * 999)}`,
      type: 'meeting',
      label: title,
      note: `${durationMin} min • ${location}${startMs - Date.now() > 12 * 60000 ? ' (10 min me start!)' : ''}`,
      triggerAt: remindAt,
      createdAt: Date.now(),
      fired: false,
    };
    items.push(reminderEntry);
    save();

    // 3) Optionally open pre-filled Google Calendar event URL
    const gcalUrl =
      `https://calendar.google.com/calendar/render?action=TEMPLATE` +
      `&text=${encodeURIComponent(title)}` +
      `&dates=${toIcsDateUtc(startMs)}/${toIcsDateUtc(endMs)}` +
      `&details=${encodeURIComponent(description)}` +
      `&location=${encodeURIComponent(location)}` +
      (attendees.length ? `&add=${encodeURIComponent(attendees.join(','))}` : '');

    if (args.openCalendar !== false) {
      if (String(args.provider || '').toLowerCase() === 'google') {
        await shell.openExternal(gcalUrl);
      } else {
        // Opens .ics in default Windows Calendar / Outlook app immediately!
        await shell.openPath(icsPath).catch(() => {});
      }
    }

    return {
      ok: true,
      title,
      startLocal: new Date(startMs).toLocaleString('en-IN', { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }),
      durationMin,
      location,
      attendees,
      icsPath,
      googleCalendarUrl: gcalUrl,
      reminder: formatItem(reminderEntry),
    };
  }

  return {
    startScheduler,
    stopScheduler,
    handleAlarmReminder,
    scheduleMeeting,
    getWeatherAndLocation,
    getLocalClock,
  };
}

module.exports = {
  createAssistantCore,
  getLocalClock,
  getWeatherAndLocation,
  parseWhenToTimestamp,
};
