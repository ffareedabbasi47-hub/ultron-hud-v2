/**
 * Real HTTP Connectors Backend (runs in Electron main process with zero CORS issues).
 * Every credential comes directly from the OS safeStorage encrypted vault.
 * Zero mock data — every call hits the real upstream API.
 */

async function jsonFetch(url, opts = {}) {
  const res = await fetch(url, opts);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text.slice(0, 1200) };
  }
  return { ok: res.ok, status: res.status, data };
}

function encodeBase64Url(str) {
  return Buffer.from(str, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function testConnector(id, creds = {}) {
  try {
    switch (id) {
      case 'gmail': {
        if (!creds.token) return { ok: false, message: 'Google OAuth Access Token required.' };
        const r = await jsonFetch('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
          headers: { Authorization: `Bearer ${creds.token}` },
        });
        return r.ok ? { ok: true, message: `Connected: ${r.data?.emailAddress}` } : { ok: false, message: r.data?.error?.message || `HTTP ${r.status}` };
      }
      case 'gcalendar': {
        if (!creds.token) return { ok: false, message: 'Google OAuth Access Token required.' };
        const r = await jsonFetch('https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=3', {
          headers: { Authorization: `Bearer ${creds.token}` },
        });
        return r.ok ? { ok: true, message: `Connected (${(r.data?.items || []).length} calendars)` } : { ok: false, message: r.data?.error?.message || `HTTP ${r.status}` };
      }
      case 'gdrive': {
        if (!creds.token) return { ok: false, message: 'Google OAuth Access Token required.' };
        const r = await jsonFetch('https://www.googleapis.com/drive/v3/about?fields=user', {
          headers: { Authorization: `Bearer ${creds.token}` },
        });
        return r.ok ? { ok: true, message: `Connected: ${r.data?.user?.emailAddress || 'Google Drive'}` } : { ok: false, message: r.data?.error?.message || `HTTP ${r.status}` };
      }
      case 'github': {
        if (!creds.token) return { ok: false, message: 'GitHub Personal Access Token required.' };
        const r = await jsonFetch('https://api.github.com/user', {
          headers: { Authorization: `Bearer ${creds.token}`, 'User-Agent': 'ULTRON-Desktop' },
        });
        return r.ok ? { ok: true, message: `Connected: @${r.data?.login}` } : { ok: false, message: r.data?.message || `HTTP ${r.status}` };
      }
      case 'notion': {
        if (!creds.token) return { ok: false, message: 'Notion Integration Token required.' };
        const r = await jsonFetch('https://api.notion.com/v1/users/me', {
          headers: { Authorization: `Bearer ${creds.token}`, 'Notion-Version': '2022-06-28' },
        });
        return r.ok ? { ok: true, message: `Connected: ${r.data?.name || 'Notion Workspace'}` } : { ok: false, message: r.data?.message || `HTTP ${r.status}` };
      }
      case 'slack': {
        if (!creds.token) return { ok: false, message: 'Slack Bot Token or Webhook URL required.' };
        if (creds.token.startsWith('https://hooks.slack.com/')) {
          return { ok: true, message: 'Webhook URL configured (ready to post).' };
        }
        const r = await jsonFetch('https://slack.com/api/auth.test', {
          method: 'POST',
          headers: { Authorization: `Bearer ${creds.token}` },
        });
        return r.data?.ok ? { ok: true, message: `Connected: ${r.data.team} (${r.data.user})` } : { ok: false, message: r.data?.error || `HTTP ${r.status}` };
      }
      case 'discord': {
        if (!creds.webhookUrl || !creds.webhookUrl.startsWith('https://')) {
          return { ok: false, message: 'Discord Webhook URL required.' };
        }
        const r = await jsonFetch(creds.webhookUrl);
        return r.ok ? { ok: true, message: `Connected: ${r.data?.name || 'Discord Channel'}` } : { ok: false, message: `HTTP ${r.status}` };
      }
      case 'telegram': {
        if (!creds.token) return { ok: false, message: 'Telegram Bot Token required.' };
        const r = await jsonFetch(`https://api.telegram.org/bot${creds.token}/getMe`);
        return r.data?.ok ? { ok: true, message: `Connected: @${r.data.result?.username}` } : { ok: false, message: r.data?.description || `HTTP ${r.status}` };
      }
      case 'todoist': {
        if (!creds.token) return { ok: false, message: 'Todoist API Token required.' };
        const r = await jsonFetch('https://api.todoist.com/rest/v2/projects', {
          headers: { Authorization: `Bearer ${creds.token}` },
        });
        return r.ok ? { ok: true, message: `Connected (${Array.isArray(r.data) ? r.data.length : 0} projects)` } : { ok: false, message: `HTTP ${r.status}` };
      }
      case 'linear': {
        if (!creds.token) return { ok: false, message: 'Linear API Key required.' };
        const r = await jsonFetch('https://api.linear.app/graphql', {
          method: 'POST',
          headers: { Authorization: creds.token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: '{ viewer { name email } }' }),
        });
        return r.ok && r.data?.data?.viewer ? { ok: true, message: `Connected: ${r.data.data.viewer.name}` } : { ok: false, message: r.data?.errors?.[0]?.message || `HTTP ${r.status}` };
      }
      case 'weather': {
        if (!creds.apiKey) return { ok: false, message: 'OpenWeatherMap API Key required.' };
        const r = await jsonFetch(`https://api.openweathermap.org/data/2.5/weather?q=Delhi&units=metric&appid=${encodeURIComponent(creds.apiKey)}`);
        return r.ok ? { ok: true, message: `Connected (Delhi: ${r.data?.main?.temp}°C)` } : { ok: false, message: r.data?.message || `HTTP ${r.status}` };
      }
      case 'tavily': {
        if (!creds.apiKey) return { ok: false, message: 'Tavily API Key required.' };
        const r = await jsonFetch('https://api.tavily.com/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ api_key: creds.apiKey, query: 'ping', max_results: 1 }),
        });
        return r.ok ? { ok: true, message: 'Connected: Tavily live search ready.' } : { ok: false, message: r.data?.detail || `HTTP ${r.status}` };
      }
      case 'webhook': {
        if (!creds.webhookUrl || !/^https?:\/\//i.test(creds.webhookUrl)) {
          return { ok: false, message: 'Valid http(s) Webhook URL required.' };
        }
        return { ok: true, message: 'Custom Webhook configured & ready.' };
      }
      default:
        return { ok: false, message: `Unknown connector: ${id}` };
    }
  } catch (err) {
    return { ok: false, message: err.message };
  }
}

async function execConnector(id, action, args = {}, creds = {}) {
  try {
    switch (id) {
      case 'gmail': {
        if (!creds.token) return { ok: false, error: 'Gmail not connected.' };
        const hdrs = { Authorization: `Bearer ${creds.token}`, 'Content-Type': 'application/json' };
        if (action === 'send_email') {
          const raw = `To: ${args.to}\r\nSubject: ${args.subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${args.body || ''}`;
          const r = await jsonFetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
            method: 'POST',
            headers: hdrs,
            body: JSON.stringify({ raw: encodeBase64Url(raw) }),
          });
          return r.ok ? { ok: true, id: r.data?.id } : { ok: false, error: r.data?.error?.message || `HTTP ${r.status}` };
        }
        const q = encodeURIComponent(args.query || 'in:inbox');
        const list = await jsonFetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${q}&maxResults=${Math.min(10, Number(args.limit) || 6)}`, { headers: hdrs });
        if (!list.ok) return { ok: false, error: list.data?.error?.message || `HTTP ${list.status}` };
        const ids = (list.data?.messages || []).slice(0, 6);
        const emails = [];
        for (const m of ids) {
          const msg = await jsonFetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`, { headers: hdrs });
          const hs = msg.data?.payload?.headers || [];
          const getH = (n) => (hs.find((x) => x.name === n) || {}).value || '';
          emails.push({ subject: getH('Subject'), from: getH('From'), date: getH('Date'), snippet: msg.data?.snippet || '' });
        }
        return { ok: true, count: emails.length, emails };
      }

      case 'gcalendar': {
        if (!creds.token) return { ok: false, error: 'Google Calendar not connected.' };
        const hdrs = { Authorization: `Bearer ${creds.token}`, 'Content-Type': 'application/json' };
        if (action === 'create_event') {
          const startIso = args.start || new Date(Date.now() + 3600000).toISOString();
          const endIso = args.end || new Date(new Date(startIso).getTime() + (Number(args.durationMin) || 30) * 60000).toISOString();
          const r = await jsonFetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
            method: 'POST',
            headers: hdrs,
            body: JSON.stringify({
              summary: args.title || args.summary || 'ULTRON Event',
              description: args.description || '',
              location: args.location || '',
              start: { dateTime: startIso },
              end: { dateTime: endIso },
            }),
          });
          return r.ok ? { ok: true, event: r.data?.summary, link: r.data?.htmlLink } : { ok: false, error: r.data?.error?.message || `HTTP ${r.status}` };
        }
        const now = encodeURIComponent(new Date().toISOString());
        const r = await jsonFetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${now}&singleEvents=true&orderBy=startTime&maxResults=${Math.min(12, Number(args.limit) || 8)}`, { headers: hdrs });
        if (!r.ok) return { ok: false, error: r.data?.error?.message || `HTTP ${r.status}` };
        return {
          ok: true,
          events: (r.data?.items || []).map((e) => ({
            title: e.summary,
            start: e.start?.dateTime || e.start?.date,
            location: e.location || '',
          })),
        };
      }

      case 'gdrive': {
        if (!creds.token) return { ok: false, error: 'Google Drive not connected.' };
        const q = args.query ? `&q=${encodeURIComponent(`name contains '${String(args.query).replace(/'/g, '')}'`)}` : '';
        const r = await jsonFetch(`https://www.googleapis.com/drive/v3/files?pageSize=12&fields=files(id,name,mimeType,modifiedTime,webViewLink)${q}`, {
          headers: { Authorization: `Bearer ${creds.token}` },
        });
        return r.ok ? { ok: true, files: r.data?.files || [] } : { ok: false, error: r.data?.error?.message || `HTTP ${r.status}` };
      }

      case 'github': {
        if (!creds.token) return { ok: false, error: 'GitHub not connected.' };
        const hdrs = { Authorization: `Bearer ${creds.token}`, 'User-Agent': 'ULTRON-Desktop', 'Content-Type': 'application/json' };
        if (action === 'create_issue') {
          const r = await jsonFetch(`https://api.github.com/repos/${args.repo}/issues`, {
            method: 'POST',
            headers: hdrs,
            body: JSON.stringify({ title: args.title, body: args.body || '' }),
          });
          return r.ok ? { ok: true, number: r.data?.number, url: r.data?.html_url } : { ok: false, error: r.data?.message || `HTTP ${r.status}` };
        }
        const r = await jsonFetch('https://api.github.com/user/repos?sort=updated&per_page=10', { headers: hdrs });
        return r.ok
          ? { ok: true, repos: (r.data || []).map((x) => ({ name: x.full_name, stars: x.stargazers_count, url: x.html_url })) }
          : { ok: false, error: r.data?.message || `HTTP ${r.status}` };
      }

      case 'notion': {
        if (!creds.token) return { ok: false, error: 'Notion not connected.' };
        const hdrs = { Authorization: `Bearer ${creds.token}`, 'Notion-Version': '2022-06-28', 'Content-Type': 'application/json' };
        if (action === 'create_page' && args.parentPageId) {
          const r = await jsonFetch('https://api.notion.com/v1/pages', {
            method: 'POST',
            headers: hdrs,
            body: JSON.stringify({
              parent: { page_id: args.parentPageId },
              properties: { title: [{ text: { content: args.title || 'ULTRON Note' } }] },
              children: args.body ? [{ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ type: 'text', text: { content: String(args.body).slice(0, 1800) } }] } }] : [],
            }),
          });
          return r.ok ? { ok: true, id: r.data?.id, url: r.data?.url } : { ok: false, error: r.data?.message || `HTTP ${r.status}` };
        }
        const r = await jsonFetch('https://api.notion.com/v1/search', {
          method: 'POST',
          headers: hdrs,
          body: JSON.stringify({ query: args.query || '', page_size: 8 }),
        });
        return r.ok
          ? { ok: true, results: (r.data?.results || []).map((p) => ({ id: p.id, url: p.url, type: p.object })) }
          : { ok: false, error: r.data?.message || `HTTP ${r.status}` };
      }

      case 'slack': {
        if (!creds.token) return { ok: false, error: 'Slack not connected.' };
        if (creds.token.startsWith('https://hooks.slack.com/')) {
          const r = await jsonFetch(creds.token, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: String(args.text || args.message || '') }),
          });
          return r.ok ? { ok: true, sent: true } : { ok: false, error: `HTTP ${r.status}` };
        }
        const r = await jsonFetch('https://slack.com/api/chat.postMessage', {
          method: 'POST',
          headers: { Authorization: `Bearer ${creds.token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel: args.channel || '#general', text: String(args.text || args.message || '') }),
        });
        return r.data?.ok ? { ok: true, ts: r.data.ts } : { ok: false, error: r.data?.error || `HTTP ${r.status}` };
      }

      case 'discord': {
        if (!creds.webhookUrl) return { ok: false, error: 'Discord not connected.' };
        const r = await jsonFetch(creds.webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: String(args.text || args.message || '').slice(0, 1900) }),
        });
        return r.ok ? { ok: true, sent: true } : { ok: false, error: `HTTP ${r.status}` };
      }

      case 'telegram': {
        if (!creds.token || !creds.chatId) return { ok: false, error: 'Telegram Bot Token and Chat ID required.' };
        const r = await jsonFetch(`https://api.telegram.org/bot${creds.token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: creds.chatId, text: String(args.text || args.message || '') }),
        });
        return r.data?.ok ? { ok: true, messageId: r.data.result?.message_id } : { ok: false, error: r.data?.description || `HTTP ${r.status}` };
      }

      case 'todoist': {
        if (!creds.token) return { ok: false, error: 'Todoist not connected.' };
        const hdrs = { Authorization: `Bearer ${creds.token}`, 'Content-Type': 'application/json' };
        if (action === 'create_task') {
          const r = await jsonFetch('https://api.todoist.com/rest/v2/tasks', {
            method: 'POST',
            headers: hdrs,
            body: JSON.stringify({ content: args.title || args.content, due_string: args.due || undefined }),
          });
          return r.ok ? { ok: true, id: r.data?.id, content: r.data?.content } : { ok: false, error: `HTTP ${r.status}` };
        }
        const r = await jsonFetch('https://api.todoist.com/rest/v2/tasks', { headers: hdrs });
        return r.ok
          ? { ok: true, tasks: (r.data || []).slice(0, 12).map((t) => ({ id: t.id, content: t.content, due: t.due?.string || '' })) }
          : { ok: false, error: `HTTP ${r.status}` };
      }

      case 'linear': {
        if (!creds.token) return { ok: false, error: 'Linear not connected.' };
        const r = await jsonFetch('https://api.linear.app/graphql', {
          method: 'POST',
          headers: { Authorization: creds.token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: '{ issues(first: 10) { nodes { identifier title state { name } url } } }' }),
        });
        return r.ok && r.data?.data?.issues
          ? { ok: true, issues: r.data.data.issues.nodes }
          : { ok: false, error: r.data?.errors?.[0]?.message || `HTTP ${r.status}` };
      }

      case 'weather': {
        if (!creds.apiKey) return { ok: false, error: 'OpenWeather API Key not connected.' };
        const city = encodeURIComponent(args.city || 'Delhi');
        const r = await jsonFetch(`https://api.openweathermap.org/data/2.5/weather?q=${city}&units=metric&appid=${encodeURIComponent(creds.apiKey)}`);
        return r.ok
          ? { ok: true, city: r.data?.name, tempC: r.data?.main?.temp, feelsLikeC: r.data?.main?.feels_like, condition: r.data?.weather?.[0]?.description, humidity: r.data?.main?.humidity }
          : { ok: false, error: r.data?.message || `HTTP ${r.status}` };
      }

      case 'tavily': {
        if (!creds.apiKey) return { ok: false, error: 'Tavily API Key not connected.' };
        const r = await jsonFetch('https://api.tavily.com/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ api_key: creds.apiKey, query: String(args.query || ''), max_results: 5 }),
        });
        return r.ok
          ? { ok: true, results: (r.data?.results || []).map((x) => ({ title: x.title, url: x.url, snippet: String(x.content || '').slice(0, 260) })) }
          : { ok: false, error: r.data?.detail || `HTTP ${r.status}` };
      }

      case 'webhook': {
        if (!creds.webhookUrl) return { ok: false, error: 'Custom Webhook not connected.' };
        const hdrs = { 'Content-Type': 'application/json' };
        if (creds.authHeader) hdrs.Authorization = creds.authHeader;
        const r = await jsonFetch(creds.webhookUrl, {
          method: 'POST',
          headers: hdrs,
          body: JSON.stringify({ action, payload: args }),
        });
        return r.ok ? { ok: true, status: r.status, response: r.data } : { ok: false, error: `HTTP ${r.status}` };
      }

      default:
        return { ok: false, error: `Unknown connector: ${id}` };
    }
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

module.exports = { testConnector, execConnector };
