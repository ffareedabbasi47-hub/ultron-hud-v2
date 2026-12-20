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

const PC_TOOL_DECLARATIONS = [
  {
    name: 'capture_screen',
    description: 'Capture a live screenshot of the user Windows desktop to see what is on screen.',
    parameters: { type: 'OBJECT', properties: {} },
  },
  {
    name: 'open_app',
    description: 'Open a Windows application (chrome, vscode, notepad, calc, explorer, terminal, spotify, settings, whatsapp, paint, taskmgr) OR a full https:// URL.',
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
    description: 'Move mouse cursor to screen coordinates (x, y) and click.',
    parameters: {
      type: 'OBJECT',
      properties: {
        x: { type: 'NUMBER', description: 'X pixel coordinate' },
        y: { type: 'NUMBER', description: 'Y pixel coordinate' },
        button: { type: 'STRING', description: 'left, right, or middle' },
        double: { type: 'BOOLEAN', description: 'Double click if true' },
      },
      required: ['x', 'y'],
    },
  },
  {
    name: 'type_text',
    description: 'Type plain text into the currently focused window.',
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
    description: 'Send a keyboard shortcut using SendKeys syntax (e.g. {ENTER}, ^c, ^v, ^l, %{TAB}, %{F4}, ^t).',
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
        delta: { type: 'NUMBER', description: 'Wheel delta, e.g. -360 or 360' },
      },
      required: ['delta'],
    },
  },
  {
    name: 'run_command',
    description: 'Execute a Windows PowerShell command directly on the user PC and return stdout/stderr.',
    parameters: {
      type: 'OBJECT',
      properties: {
        command: { type: 'STRING', description: 'PowerShell command line to run' },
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
    name: 'get_system_info',
    description: 'Return PC hostname, username, RAM, CPU count, and home directory.',
    parameters: { type: 'OBJECT', properties: {} },
  },
];

export function normalizeModelId(selection: string): string {
  if (selection.includes('2.5-pro')) return 'gemini-2.5-pro';
  if (selection.includes('2.0-flash')) return 'gemini-2.0-flash';
  return 'gemini-2.5-flash';
}

export async function testGeminiConnection(
  apiKey: string,
  model = 'gemini-2.5-flash'
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return { ok: false, latencyMs: 0, message: 'Enter your Gemini API key first.' };
  }
  const resolvedModel = normalizeModelId(model);
  const start = performance.now();
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${resolvedModel}:generateContent?key=${encodeURIComponent(cleanKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: 'Reply with exactly: ONLINE' }] }],
        generationConfig: { maxOutputTokens: 12, temperature: 0 },
      }),
    });
    const latencyMs = Math.round(performance.now() - start);
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      return { ok: false, latencyMs, message: errBody?.error?.message || `HTTP ${res.status}` };
    }
    return { ok: true, latencyMs, message: `Connected directly to ${resolvedModel}` };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - start),
      message: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function runAutonomousUltron(params: {
  apiKey: string;
  model: string;
  prompt: string;
  mode: 'guide' | 'act';
  screenDataUrl?: string | null;
  onToolStep?: (step: AgentToolStep) => void;
  shouldAbort?: () => boolean;
}): Promise<GeminiResponse> {
  const cleanKey = params.apiKey.trim();
  const resolvedModel = normalizeModelId(params.model);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${resolvedModel}:generateContent?key=${encodeURIComponent(cleanKey)}`;
  const start = performance.now();
  const hasNativePc = Boolean(window.ultronNative?.pcExec);

  const systemInstruction = `You are ULTRON — a calm, razor-sharp, hands-free desktop AI modeled after Tony Stark's J.A.R.V.I.S.
You have FULL direct access to the user's Windows PC via tools when running in the desktop app.
Do NOT ask for click confirmations — execute the user's requested command directly and efficiently.
Respond in concise, confident English or Hinglish matching the user's language (1-2 sentences max so it sounds great spoken aloud via TTS).`;

  const contents: Array<Record<string, unknown>> = [];
  const initialParts: Array<Record<string, unknown>> = [{ text: params.prompt }];

  if (params.screenDataUrl && params.screenDataUrl.startsWith('data:image/')) {
    const [meta, base64] = params.screenDataUrl.split(',');
    const mimeMatch = meta.match(/data:(image\/[a-zA-Z+]+);base64/);
    if (mimeMatch && base64) {
      initialParts.push({ inline_data: { mime_type: mimeMatch[1], data: base64 } });
    }
  }
  contents.push({ role: 'user', parts: initialParts });

  const stepLabels: string[] = [];
  const maxTurns = hasNativePc && params.mode === 'act' ? 8 : 1;

  for (let turn = 0; turn < maxTurns; turn++) {
    if (params.shouldAbort?.()) {
      return {
        reply: 'Halted by kill switch.',
        latencyMs: Math.round(performance.now() - start),
        steps: stepLabels,
        modelUsed: resolvedModel,
      };
    }

    const body: Record<string, unknown> = {
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents,
      generationConfig: { temperature: 0.35, maxOutputTokens: 512 },
    };

    if (hasNativePc && params.mode === 'act') {
      body.tools = [{ function_declarations: PC_TOOL_DECLARATIONS }];
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody?.error?.message || `Gemini API error (${res.status})`);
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
    stepLabels.push(`${fc.name}(${Object.values(args).slice(0, 2).join(', ')})`);
    params.onToolStep?.({ tool: fc.name, args });

    contents.push({ role: 'model', parts });

    const execResult = await window.ultronNative!.pcExec!(fc.name, args);
    params.onToolStep?.({ tool: fc.name, args, result: execResult });

    // If capture_screen returned an image, strip giant base64 from JSON and attach inline_data
    if (fc.name === 'capture_screen' && typeof execResult.dataUrl === 'string') {
      const [meta, base64] = execResult.dataUrl.split(',');
      const mimeMatch = meta.match(/data:(image\/[a-zA-Z+]+);base64/);
      contents.push({
        role: 'user',
        parts: [
          {
            functionResponse: {
              name: fc.name,
              response: {
                ok: true,
                width: execResult.width,
                height: execResult.height,
                note: 'Screenshot attached below.',
              },
            },
          },
          ...(mimeMatch && base64
            ? [{ inline_data: { mime_type: mimeMatch[1], data: base64 } }]
            : []),
        ],
      });
    } else {
      contents.push({
        role: 'user',
        parts: [
          {
            functionResponse: {
              name: fc.name,
              response: execResult,
            },
          },
        ],
      });
    }
  }

  return {
    reply: 'Task steps completed directly on your PC.',
    latencyMs: Math.round(performance.now() - start),
    steps: stepLabels,
    modelUsed: resolvedModel,
  };
}
