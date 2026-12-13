import { describe, expect, it } from 'vitest';
import { methodColor } from './methodColors.js';

describe('methodColor', () => {
  it('assigns fixed semantic colours per verb with zero violet/slate/indigo', () => {
    expect(methodColor('GET')).toContain('text-ok');
    expect(methodColor('post')).toContain('text-warn');
    expect(methodColor('PUT')).toContain('text-info');
    expect(methodColor('PATCH')).toContain('text-teal');
    expect(methodColor('DELETE')).toContain('text-err');
    expect(methodColor('OPTIONS')).toContain('text-muted');
    expect(methodColor('HEAD')).toContain('text-muted');
    expect(methodColor('CUSTOM')).toContain('text-muted');

    for (const verb of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']) {
      expect(methodColor(verb)).not.toMatch(/violet|purple|indigo|slate/);
    }
  });
});
