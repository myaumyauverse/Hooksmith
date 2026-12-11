import { describe, it, expect } from '@jest/globals';
import { aliasProblem, RESERVED_ALIASES } from '../../src/lib/alias.js';

describe('aliasProblem', () => {
  it.each(['abc', 'my-stripe-test', 'a1b2c3', 'x'.repeat(32), '123'])('accepts %p', (alias) => {
    expect(aliasProblem(alias)).toBeNull();
  });

  it.each([
    ['ab', 'too short'],
    ['x'.repeat(33), 'too long'],
    ['My-Bin', 'uppercase'],
    ['my_bin', 'underscore'],
    ['my bin', 'space'],
    ['../etc', 'path characters'],
    ['bin.json', 'dot'],
    ['', 'empty'],
  ])('rejects %p (%s)', (alias) => {
    expect(aliasProblem(alias)).toMatch(/3-32 characters/);
  });

  it('rejects leading or trailing hyphens', () => {
    expect(aliasProblem('-abc')).toMatch(/hyphen/);
    expect(aliasProblem('abc-')).toMatch(/hyphen/);
  });

  it('rejects every reserved word', () => {
    for (const word of RESERVED_ALIASES) expect(aliasProblem(word)).toMatch(/reserved/);
  });

  it('rejects non-strings without throwing', () => {
    expect(aliasProblem(undefined)).not.toBeNull();
    expect(aliasProblem(42)).not.toBeNull();
  });
});
