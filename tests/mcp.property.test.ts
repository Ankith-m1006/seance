// Spec mcp-server, task 3.
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { handle, TOOLS } from '../src/mcp/server';
import { scrub } from '../src/core/scrub';

const call = (name: string, args: unknown, id = 1) => handle({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }) as any;

describe('MCP protocol (Requirement 1)', () => {
  it('initialize names the server and offers tools', () => {
    const r = handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }) as any;
    expect(r.result.serverInfo.name).toBe('seance');
    expect(r.result.capabilities.tools).toBeDefined();
  });
  it('tools/list lists all six tools with a schema', () => {
    const r = handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) as any;
    expect(r.result.tools.map((t: any) => t.name).sort()).toEqual(['check_reply', 'drift_check', 'extract_persona', 'find_deprecations', 'list_models', 'scrub_text']);
    for (const t of r.result.tools) expect(t.inputSchema.type).toBe('object');
  });
  it('notifications get no reply', () => {
    expect(handle({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull();
  });
  it('unknown methods get -32601', () => {
    expect((handle({ jsonrpc: '2.0', id: 3, method: 'nope' }) as any).error.code).toBe(-32601);
  });
});

describe('tools (Requirements 2 and 3)', () => {
  it('scrub_text through the server equals scrub() from the core, for any text', () => {
    fc.assert(
      fc.property(fc.string(), (t) => {
        const r = call('scrub_text', { text: t });
        expect(r.result.isError).toBe(false);
        expect(r.result.structuredContent.result).toEqual(scrub(t, []));
      }),
      { numRuns: 500 },
    );
  });
  it('bad arguments return isError and never throw', () => {
    fc.assert(
      fc.property(fc.constantFrom(...TOOLS.map((t) => t.name)), fc.anything(), (name, args) => {
        const r = call(name, args);
        expect(r.result).toBeDefined();
        expect(typeof r.result.isError).toBe('boolean');
      }),
      { numRuns: 300 },
    );
  });
  it('find_deprecations does not flag the longer model name', () => {
    const r = call('find_deprecations', { text: 'We will deprecate gpt-4o-mini on 2027-01-01.', models: ['gpt-4o'] });
    expect(r.result.structuredContent.result).toEqual([]);
  });
  it('extract_persona returns rules, a system prompt and a steering file', () => {
    const replies = Array.from({ length: 10 }, (_, i) => `Short answer number ${i}. Want more?`);
    const r = call('extract_persona', { model: 'gpt-4o', replies });
    const out = r.result.structuredContent.result;
    expect(out.rules.length).toBeGreaterThan(0);
    expect(out.systemPrompt.length).toBeGreaterThan(0);
    expect(out.steering).toContain('inclusion');
  });
});
