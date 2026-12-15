import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
const dist=resolve('dist');
const index=await readFile(resolve(dist,'index.html'),'utf8');
const scripts=[...index.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/g)].map(m=>m[1]);
const styles=[...index.matchAll(/<link\b[^>]*\bhref=["']([^"']+\.css)["']/g)].map(m=>m[1]);
assert(scripts.some(s=>s.startsWith('/assets/')),'Production HTML must load a built JS entry.');
for(const asset of [...scripts,...styles].filter(s=>s.startsWith('/assets/'))){
 const path=resolve(dist,asset.slice(1));
 assert(!relative(dist,path).startsWith('..'),'Asset escaped output directory');
 assert((await stat(path)).size>0,'Empty build asset: '+asset);
}
assert.match(await readFile(resolve(dist,'_redirects'),'utf8'),/\/\*\s+\/index\.html\s+200/,'Cloudflare SPA routing missing');
assert.match(await readFile(resolve(dist,'_headers'),'utf8'),/X-Content-Type-Options:\s*nosniff/i,'Security header missing');
console.log('Build smoke checks passed: entry assets, SPA routing and security headers.');

assert.match(await readFile(resolve(dist,'_headers'),'utf8'),/Permissions-Policy:[^\n]*display-capture=\(\)/,'Site-initiated screen capture policy missing');

assert.deepEqual(JSON.parse(await readFile(resolve(dist,'_routes.json'),'utf8')),{version:1,include:['/api/admin/delete-account'],exclude:[]},'Only the account deletion API should invoke Pages Functions');
assert.match(await readFile(resolve(dist,'_headers'),'utf8'),/X-Robots-Tag:\s*noindex, nofollow/i,'Private portal indexing deterrent missing');
