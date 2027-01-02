// Optional Firefox/Chromium-free query measurements are in emulator.mjs.
// This fixture uses Playwright Chromium and real localhost Firestore in both builds.
import { build, preview } from 'vite';
import { chromium } from 'playwright';
import { mkdtemp, writeFile, copyFile, mkdir, unlink, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';

export async function browserBenchmark(baselineRoot) {
  const host=process.env.FIRESTORE_EMULATOR_HOST;
  if(!/^(127\.0\.0\.1|localhost):\d+$/.test(host||''))throw Error('Local Firestore emulator required');
  const root=process.cwd(),temp=await mkdtemp(resolve(tmpdir(),'bsc-browser-perf-'));
  const [hostname,port]=host.split(':');
  const servers=[];
  const browser=await chromium.launch();
  const benchmarkRoots=[['before',resolve(baselineRoot)],['after',root]];
  // Build once, before data seeding. Inject only fixture login and emulator connection.
  try{
    for(const [variant,source] of benchmarkRoots){
      const target=resolve(source,'tests/performance/browser-fixture.jsx');
      const html=resolve(source,'perf-fixture.html');
      await mkdir(resolve(source,'tests/performance'),{recursive:true});
      if(source!==root)await copyFile(resolve(root,'tests/performance/browser-fixture.jsx'),target);
      await writeFile(html,'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script type="module" src="/tests/performance/browser-fixture.jsx"></script></body></html>',{flag:'wx'});
      try{
        await build({root:source,configFile:false,logLevel:'error',esbuild:{jsx:'automatic'},build:{outDir:resolve(temp,variant),emptyOutDir:true,rollupOptions:{input:html}},plugins:[{
          name:'emulator-fixture',enforce:'pre',
          resolveId(id){
            if(/(?:^|\/)lib\/firebase(?:\.js)?$/.test(id))return '\0emulator-firebase';
            if(/(?:^|\/)context\/AuthContext(?:\.jsx)?$/.test(id))return '\0emulator-auth';
          },
          load(id){
            if(id==='\0emulator-firebase')return `
              import {initializeApp} from 'firebase/app';
              import {getFirestore,connectFirestoreEmulator} from 'firebase/firestore';
              export const app=initializeApp({apiKey:'demo',projectId:'demo-bsc-performance',appId:'demo'});
              export const db=getFirestore(app);
              connectFirestoreEmulator(db,${JSON.stringify(hostname)},${Number(port)},{mockUserToken:{sub:'student',email:'student@example.test',email_verified:true}});
              export const auth={currentUser:{uid:'student'}};
            `;
            if(id==='\0emulator-auth')return `
              const user={uid:'student',email:'student@example.test'};
              const profile={id:'student',role:'student',name:'Student',status:'active',email:user.email};
              const auth={user,profile,verified:true,loading:false,isStudent:true,isAdmin:false,isOwnerAdmin:false,configured:true};
              export function useAuth(){return auth}
              export function AuthProvider({children}){return children}
            `;
          }
        }]});
      }finally{await unlink(html);}
      const server=await preview({root,configFile:false,logLevel:'error',build:{outDir:resolve(temp,variant)},preview:{host:'127.0.0.1',port:0,strictPort:false}});
      servers.push([variant,server]);
    }
    return {
      async sample(size){
        for(const [variant,server] of servers){
          if(variant==='before'&&String(size)===process.env.BSC_BROWSER_SKIP_BASELINE_AT)continue;
          const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true});
          let page;
          try{
            page=await context.newPage();const cdp=await context.newCDPSession(page);
            const url=server.resolvedUrls.local[0];
            await context.route('**/*',route=>{
              const request=route.request().url();
              return request.startsWith(url)||request.startsWith('http://'+host+'/')?route.continue():route.abort();
            });
            const errors=[];page.on('pageerror',error=>errors.push(error.message));
            await cdp.send('Performance.enable');
            const started=performance.now();
            await page.goto(url+'perf-fixture.html');
            // BrowserRouter uses the fixture path, then app redirects to the catalog.
            await page.locator('.library-book-card').first().waitFor({timeout:30000});
            const firstMs=+(performance.now()-started).toFixed(2);
            const initial=await page.locator('.library-book-card').count();
            let coverMs=null,visibleCovers=null;
            if(process.env.BSC_PERF_COVERS==='1'){
              await page.waitForFunction(()=>Array.from(document.querySelectorAll('.library-card-media img')).some(img=>img.complete&&img.naturalWidth>0),{},{timeout:15000});
              coverMs=+(performance.now()-started).toFixed(2);
              visibleCovers=await page.locator('.library-card-media img').count();
              assert.ok(visibleCovers<24,'off-screen covers should remain lazy');
            }
            const moreStart=performance.now();
            await page.getByRole('button',{name:/Show more books/}).click();
            await page.waitForFunction(()=>document.querySelectorAll('.library-book-card').length===48,{},{timeout:30000});
            const moreMs=+(performance.now()-moreStart).toFixed(2);
            const metrics=Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
            const browse={size,variant,firstMs,initial,coverMs,visibleCovers,moreMs,heapBytes:Math.round(metrics.JSHeapUsedSize),nodes:metrics.Nodes,layoutMs:+(metrics.LayoutDuration*1000).toFixed(2),scriptMs:+(metrics.ScriptDuration*1000).toFixed(2)};
            console.log('BROWSER_BROWSE '+JSON.stringify(browse));
            const searchStart=performance.now();
            await page.getByRole('searchbox').fill('Author '+(size-1));
            await page.locator('.library-book-card').filter({hasText:'Author '+(size-1)}).first().waitFor({timeout:90000});
            await page.locator('.result-count [role=status]').filter({hasText:/^1 book$/}).waitFor({timeout:90000});
            const searchMs=+(performance.now()-searchStart).toFixed(2);
            assert.deepEqual(errors,[]);
            console.log('BROWSER_PERF '+JSON.stringify({...browse,searchMs}));
            if(variant==='after'){
              await page.getByRole('button',{name:'Clear filters'}).click();
              await page.waitForFunction(()=>!new URL(location.href).searchParams.has('q'));
              await page.getByLabel('Category',{exact:true}).selectOption('History');
              await page.waitForFunction(()=>Array.from(document.querySelectorAll('.library-category-chip')).length>0&&Array.from(document.querySelectorAll('.library-category-chip')).every(el=>el.textContent==='History'));
              await page.getByLabel('Availability',{exact:true}).selectOption('out');
              await page.getByText('No books found',{exact:true}).waitFor({timeout:30000});
              console.log('BROWSER_FILTERS '+size+' global search, category and availability passed');
            }
          }catch(error){
            console.log('BROWSER_PERF_ERROR '+JSON.stringify({size,variant,message:String(error.message).slice(0,200),url:page?.url(),page:await page?.locator('body').innerText({timeout:2000}).then(t=>t.slice(0,800)).catch(()=>null)}));
            if(variant==='after')throw error;
          }finally{await context.close();}
        }
      },
      async close(){await browser.close();for(const [,server] of servers)await new Promise(resolve=>server.httpServer.close(resolve));await rm(temp,{recursive:true,force:true});}
    };
  }catch(error){await browser.close();for(const [,server] of servers)server.httpServer.close();await rm(temp,{recursive:true,force:true});throw error;}
}
