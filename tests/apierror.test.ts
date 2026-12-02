// Spec notice-feeds, task 10.1: written against the planned src/core/apierror.ts API.
// On unfixed code these tests FAIL (module missing). Synthetic fake keys only; no network.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { describeApiError, tallyFailures } from '../src/core/apierror';

const KEY = 'sk-test-0123456789abcdef';

describe('describeApiError', () => {
  it('429 insufficient_quota', () => {
    const body = '{"error":{"code":"insufficient_quota","type":"insufficient_quota"}}';
    const out = describeApiError({ status: 429, body });
    expect(out.startsWith('HTTP 429 insufficient_quota')).toBe(true);
    expect(out).toContain('HTTP 429 insufficient_quota');
  });

  it('401 invalid_api_key', () => {
    const body = '{"error":{"code":"invalid_api_key","type":"invalid_request_error"}}';
    expect(describeApiError({ status: 401, body })).toContain('HTTP 401 invalid_api_key');
  });

  it('includes the type when there is no code', () => {
    const body = '{"error":{"type":"server_error"}}';
    const out = describeApiError({ status: 500, body });
    expect(out).toContain('HTTP 500');
    expect(out).toContain('server_error');
  });

  it('non-JSON body gives only the status', () => {
    expect(describeApiError({ status: 502, body: '<html><body>Bad Gateway</body></html>' })).toBe('HTTP 502');
  });

  it('empty or missing body gives only the status', () => {
    expect(describeApiError({ status: 503, body: '' })).toBe('HTTP 503');
    expect(describeApiError({ status: 500 })).toBe('HTTP 500');
  });

  it('no status: timeout and network reasons pass through', () => {
    expect(describeApiError({ reason: 'timeout after 25s' })).toBe('timeout after 25s');
    const out = describeApiError({ reason: 'fetch failed: ECONNRESET' });
    expect(out).toContain('fetch failed: ECONNRESET');
    expect(out).not.toContain('HTTP');
  });

  it('does not copy the free-text message and redacts the key', () => {
    const body = JSON.stringify({ error: { code: 'invalid_api_key', message: `Incorrect API key provided: ${KEY}` } });
    const out = describeApiError({ status: 401, body }, KEY);
    expect(out).not.toContain(KEY);
    expect(out.toLowerCase()).not.toContain('sk-');
  });
});

describe('tallyFailures', () => {
  it('counts distinct failures, one line each', () => {
    const lines = tallyFailures(['HTTP 429 insufficient_quota', 'HTTP 429 insufficient_quota', 'HTTP 429 insufficient_quota', 'timeout after 25s']);
    expect(lines).toHaveLength(2);
    expect(lines.some((l) => l.startsWith('3x ') && l.includes('HTTP 429 insufficient_quota'))).toBe(true);
    expect(lines.some((l) => l.startsWith('1x ') && l.includes('timeout after 25s'))).toBe(true);
  });

  it('empty input gives no lines', () => {
    expect(tallyFailures([])).toEqual([]);
  });
});

describe('Property 9: Redaction', () => {
  // **Validates: Requirements 2.13**
  const token = fc.stringMatching(/^sk-[A-Za-z0-9_-]{0,30}$/);
  const fragment = fc.oneof(fc.string(), token, fc.constant(KEY), fc.constant('SK-UPPER-abc'));
  const text = fc.array(fragment, { maxLength: 6 }).map((a) => a.join(' '));
  const jsonBody = fc
    .record({ code: text, type: text, message: text })
    .map((e) => JSON.stringify({ error: e }));
  const body = fc.oneof(text, jsonBody);

  it('output never contains the key or sk- (case-insensitive)', () => {
    fc.assert(
      fc.property(fc.option(fc.integer({ min: 100, max: 599 }), { nil: undefined }), fc.option(body, { nil: undefined }), fc.option(text, { nil: undefined }), (status, b, reason) => {
        const out = describeApiError({ status, body: b, reason }, KEY);
        expect(out).not.toContain(KEY);
        expect(out.toLowerCase()).not.toContain('sk-');
      }),
      { numRuns: 200 },
    );
  });
});
