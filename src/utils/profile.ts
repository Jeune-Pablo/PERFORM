const PROFILE_KEY = 'pn:profile:v1';
const MESSAGES_KEY = 'pn:messages:v1';

export type Profile = Record<string, string>;

export function getProfile(): Profile {
  try {
    return JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}');
  } catch { return {}; }
}

export function mergeProfile(updates: Record<string, string>): void {
  const current = getProfile();
  localStorage.setItem(PROFILE_KEY, JSON.stringify({ ...current, ...updates }));
}

export function clearProfile(): void {
  localStorage.removeItem(PROFILE_KEY);
}

export function profileToContext(profile: Profile): string {
  const entries = Object.entries(profile);
  if (!entries.length) return '';
  return '\n\n[PROFIL UTILISATEUR]\n' + entries.map(([k, v]) => `${k}: ${v}`).join('\n');
}

export interface StoredMessage {
  role: 'user' | 'assistant';
  content: string;
  imageUrl?: string;
}

export function getStoredMessages(): StoredMessage[] {
  try {
    return JSON.parse(localStorage.getItem(MESSAGES_KEY) || '[]');
  } catch { return []; }
}

export function storeMessages(msgs: StoredMessage[]): void {
  // Never store image data URLs (too heavy)
  const safe = msgs.map(m => ({ ...m, imageUrl: undefined }));
  localStorage.setItem(MESSAGES_KEY, JSON.stringify(safe));
}

export function clearMessages(): void {
  localStorage.removeItem(MESSAGES_KEY);
}
