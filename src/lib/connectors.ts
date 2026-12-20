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
  /** 1-click browser sign-in URL (persistent Electron session — ChatGPT/Claude style, ZERO API keys!) */
  signInUrl?: string;
  signInLabel?: string;
  setupHint?: string;
  fields: ConnectorField[];
}

export interface ConnectorStateItem {
  id: string;
  enabled: boolean;
  configured: boolean;
  signedIn?: boolean;
  statusMessage?: string;
  lastTestedOk?: boolean;
  maskedFields?: Record<string, string>;
}

export const CONNECTOR_CATALOG: ConnectorMeta[] = [
  { id: 'ms-word', name: 'MS Word Studio', category: 'Native Desktop', description: 'Cover, TOC, watermark, tables & PDF.', builtIn: true, fields: [] },
  { id: 'ms-excel', name: 'MS Excel Studio', category: 'Native Desktop', description: 'Dashboards, formulas & charts.', builtIn: true, fields: [] },
  { id: 'ms-ppt', name: 'MS PowerPoint', category: 'Native Desktop', description: '16 gradient 16:9 slide layouts.', builtIn: true, fields: [] },
  { id: 'ms-outlook', name: 'MS Outlook', category: 'Native Desktop', description: 'Local COM or Outlook Web fallback.', signInUrl: 'https://outlook.live.com/mail/0/', signInLabel: 'Sign in Outlook Web', fields: [] },

  {
    id: 'gmail',
    name: 'Gmail',
    category: 'Google Workspace',
    description: 'Read inbox & send emails directly.',
    signInUrl: 'https://mail.google.com',
    signInLabel: 'Sign in with Google',
    setupHint: 'Optional API mode: Google OAuth2 access token.',
    fields: [{ key: 'token', label: 'OAuth Access Token (Optional)', placeholder: 'ya29.a0...', secret: true }],
  },
  {
    id: 'gcalendar',
    name: 'Google Calendar',
    category: 'Google Workspace',
    description: 'View events & schedule meetings.',
    signInUrl: 'https://calendar.google.com',
    signInLabel: 'Sign in with Google',
    setupHint: 'Optional API mode: Google OAuth2 access token.',
    fields: [{ key: 'token', label: 'OAuth Access Token (Optional)', placeholder: 'ya29.a0...', secret: true }],
  },
  {
    id: 'gdrive',
    name: 'Google Drive',
    category: 'Google Workspace',
    description: 'Search & open cloud files.',
    signInUrl: 'https://drive.google.com',
    signInLabel: 'Sign in with Google',
    setupHint: 'Optional API mode: Google OAuth2 access token.',
    fields: [{ key: 'token', label: 'OAuth Access Token (Optional)', placeholder: 'ya29.a0...', secret: true }],
  },
  {
    id: 'github',
    name: 'GitHub',
    category: 'Developer',
    description: 'Repos, issues, PRs & releases.',
    signInUrl: 'https://github.com/login',
    signInLabel: 'Sign in with GitHub',
    setupHint: 'Optional API mode: Fine-grained / Classic PAT.',
    fields: [{ key: 'token', label: 'Personal Access Token (Optional)', placeholder: 'ghp_...', secret: true }],
  },
  {
    id: 'notion',
    name: 'Notion',
    category: 'Productivity',
    description: 'Workspace notes, docs & tasks.',
    signInUrl: 'https://www.notion.so/login',
    signInLabel: 'Sign in to Notion',
    setupHint: 'Optional API mode: Integration token.',
    fields: [{ key: 'token', label: 'Integration Token (Optional)', placeholder: 'ntn_...', secret: true }],
  },
  {
    id: 'todoist',
    name: 'Todoist',
    category: 'Productivity',
    description: 'Tasks, lists & reminders.',
    signInUrl: 'https://app.todoist.com/auth/login',
    signInLabel: 'Sign in to Todoist',
    setupHint: 'Optional API mode: Todoist API token.',
    fields: [{ key: 'token', label: 'API Token (Optional)', placeholder: 'Paste token', secret: true }],
  },
  {
    id: 'linear',
    name: 'Linear',
    category: 'Developer',
    description: 'Issues & sprint tracking.',
    signInUrl: 'https://linear.app/login',
    signInLabel: 'Sign in to Linear',
    setupHint: 'Optional API mode: Linear API key.',
    fields: [{ key: 'token', label: 'API Key (Optional)', placeholder: 'lin_api_...', secret: true }],
  },
  {
    id: 'slack',
    name: 'Slack',
    category: 'Messaging',
    description: 'Team chat & channel updates.',
    signInUrl: 'https://slack.com/signin',
    signInLabel: 'Sign in to Slack',
    setupHint: 'Optional API mode: xoxb-... bot token or webhook.',
    fields: [{ key: 'token', label: 'Bot Token / Webhook (Optional)', placeholder: 'xoxb-... or https://hooks.slack.com/...', secret: true }],
  },
  {
    id: 'discord',
    name: 'Discord',
    category: 'Messaging',
    description: 'Servers, channels & alerts.',
    signInUrl: 'https://discord.com/login',
    signInLabel: 'Sign in to Discord',
    setupHint: 'Optional API mode: Channel webhook URL.',
    fields: [{ key: 'webhookUrl', label: 'Webhook URL (Optional)', placeholder: 'https://discord.com/api/webhooks/...', secret: true }],
  },
  {
    id: 'telegram',
    name: 'Telegram',
    category: 'Messaging',
    description: 'Direct chats & bot alerts.',
    signInUrl: 'https://web.telegram.org',
    signInLabel: 'Sign in to Telegram',
    setupHint: 'Optional API mode: Bot token + Chat ID.',
    fields: [{ key: 'token', label: 'Bot Token (Optional)', placeholder: '123456:ABC-...', secret: true }, { key: 'chatId', label: 'Chat ID', placeholder: '987654321' }],
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp Web',
    category: 'Messaging',
    description: 'QR scan once & stay connected.',
    signInUrl: 'https://web.whatsapp.com',
    signInLabel: 'Link WhatsApp',
    fields: [],
  },
  {
    id: 'spotify',
    name: 'Spotify',
    category: 'Live Data',
    description: 'Music, playlists & playback.',
    signInUrl: 'https://accounts.spotify.com/login',
    signInLabel: 'Sign in with Spotify',
    fields: [],
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT Web',
    category: 'Productivity',
    description: 'Keep ChatGPT signed in locally.',
    signInUrl: 'https://chatgpt.com',
    signInLabel: 'Sign in to ChatGPT',
    fields: [],
  },
  {
    id: 'weather',
    name: 'OpenWeather',
    category: 'Live Data',
    description: 'Live weather via optional API key.',
    setupHint: 'Optional free key from openweathermap.org/api.',
    fields: [{ key: 'apiKey', label: 'API Key', placeholder: 'Paste key', secret: true }],
  },
  {
    id: 'tavily',
    name: 'Tavily Search',
    category: 'Live Data',
    description: 'AI live web research.',
    setupHint: 'Optional free key from app.tavily.com.',
    fields: [{ key: 'apiKey', label: 'API Key', placeholder: 'tvly-...', secret: true }],
  },
  {
    id: 'webhook',
    name: 'Custom Webhook',
    category: 'Automation',
    description: 'Connect Zapier, Make, or n8n.',
    setupHint: 'POST JSON { action, payload }.',
    fields: [{ key: 'webhookUrl', label: 'Endpoint URL', placeholder: 'https://...' }, { key: 'authHeader', label: 'Auth Header (Optional)', placeholder: 'Bearer ...', secret: true }],
  },
];
