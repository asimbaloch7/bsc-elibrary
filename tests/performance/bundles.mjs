import {readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {gzipSync} from 'node:zlib';

for(const input of process.argv.slice(2)){
 const dist=resolve(input),html=await readFile(resolve(dist,'index.html'),'utf8');
 const scripts=[...new Set([...html.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map(m=>m[1].replace(/^\//,'')))];
 async function total(files){
  let raw=0,gzip=0;
  for(const file of files){const bytes=await readFile(resolve(dist,file));raw+=bytes.length;gzip+=gzipSync(bytes).length;}
  return {raw,gzip,files:files.length};
 }
 const all=(await readdir(resolve(dist,'assets'))).filter(f=>f.endsWith('.js')).map(f=>'assets/'+f);
 console.log('BUNDLE '+JSON.stringify({dist,initial:await total(scripts),all:await total(all)}));
}
