import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import worker from '../worker/index.js';

const origin = 'https://library.example.test';
const path = '/api/admin/delete-account';
const post = (headers = {}, body = { uid: 'student' }) => new Request(origin + path, {
  method: 'POST',
  headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
  body: JSON.stringify(body),
});
const noAssets = { ASSETS: { fetch() { assert.fail('API must never fall through to SPA assets'); } } };

test('Workers routes API requests before assets without overwriting dashboard bindings or domains', async () => {
  const config = JSON.parse(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
  assert.equal(config.main, './worker/index.js');
  assert.equal(config.assets.not_found_handling, 'single-page-application');
  assert.deepEqual(config.assets.run_worker_first, ['/api', '/api/*']);
  assert.equal(config.keep_vars, true);
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.equal('vars' in config, false);
  assert.equal('routes' in config || 'route' in config, false);
});

test('deletion API preserves shared auth, origin and configuration checks', async () => {
  const missingAuth = await worker.fetch(post(), noAssets);
  assert.equal(missingAuth.status, 401);
  assert.equal(missingAuth.headers.get('Cache-Control'), 'no-store');
  assert.match(missingAuth.headers.get('Server-Timing'),/^total;dur=[0-9.]+$/);
  const wrongOrigin = await worker.fetch(post({ Origin: 'https://different.example.test' }), noAssets);
  assert.equal(wrongOrigin.status, 403);
  const missingConfig = await worker.fetch(post({ Authorization: 'Bearer test-token' }), noAssets);
  assert.equal(missingConfig.status, 503);
  assert.equal((await missingConfig.json()).error, 'Secure deletion is not configured.');
  const invalidConfig = await worker.fetch(post({ Authorization: 'Bearer test-token' }), {
    ...noAssets, FIREBASE_SERVICE_ACCOUNT_JSON: 'null', FIREBASE_ADMIN_PROJECT_ID: 'demo', FIREBASE_WEB_API_KEY: 'test-key',
  });
  assert.equal(invalidConfig.status, 503);
});

test('API calls never accidentally return the SPA HTML', async () => {
  const wrongMethod = await worker.fetch(new Request(origin + path), noAssets);
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('Allow'), 'POST');
  for (const unknown of ['/api', '/api/unknown']) {
    const response = await worker.fetch(new Request(origin + unknown), noAssets);
    assert.equal(response.status, 404);
    assert.match(response.headers.get('Content-Type'), /application\/json/);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
  }
});

test('frontend routes delegate unchanged to native static asset serving', async () => {
  const request = new Request(origin + '/admin/members');
  const response = await worker.fetch(request, { ASSETS: { fetch(input) {
    assert.equal(input, request);
    return new Response('index.html');
  } } });
  assert.equal(await response.text(), 'index.html');
});
