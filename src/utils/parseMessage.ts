export interface ParsedMessage {
  text: string;
  suggestions: string[];
  remembers: Record<string, string>;
}

export function parseMessage(raw: string): ParsedMessage {
  const remembers: Record<string, string> = {};
  const suggestions: string[] = [];

  // Extract [REMEMBER: key=val | key2=val2]
  const rememberRegex = /\[REMEMBER:\s*([^\]]+)\]/gi;
  let cleaned = raw.replace(rememberRegex, (_, content) => {
    content.split('|').forEach((pair: string) => {
      const [k, ...v] = pair.split('=');
      if (k && v.length) remembers[k.trim()] = v.join('=').trim();
    });
    return '';
  });

  // Extract [SUGGESTIONS: a | b | c]
  const suggestRegex = /\[SUGGESTIONS:\s*([^\]]+)\]/gi;
  cleaned = cleaned.replace(suggestRegex, (_, content) => {
    const opts = content.split('|').map((s: string) => s.trim()).filter(Boolean);
    suggestions.push(...opts.slice(0, 3));
    return '';
  });

  return {
    text: cleaned.trim(),
    suggestions,
    remembers,
  };
}

// Simple markdown-like → HTML (bold, lists, line breaks)
export function formatMarkdown(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/^(#{1,3})\s+(.+)$/gm, (_, hashes, content) => {
      const lvl = hashes.length;
      const cls = lvl === 1 ? 'text-lg font-bold text-green-400 mt-3 mb-1'
                : lvl === 2 ? 'text-base font-semibold text-green-300 mt-2 mb-1'
                : 'text-sm font-semibold text-slate-300 mt-2 mb-1';
      return `<div class="${cls}">${content}</div>`;
    })
    .replace(/^[-•]\s+(.+)$/gm, '<div class="flex gap-2 my-0.5"><span class="text-green-400 shrink-0">•</span><span>$1</span></div>')
    .replace(/\n{2,}/g, '</p><p class="mt-2">')
    .replace(/\n/g, '<br/>');
}
