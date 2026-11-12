// Vercel function: POST {system, messages: string[], host} -> {replies: (string|null)[]}
// Replays the original (scrubbed) user messages on a living model with the persona as instructions.
const HOSTS = { 'gpt-4.1-mini': 'gpt-4.1-mini', 'gpt-4o-mini': 'gpt-4o-mini', 'gpt-4.1': 'gpt-4.1' };

async function one(key, model, system, message) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 25000);
  try {
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: ac.signal,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, temperature: 0.7, max_tokens: 400, messages: [{ role: 'system', content: system }, { role: 'user', content: message }] }),
    });
    if (!r.ok) return null;
    return (await r.json()).choices?.[0]?.message?.content ?? null;
  } catch {
    return null; // Requirement 1.3: one failed message never stops the rest
  } finally {
    clearTimeout(t);
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const key = process.env.OPENAI_API_KEY;
  if (!key) return res.status(500).json({ error: 'not configured' });
  const chunks = [];
  for await (const c of req) chunks.push(typeof c === 'string' ? Buffer.from(c) : c);
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
  } catch {
    return res.status(400).json({ error: 'bad json' });
  }
  const model = HOSTS[body.host] ?? HOSTS['gpt-4.1-mini'];
  const system = String(body.system ?? '').slice(0, 8000);
  const messages = (Array.isArray(body.messages) ? body.messages : []).slice(0, 20).map((m) => String(m ?? '').slice(0, 1200));
  if (!system || !messages.length) return res.status(400).json({ error: 'need system and messages' });
  const replies = new Array(messages.length).fill(null);
  let next = 0;
  await Promise.all(
    Array.from({ length: 5 }, async () => {
      while (next < messages.length) {
        const i = next++;
        replies[i] = await one(key, model, system, messages[i]);
      }
    }),
  );
  return res.status(200).json({ model, replies });
}
