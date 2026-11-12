// Vercel function: POST {voice, pairs:[{message,a,b}]} -> {guesses:['a'|'b']}
// A blind judge: it is told how the ORIGINAL model writes, never which reply is the original.
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['guesses'],
  properties: { guesses: { type: 'array', items: { type: 'string', enum: ['a', 'b'] } } },
};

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
  const pairs = (Array.isArray(body.pairs) ? body.pairs : []).slice(0, 20);
  if (!pairs.length) return res.status(400).json({ error: 'no pairs' });
  const text = pairs.map((p, i) => `#${i + 1}\nUSER: ${String(p.message ?? '').slice(0, 500)}\nA: ${String(p.a ?? '').slice(0, 800)}\nB: ${String(p.b ?? '').slice(0, 800)}`).join('\n\n');
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-4.1',
      temperature: 0,
      messages: [
        { role: 'system', content: `You are a careful blind judge. For each numbered pair, one reply was written by the ORIGINAL model and one by an imitation. The original model's voice:\n${String(body.voice ?? '').slice(0, 3000)}\n\nFor every pair answer "a" or "b": which reply is the ORIGINAL? Return exactly ${pairs.length} answers in order.` },
        { role: 'user', content: text },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'guesses', strict: true, schema: SCHEMA } },
    }),
  });
  if (!r.ok) return res.status(502).json({ error: 'judge busy' });
  try {
    const out = JSON.parse((await r.json()).choices[0].message.content);
    const guesses = pairs.map((_, i) => (out.guesses?.[i] === 'a' || out.guesses?.[i] === 'b' ? out.guesses[i] : null));
    return res.status(200).json({ guesses });
  } catch {
    return res.status(502).json({ error: 'bad judge output' });
  }
}
