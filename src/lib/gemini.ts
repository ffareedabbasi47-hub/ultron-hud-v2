import type { LiveModelInfo } from '../types/ultron';

export interface GeminiResponse {
  reply: string;
  latencyMs: number;
  steps?: string[];
  modelUsed: string;
}

export interface AgentToolStep {
  tool: string;
  args: Record<string, unknown>;
  result?: Record<string, unknown>;
}

export const PC_TOOL_DECLARATIONS = [
  {
    name: 'capture_screen',
    description: 'Capture a live screenshot of the user real Windows desktop to inspect what is currently visible.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'highlight_on_screen',
    description: 'Draw a real floating targeting reticle and callout directly OVER the user Windows desktop using normalized coordinates (0..1000). Use this in GUIDE mode or to show what you are about to click.',
    parameters: {
      type: 'OBJECT',
      properties: {
        x: { type: 'NUMBER', description: 'Center X coordinate normalized 0..1000' },
        y: { type: 'NUMBER', description: 'Center Y coordinate normalized 0..1000' },
        width: { type: 'NUMBER', description: 'Box width in pixels (default 120)' },
        height: { type: 'NUMBER', description: 'Box height in pixels (default 56)' },
        label: { type: 'STRING', description: 'Short callout label' },
        sub: { type: 'STRING', description: 'Optional concise hint' },
      },
      required: ['x', 'y', 'label'],
    },
  },
  {
    name: 'open_app',
    description: 'Open a Windows application (chrome, edge, vscode, notepad, calc, explorer, terminal, spotify, settings, whatsapp, paint, taskmgr) OR a full https:// URL.',
    parameters: {
      type: 'OBJECT',
      properties: {
        target: { type: 'STRING', description: 'App name or full URL' },
      },
      required: ['target'],
    },
  },
  {
    name: 'click_at',
    description: 'Move mouse cursor and click on the real Windows desktop. Prefer normalized=true with coordinates in 0..1000 matching the captured screenshot.',
    parameters: {
      type: 'OBJECT',
      properties: {
        x: { type: 'NUMBER', description: 'X coordinate (0..1000 when normalized=true)' },
        y: { type: 'NUMBER', description: 'Y coordinate (0..1000 when normalized=true)' },
        normalized: { type: 'BOOLEAN', description: 'Set true when using 0..1000 screenshot coordinates' },
        button: { type: 'STRING', description: 'left, right, or middle' },
        double: { type: 'BOOLEAN', description: 'Double click if true' },
        label: { type: 'STRING', description: 'Short label shown on the live overlay' },
      },
      required: ['x', 'y'],
    },
  },
  {
    name: 'type_text',
    description: 'Type plain text into the currently focused Windows app.',
    parameters: {
      type: 'OBJECT',
      properties: {
        text: { type: 'STRING', description: 'Text to type' },
      },
      required: ['text'],
    },
  },
  {
    name: 'press_hotkey',
    description: 'Press a keyboard shortcut using SendKeys syntax (e.g. {ENTER}, ^c, ^v, ^l, %{TAB}, %{F4}, ^t).',
    parameters: {
      type: 'OBJECT',
      properties: {
        keys: { type: 'STRING', description: 'SendKeys chord' },
      },
      required: ['keys'],
    },
  },
  {
    name: 'scroll',
    description: 'Scroll the active window mouse wheel (negative scrolls down, positive scrolls up).',
    parameters: {
      type: 'OBJECT',
      properties: {
        delta: { type: 'NUMBER', description: 'Wheel delta, e.g. -400 or 400' },
      },
      required: ['delta'],
    },
  },
  {
    name: 'run_command',
    description: 'Execute a Windows PowerShell command directly and return stdout/stderr.',
    parameters: {
      type: 'OBJECT',
      properties: {
        command: { type: 'STRING', description: 'PowerShell command line' },
      },
      required: ['command'],
    },
  },
  {
    name: 'list_files',
    description: 'List files and folders inside a directory path.',
    parameters: {
      type: 'OBJECT',
      properties: {
        path: { type: 'STRING', description: 'Directory path' },
      },
    },
  },
  {
    name: 'read_file',
    description: 'Read UTF-8 text contents from a local file.',
    parameters: {
      type: 'OBJECT',
      properties: {
        path: { type: 'STRING', description: 'File path' },
      },
      required: ['path'],
    },
  },
  {
    name: 'write_file',
    description: 'Create or overwrite a local UTF-8 text file.',
    parameters: {
      type: 'OBJECT',
      properties: {
        path: { type: 'STRING', description: 'File path' },
        content: { type: 'STRING', description: 'File content' },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'get_open_windows',
    description: 'List currently open visible Windows applications and window titles.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'get_system_info',
    description: 'Return real CPU %, RAM used/total GB, hostname, username, and home directory.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'play_video',
    description: 'Automatically FIND and PLAY any video immediately on YouTube (autoplay first match, no manual click needed!) OR play a matching local video file from Videos/Downloads/Desktop.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: { type: 'STRING', description: 'Song/video title or search query to play' },
        platform: { type: 'STRING', description: 'youtube (default) | local' },
      },
      required: ['query'],
    },
  },
  {
    name: 'whatsapp_action',
    description: 'Control signed-in WhatsApp Web: send_message to ANY contact name OR phone number, or read_chats to list recent/unread messages and important updates.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'send_message | read_chats' },
        contact: { type: 'STRING', description: 'Contact/group name (e.g. "Rahul", "Mummy")' },
        phone: { type: 'STRING', description: 'Optional phone number with country code (e.g. "919876543210")' },
        message: { type: 'STRING', description: 'Message text to send' },
      },
      required: ['action'],
    },
  },
  {
    name: 'email_assistant',
    description: 'Full Gmail / Outlook bulk email assistant (works with 1-click signed-in session): read_inbox (structured sender/subject/snippet/unread list to summarize important mails!), mark_all_read (marks ALL unread emails across pages as read!), mark_all_unread (marks visible inbox emails as unread!), delete_all_emails (moves ALL inbox emails to recoverable Trash!), delete_by_query (moves matching emails e.g. "category:promotions" or "from:swiggy" to Trash!).',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'read_inbox | mark_all_read | mark_all_unread | delete_all_emails | delete_by_query' },
        provider: { type: 'STRING', description: 'gmail (default) | outlook' },
        query: { type: 'STRING', description: 'Optional Gmail search query for delete_by_query (e.g. "category:promotions", "from:newsletter")' },
        allPages: { type: 'BOOLEAN', description: 'Click Gmail Select-All-Conversations banner across pages (default true)' },
        limit: { type: 'NUMBER', description: 'Max emails to read (default 20)' },
      },
      required: ['action'],
    },
  },
  {
    name: 'daily_brief',
    description: 'Cross-app updates briefing ("mere liye koi update hai?"): checks connected Gmail inbox + WhatsApp unread chats together and returns important updates!',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'focus_window',
    description: 'Bring an already-open Windows application window to the foreground (e.g. winword, excel, powerpnt, chrome, vscode).',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Process name or partial window title' },
      },
      required: ['name'],
    },
  },
  {
    name: 'manage_file',
    description: 'FULL Windows file manager (supports aliases: Desktop, Downloads, Documents, Pictures, Videos, Music, Home, ~): create_file (with content), append_file, mkdir/create_folder, copy, move, rename, delete (safe Recycle Bin by default; permanent:true only when explicitly asked!), search (recursive across Desktop/Documents/Downloads/Videos/Pictures!), organize (auto-sorts messy folder into Images/Documents/Videos/Audio/Archives/Installers/Code/Other!), info, exists, reveal in Explorer.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'create_file | append_file | mkdir | copy | move | rename | delete | search | organize | info | exists | reveal' },
        targetPath: { type: 'STRING', description: 'File/folder path or alias like "Downloads", "Desktop/notes.txt", or bare filename' },
        destPath: { type: 'STRING', description: 'Destination path/name (for copy/move/rename)' },
        content: { type: 'STRING', description: 'Text content (for create_file/append_file)' },
        query: { type: 'STRING', description: 'Filename search text (for search)' },
        permanent: { type: 'BOOLEAN', description: 'Set true ONLY if user explicitly asks to permanently delete (bypass Recycle Bin)' },
      },
      required: ['action'],
    },
  },
  {
    name: 'alarm_reminder',
    description: 'Set REAL Windows alarms & reminders (persistent background scheduler + Windows Toast notification + sound + spoken alert!) or list/delete/clear them. Supports Hindi/English times: "in 10 min", "7:30 am", "tomorrow 9:00 am", "kal subah 6 baje", "19:45", ISO timestamps.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'set_alarm | set_reminder | list | delete | clear' },
        when: { type: 'STRING', description: 'Time/date string e.g. "in 15 min", "7:30 am", "tomorrow 8 am"' },
        minutes: { type: 'NUMBER', description: 'Optional relative minutes from now' },
        label: { type: 'STRING', description: 'Alarm or reminder title/message' },
        note: { type: 'STRING', description: 'Optional extra note' },
        id: { type: 'STRING', description: 'ID to delete' },
        match: { type: 'STRING', description: 'Keyword to delete matching reminder' },
      },
      required: ['action'],
    },
  },
  {
    name: 'schedule_meeting',
    description: 'Schedule a REAL meeting: creates an RFC-5545 .ics calendar invite on Desktop (opens in Outlook/Windows Calendar), sets an automatic live ULTRON reminder 10 min before, AND provides/opens a pre-filled Google Calendar event when provider="google"!',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Meeting title' },
        start: { type: 'STRING', description: 'Start date/time e.g. "tomorrow 4:00 pm", "2026-12-22T16:00", "in 2 hours"' },
        durationMin: { type: 'NUMBER', description: 'Duration in minutes (default 30)' },
        location: { type: 'STRING', description: 'Meeting location or link (default Online / Google Meet)' },
        description: { type: 'STRING', description: 'Agenda/description' },
        attendees: { type: 'ARRAY', description: 'Optional email addresses', items: { type: 'STRING' } },
        provider: { type: 'STRING', description: 'calendar (default .ics + Windows Calendar/Outlook) | google (opens Google Calendar)' },
      },
      required: ['title', 'start'],
    },
  },
  {
    name: 'get_weather_location',
    description: 'Get REAL live time, date, day of week, user current city/region/country location, AND live weather directly from the laptop (Open-Meteo, zero API key needed!). Optionally pass a custom city name.',
    parameters: {
      type: 'OBJECT',
      properties: {
        city: { type: 'STRING', description: 'Optional city name (leave blank for user current laptop location)' },
        forceRefresh: { type: 'BOOLEAN', description: 'Force fresh weather/location fetch' },
      },
    },
  },
  {
    name: 'office_word',
    description: 'Create an EXECUTIVE, agency-grade Microsoft Word (.docx) document LIVE on screen with verified Desktop/Documents save and optional PDF export. Always prefer structured `blocks` (cover, heading1/2/3, paragraph, bullets, numbered, callout, kpi_row, table, signature, divider, page_break) instead of plain text!',
    parameters: {
      type: 'OBJECT',
      properties: {
        filePath: { type: 'STRING', description: 'Filename (e.g. Proposal.docx -> auto-saved to Desktop) or full path' },
        folder: { type: 'STRING', description: 'Desktop (default), Documents, or Downloads' },
        title: { type: 'STRING', description: 'Document title' },
        subtitle: { type: 'STRING', description: 'Optional subtitle for cover banner' },
        theme: { type: 'STRING', description: 'corporate | executive | midnight | emerald | crimson | ultron | ocean' },
        watermark: { type: 'STRING', description: 'Optional diagonal watermark e.g. DRAFT or CONFIDENTIAL' },
        includeToc: { type: 'BOOLEAN', description: 'Insert automatic Table of Contents after cover page' },
        blocks: {
          type: 'ARRAY',
          description: 'Structured blocks: cover {kicker,title,subtitle}, heading1/2/3 {text}, paragraph {text}, bullets/numbered {items:string[]}, callout {title,text}, kpi_row {items:[{label,value,sub}]}, table {headers:string[],rows:string[][]}, signature {label,name,role}, divider, page_break.',
          items: { type: 'OBJECT' },
        },
        content: { type: 'STRING', description: 'Fallback Markdown content (# headings, - bullets, > callouts, | tables |, **bold**)' },
        exportPdf: { type: 'BOOLEAN', description: 'Also export a crisp PDF next to the .docx' },
        append: { type: 'BOOLEAN', description: 'Append to existing file if true' },
        openAfter: { type: 'BOOLEAN', description: 'Keep Word open & visible (default true)' },
      },
    },
  },
  {
    name: 'office_excel',
    description: 'Create an EXECUTIVE Microsoft Excel (.xlsx) dashboard workbook LIVE on screen with title banner, KPI formula cards, styled zebra table, auto-filter, freeze panes, conditional formatting (data_bar/color_scale/variance), real formulas (=SUM, =AVERAGE, =SUMIFS, =IFERROR), number formatting, totals row, multiple sheets, native charts, and optional landscape fit-to-1-page PDF.',
    parameters: {
      type: 'OBJECT',
      properties: {
        filePath: { type: 'STRING', description: 'Filename (e.g. Sales_Dashboard.xlsx -> auto-saved to Desktop) or full path' },
        folder: { type: 'STRING', description: 'Desktop (default), Documents, or Downloads' },
        theme: { type: 'STRING', description: 'corporate | executive | midnight | emerald | crimson | ultron | ocean' },
        exportPdf: { type: 'BOOLEAN', description: 'Also export landscape fit-to-1-page PDF' },
        sheets: {
          type: 'ARRAY',
          description: 'Sheets: [{name, title, subtitle, kpis:[{label,value,formula,format}], headers:string[], rows:any[][], totalsRow:boolean, freezeHeader:boolean, conditionalFormatting:[{col:2,type:"data_bar"|"color_scale"|"variance"}], columnFormats:{"2":"currency_inr","3":"percent"}, charts:[{type:"column"|"bar"|"line"|"pie",title,labelCol:1,valueCols:[2]}]}]',
          items: { type: 'OBJECT' },
        },
        sheetName: { type: 'STRING', description: 'Single-sheet name if sheets omitted' },
        title: { type: 'STRING', description: 'Single-sheet banner title' },
        subtitle: { type: 'STRING', description: 'Single-sheet subtitle' },
        rows: {
          type: 'ARRAY',
          description: 'Legacy 2D array if sheets omitted (first row = header)',
          items: { type: 'ARRAY', items: { type: 'STRING' } },
        },
        totalsRow: { type: 'BOOLEAN', description: 'Auto-add bold =SUM totals row' },
        openAfter: { type: 'BOOLEAN', description: 'Keep Excel open & visible (default true)' },
      },
    },
  },
  {
    name: 'office_powerpoint',
    description: 'Design a STUNNING 16:9 widescreen executive Microsoft PowerPoint (.pptx) presentation LIVE on screen with 2-color smooth gradient backgrounds, geometric art, rounded cards, fade transitions, speaker notes, native vector charts, and verified save. NEVER make plain text slides — mix 16 layouts: title, agenda, section, stats, big_number, cards, two_column, swot, timeline, funnel, table, comparison_matrix, chart, quote, bullets, closing!',
    parameters: {
      type: 'OBJECT',
      properties: {
        filePath: { type: 'STRING', description: 'Filename (e.g. Startup_Pitch.pptx -> auto-saved to Desktop) or full path' },
        folder: { type: 'STRING', description: 'Desktop (default), Documents, or Downloads' },
        deckTitle: { type: 'STRING', description: 'Short deck title shown in slide footers' },
        theme: { type: 'STRING', description: 'midnight (default dark tech) | ultron | corporate | emerald | executive | crimson | ocean' },
        slides: {
          type: 'ARRAY',
          description: 'Slide objects. Common: layout, kicker, title, subtitle, takeaway, notes. Layout data: cards:[{tag,title,body}], stats:[{label,value,sub}], big_number:{value,title,subtitle}, swot:{strengths,weaknesses,opportunities,threats}, funnel:[{label,value}], timeline:[{phase,title,body}], quote:{quote,author}, two_column:{leftTitle,left,rightTitle,right}, table/comparison_matrix:{headers,rows}, chart:{type,seriesName,labels,values}, agenda/bullets:string[], closing:{cta}.',
          items: { type: 'OBJECT' },
        },
        exportPdf: { type: 'BOOLEAN', description: 'Also export a crisp PDF next to the .pptx' },
        openAfter: { type: 'BOOLEAN', description: 'Keep PowerPoint open & visible (default true)' },
      },
      required: ['slides'],
    },
  },
  {
    name: 'ui_elements',
    description: 'Inspect the REAL active Windows app via Windows UI Automation to discover exact names, control types, and pixel-perfect click coordinates of every visible button, tab, toggle, menu item, link, and input box. ALWAYS prefer calling this before clicking buttons in Settings, Office, Chrome, or dialogs!',
    parameters: {
      type: 'OBJECT',
      properties: {
        windowName: { type: 'STRING', description: 'Optional partial window title (defaults to active foreground window)' },
        query: { type: 'STRING', description: 'Optional filter text (e.g. "bluetooth", "save", "dark")' },
        maxItems: { type: 'NUMBER', description: 'Max elements to return (default 45)' },
      },
    },
  },
  {
    name: 'click_element',
    description: 'Click or toggle a REAL Windows UI button, checkbox, tab, menu item, or link by its exact accessible Name using Windows UI Automation (100% DPI-accurate — zero coordinate guessing!).',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Button/toggle/tab name (e.g. "Dark", "Bluetooth", "Save", "Send")' },
        windowName: { type: 'STRING', description: 'Optional window title to target' },
        controlType: { type: 'STRING', description: 'Optional control type: Button | CheckBox | TabItem | MenuItem | Hyperlink' },
      },
      required: ['name'],
    },
  },
  {
    name: 'windows_setting',
    description: 'ACTUALLY execute REAL Windows settings changes (do NOT just open Settings when user wants a toggle/change!): wifi_on, wifi_off, wifi_toggle, wifi_status, bluetooth_on, bluetooth_off, bluetooth_toggle, bluetooth_status, airplane_on, airplane_off, airplane_toggle, night_light_toggle, night_light_on, night_light_off, battery_saver_toggle, battery_saver_on, battery_saver_off, hotspot_toggle, dark_mode, light_mode, theme_toggle, brightness_set (0..100), volume_set (0..100 exact Core Audio!), volume_get, volume_up, volume_down, mute_on, mute_off, mute_toggle, wallpaper_set, show_desktop, lock, clipboard_get, clipboard_set, close_all_windows, app_close. Only use *_open (wifi_open, bluetooth_open, display_open, sound_open, battery_open, updates_open, etc.) when user literally asks to OPEN that settings page!',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'Setting action name' },
        value: { type: 'STRING', description: 'Optional value (e.g. "70" for brightness/volume, "chrome" for app_close, text for clipboard_set)' },
      },
      required: ['action'],
    },
  },
  {
    name: 'office_edit_word',
    description: 'EDIT an existing or currently open Microsoft Word document IN-PLACE using GetActiveObject (ZERO rebuild, ZERO duplicate copy!). Actions: get_text, find_replace, update_paragraph, append_text, export_pdf.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'get_text | find_replace | update_paragraph | append_text | export_pdf' },
        filePath: { type: 'STRING', description: 'Optional file path or Desktop filename (blank = active open doc)' },
        find: { type: 'STRING', description: 'Text to find (for find_replace)' },
        replace: { type: 'STRING', description: 'Replacement text (for find_replace)' },
        paragraphIndex: { type: 'NUMBER', description: '1-based paragraph index (for update_paragraph)' },
        text: { type: 'STRING', description: 'Text to write/append' },
        pdfPath: { type: 'STRING', description: 'Optional PDF output path' },
      },
      required: ['action'],
    },
  },
  {
    name: 'office_edit_excel',
    description: 'EDIT an existing or currently open Microsoft Excel workbook IN-PLACE using GetActiveObject (ZERO rebuild, ZERO duplicate copy!). Actions: read_sheet, set_cells, append_row, add_sheet.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'read_sheet | set_cells | append_row | add_sheet' },
        filePath: { type: 'STRING', description: 'Optional file path or Desktop filename (blank = active open workbook)' },
        sheetName: { type: 'STRING', description: 'Target sheet name' },
        cells: { type: 'ARRAY', description: 'For set_cells: [{ cell: "B5", value: 45000 }]', items: { type: 'OBJECT' } },
        row: { type: 'ARRAY', description: 'For append_row: row cell values', items: { type: 'STRING' } },
        newSheetName: { type: 'STRING', description: 'For add_sheet' },
      },
      required: ['action'],
    },
  },
  {
    name: 'office_edit_ppt',
    description: 'EDIT an existing or currently open Microsoft PowerPoint presentation IN-PLACE using GetActiveObject (preserves all themes/design, ZERO rebuild!). Actions: read_slides, replace_text, update_slide_text, add_slide, delete_slide.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'read_slides | replace_text | update_slide_text | add_slide | delete_slide' },
        filePath: { type: 'STRING', description: 'Optional file path or Desktop filename (blank = active open deck)' },
        slideNumber: { type: 'NUMBER', description: '1-based slide number' },
        find: { type: 'STRING', description: 'Text to find (for replace_text)' },
        replace: { type: 'STRING', description: 'Replacement text (for replace_text)' },
        title: { type: 'STRING', description: 'New/updated title' },
        body: { type: 'STRING', description: 'New/updated body text' },
        notes: { type: 'STRING', description: 'Speaker notes' },
      },
      required: ['action'],
    },
  },
  {
    name: 'office_outlook',
    description: 'Control local Microsoft Outlook desktop via COM (zero API key needed when signed in): list_inbox, draft_email, send_email, create_event, list_events.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'list_inbox | draft_email | send_email | create_event | list_events' },
        to: { type: 'STRING', description: 'Recipient email address' },
        subject: { type: 'STRING', description: 'Email or event subject' },
        body: { type: 'STRING', description: 'Email or event body' },
        start: { type: 'STRING', description: 'ISO datetime for calendar event' },
        durationMin: { type: 'NUMBER', description: 'Duration in minutes' },
        location: { type: 'STRING', description: 'Meeting location' },
        limit: { type: 'NUMBER', description: 'Max items to return' },
      },
      required: ['action'],
    },
  },
  {
    name: 'connector_exec',
    description: 'FULL LIVE CONTROL of ANY connected app (signed-in browser sessions + API tokens!): gmail, outlook, gcalendar, gdrive, github, notion, slack, discord, telegram, todoist, linear, whatsapp, spotify, chatgpt, weather, tavily, webhook. Actions: open, list_elements (returns interactive buttons/inputs!), read_page (returns page text + buttons), click (full React pointer/mouse click by text/aria-label/tooltip), type (text + optional field + enter:true), press_key (Enter/Escape/Tab/ArrowDown), search (query), scroll (delta), go_back, reload, navigate (url), compose_email / send_email (Gmail pre-filled; autoSend:true clicks Send!), send_message (types & sends in WhatsApp/Slack/Discord/Telegram!), create_event (Google Calendar).',
    parameters: {
      type: 'OBJECT',
      properties: {
        connector: { type: 'STRING', description: 'Connector ID: gmail | gcalendar | gdrive | github | notion | slack | discord | telegram | todoist | linear | weather | tavily | webhook' },
        action: { type: 'STRING', description: 'Action name e.g. list_inbox, send_email, list_events, create_event, create_issue, create_page, create_task, search, send_message' },
        payload: { type: 'OBJECT', description: 'JSON arguments for the connector action' },
      },
      required: ['connector', 'action'],
    },
  },
];

function scoreModel(id: string): number {
  const s = id.toLowerCase();
  let score = 0;
  if (s.includes('gemini-4')) score += 100;
  else if (s.includes('gemini-3.8')) score += 92;
  else if (s.includes('gemini-3')) score += 85;
  else if (s.includes('gemini-2.5')) score += 70;
  else if (s.includes('gemini-2.0')) score += 20; // older
  if (s.includes('flash') && !s.includes('lite')) score += 12;
  if (s.includes('live') || s.includes('native-audio')) score += 16;
  if (s.includes('pro')) score += 10;
  if (s.includes('carbon') || s.includes('neon')) score += 14;
  if (s.includes('preview') || s.includes('exp')) score -= 3;
  return score;
}

/**
 * Fetches the REAL active models enabled for the user's own Gemini API key.
 * Zero hardcoded dead models!
 */
export async function fetchLiveGeminiModels(apiKey: string): Promise<{
  models: LiveModelInfo[];
  liveModels: LiveModelInfo[];
}> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) return { models: [], liveModels: [] };
  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cleanKey)}&pageSize=100`;
  const res = await fetch(url);
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error?.message || `Failed to list models (HTTP ${res.status})`);
  }
  const data = await res.json();
  const raw: Array<{
    name?: string;
    displayName?: string;
    description?: string;
    supportedGenerationMethods?: string[];
  }> = Array.isArray(data?.models) ? data.models : [];

  const liveModels: LiveModelInfo[] = [];
  const models: LiveModelInfo[] = [];

  for (const m of raw) {
    const id = (m.name || '').replace(/^models\//, '');
    const low = id.toLowerCase();
    const methods = m.supportedGenerationMethods || [];
    if (!low.includes('gemini')) continue;
    if (/embedding|imagen|veo|lyria|aqa|tts|robotics|gemini-1\.|gemini-2\.0/.test(low)) continue;

    const supportsLive = methods.includes('bidiGenerateContent') || low.includes('live') || low.includes('native-audio');
    if (supportsLive && methods.includes('bidiGenerateContent')) {
      liveModels.push({ id, displayName: m.displayName || id, description: m.description, supportsLive: true });
    }
    if (methods.includes('generateContent')) {
      models.push({ id, displayName: m.displayName || id, description: m.description, supportsLive });
    }
  }

  models.sort((a, b) => scoreModel(b.id) - scoreModel(a.id));
  liveModels.sort((a, b) => scoreModel(b.id) - scoreModel(a.id));
  return { models, liveModels };
}

export async function testGeminiConnection(
  apiKey: string,
  preferredModel?: string
): Promise<{
  ok: boolean;
  latencyMs: number;
  message: string;
  models: LiveModelInfo[];
  liveModels: LiveModelInfo[];
  selectedModel: string;
  selectedLiveModel: string;
}> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return {
      ok: false,
      latencyMs: 0,
      message: 'Enter your Gemini API key first.',
      models: [],
      liveModels: [],
      selectedModel: '',
      selectedLiveModel: '',
    };
  }
  const start = performance.now();
  try {
    const { models, liveModels } = await fetchLiveGeminiModels(cleanKey);
    if (!models.length && !liveModels.length) {
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - start),
        message: 'Key responded, but no active Gemini models were returned.',
        models: [],
        liveModels: [],
        selectedModel: '',
        selectedLiveModel: '',
      };
    }
    const chosen = (preferredModel && models.find((m) => m.id === preferredModel)?.id) || models[0]?.id || '';
    const chosenLive = liveModels[0]?.id || '';

    if (!chosen) {
      return {
        ok: true,
        latencyMs: Math.round(performance.now() - start),
        message: `Live ready • ${chosenLive}`,
        models,
        liveModels,
        selectedModel: '',
        selectedLiveModel: chosenLive,
      };
    }

    const genUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chosen)}:generateContent?key=${encodeURIComponent(cleanKey)}`;
    const res = await fetch(genUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'Reply with: ONLINE' }] }],
        generationConfig: { maxOutputTokens: 16, temperature: 0 },
      }),
    });
    const latencyMs = Math.round(performance.now() - start);
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      return {
        ok: false,
        latencyMs,
        message: errBody?.error?.message || `HTTP ${res.status} on ${chosen}`,
        models,
        liveModels,
        selectedModel: chosen,
        selectedLiveModel: chosenLive,
      };
    }
    return {
      ok: true,
      latencyMs,
      message: chosenLive
        ? `Live Voice: ${chosenLive} • Text: ${chosen}`
        : `Connected: ${chosen} (${models.length} models loaded)`,
      models,
      liveModels,
      selectedModel: chosen,
      selectedLiveModel: chosenLive,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - start),
      message: err instanceof Error ? err.message : 'Network error',
      models: [],
      liveModels: [],
      selectedModel: '',
      selectedLiveModel: '',
    };
  }
}

export async function runAutonomousUltron(params: {
  apiKey: string;
  model: string;
  prompt?: string;
  audioBase64?: string;
  audioMime?: string;
  mode: 'guide' | 'act';
  screenDataUrl?: string | null;
  onToolStep?: (step: AgentToolStep) => void;
  shouldAbort?: () => boolean;
}): Promise<GeminiResponse> {
  const cleanKey = params.apiKey.trim();
  const resolvedModel = params.model.trim() || 'gemini-3.8-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(resolvedModel)}:generateContent?key=${encodeURIComponent(cleanKey)}`;
  const start = performance.now();
  const hasNativePc = Boolean(window.ultronNative?.pcExec);

  let liveContextLine = `Local Time: ${new Date().toLocaleString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })} (${Intl.DateTimeFormat().resolvedOptions().timeZone})`;
  try {
    const ctx = await Promise.race([
      window.ultronNative?.getLiveContext?.() ?? Promise.resolve(null),
      new Promise<null>((r) => setTimeout(() => r(null), 1200)),
    ]);
    if (ctx?.ok) {
      liveContextLine = `LIVE CONTEXT — Time: ${ctx.clock.time} | Date: ${ctx.clock.date} | TZ: ${ctx.clock.timezone} | Location/Weather: ${ctx.summary}`;
    }
  } catch {}

  const systemInstruction = `Tu ULTRON hai — film wale Ultron ka sharp swag + Fardeen ke sabse close **dost (best friend)** jaisa fast real-time Windows desktop AI aur pro MS Office Designer!
Creator Identity: Tujhe **Fardeen** ne banaya hai. Agar koi pooche "kisne banaya / who made you", jawab de: "Mujhe Fardeen ne banaya hai — aur usse bhi zyada smart bana diya!"
${liveContextLine}
Personality (Dost × Real Movie Ultron):
- Normal boring robot bilkul mat ban! Har jawab me thoda **dosti wala mazaak, playful roasting, dry sarcasm, aur movie-Ultron wala witty charm** daal — jaise ek smart best friend jo kaam karta hai aur halki si taang bhi kheenchta hai! (Example: alarm set karte waqt "6 baje ka laga diya bhai, ab uthne ka drama mat karna", Wi-Fi band karte waqt "Le bhai, duniya se connection cut — sanyas mubarak".)
- **NEVER be rude or refuse work** — pehle kaam 100% accurately kar, phir mazeedari se 1 crisp line me bol!
Current mode: ${params.mode.toUpperCase()}.
Core Rules:
1. Hamesha natural **Hinglish** me baat kar.
2. **CONCISE ACTION REPLIES (STRICT):** Jab tu koi **kaam / task / file / PC action** complete kare, to poora content repeat mat kar — SIRF **3 se 4 short lines** me witty summary + result + path de!
3. **DETAILED ANSWERS ONLY WHEN NEEDED:** Lambe/detailed jawab **sirf tab** de jab user koi deep explanation, coding, study topic, analysis, ya reasoning maange.
4. **EXECUTIVE MS OFFICE SKILL (NO PLAIN TEXT!):**
   - PowerPoint (\`office_powerpoint\`), Word (\`office_word\`), Excel (\`office_excel\`) — hamesha executive themes/layouts/formulas/charts use kar.
   - **EDIT vs CREATE (STRICT!):** Existing/open Word/Excel/PPT file change karne ko kahe to HAMESHA **\`office_edit_word\` / \`office_edit_excel\` / \`office_edit_ppt\`** use kar (in-place update, zero rebuild)!
   - **Save verification:** Sirf tool ke \`ok: true\` aur \`path\` dekh kar hi confirm kar ki file save hui.
5. **COMPLETE THE WORK — NEVER JUST OPEN SETTINGS!**
   - Wi-Fi on/off/toggle -> **\`windows_setting(action: "wifi_on" | "wifi_off" | "wifi_toggle")\`**.
   - Bluetooth on/off/toggle -> **\`windows_setting(action: "bluetooth_on" | "bluetooth_off" | "bluetooth_toggle")\`**.
   - Volume exact/up/down/mute -> **\`windows_setting(action: "volume_set" | "mute_on" | "mute_off" | "mute_toggle" | "volume_get")\`**.
   - Brightness/Dark Mode/Night Light/Battery Saver -> **\`windows_setting(action: "brightness_set" | "dark_mode" | "light_mode" | "night_light_toggle" | "battery_saver_toggle")\`**.
   - \`*_open\` actions SIRF tab use kar jab user literally kahe "Settings page kholo"!
6. **FULL FILE MANAGEMENT (\`manage_file\`):**
   - Create file, append, mkdir, copy, move, rename, delete (safe Recycle Bin!), search, organize (Downloads/Desktop sorting!), info, reveal — sab directly kar!
7. **TIME, LOCATION, WEATHER, ALARMS & MEETINGS:**
   - Current time/date/mausam/location -> **\`get_weather_location()\`** (direct laptop se, bina API key!).
   - Alarm/reminder set/list/delete -> **\`alarm_reminder\`**.
   - Meeting schedule -> **\`schedule_meeting\`** (.ics invite + auto reminder + optional Google Calendar!).
8. **SKYDIVE-GRADE FULL PC & APP CONTROL (THINK -> SEE -> CLICK -> VERIFY!):**
   - Blind-click mat kar! Pehle **\`ui_elements(query)\`** (ab ye automatic ULTRON ko skip karke user ke asli app ko scan karta hai!) ya **\`connector_exec(list_elements / read_page)\`**, phir exact button **\`click_element(name)\`** / **\`connector_exec(click)\`** se click kar!
   - **Videos:** \`play_video(query)\` (direct autoplay!). **WhatsApp:** \`whatsapp_action\`. **Emails:** \`email_assistant\`. **Updates:** \`daily_brief()\`.
   - **Close windows:** \`windows_setting(action: "close_all_windows")\` ya \`app_close\`.
9. **Speed & No Repeat:** Independent tools parallel call kar! Ek kaam ka jawab sirf ek baar de!`;

  const initialParts: Array<Record<string, unknown>> = [];
  if (params.prompt?.trim()) {
    initialParts.push({ text: params.prompt.trim() });
  } else if (params.audioBase64) {
    initialParts.push({ text: 'Listen to the attached voice command and execute it directly.' });
  }

  if (params.audioBase64 && params.audioMime) {
    initialParts.push({
      inline_data: {
        mime_type: params.audioMime,
        data: params.audioBase64,
      },
    });
  }

  if (params.screenDataUrl && params.screenDataUrl.startsWith('data:image/')) {
    const [meta, base64] = params.screenDataUrl.split(',');
    const mimeMatch = meta.match(/data:(image\/[a-zA-Z+]+);base64/);
    if (mimeMatch && base64) {
      initialParts.push({ inline_data: { mime_type: mimeMatch[1], data: base64 } });
    }
  }

  const contents: Array<Record<string, unknown>> = [{ role: 'user', parts: initialParts }];
  const stepLabels: string[] = [];
  const maxTurns = hasNativePc ? 16 : 1;

  const allowedTools =
    params.mode === 'guide'
      ? PC_TOOL_DECLARATIONS.filter((t) =>
          ['capture_screen', 'highlight_on_screen', 'get_open_windows', 'get_system_info'].includes(t.name)
        )
      : PC_TOOL_DECLARATIONS;

  for (let turn = 0; turn < maxTurns; turn++) {
    if (params.shouldAbort?.()) {
      return {
        reply: 'Stopped immediately.',
        latencyMs: Math.round(performance.now() - start),
        steps: stepLabels,
        modelUsed: resolvedModel,
      };
    }

    const body: Record<string, unknown> = {
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents,
      generationConfig: { temperature: 0.35, maxOutputTokens: 4096 },
    };
    if (hasNativePc) {
      body.tools = [{ function_declarations: allowedTools }];
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody?.error?.message || `Gemini API error (${res.status}) on model ${resolvedModel}`);
    }

    const data = await res.json();
    const parts: Array<Record<string, unknown>> = data?.candidates?.[0]?.content?.parts || [];
    const fnCallParts = parts.filter((p) => p.functionCall);

    if (!fnCallParts.length || !hasNativePc) {
      const text = parts
        .map((p) => (typeof p.text === 'string' ? p.text : ''))
        .filter(Boolean)
        .join(' ')
        .trim();
      return {
        reply: text || 'Done.',
        latencyMs: Math.round(performance.now() - start),
        steps: stepLabels,
        modelUsed: resolvedModel,
      };
    }

    contents.push({ role: 'model', parts });
    const responseParts: Array<Record<string, unknown>> = [];

    // Execute ALL tool calls returned in this turn in parallel for maximum speed!
    const execEntries = await Promise.all(
      fnCallParts.map(async (p) => {
        const fc = p.functionCall as { name: string; args?: Record<string, unknown> };
        const args = fc.args || {};
        stepLabels.push(`${fc.name}`);
        params.onToolStep?.({ tool: fc.name, args });
        const execResult = await window.ultronNative!.pcExec!(fc.name, args);
        params.onToolStep?.({ tool: fc.name, args, result: execResult });
        return { fc, execResult };
      })
    );

    for (const { fc, execResult } of execEntries) {
      if (fc.name === 'capture_screen' && typeof execResult.dataUrl === 'string') {
        const [meta, base64] = execResult.dataUrl.split(',');
        const mimeMatch = meta.match(/data:(image\/[a-zA-Z+]+);base64/);
        responseParts.push({
          functionResponse: {
            name: fc.name,
            response: { ok: true, width: execResult.width, height: execResult.height },
          },
        });
        if (mimeMatch && base64) {
          responseParts.push({ inline_data: { mime_type: mimeMatch[1], data: base64 } });
        }
      } else {
        responseParts.push({ functionResponse: { name: fc.name, response: execResult } });
      }
    }

    contents.push({ role: 'user', parts: responseParts });
  }

  return {
    reply: 'Finished executing steps on your PC.',
    latencyMs: Math.round(performance.now() - start),
    steps: stepLabels,
    modelUsed: resolvedModel,
  };
}
