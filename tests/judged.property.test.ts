import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildJudgeRequest, MAX_CHARS, MAX_EXCHANGES, toJudgedRules } from '../src/core/judged';

describe('judged rules (Requirement 2.4)', () => {
  it('sends at most 40 exchanges, each trimmed to 600 characters', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ conversationId: fc.string(), context: fc.string({ maxLength: 900 }), reply: fc.string({ maxLength: 900 }) }), { maxLength: 60 }), (ex) => {
        const req = buildJudgeRequest('m', ex);
        expect(req.exchanges.length).toBe(Math.min(MAX_EXCHANGES, ex.length));
        for (const e of req.exchanges) expect(e.user.length <= MAX_CHARS && e.reply.length <= MAX_CHARS).toBe(true);
      }),
    );
  });

  it('turns any model answer into well-formed EARS rules marked judged, dropping junk', () => {
    fc.assert(
      fc.property(fc.anything(), (raw) => {
        for (const r of toJudgedRules(raw)) {
          expect(r.kind).toBe('judged');
          expect(r.ears).toMatch(/^WHEN .+, THE assistant SHALL .+\.$/);
        }
      }),
    );
    const rules = toJudgedRules({ rules: [{ when: 'when the user is upset.', shall: 'The assistant shall acknowledge the feeling first.' }, { when: '', shall: 'x' }] });
    expect(rules).toHaveLength(1);
    expect(rules[0].ears).toBe('WHEN the user is upset, THE assistant SHALL acknowledge the feeling first.');
  });
});
