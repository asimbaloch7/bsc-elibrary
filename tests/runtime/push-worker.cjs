// This regression runs the actual sender in Cloudflare's workerd runtime,
// without any real subscription, credentials, network calls or deployment.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const tools = process.env.BSC_WORKER_TOOLS;
if (!tools) throw Error('Set BSC_WORKER_TOOLS to the isolated Wrangler node_modules directory.');
const { build } = require(path.join(tools, 'esbuild'));
const { Miniflare, convertV4MiniflareOptions } = require(path.join(tools, 'miniflare'));

(async () => {
  const root = path.resolve(__dirname, '../..');
  const config = JSON.parse(fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8'));
  const bundle = await build({
    stdin: {
      resolveDir: root,
      contents: `
        import { sendToDevice } from './functions/lib/libraryPush.js';
        const str = stringValue => ({ stringValue });
        const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)))
          .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
        export default { async fetch() {
          const vapid = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
          const receiver = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
          const keys = {
            subject: 'https://library.example.test',
            publicKey: b64(await crypto.subtle.exportKey('raw', vapid.publicKey)),
            privateKey: (await crypto.subtle.exportKey('jwk', vapid.privateKey)).d,
          };
          const device = { fields: {
            endpoint: str('https://fcm.googleapis.com/fcm/send/fixture'),
            p256dh: str(b64(await crypto.subtle.exportKey('raw', receiver.publicKey))),
            auth: str(b64(crypto.getRandomValues(new Uint8Array(16)))),
            binding: str(crypto.randomUUID()),
          } };
          const result = await sendToDevice(device, { kind: 'issue', tag: 'x'.repeat(32) }, keys);
          return Response.json({ result });
        } };
      `,
    },
    bundle: true, format: 'esm', platform: 'browser', write: false,
  });
  let providerStatus = 201;
  let requests = 0;
  const worker = new Miniflare(convertV4MiniflareOptions({
    modules: true,
    script: bundle.outputFiles[0].text,
    compatibilityDate: config.compatibility_date,
    // Do not enable fetch_redirect_error. Pages can use different flags
    // from Wrangler, and redirect:"error" failed before sending anything.
    outboundService: async request => {
      requests++;
      assert.equal(request.url, 'https://fcm.googleapis.com/fcm/send/fixture');
      assert.equal(request.method, 'POST');
      assert.equal(request.headers.get('content-encoding'), 'aes128gcm');
      assert.match(request.headers.get('authorization'), /^vapid t=/);
      const bytes = await request.arrayBuffer();
      assert.ok(bytes.byteLength > 100 && bytes.byteLength <= 4096);
      return new Response(null, {
        status: providerStatus,
        ...(providerStatus === 302 ? { headers: { Location: 'https://example.invalid/never-follow' } } : {}),
      });
    },
  }));
  try {
    for (const [status, expected] of [[201, 'sent'], [302, 'rejected'], [410, 'expired'], [429, 'retry'], [503, 'retry']]) {
      providerStatus = status;
      const before = requests;
      const response = await worker.dispatchFetch('http://localhost/');
      assert.equal(response.status, 200, await response.clone().text());
      assert.deepEqual(await response.json(), { result: expected });
      assert.equal(requests - before, 1, 'Exactly one provider request, with no redirect');
    }
    console.log('Cloudflare runtime: actual encrypted outbound POST, manual redirect rejection, expired device, provider backoff passed.');
  } finally {
    await worker.dispose();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
