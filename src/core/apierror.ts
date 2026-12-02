// Spec notice-feeds, task 10.2. Pure: turns a failed API call into one safe line. Reads only status, error.code and
// error.type from the body, never error.message. Redacts sk- tokens and the key itself.

export interface ApiFailure {
  status?: number;
  body?: string;
  reason?: string;
}

const clean = (s: string): string => s.replace(/\s+/g, ' ').trim().slice(0, 120);

function field(v: unknown): string {
  return typeof v === 'string' ? clean(v) : '';
}

function redact(text: string, key?: string): string {
  let out = key ? text.split(key).join('[redacted]') : text;
  out = out.replace(/sk-[\w-]*/gi, '[redacted]');
  return out;
}

export function describeApiError(input: ApiFailure, key?: string): string {
  let out: string;
  if (input.status !== undefined) {
    let code = '';
    let type = '';
    if (input.body) {
      try {
        const parsed: unknown = JSON.parse(input.body);
        const err = parsed && typeof parsed === 'object' ? (parsed as { error?: unknown }).error : undefined;
        if (err && typeof err === 'object') {
          code = field((err as { code?: unknown }).code);
          type = field((err as { type?: unknown }).type);
        }
      } catch {
        // non-JSON body: status only
      }
    }
    out = `HTTP ${input.status}`;
    if (code) out += ` ${code}${type && type !== code ? ` (${type})` : ''}`;
    else if (type) out += ` ${type}`;
  } else {
    out = clean(input.reason ?? '') || 'unknown error';
  }
  return redact(out, key);
}

export function tallyFailures(descriptions: string[]): string[] {
  const counts = new Map<string, number>();
  for (const d of descriptions) counts.set(d, (counts.get(d) ?? 0) + 1);
  return [...counts].map(([d, n]) => `${n}x ${d}`);
}
