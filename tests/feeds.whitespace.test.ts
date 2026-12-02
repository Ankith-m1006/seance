// Spec notice-feeds, task 7.3. Property 3: source whitespace does not change htmlToLines output.
import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { htmlToLines } from '../src/core/feeds';

const word = fc.stringMatching(/^[a-z]{1,8}$/);
const cell = fc.array(word, { minLength: 1, maxLength: 4 });
const table = fc.array(fc.array(cell, { minLength: 1, maxLength: 4 }), { minLength: 1, maxLength: 5 });
const wsChunk = fc.stringMatching(/^[ \t\r\n]{1,4}$/);
// Per-slot extra whitespace: empty or a mix of spaces, tabs, CRLF and newlines.
const extras = fc.array(fc.oneof(fc.constant(''), wsChunk), { minLength: 1, maxLength: 40 });

type Table = string[][][];

/** Render a table; `pad(required)` supplies whitespace at each slot. Required slots must be non-empty. */
function render(t: Table, pad: (required: boolean) => string): string {
  const tag = (name: string, attr: string) => `<${name}${attr ? `${pad(true)}${attr}` : ''}${pad(false)}>`;
  const close = (name: string) => `</${name}${pad(false)}>`;
  const rows = t.map(
    (row) =>
      pad(false) + tag('tr', '') + pad(false) +
      row.map((c) => tag('td', 'class="c"') + pad(false) + c.join(pad(true)) + pad(false) + close('td') + pad(false)).join('') +
      close('tr') + pad(false),
  );
  return pad(false) + tag('table', 'id="t"') + rows.join('') + close('table') + pad(false);
}

describe('notice-feeds Property 3: whitespace invariance', () => {
  it('extra whitespace between and inside tags and around text leaves htmlToLines unchanged', () => {
    fc.assert(
      fc.property(table, extras, (t, ex) => {
        const base = render(t, (required) => (required ? ' ' : ''));
        let i = 0;
        const noisy = render(t, (required) => {
          const e = ex[i++ % ex.length];
          return required ? ' ' + e : e;
        });
        expect(htmlToLines(noisy)).toEqual(htmlToLines(base));
      }),
      { numRuns: 200 },
    );
  });

  it('each row is one line with its cells joined by spaces', () => {
    const html = '<table>\r\n<tr>\r\n<td>gpt-4o</td>\r\n\t<td>Deprecated</td>\n</tr>\n</table>';
    expect(htmlToLines(html)).toEqual(['gpt-4o Deprecated']);
  });
});
