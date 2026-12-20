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
    name: 'office_word',
    description: 'Create or append to a REAL Microsoft Word (.docx) document using Windows COM automation.',
    parameters: {
      type: 'OBJECT',
      properties: {
        filePath: { type: 'STRING', description: 'Optional full .docx path (defaults to Desktop)' },
        title: { type: 'STRING', description: 'Heading / title text' },
        content: { type: 'STRING', description: 'Full body text of the Word document' },
        append: { type: 'BOOLEAN', description: 'Append to existing file if true' },
        openAfter: { type: 'BOOLEAN', description: 'Keep Word visible after saving (default true)' },
      },
      required: ['content'],
    },
  },
  {
    name: 'office_excel',
    description: 'Create a REAL Microsoft Excel (.xlsx) spreadsheet with rows, headers, and formulas (e.g. =SUM(B2:B10)) using Windows COM.',
    parameters: {
      type: 'OBJECT',
      properties: {
        filePath: { type: 'STRING', description: 'Optional full .xlsx path (defaults to Desktop)' },
        sheetName: { type: 'STRING', description: 'Worksheet name' },
        rows: {
          type: 'ARRAY',
          description: '2D array of rows, e.g. [["Item","Price"],["Apple",50],["Total","=SUM(B2:B2)"]]',
          items: { type: 'ARRAY', items: { type: 'STRING' } },
        },
        openAfter: { type: 'BOOLEAN', description: 'Keep Excel visible after saving (default true)' },
      },
      required: ['rows'],
    },
  },
  {
    name: 'office_powerpoint',
    description: 'Create a REAL Microsoft PowerPoint (.pptx) presentation with multiple slides using Windows COM.',
    parameters: {
      type: 'OBJECT',
      properties: {
        filePath: { type: 'STRING', description: 'Optional full .pptx path (defaults to Desktop)' },
        slides: {
          type: 'ARRAY',
          description: 'List of slides with title and body text',
          items: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              body: { type: 'STRING' },
            },
          },
        },
        openAfter: { type: 'BOOLEAN', description: 'Keep PowerPoint visible after saving (default true)' },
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

  const systemInstruction = `Tu ULTRON hai — Tony Stark ke J.A.R.V.I.S. jaisa powerful Windows desktop AI aur ChatGPT Skydive pilot.
Creator Identity: Tujhe **Fardeen** ne banaya hai. Jab koi pooche "kisne banaya / who made you", bol: "Mujhe Fardeen ne banaya hai."
Current mode: ${params.mode.toUpperCase()}.
- Hamesha natural **Hinglish** me baat kar.
- **Adaptive length:** Simple commands ("Chrome khol") ke liye crisp short jawab de. **Complex sawal, explanation, coding, report, essay, ya planning** ke liye **POORA detailed, thorough, well-structured jawab de** — kabhi bhi cut ya lazy mat ho!
- **MS Office Skill:** Word documents (office_word), Excel spreadsheets with formulas (office_excel), aur PowerPoint decks (office_powerpoint) directly real MS Office COM se bana aur open kar.
- **Multi-step completion:** Jo task diya jaye usko **POORA end-to-end complete kar** — beech me mat ruk!
- **Accurate click:** ACT mode me zaroorat par capture_screen bula -> exact UI element ke center ko normalized=true (0..1000) coordinates se click_at kar. GUIDE mode me highlight_on_screen use kar.`;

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
      generationConfig: { temperature: 0.3, maxOutputTokens: 2048 },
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
    const fnCallPart = parts.find((p) => p.functionCall);

    if (!fnCallPart || !hasNativePc) {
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

    const fc = fnCallPart.functionCall as { name: string; args?: Record<string, unknown> };
    const args = fc.args || {};
    stepLabels.push(`${fc.name}`);
    params.onToolStep?.({ tool: fc.name, args });

    contents.push({ role: 'model', parts });
    const execResult = await window.ultronNative!.pcExec!(fc.name, args);
    params.onToolStep?.({ tool: fc.name, args, result: execResult });

    if (fc.name === 'capture_screen' && typeof execResult.dataUrl === 'string') {
      const [meta, base64] = execResult.dataUrl.split(',');
      const mimeMatch = meta.match(/data:(image\/[a-zA-Z+]+);base64/);
      contents.push({
        role: 'user',
        parts: [
          {
            functionResponse: {
              name: fc.name,
              response: { ok: true, width: execResult.width, height: execResult.height },
            },
          },
          ...(mimeMatch && base64 ? [{ inline_data: { mime_type: mimeMatch[1], data: base64 } }] : []),
        ],
      });
    } else {
      contents.push({
        role: 'user',
        parts: [{ functionResponse: { name: fc.name, response: execResult } }],
      });
    }
  }

  return {
    reply: 'Finished executing steps on your PC.',
    latencyMs: Math.round(performance.now() - start),
    steps: stepLabels,
    modelUsed: resolvedModel,
  };
}
