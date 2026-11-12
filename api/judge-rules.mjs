// Vercel function: POST {model, exchanges:[{user, reply}]} -> {rules:[{when, shall}]} (situational behaviour rules).
// The browser sends scrubbed text only; this function never stores it.
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['rules'],
  properties: {
    rules: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['when', 'shall'],
        properties: { when: { type: 'string' }, shall: { type: 'string' } },
      },
    },
  },
};

const SYSTEM = `You study how one AI model behaved in real conversations and write its SITUATIONAL habits as EARS rules.
Each rule: "when" = a situation in the user's message (e.g. "the user is upset", "the user asks for code"), "shall" = what the model consistently did in that situation (e.g. "acknowledge the feeling before giving advice").
Only write rules you can see in at least 3 of the given exchanges. 3 to 8 rules. Plain, specific, testable. Never invent facts about the user.`;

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
  const ex = Array.isArray(body.exchanges) ? body.exchanges.slice(0, 40) : [];
  if (ex.length < 3) return res.status(400).json({ error: 'need at least 3 exchanges' });
  const text = ex.map((e, i) => `#${i + 1}\nUSER: ${String(e.user ?? '').slice(0, 600)}\nMODEL: ${String(e.reply ?? '').slice(0, 600)}`).join('\n\n');
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'gpt-4.1-mini',
      temperature: 0.2,
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: `Model: ${String(body.model ?? 'unknown').slice(0, 60)}\n\n${text}` },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'rules', strict: true, schema: SCHEMA } },
    }),
  });
  if (!r.ok) return res.status(502).json({ error: 'model busy' });
  const j = await r.json();
  try {
    return res.status(200).json(JSON.parse(j.choices[0].message.content));
  } catch {
    return res.status(502).json({ error: 'bad model output' });
  }
}
