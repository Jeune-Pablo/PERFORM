import type { VercelRequest, VercelResponse } from '@vercel/node';
import { SYSTEM_PROMPT } from './systemPrompt';

export const config = { runtime: 'edge' };

const GEMINI_MODEL = 'gemini-1.5-flash-latest';
const MAX_TOKENS = 600;

interface Message {
  role: 'user' | 'assistant';
  content: string | ContentPart[];
}

interface ContentPart {
  type: 'text' | 'image_url';
  text?: string;
  image_url?: { url: string };
}

function toGeminiParts(content: string | ContentPart[]) {
  if (typeof content === 'string') {
    return [{ text: content }];
  }
  return content.map(p => {
    if (p.type === 'text') return { text: p.text || '' };
    if (p.type === 'image_url' && p.image_url?.url) {
      const url = p.image_url.url;
      const match = url.match(/^data:([^;]+);base64,(.+)$/);
      if (match) {
        return { inline_data: { mime_type: match[1], data: match[2] } };
      }
    }
    return { text: '' };
  }).filter(p => (p as { text?: string }).text !== '');
}

export default async function handler(req: Request) {
  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405 });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return new Response('GEMINI_API_KEY not configured', { status: 500 });
  }

  let body: { message: string; imageUrl?: string; history: Message[]; profileContext: string };
  try {
    body = await req.json();
  } catch {
    return new Response('Invalid JSON', { status: 400 });
  }

  const { message, imageUrl, history = [], profileContext = '' } = body;

  // Build user content (text + optional image)
  const userContent = imageUrl
    ? [
        { text: message || '(photo envoyée)' },
        {
          inline_data: {
            mime_type: imageUrl.match(/^data:([^;]+)/)?.[1] || 'image/jpeg',
            data: imageUrl.replace(/^data:[^;]+;base64,/, ''),
          },
        },
      ]
    : [{ text: message }];

  // Convert history to Gemini format
  const geminiHistory = history.slice(-8).map((m: Message) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: toGeminiParts(m.content),
  }));

  // System prompt with profile context
  const systemInstruction = SYSTEM_PROMPT + profileContext;

  const geminiPayload = {
    system_instruction: { parts: [{ text: systemInstruction }] },
    contents: [
      ...geminiHistory,
      { role: 'user', parts: userContent },
    ],
    generationConfig: {
      maxOutputTokens: MAX_TOKENS,
      temperature: 0.7,
      topP: 0.95,
    },
  };

  try {
    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:streamGenerateContent?key=${apiKey}&alt=sse`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(geminiPayload),
      }
    );

    if (!geminiRes.ok) {
      const err = await geminiRes.text();
      console.error('Gemini error:', err);
      return new Response(`Gemini error: ${geminiRes.status}`, { status: 502 });
    }

    // Stream the response back
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const reader = geminiRes.body!.getReader();
        const decoder = new TextDecoder();

        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) {
              controller.enqueue(encoder.encode('data: [DONE]\n\n'));
              controller.close();
              break;
            }

            const chunk = decoder.decode(value, { stream: true });
            for (const line of chunk.split('\n')) {
              if (line.startsWith('data: ')) {
                const data = line.slice(6).trim();
                if (!data || data === '[DONE]') continue;
                try {
                  const parsed = JSON.parse(data);
                  const text = parsed?.candidates?.[0]?.content?.parts?.[0]?.text;
                  if (text) {
                    controller.enqueue(
                      encoder.encode(`data: ${JSON.stringify({ text })}\n\n`)
                    );
                  }
                } catch { /* skip */ }
              }
            }
          }
        } catch (err) {
          controller.error(err);
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Access-Control-Allow-Origin': '*',
      },
    });

  } catch (err) {
    console.error('Fetch error:', err);
    return new Response('Erreur serveur', { status: 500 });
  }
}
