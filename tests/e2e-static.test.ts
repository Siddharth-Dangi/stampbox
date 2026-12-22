import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { startStampBoxServer } from '../src/server/index.js';

describe('E2E static asset serving & path-traversal protection', () => {
  it('serves built dist/web/index.html, JS/CSS assets, and rejects traversal attempts', async () => {
    const server = await startStampBoxServer({ host: '127.0.0.1', port: 0 });
    try {
      // GET / serves index.html with security headers
      const indexRes = await fetch(`${server.url}/`);
      expect(indexRes.status).toBe(200);
      expect(indexRes.headers.get('Content-Type')).toContain('text/html');
      expect(indexRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
      expect(indexRes.headers.get('X-Frame-Options')).toBe('DENY');
      const html = await indexRes.text();
      expect(html).toContain('StampBox');
      expect(html).toContain('/assets/');

      // Built static JS/CSS bundle files load cleanly
      const assetsDir = join(process.cwd(), 'dist', 'web', 'assets');
      const assetFiles = readdirSync(assetsDir);
      const jsFile = assetFiles.find((f) => f.endsWith('.js'));
      const cssFile = assetFiles.find((f) => f.endsWith('.css'));
      expect(jsFile).toBeDefined();
      expect(cssFile).toBeDefined();

      const jsRes = await fetch(`${server.url}/assets/${jsFile}`);
      expect(jsRes.status).toBe(200);
      expect(jsRes.headers.get('Content-Type')).toContain('javascript');

      const cssRes = await fetch(`${server.url}/assets/${cssFile}`);
      expect(cssRes.status).toBe(200);
      expect(cssRes.headers.get('Content-Type')).toContain('text/css');

      // Path traversal attempts MUST be rejected or never leak package.json
      for (const badPath of [
        '/../package.json',
        '/%2e%2e/package.json',
        '/../../package.json',
        '/%2e%2e/%2e%2e/package.json',
        '/assets/../../package.json',
      ]) {
        const res = await fetch(`${server.url}${badPath}`);
        const body = await res.text();
        expect(body).not.toContain('"stampbox"');
        expect(body).not.toContain('devDependencies');
        // Either 403/400/404 or SPA fallback index.html — never file contents
        if (res.status === 200) {
          expect(res.headers.get('Content-Type')).toContain('text/html');
        } else {
          expect([400, 403, 404]).toContain(res.status);
        }
      }

      // Unknown /api/* routes return JSON 404 (never SPA index.html)
      const apiMissing = await fetch(`${server.url}/api/v1/does-not-exist`);
      expect(apiMissing.status).toBe(404);
      expect(apiMissing.headers.get('Content-Type')).toContain('application/json');
    } finally {
      server.close();
    }
  });
});
