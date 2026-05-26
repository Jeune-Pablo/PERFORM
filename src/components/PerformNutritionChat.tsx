import { useState, useRef, useEffect, useCallback } from 'react';
import { parseMessage, formatMarkdown } from '../utils/parseMessage';
import { getProfile, mergeProfile, profileToContext, getStoredMessages, storeMessages, clearMessages } from '../utils/profile';
import MemoryModal from './MemoryModal';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  imageUrl?: string;
  suggestions?: string[];
  isStreaming?: boolean;
}

const MAX_HISTORY = 8; // Keep last N messages to limit tokens

export default function PerformNutritionChat() {
  const [messages, setMessages] = useState<Message[]>(() => {
    const stored = getStoredMessages();
    return stored.map(m => ({ ...m, id: Math.random().toString(36) }));
  });
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [showMemory, setShowMemory] = useState(false);
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Persist messages (without images)
  useEffect(() => {
    if (messages.length > 0) {
      storeMessages(messages.filter(m => !m.isStreaming).map(m => ({
        role: m.role,
        content: m.content,
      })));
    }
  }, [messages]);

  const sendMessage = useCallback(async (text: string, imageUrl?: string) => {
    if (!text.trim() && !imageUrl) return;
    if (isLoading) return;

    const userMsg: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: text,
      imageUrl,
    };

    const assistantId = (Date.now() + 1).toString();
    const assistantMsg: Message = {
      id: assistantId,
      role: 'assistant',
      content: '',
      isStreaming: true,
    };

    setMessages(prev => [...prev, userMsg, assistantMsg]);
    setInput('');
    setPendingImage(null);
    setIsLoading(true);

    // Build history (trim to last MAX_HISTORY)
    const history = messages.slice(-MAX_HISTORY).map(m => ({
      role: m.role,
      content: m.imageUrl ? [
        { type: 'text', text: m.content || '(photo envoyée)' },
        { type: 'image_url', image_url: { url: m.imageUrl } },
      ] : m.content,
    }));

    const profileContext = profileToContext(getProfile());

    try {
      abortRef.current = new AbortController();
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: abortRef.current.signal,
        body: JSON.stringify({
          message: text,
          imageUrl,
          history,
          profileContext,
        }),
      });

      if (!res.ok) throw new Error(`Erreur ${res.status}`);

      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let full = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });

        // Parse SSE lines
        for (const line of chunk.split('\n')) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data === '[DONE]') break;
            try {
              const parsed = JSON.parse(data);
              const token = parsed.text ?? parsed.choices?.[0]?.delta?.content ?? '';
              if (token) {
                full += token;
                setMessages(prev => prev.map(m =>
                  m.id === assistantId ? { ...m, content: full } : m
                ));
              }
            } catch { /* skip malformed */ }
          }
        }
      }

      // Parse final content
      const { text: finalText, suggestions, remembers } = parseMessage(full);

      // Apply REMEMBER
      if (Object.keys(remembers).length > 0) {
        mergeProfile(remembers);
      }

      setMessages(prev => prev.map(m =>
        m.id === assistantId
          ? { ...m, content: finalText, suggestions, isStreaming: false }
          : m
      ));

    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') return;
      const errMsg = '❌ Erreur de connexion. Vérifie ta connexion et réessaie.';
      setMessages(prev => prev.map(m =>
        m.id === assistantId
          ? { ...m, content: errMsg, isStreaming: false }
          : m
      ));
    } finally {
      setIsLoading(false);
    }
  }, [messages, isLoading]);

  const handleSubmit = () => {
    sendMessage(input.trim(), pendingImage || undefined);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleFile = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = e => setPendingImage(e.target?.result as string);
    reader.readAsDataURL(file);
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const file = Array.from(e.clipboardData.files).find(f => f.type.startsWith('image/'));
    if (file) handleFile(file);
  };

  const clearAll = () => {
    clearMessages();
    setMessages([]);
  };

  return (
    <div className="flex flex-col h-full max-w-2xl mx-auto w-full">
      {/* Header */}
      <header className="flex items-center justify-between px-4 py-3 border-b border-slate-800/80 bg-[#0a0a0a]/90 backdrop-blur-sm sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-green-500 rounded-lg flex items-center justify-center text-black font-bold text-sm">PN</div>
          <div>
            <div className="font-semibold text-sm text-white">PerformNutrition</div>
            <div className="text-xs text-slate-400">Coach nutrition IA</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowMemory(true)}
            className="text-sm px-2.5 py-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            title="Mémoire"
          >
            🧠
          </button>
          {messages.length > 0 && (
            <button
              onClick={clearAll}
              className="text-xs px-2.5 py-1.5 rounded-lg text-slate-500 hover:text-white hover:bg-slate-800 transition-colors"
              title="Effacer la conversation"
            >
              🗑️
            </button>
          )}
        </div>
      </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto scrollbar-thin px-4 py-4 space-y-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center py-16 space-y-4">
            <div className="text-5xl">🥗</div>
            <div className="text-xl font-semibold text-white">PerformNutrition</div>
            <p className="text-slate-400 text-sm max-w-sm">
              Ton coach nutrition IA — macros précises, recettes adaptées, conseils restaurant.
            </p>
            <div className="flex flex-wrap gap-2 justify-center mt-2">
              {['Je veux perdre du gras', 'Donne-moi une recette rapide', 'Mes macros du jour'].map(s => (
                <button
                  key={s}
                  onClick={() => sendMessage(s)}
                  className="text-xs bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 px-3 py-1.5 rounded-full transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map(msg => (
          <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            {msg.role === 'assistant' && (
              <div className="w-7 h-7 bg-green-500 rounded-lg flex items-center justify-center text-black text-xs font-bold mr-2 shrink-0 mt-0.5">PN</div>
            )}
            <div className={`max-w-[85%] ${msg.role === 'user' ? 'order-1' : ''}`}>
              {/* Image preview */}
              {msg.imageUrl && (
                <img src={msg.imageUrl} alt="" className="max-w-full max-h-48 rounded-xl mb-2 object-cover" />
              )}
              {/* Message bubble */}
              <div className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-green-600 text-white rounded-tr-sm'
                  : 'bg-[#1a1a1a] border border-slate-800 text-slate-100 rounded-tl-sm'
              }`}>
                {msg.isStreaming && !msg.content ? (
                  <div className="flex gap-1 py-1">
                    <span className="w-2 h-2 bg-green-400 rounded-full typing-dot" />
                    <span className="w-2 h-2 bg-green-400 rounded-full typing-dot" />
                    <span className="w-2 h-2 bg-green-400 rounded-full typing-dot" />
                  </div>
                ) : (
                  <div
                    dangerouslySetInnerHTML={{ __html: formatMarkdown(msg.content) }}
                    className="prose-content"
                  />
                )}
                {msg.isStreaming && msg.content && (
                  <span className="inline-block w-0.5 h-4 bg-green-400 animate-pulse ml-0.5 align-middle" />
                )}
              </div>

              {/* Suggestions */}
              {!msg.isStreaming && msg.suggestions && msg.suggestions.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {msg.suggestions.map(s => (
                    <button
                      key={s}
                      onClick={() => sendMessage(s)}
                      className="text-xs bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white px-3 py-1.5 rounded-full transition-colors"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Input area */}
      <div className="border-t border-slate-800/80 bg-[#0a0a0a]/90 backdrop-blur-sm px-4 py-3">
        {/* Pending image preview */}
        {pendingImage && (
          <div className="relative inline-block mb-2">
            <img src={pendingImage} alt="" className="h-16 rounded-lg object-cover" />
            <button
              onClick={() => setPendingImage(null)}
              className="absolute -top-1.5 -right-1.5 w-5 h-5 bg-red-500 rounded-full text-white text-xs flex items-center justify-center"
            >×</button>
          </div>
        )}

        <div className="flex gap-2 items-end">
          {/* Photo button */}
          <button
            onClick={() => fileInputRef.current?.click()}
            className="shrink-0 w-10 h-10 flex items-center justify-center rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
            title="Envoyer une photo"
          >
            📷
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={e => e.target.files?.[0] && handleFile(e.target.files[0])}
          />

          {/* Text input */}
          <textarea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder="Pose ta question nutrition…"
            rows={1}
            className="flex-1 bg-slate-800/80 border border-slate-700 focus:border-green-500/60 rounded-xl px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 resize-none focus:outline-none transition-colors leading-6 max-h-32"
            style={{ overflowY: 'auto' }}
            onInput={e => {
              const t = e.currentTarget;
              t.style.height = 'auto';
              t.style.height = Math.min(t.scrollHeight, 128) + 'px';
            }}
            disabled={isLoading}
          />

          {/* Send button */}
          <button
            onClick={handleSubmit}
            disabled={isLoading || (!input.trim() && !pendingImage)}
            className="shrink-0 w-10 h-10 flex items-center justify-center rounded-xl bg-green-600 hover:bg-green-500 disabled:bg-slate-700 disabled:text-slate-500 text-white transition-colors"
          >
            {isLoading ? (
              <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
              </svg>
            ) : (
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>
              </svg>
            )}
          </button>
        </div>
      </div>

      {showMemory && <MemoryModal onClose={() => setShowMemory(false)} />}
    </div>
  );
}
