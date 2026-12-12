import { describe, expect, it } from 'vitest';
import { buildShareLinks, hasManageFragment, parseManageFragment } from './shareLink.js';

const TOKEN = 'a1'.repeat(32);

describe('parseManageFragment', () => {
  it('reads a 64-hex token', () => {
    expect(parseManageFragment(`#manage=${TOKEN}`)).toBe(TOKEN);
    expect(parseManageFragment(`manage=${TOKEN}`)).toBe(TOKEN);
  });

  it.each([
    ['', 'empty'],
    ['#other=1', 'another key'],
    ['#manage=', 'no value'],
    ['#manage=xyz', 'too short'],
    [`#manage=${TOKEN.toUpperCase()}`, 'uppercase'],
    [`#manage=${TOKEN}0`, 'too long'],
    [`#manage=${TOKEN}&x=1`, 'extra key'],
    [`#manage=${TOKEN}&manage=${TOKEN}`, 'repeated key'],
    ['#manage=<script>alert(1)</script>', 'markup'],
  ])('returns null for %j (%s)', (hash) => {
    expect(parseManageFragment(hash)).toBeNull();
  });

  it('flags any #manage= fragment so malformed ones are stripped too', () => {
    expect(hasManageFragment('#manage=bad')).toBe(true);
    expect(hasManageFragment('#section')).toBe(false);
    expect(hasManageFragment(undefined)).toBe(false);
  });
});

describe('buildShareLinks', () => {
  it('builds view and edit links on the UI origin', () => {
    expect(buildShareLinks('https://ui.example', 'my-bin', TOKEN)).toEqual({
      view: 'https://ui.example/b/my-bin',
      edit: `https://ui.example/b/my-bin#manage=${TOKEN}`,
    });
  });

  it('has no edit link without a token', () => {
    expect(buildShareLinks('https://ui.example', 'my-bin').edit).toBeNull();
  });
});
