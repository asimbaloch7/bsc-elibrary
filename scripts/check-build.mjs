import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
const dist=resolve('dist');
const index=await readFile(resolve(dist,'index.html'),'utf8');
assert.match(index, /<title>BSC Peshawar · Student E-Library<\/title>/, 'Production browser title must use the current brand');
const scripts=[...index.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/g)].map(m=>m[1]);
const styles=[...index.matchAll(/<link\b[^>]*\bhref=["']([^"']+\.css)["']/g)].map(m=>m[1]);
assert(scripts.some(s=>s.startsWith('/assets/')),'Production HTML must load a built JS entry.');
for(const asset of [...scripts,...styles].filter(s=>s.startsWith('/assets/'))){
 const path=resolve(dist,asset.slice(1));
 assert(!relative(dist,path).startsWith('..'),'Asset escaped output directory');
 assert((await stat(path)).size>0,'Empty build asset: '+asset);
}
// Workers rejects the legacy catch-all rewrite; Pages has native SPA fallback without a root 404.
await assert.rejects(stat(resolve(dist,'_redirects')),{code:'ENOENT'},'Conflicting Cloudflare redirect file present');
await assert.rejects(stat(resolve(dist,'404.html')),{code:'ENOENT'},'Root 404 would disable Pages SPA fallback');
const workerConfig=JSON.parse(await readFile(resolve('wrangler.jsonc'),'utf8'));
assert.equal(workerConfig.assets.directory,'./dist');
assert.equal(workerConfig.assets.not_found_handling,'single-page-application');
assert.deepEqual(workerConfig.assets.run_worker_first,['/api','/api/*']);
assert.equal(workerConfig.keep_vars,true,'Dashboard runtime variables must survive deployment');
assert.match(await readFile(resolve(dist,'_headers'),'utf8'),/X-Content-Type-Options:\s*nosniff/i,'Security header missing');
console.log('Build smoke checks passed: entry assets, SPA routing and security headers.');

assert.match(await readFile(resolve(dist,'_headers'),'utf8'),/Permissions-Policy:[^\n]*display-capture=\(\)/,'Site-initiated screen capture policy missing');

assert.deepEqual(JSON.parse(await readFile(resolve(dist,'_routes.json'),'utf8')),{version:1,include:['/api/admin/delete-account','/api/admin/reset-records','/api/notifications/book-request','/api/notifications/push'],exclude:[]},'Only the configured APIs should invoke Pages Functions');
assert.match(await readFile(resolve(dist,'_headers'),'utf8'),/X-Robots-Tag:\s*noindex, nofollow/i,'Private portal indexing deterrent missing');

const headers=await readFile(resolve(dist,'_headers'),'utf8');
assert.match(headers,/\/assets\/\*\s*\n\s*Cache-Control:\s*public, max-age=31536000, immutable/i,'Hashed static assets must be cached');
assert.doesNotMatch(headers,/^\/\*\s*\n\s*Cache-Control:.*immutable/im,'Do not cache HTML or private API responses as immutable');
const icon=index.match(/<link rel="icon"[^>]+href="([^"]+)"/)?.[1];
assert(icon?.startsWith('/assets/'),'Favicon should use the same hashed logo as the app');
assert((await stat(resolve(dist,icon.slice(1)))).size<30_000,'Startup logo must stay under 30 KB');

assert.match(index, /rel="manifest" href="\/manifest.webmanifest"/);
assert.match(index, /rel="apple-touch-icon"[^>]+href="\/icons\/library-180.png"/);
const manifest = JSON.parse(await readFile(resolve(dist, 'manifest.webmanifest'), 'utf8'));
for (const key of ['id', 'start_url', 'scope']) assert.equal(manifest[key], '/');
assert.equal(manifest.display, 'standalone');
assert.equal(manifest.name, 'BSC Peshawar Student Library');
assert.equal(manifest.short_name, 'BSC Library');
assert.ok(index.includes('name="theme-color" content="' + manifest.theme_color + '"'));
assert.deepEqual(manifest.shortcuts.map(item => item.url), ['/', '/my-books']);
for (const [size, purpose] of [[192, 'any'], [512, 'any'], [512, 'maskable']]) {
  assert.ok(manifest.icons.some(item => item.sizes === size + 'x' + size && item.purpose === purpose));
}
for (const item of [...manifest.icons, { src: '/icons/library-180.png', sizes: '180x180' }]) {
  assert.match(item.src, /^\/icons\/[\w-]+\.png$/);
  const bytes = await readFile(resolve(dist, item.src.slice(1)));
  assert.equal(bytes.toString('hex', 0, 8), '89504e470d0a1a0a', 'Expected a real PNG');
  assert.equal(bytes.readUInt32BE(16) + 'x' + bytes.readUInt32BE(20), item.sizes);
}
assert.match(headers, /^\/sw\.js\s+Cache-Control: no-cache, must-revalidate/m);
assert.match(headers, /^\/manifest\.webmanifest\s+Cache-Control: no-cache, must-revalidate/m);
const worker = await readFile(resolve(dist, 'sw.js'), 'utf8');
const build = JSON.parse(worker.match(/^self\.BSC_BUILD = (.+);$/m)[1]);
assert.ok(build.offline.includes(icon));
for (const file of [...scripts, ...styles, icon]) assert.ok(build.assets.includes(file), file);
for (const file of build.assets) {
  assert.match(file, /^\/assets\/[\w.-]+-[\w-]{8}\.(js|css|webp)$/);
  assert.ok((await stat(resolve(dist, file.slice(1)))).size > 0);
}
console.log('PWA manifest, icon dimensions, worker, cache boundaries and update headers passed.');
