import type { ActionStep, ChatMessage } from '../types/ultron';

export const INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'm1',
    role: 'user',
    text: 'Organize my project files and deploy the build',
    timestamp: '14:02:08',
    mode: 'act',
  },
  {
    id: 'm2',
    role: 'ultron',
    text: 'Workspace scanned and config path patched. Running build checks now — I will ask you by voice before sending the release email.',
    timestamp: '14:02:11',
    mode: 'act',
  },
];

export const INITIAL_STEPS: ActionStep[] = [
  { id: 's1', label: 'Scanned workspace', detail: '14:02:11 • 128 files indexed', status: 'done', timestamp: '14:02:11' },
  { id: 's2', label: 'Fixed config path', detail: '14:02:45 • vite.config.ts patched', status: 'done', timestamp: '14:02:45' },
  { id: 's3', label: 'Running build script', detail: '68% • Typecheck & bundle active', status: 'active' },
  { id: 's4', label: 'Voice confirm ready', detail: 'Asks out loud before sending', status: 'pending' },
];

export const MODEL_OPTIONS = [
  { id: 'gemini-2.5-flash', label: 'Gemini Live (Multimodal + Fast)' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Deep Reasoning)' },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash (Low Latency)' },
];
