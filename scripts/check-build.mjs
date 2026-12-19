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

assert.deepEqual(JSON.parse(await readFile(resolve(dist,'_routes.json'),'utf8')),{version:1,include:['/api/admin/delete-account','/api/admin/reset-records','/api/notifications/book-request'],exclude:[]},'Only the configured APIs should invoke Pages Functions');
assert.match(await readFile(resolve(dist,'_headers'),'utf8'),/X-Robots-Tag:\s*noindex, nofollow/i,'Private portal indexing deterrent missing');

const headers=await readFile(resolve(dist,'_headers'),'utf8');
assert.match(headers,/\/assets\/\*\s*\n\s*Cache-Control:\s*public, max-age=31536000, immutable/i,'Hashed static assets must be cached');
assert.doesNotMatch(headers,/^\/\*\s*\n\s*Cache-Control:.*immutable/im,'Do not cache HTML or private API responses as immutable');
const icon=index.match(/<link rel="icon"[^>]+href="([^"]+)"/)?.[1];
assert(icon?.startsWith('/assets/'),'Favicon should use the same hashed logo as the app');
assert((await stat(resolve(dist,icon.slice(1)))).size<30_000,'Startup logo must stay under 30 KB');
