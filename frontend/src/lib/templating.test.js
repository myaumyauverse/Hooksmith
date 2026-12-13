import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildContext, render } from './templating.js';

describe('frontend templating copy', () => {
  it('stays in sync with backend/src/lib/templating.js', () => {
    const fe = readFileSync(resolve(process.cwd(), 'src/lib/templating.js'), 'utf8');
    const be = readFileSync(resolve(process.cwd(), '../backend/src/lib/templating.js'), 'utf8');
    expect(fe).toBe(be);
  });

  it('renders request fields safely for live response preview', () => {
    const ctx = buildContext({ method: 'POST', seq: 7, parsedBody: { id: 'evt_1' } });
    expect(render('id={{request.body.id}} hit={{hit}}', ctx)).toBe('id=evt_1 hit=7');
    expect(render('{{request.body.__proto__}}', ctx)).toBe('');
  });
});
