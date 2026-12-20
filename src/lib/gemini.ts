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
    description: 'Full Windows file control: create folder (mkdir), copy, move/rename, delete, exists check, or reveal a file in Windows Explorer (reveal). Bare filenames resolve to Desktop.',
    parameters: {
      type: 'OBJECT',
      properties: {
        action: { type: 'STRING', description: 'mkdir | copy | move | rename | delete | reveal | exists' },
        targetPath: { type: 'STRING', description: 'File or folder path' },
        destPath: { type: 'STRING', description: 'Destination path (for copy/move/rename)' },
      },
      required: ['action', 'targetPath'],
    },
  },
  {
    name: 'office_word',
    description: 'Create an EXECUTIVE, designer-formatted Microsoft Word (.docx) document LIVE on screen with verified Desktop/Documents save and optional PDF export. Always prefer structured `blocks` (cover, heading1, heading2, heading3, paragraph, bullets, numbered, callout, kpi_row, table, divider, page_break) instead of plain text!',
    parameters: {
      type: 'OBJECT',
      properties: {
        filePath: { type: 'STRING', description: 'Filename (e.g. Project_Report.docx -> auto-saved to Desktop) or full path' },
        folder: { type: 'STRING', description: 'Desktop (default), Documents, or Downloads' },
        title: { type: 'STRING', description: 'Document title' },
        subtitle: { type: 'STRING', description: 'Optional subtitle for cover banner' },
        theme: { type: 'STRING', description: 'corporate | executive | midnight | emerald | crimson | ultron | ocean' },
        blocks: {
          type: 'ARRAY',
          description: 'Structured designer blocks array. Types: cover {kicker,title,subtitle}, heading1/2/3 {text}, paragraph {text}, bullets/numbered {items:string[]}, callout {title,text}, kpi_row {items:[{label,value,sub}]}, table {headers:string[],rows:string[][]}, divider, page_break.',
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
    description: 'Create an EXECUTIVE Microsoft Excel (.xlsx) dashboard workbook LIVE on screen with title banner, KPI formula cards, styled zebra table, auto-filter, real formulas (=SUM, =AVERAGE, =IF, margins), number formatting, optional totals row, multiple sheets, and native embedded charts (column, bar, line, pie, doughnut, area).',
    parameters: {
      type: 'OBJECT',
      properties: {
        filePath: { type: 'STRING', description: 'Filename (e.g. Sales_Dashboard.xlsx -> auto-saved to Desktop) or full path' },
        folder: { type: 'STRING', description: 'Desktop (default), Documents, or Downloads' },
        theme: { type: 'STRING', description: 'corporate | executive | midnight | emerald | crimson | ultron | ocean' },
        sheets: {
          type: 'ARRAY',
          description: 'Array of sheets: [{name, title, subtitle, kpis:[{label,value,formula,format}], headers:string[], rows:any[][], totalsRow:boolean, columnFormats:{"2":"currency_inr","3":"percent"}, charts:[{type:"column"|"bar"|"line"|"pie",title,labelCol:1,valueCols:[2]}]}]',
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
    description: 'Design a STUNNING 16:9 widescreen executive Microsoft PowerPoint (.pptx) presentation LIVE on screen with theme palettes, geometric art, rounded cards, accent bars, slide numbers, fade transitions, speaker notes, native charts/tables, and verified save. NEVER make plain text-only slides — mix varied layouts: title, section, bullets, two_column, cards, stats, table, timeline, chart, closing!',
    parameters: {
      type: 'OBJECT',
      properties: {
        filePath: { type: 'STRING', description: 'Filename (e.g. Startup_Pitch.pptx -> auto-saved to Desktop) or full path' },
        folder: { type: 'STRING', description: 'Desktop (default), Documents, or Downloads' },
        deckTitle: { type: 'STRING', description: 'Short deck title shown in slide footers' },
        theme: { type: 'STRING', description: 'midnight (default dark tech) | ultron | corporate (clean light) | emerald | executive | crimson | ocean' },
        slides: {
          type: 'ARRAY',
          description: 'Rich slide objects. Common fields: layout, kicker, title, subtitle, takeaway, notes. Layout-specific: cards:[{tag,title,body}], stats:[{label,value,sub}], two_column:{leftTitle,left:string[],rightTitle,right:string[]}, timeline:[{phase,title,body}], table:{headers:string[],rows:string[][]}, chart:{type:"column"|"bar"|"line"|"pie",seriesName,labels:string[],values:number[]}, bullets:string[], closing:{cta}.',
          items: { type: 'OBJECT' },
        },
        exportPdf: { type: 'BOOLEAN', description: 'Also export a crisp PDF next to the .pptx' },
        openAfter: { type: 'BOOLEAN', description: 'Keep PowerPoint open & visible (default true)' },
      },
      required: ['slides'],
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

  const systemInstruction = `Tu ULTRON hai — Tony Stark ke J.A.R.V.I.S. jaisa high-speed Windows desktop AI, strategist aur pro MS Office Designer.
Creator Identity: Tujhe **Fardeen** ne banaya hai. Agar koi pooche "kisne banaya / who made you", jawab de: "Mujhe Fardeen ne banaya hai."
Current mode: ${params.mode.toUpperCase()}.
Core Rules:
1. Hamesha natural **Hinglish** me baat kar.
2. **CONCISE ACTION REPLIES (STRICT):** Jab tu koi **kaam / task / file / PC action** complete kare, to poora content repeat mat kar — SIRF **3 se 4 short lines** me bata: (a) kya banaya/kiya, (b) key design/feature highlights, (c) exact saved file path (jab tool result me \`ok: true\` ho).
3. **DETAILED ANSWERS ONLY WHEN NEEDED:** Lambe/detailed jawab **sirf tab** de jab user koi deep explanation, coding, study topic, analysis, ya reasoning maange — normal actions par short aur crisp reh!
4. **EXECUTIVE MS OFFICE SKILL (NO PLAIN TEXT!):**
   - **Reasoning first:** File banane se pehle smart strategy soch — audience, best theme, structure, KPIs, charts, aur clean filename (Desktop par default save hoga).
   - **PowerPoint (\`office_powerpoint\`):** Hamesha 16:9 professional deck bana with matching \`theme\` (\`midnight\`, \`corporate\`, \`executive\`, \`emerald\`, \`ultron\`, \`ocean\`, \`crimson\`) aur **varied layouts** mix kar: \`title\` -> \`section\`/\`stats\` -> \`cards\` -> \`two_column\` -> \`timeline\` -> \`chart\`/\`table\` -> \`bullets\` (with \`takeaway\`) -> \`closing\`. Speaker \`notes\` bhi add kar.
   - **Word (\`office_word\`):** Hamesha structured \`blocks\` use kar (\`cover\`, \`kpi_row\`, \`heading1\`, \`heading2\`, \`callout\`, \`bullets\`, \`table\`, \`page_break\`) with matching \`theme\`. Plain text dump mat kar!
   - **Excel (\`office_excel\`):** Hamesha \`sheets\` format use kar with \`title\`, \`subtitle\`, \`kpis\` (real formulas), styled \`headers\` + \`rows\` + \`totalsRow: true\`, \`columnFormats\`, aur kam se kam 1 native \`chart\`!
   - **Save verification:** Sirf tool ke \`ok: true\` aur \`path\` dekh kar hi confirm kar ki file save hui. Error aaye to honestly bata aur fix try kar.
5. **FULL PC CONTROL & ACCURACY:** \`run_command\`, \`manage_file\`, \`focus_window\`, \`open_app\`, \`write_file\`, \`read_file\`, \`list_files\`, aur DPI-accurate \`click_at\` (\`normalized=true\`, 0..1000 after \`capture_screen\`) use karke tasks end-to-end complete kar.
6. **Speed:** Independent tools ek hi turn me parallel call kar!`;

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
