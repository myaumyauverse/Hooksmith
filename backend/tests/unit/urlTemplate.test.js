import { isFixedHostUrlTemplate } from '../../src/lib/urlTemplate.js';

describe('isFixedHostUrlTemplate', () => {
  it('accepts literal http(s) URLs and fixed-host URL templates', () => {
    expect(isFixedHostUrlTemplate('https://api.x.com/v1')).toBe(true);
    expect(isFixedHostUrlTemplate('http://localhost:3000/hooks/{{request.body.id}}')).toBe(true);
    expect(isFixedHostUrlTemplate('https://api.x.com?id={{request.query.id}}')).toBe(true);
    expect(isFixedHostUrlTemplate('https://api.x.com#{{request.body.tag}}')).toBe(true);
    expect(isFixedHostUrlTemplate('{{vars.discord_webhook}}')).toBe(true);
    expect(isFixedHostUrlTemplate('{{vars.base}}/v1?q={{request.query.p}}')).toBe(true);
    expect(isFixedHostUrlTemplate('{{vars.base}}?q={{request.query.p}}')).toBe(true);
    expect(isFixedHostUrlTemplate('{{vars.base}}#frag')).toBe(true);
  });

  it('rejects templates that let request data alter the authority or host', () => {
    expect(isFixedHostUrlTemplate('https://api.x.com{{request.query.p}}')).toBe(false);
    expect(isFixedHostUrlTemplate('https://{{request.body.host}}/hook')).toBe(false);
    expect(isFixedHostUrlTemplate('https://{{vars.host}}/hook')).toBe(false);
    expect(isFixedHostUrlTemplate('https://user:{{request.body.pass}}@api.x.com/hook')).toBe(false);
    expect(isFixedHostUrlTemplate('{{vars.base}}{{request.query.p}}')).toBe(false);
    expect(isFixedHostUrlTemplate('{{vars.base}}.evil.com/hook')).toBe(false);
    expect(isFixedHostUrlTemplate('{{request.body.url}}/x')).toBe(false);
  });

  it('rejects empty, non-http, whitespace, and empty-authority inputs', () => {
    expect(isFixedHostUrlTemplate('')).toBe(false);
    expect(isFixedHostUrlTemplate(null)).toBe(false);
    expect(isFixedHostUrlTemplate('https:///path')).toBe(false);
    expect(isFixedHostUrlTemplate('javascript:alert(1)')).toBe(false);
    expect(isFixedHostUrlTemplate('https://api.x.com/a b')).toBe(false);
    expect(isFixedHostUrlTemplate('https://api.x.com/\n')).toBe(false);
  });
});
