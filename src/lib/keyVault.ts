const BROWSER_VAULT_KEY = 'ultron.gemini.local_key_v1';

export interface VaultReadResult {
  key: string;
  encrypted: boolean;
  source: 'os-keychain' | 'local-storage';
}

export async function loadGeminiKey(): Promise<VaultReadResult> {
  if (window.ultronNative?.isDesktop) {
    const res = await window.ultronNative.loadApiKey();
    return {
      key: res.key || '',
      encrypted: res.encrypted,
      source: 'os-keychain',
    };
  }
  try {
    const raw = window.localStorage.getItem(BROWSER_VAULT_KEY) || '';
    return {
      key: raw ? atob(raw) : '',
      encrypted: false,
      source: 'local-storage',
    };
  } catch {
    return { key: '', encrypted: false, source: 'local-storage' };
  }
}

export async function saveGeminiKey(key: string): Promise<{ ok: boolean; encrypted: boolean; source: 'os-keychain' | 'local-storage' }> {
  const trimmed = key.trim();
  if (window.ultronNative?.isDesktop) {
    const ok = await window.ultronNative.saveApiKey(trimmed);
    return { ok, encrypted: true, source: 'os-keychain' };
  }
  try {
    if (!trimmed) window.localStorage.removeItem(BROWSER_VAULT_KEY);
    else window.localStorage.setItem(BROWSER_VAULT_KEY, btoa(trimmed));
    return { ok: true, encrypted: false, source: 'local-storage' };
  } catch {
    return { ok: false, encrypted: false, source: 'local-storage' };
  }
}

export function maskApiKey(key: string): string {
  if (!key) return '';
  if (key.length <= 10) return '••••••••••';
  return `${key.slice(0, 4)}${'•'.repeat(24)}${key.slice(-4)}`;
}
