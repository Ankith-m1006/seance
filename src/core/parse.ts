import { ImportError, type Conversation, type Format, type Message, type Role } from './types';

const ROLES: Role[] = ['user', 'assistant', 'system', 'tool'];
const asRole = (r: unknown): Role | null => (typeof r === 'string' && (ROLES as string[]).includes(r) ? (r as Role) : null);

/** Requirement 1.1-1.4: decide which parser a file needs, from its content first and its name second. */
export function detectFormat(text: string, fileName = ''): Format {
  const t = text.trimStart();
  if (t.startsWith('[') || t.startsWith('{')) {
    try {
      const json = JSON.parse(t);
      const arr = Array.isArray(json) ? json : null;
      if (arr && arr.length && arr.every((c) => c && typeof c === 'object' && 'mapping' in c)) return 'chatgpt';
      if (arr && arr.every((c) => c && typeof c === 'object' && Array.isArray((c as { messages?: unknown }).messages))) return 'json-array';
      return 'unknown';
    } catch {
      return 'unknown';
    }
  }
  const header = t.split(/\r?\n/, 1)[0]?.toLowerCase() ?? '';
  if (/conversation_id/.test(header) && /role/.test(header) && /content/.test(header)) return 'csv';
  if (fileName.toLowerCase().endsWith('.csv')) return 'csv';
  return 'unknown';
}

interface ChatGPTNode {
  id?: string;
  message?: {
    author?: { role?: string };
    content?: { parts?: unknown[] };
    metadata?: { model_slug?: string };
  } | null;
  parent?: string | null;
  children?: string[];
}

/** Requirement 1.1, 1.6: walk each conversation's mapping tree from the root along the first child, in order. */
export function parseChatGPT(json: unknown): Conversation[] {
  if (!Array.isArray(json)) throw new ImportError('A ChatGPT export is a JSON array of conversations.');
  const out: Conversation[] = [];
  json.forEach((conv, i) => {
    const c = conv as { id?: string; conversation_id?: string; title?: string; mapping?: Record<string, ChatGPTNode>; current_node?: string };
    if (!c || typeof c !== 'object' || !c.mapping) return;
    const mapping = c.mapping;
    // Follow the branch the user actually ended on (current_node) back to the root, then reverse.
    const path: ChatGPTNode[] = [];
    let id = c.current_node && mapping[c.current_node] ? c.current_node : undefined;
    if (!id) {
      // No current_node: start at the root and follow the first child each time.
      let root = Object.values(mapping).find((n) => !n.parent);
      while (root) {
        path.push(root);
        const next = root.children?.[0];
        root = next ? mapping[next] : undefined;
      }
    } else {
      const seen = new Set<string>();
      while (id && mapping[id] && !seen.has(id)) {
        seen.add(id);
        path.push(mapping[id]);
        id = mapping[id].parent ?? undefined;
      }
      path.reverse();
    }
    const messages: Message[] = [];
    for (const node of path) {
      const m = node.message;
      const role = asRole(m?.author?.role);
      if (!m || !role) continue;
      const content = (m.content?.parts ?? []).filter((p): p is string => typeof p === 'string').join('\n').trim();
      if (!content) continue;
      messages.push({ role, content, ...(m.metadata?.model_slug ? { model: m.metadata.model_slug } : {}) });
    }
    out.push({ id: c.id ?? c.conversation_id ?? `conversation-${i + 1}`, ...(c.title ? { title: c.title } : {}), messages });
  });
  return out;
}

/** Requirement 1.2: [{ id?, title?, messages: [{ role, content, model? }] }] */
export function parseJsonArray(json: unknown): Conversation[] {
  if (!Array.isArray(json)) throw new ImportError('Expected a JSON array of conversations.');
  return json
    .map((c, i) => {
      const conv = c as { id?: string; title?: string; messages?: unknown[] };
      const messages: Message[] = (conv?.messages ?? [])
        .map((m) => {
          const mm = m as { role?: unknown; content?: unknown; model?: unknown };
          const role = asRole(mm?.role);
          if (!role || typeof mm.content !== 'string') return null;
          return { role, content: mm.content, ...(typeof mm.model === 'string' && mm.model ? { model: mm.model } : {}) } as Message;
        })
        .filter((m): m is Message => m !== null);
      return { id: conv?.id ?? `conversation-${i + 1}`, ...(conv?.title ? { title: conv.title } : {}), messages };
    })
    .filter((c) => c.messages.length > 0);
}

/** RFC 4180-style CSV rows: quoted fields may contain commas, quotes ("") and newlines. */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f !== ''));
}

/** Requirement 1.3: conversation_id, role, content and optional model columns, rows in conversation order. */
export function parseCsv(text: string): Conversation[] {
  const rows = csvRows(text);
  if (!rows.length) throw new ImportError('The CSV file is empty.');
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (n: string) => head.indexOf(n);
  const [ci, ri, ti, mi] = [col('conversation_id'), col('role'), col('content'), col('model')];
  if (ci < 0 || ri < 0 || ti < 0) throw new ImportError('The CSV needs conversation_id, role and content columns.');
  const byId = new Map<string, Conversation>();
  for (const r of rows.slice(1)) {
    const role = asRole(r[ri]?.trim());
    if (!role || r[ti] === undefined) continue;
    const id = r[ci] ?? '';
    if (!byId.has(id)) byId.set(id, { id, messages: [] });
    const model = mi >= 0 ? r[mi]?.trim() : '';
    byId.get(id)!.messages.push({ role, content: r[ti], ...(model ? { model } : {}) });
  }
  return [...byId.values()];
}

export function parseFile(text: string, fileName = ''): { format: Format; conversations: Conversation[] } {
  const format = detectFormat(text, fileName);
  if (format === 'chatgpt') return { format, conversations: parseChatGPT(JSON.parse(text)) };
  if (format === 'json-array') return { format, conversations: parseJsonArray(JSON.parse(text)) };
  if (format === 'csv') return { format, conversations: parseCsv(text) };
  throw new ImportError('This file is not a format Séance can read.');
}
