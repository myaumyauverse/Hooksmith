// Why: verifies OpenAPI spec serving, Swagger UI rendering, and rate-limiter exclusion on /api/docs.
import request from 'supertest';
import { createApp } from '../../src/app.js';

describe('/api/docs Swagger UI', () => {
  const app = createApp({ limits: { apiPerMin: 2 } });

  it('returns 200 HTML for /api/docs and /api/docs/', async () => {
    const res = await request(app).get('/api/docs');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('swagger-ui');
    expect(res.text).toContain('Hooksmith API Docs');

    const slashRes = await request(app).get('/api/docs/');
    expect(slashRes.status).toBe(200);
    expect(slashRes.text).toContain('swagger-ui');
    expect(res.text).toContain('/api/docs/swagger-ui.css');
    expect(res.text).toContain('/api/docs/swagger-ui-bundle.js');
    expect(res.text).toContain('/api/docs/swagger-ui-init.js');
    expect(res.text).not.toContain('href="./');
    expect(res.text).not.toContain('src="./');
  });

  it('serves OpenAPI 3 YAML spec and swagger init config pointing to it', async () => {
    const yamlRes = await request(app).get('/api/docs/openapi.yaml');
    expect(yamlRes.status).toBe(200);
    expect(yamlRes.text).toContain('openapi: 3.0.3');
    expect(yamlRes.text).toContain('/api/bins/{slug}/rules:');
    expect(yamlRes.text).toContain('/hook/{slug}:');

    const initRes = await request(app).get('/api/docs/swagger-ui-init.js');
    expect(initRes.status).toBe(200);
    expect(initRes.text).toContain('/api/docs/openapi.yaml');
  });

  it('excludes /api/docs routes from API rate metering', async () => {
    for (let i = 0; i < 6; i += 1) {
      const res = await request(app).get('/api/docs');
      expect(res.status).toBe(200);
    }
    const yamlRes = await request(app).get('/api/docs/openapi.yaml');
    expect(yamlRes.status).toBe(200);
  });
});
