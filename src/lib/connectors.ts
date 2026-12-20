export interface ConnectorField {
  key: string;
  label: string;
  placeholder: string;
  secret?: boolean;
}

export interface ConnectorMeta {
  id: string;
  name: string;
  category: 'Native Desktop' | 'Google Workspace' | 'Productivity' | 'Developer' | 'Messaging' | 'Live Data' | 'Automation';
  description: string;
  builtIn?: boolean;
  setupHint?: string;
  fields: ConnectorField[];
}

export interface ConnectorStateItem {
  id: string;
  enabled: boolean;
  configured: boolean;
  statusMessage?: string;
  lastTestedOk?: boolean;
  maskedFields?: Record<string, string>;
}

export const CONNECTOR_CATALOG: ConnectorMeta[] = [
  { id: 'ms-word', name: 'MS Word Studio', category: 'Native Desktop', description: 'Cover banners, TOC, watermarks, KPI rows, tables & PDF.', builtIn: true, fields: [] },
  { id: 'ms-excel', name: 'MS Excel Studio', category: 'Native Desktop', description: 'Dashboards, formulas, conditional formatting & native charts.', builtIn: true, fields: [] },
  { id: 'ms-ppt', name: 'MS PowerPoint Studio', category: 'Native Desktop', description: '16 creative 16:9 gradient layouts, vector charts & notes.', builtIn: true, fields: [] },
  { id: 'ms-outlook', name: 'MS Outlook (COM)', category: 'Native Desktop', description: 'Inbox summary, draft/send mail & calendar invites locally.', builtIn: true, fields: [] },
  { id: 'gmail', name: 'Gmail', category: 'Google Workspace', description: 'Read inbox, search messages & send emails directly.', setupHint: 'Paste a Google OAuth2 access token with Gmail scope.', fields: [{ key: 'token', label: 'OAuth Access Token', placeholder: 'ya29.a0...', secret: true }] },
  { id: 'gcalendar', name: 'Google Calendar', category: 'Google Workspace', description: 'List upcoming events & create meetings/reminders.', setupHint: 'Paste a Google OAuth2 access token with Calendar scope.', fields: [{ key: 'token', label: 'OAuth Access Token', placeholder: 'ya29.a0...', secret: true }] },
  { id: 'gdrive', name: 'Google Drive', category: 'Google Workspace', description: 'Search & inspect files in your Google Drive.', setupHint: 'Paste a Google OAuth2 access token with Drive scope.', fields: [{ key: 'token', label: 'OAuth Access Token', placeholder: 'ya29.a0...', secret: true }] },
  { id: 'github', name: 'GitHub', category: 'Developer', description: 'Browse repos, create issues & track updates.', setupHint: 'Use a Fine-grained or Classic PAT (repo scope).', fields: [{ key: 'token', label: 'Personal Access Token', placeholder: 'ghp_... or github_pat_...', secret: true }] },
  { id: 'notion', name: 'Notion', category: 'Productivity', description: 'Search workspace pages & create structured notes.', setupHint: 'Create an Internal Integration at notion.so/my-integrations.', fields: [{ key: 'token', label: 'Integration Token', placeholder: 'ntn_... or secret_...', secret: true }] },
  { id: 'todoist', name: 'Todoist', category: 'Productivity', description: 'View open tasks & add new reminders instantly.', setupHint: 'Settings → Integrations → Developer → API Token.', fields: [{ key: 'token', label: 'API Token', placeholder: 'Paste Todoist token', secret: true }] },
  { id: 'linear', name: 'Linear', category: 'Developer', description: 'List active issues & sprint tickets from Linear.', setupHint: 'Settings → API → Personal API Keys.', fields: [{ key: 'token', label: 'API Key', placeholder: 'lin_api_...', secret: true }] },
  { id: 'slack', name: 'Slack', category: 'Messaging', description: 'Post updates to channels via Bot Token or Webhook.', setupHint: 'Paste xoxb-... bot token OR hooks.slack.com webhook.', fields: [{ key: 'token', label: 'Bot Token or Webhook URL', placeholder: 'xoxb-... or https://hooks.slack.com/...', secret: true }] },
  { id: 'discord', name: 'Discord', category: 'Messaging', description: 'Send real-time messages & alerts to a Discord channel.', setupHint: 'Channel Settings → Integrations → Webhooks → Copy URL.', fields: [{ key: 'webhookUrl', label: 'Webhook URL', placeholder: 'https://discord.com/api/webhooks/...', secret: true }] },
  { id: 'telegram', name: 'Telegram', category: 'Messaging', description: 'Send bot alerts & messages to your Telegram chat.', setupHint: 'Get bot token from @BotFather & your numeric Chat ID.', fields: [{ key: 'token', label: 'Bot Token', placeholder: '123456:ABC-...', secret: true }, { key: 'chatId', label: 'Chat ID', placeholder: 'e.g. 987654321' }] },
  { id: 'weather', name: 'OpenWeather', category: 'Live Data', description: 'Live temperature, humidity & forecast for any city.', setupHint: 'Free API key from openweathermap.org/api.', fields: [{ key: 'apiKey', label: 'API Key', placeholder: 'Paste OpenWeather API key', secret: true }] },
  { id: 'tavily', name: 'Tavily Web Search', category: 'Live Data', description: 'Real-time AI web search for fresh news & facts.', setupHint: 'Free key from app.tavily.com.', fields: [{ key: 'apiKey', label: 'API Key', placeholder: 'tvly-...', secret: true }] },
  { id: 'webhook', name: 'Custom Webhook / API', category: 'Automation', description: 'Connect Zapier, Make, n8n, or any custom REST endpoint.', setupHint: 'ULTRON sends JSON POST { action, payload }.', fields: [{ key: 'webhookUrl', label: 'Endpoint URL', placeholder: 'https://...' }, { key: 'authHeader', label: 'Auth Header (Optional)', placeholder: 'Bearer ...', secret: true }] },
];
