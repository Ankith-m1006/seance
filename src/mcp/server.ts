// Spec mcp-server: Séance's offline core as a Model Context Protocol server.
// `handle` is pure: one JSON-RPC message in, one reply out (or null for notifications).
import { scrub } from '../core/scrub';
import { parseFile } from '../core/parse';
import { listModels } from '../core/select';
import { extractPersona, toSteering, toSystemPrompt, checkReply, type Rule } from '../core/persona';
import { findDeprecations, driftReport, type Mask } from '../core/mask';

export const SERVER_INFO = { name: 'seance', version: '0.1.0' };
export const PROTOCOL_VERSION = '2025-06-18';

type Json = Record<string, unknown>;
interface Tool { name: string; description: string; inputSchema: Json; run: (args: Json) => unknown }

const str = (a: Json, k: string): string => {
  if (typeof a[k] !== 'string') throw new ArgError(`"${k}" must be a string`);
  return a[k] as string;
};
const strList = (a: Json, k: string): string[] => {
  const v = a[k];
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) throw new ArgError(`"${k}" must be a list of strings`);
  return v as string[];
};
const optStrList = (a: Json, k: string): string[] => (a[k] === undefined ? [] : strList(a, k));
class ArgError extends Error {}

const S = (props: Json, required: string[]) => ({ type: 'object', properties: props, required });
const text = { type: 'string' };
const list = { type: 'array', items: { type: 'string' } };

export const TOOLS: Tool[] = [
  {
    name: 'scrub_text',
    description: 'Remove emails, phone numbers, card numbers, IP addresses, links and the given names from text, on this machine. Returns the cleaned text and how many of each were removed.',
    inputSchema: S({ text, names: list }, ['text']),
    run: (a) => scrub(str(a, 'text'), optStrList(a, 'names')),
  },
  {
    name: 'list_models',
    description: 'List the AI models that answered in a chat export (ChatGPT export JSON, a JSON array of messages, or CSV), with how many replies each gave.',
    inputSchema: S({ text, file_name: text }, ['text']),
    run: (a) => {
      const { format, conversations } = parseFile(str(a, 'text'), typeof a.file_name === 'string' ? a.file_name : '');
      return { format, conversations: conversations.length, models: listModels(conversations) };
    },
  },
  {
    name: 'extract_persona',
    description: "Measure a model's voice from its replies: rules in EARS form with the share of replies that pass each, a system prompt that recreates the voice, and a Kiro steering file.",
    inputSchema: S({ model: text, replies: list }, ['model', 'replies']),
    run: (a) => {
      const p = extractPersona(str(a, 'model'), strList(a, 'replies'));
      return { model: p.model, rules: p.rules, systemPrompt: toSystemPrompt(p), steering: toSteering(p) };
    },
  },
  {
    name: 'check_reply',
    description: 'Check one reply against measured persona rules (as returned by extract_persona). Returns pass or fail per rule.',
    inputSchema: S({ rules: { type: 'array', items: { type: 'object' } }, reply: text }, ['rules', 'reply']),
    run: (a) => {
      if (!Array.isArray(a.rules)) throw new ArgError('"rules" must be a list of rule objects');
      return checkReply(a.rules as Rule[], str(a, 'reply'));
    },
  },
  {
    name: 'find_deprecations',
    description: 'Find lines in a provider notice or changelog that announce the retirement of any of the watched models (never matches a longer model name, e.g. gpt-4o inside gpt-4o-mini).',
    inputSchema: S({ text, models: list }, ['text', 'models']),
    run: (a) => findDeprecations(str(a, 'text'), strList(a, 'models')),
  },
  {
    name: 'drift_check',
    description: "Compare new replies to a saved death mask's probes and say whether the model still behaves the same: stable, watch, drifted or unchecked.",
    inputSchema: S({ mask: { type: 'object' }, replies: { type: 'array', items: { type: ['string', 'null'] } } }, ['mask', 'replies']),
    run: (a) => {
      const m = a.mask as Mask | undefined;
      if (!m || typeof m !== 'object' || !Array.isArray(m.probes) || !Array.isArray(m.replies)) throw new ArgError('"mask" must be a death mask object (from the app or `npm run watch -- mask`)');
      if (!Array.isArray(a.replies)) throw new ArgError('"replies" must be a list (null where a probe got no reply)');
      return driftReport(m, a.replies as (string | null)[]);
    },
  },
];

const ok = (id: unknown, result: unknown) => ({ jsonrpc: '2.0', id, result });
const err = (id: unknown, code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });

export function handle(msg: unknown): Json | null {
  if (!msg || typeof msg !== 'object' || (msg as Json).jsonrpc !== '2.0' || typeof (msg as Json).method !== 'string') {
    return err((msg as Json | null)?.id ?? null, -32600, 'Invalid request');
  }
  const { id, method, params } = msg as { id?: unknown; method: string; params?: Json };
  if (id === undefined) return null; // notification: never reply (Requirement 1.3)
  switch (method) {
    case 'initialize':
      return ok(id, { protocolVersion: PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: SERVER_INFO });
    case 'ping':
      return ok(id, {});
    case 'tools/list':
      return ok(id, { tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params?.name);
      if (!tool) return ok(id, { content: [{ type: 'text', text: `Unknown tool: ${String(params?.name)}` }], isError: true });
      try {
        const out = tool.run((params?.arguments as Json) ?? {});
        return ok(id, { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: { result: out }, isError: false });
      } catch (e) {
        const message = e instanceof ArgError ? e.message : `Tool failed: ${(e as Error).message}`;
        return ok(id, { content: [{ type: 'text', text: message }], isError: true });
      }
    }
    default:
      return err(id, -32601, `Method not found: ${method}`);
  }
}
