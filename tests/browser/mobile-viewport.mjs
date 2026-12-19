import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router-dom';
import {createServer} from 'vite';
import {chromium} from 'playwright';

// Read the actual compiled stylesheet and render the real production component
// with synthetic records. Never sign in, contact Firebase, or use student data.
const files=await readdir('dist/assets');
const styles=await Promise.all(files.filter(f=>(f.startsWith('index-')||f.startsWith('PublicPages-'))&&f.endsWith('.css')).map(f=>readFile('dist/assets/'+f,'utf8')));
assert.ok(styles.length,'Expected the compiled application stylesheet');
for (const key of ['VITE_FIREBASE_API_KEY','VITE_FIREBASE_PROJECT_ID','VITE_FIREBASE_AUTH_DOMAIN']) process.env[key]='';
const server=await createServer({mode:'test',server:{middlewareMode:true,ws:false},appType:'custom'});
let browser;
try {
  const {StudentBooksView}=await server.ssrLoadModule('/src/pages/StudentBooks.jsx');
  const {AuthProvider}=await server.ssrLoadModule('/src/context/AuthContext.jsx');
  const {Navbar}=await server.ssrLoadModule('/src/components/Navbar.jsx');
  const {FooterView}=await server.ssrLoadModule('/src/components/Footer.jsx');
  const {PublicHeaderView}=await server.ssrLoadModule('/src/pages/PublicPages.jsx');
  const session={user:{uid:'test'},profile:{id:'test',role:'admin',status:'active'},verified:true,loading:false};
  const {Login}=await server.ssrLoadModule('/src/pages/Login.jsx');
  const {Register}=await server.ssrLoadModule('/src/pages/Register.jsx');
  const {ToastProvider}=await server.ssrLoadModule('/src/context/ToastContext.jsx');
  const longTitle='AnExtremelyLongUnbrokenBookTitle'.repeat(12);
  const loan={id:'loan',bookId:'title',bookTitle:longTitle,status:'borrowed',effectiveStatus:'borrowed',
    readingPercent:25,borrowDate:new Date('2026-12-18T12:00:00Z'),dueDate:new Date('2027-01-18T12:00:00Z')};
  const requests=h('section',{className:'panel request-panel'},
    h('h2',null,'My book requests'),
    h('p',{className:'muted'},'Track your requests here. A request does not reserve a copy until the library issues it.'),
    h('article',{className:'request-row'},h('div',{className:'request-info'},h('a',{href:'/books/title'},longTitle),
      h('span',{className:'request-status request-pending'},'Pending review')),
      h('div',{className:'action-row'},h('button',{className:'btn btn-ghost'},'Cancel request'))));
  const view=renderToStaticMarkup(h(MemoryRouter,null,
    h('div',{className:'app-shell'},
      h(AuthProvider,null,h(Navbar)),
      h('main',{className:'app-main'},
        h(StudentBooksView,{current:[loan],history:[{...loan,id:'prior',status:'returned',returnDate:new Date('2026-12-19T12:00:00Z')}],
          requests,readCount:1,resetAt:null,more:true}),
        // Exercise the global page-grid fix on a different wide admin table.
        h('div',{className:'page'},h('section',{className:'panel'},h('div',{className:'table-wrap',id:'admin-table'},
          h('table',null,h('tbody',null,h('tr',null,h('td',null,longTitle),h('td',null,'Returned')))))))),
      h(FooterView,{session}))));
  const {default:logoSrc}=await server.ssrLoadModule('/src/assets/logo-256.webp');
  const logoData='data:image/webp;base64,'+(await readFile('src/assets/logo-256.webp')).toString('base64');
  const documentFor=markup=>'<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+styles.join('\n')+'</style></head><body>'+markup.replaceAll(logoSrc,logoData)+'</body></html>';
  const html=documentFor(view);
  const policyFixture=documentFor(renderToStaticMarkup(h(MemoryRouter,null,h('div',{className:'app-shell'},h(PublicHeaderView,{session}),h(FooterView,{session})))));
  const authFixtures=[
    [Login,'Continue with Google'],
    [Register,'Sign up with Google'],
  ].map(([Component,label])=>({
    label,
    html:documentFor(renderToStaticMarkup(h(MemoryRouter,null,h(AuthProvider,null,h(ToastProvider,null,h(Component)))))),
  }));
  browser=await chromium.launch({headless:true});
  for (const width of [320,360,375,390,430,640,768,1024,1440]) {
    const page=await browser.newPage({viewport:{width,height:900}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
    await page.setContent(html,{waitUntil:'load'});
    assert.equal(await page.locator('.brand strong').textContent(),'BSC Peshawar');
    const layout=await page.evaluate(()=>{
      const viewport=document.documentElement.clientWidth;
      const overflow=document.documentElement.scrollWidth>viewport+1;
      const selectors=['.navbar-inner','.brand','.student-books-stats','.student-loan-card','.student-book-progress select','.request-panel','.request-row .btn','.student-history-card','#admin-table','.site-footer-inner','.site-footer-grid'];
      const elements=selectors.map(selector=>{
        const el=document.querySelector(selector),r=el.getBoundingClientRect();
        return {selector,left:r.left,right:r.right,width:r.width,height:r.height};
      });
      return {viewport,overflow,elements,tableScroll:document.querySelector('#admin-table').scrollWidth};
    });
    assert.equal(layout.overflow,false,`Page must not overflow at ${width}px`);
    for (const el of layout.elements) {
      assert.ok(el.left>=-1&&el.right<=layout.viewport+1&&el.width>0,`${el.selector} is clipped at ${width}px: ${JSON.stringify(el)}`);
    }
    assert.ok(layout.elements.find(el=>el.selector==='.student-book-progress select').height>=44);
    if(width<=640)assert.ok(layout.elements.find(el=>el.selector==='.request-row .btn').height>=44);
    await page.setContent(policyFixture,{waitUntil:'load'});
    assert.equal(await page.getByRole('button',{name:'Sign out',exact:true}).count(),1);
    assert.equal(await page.locator('.public-header .brand img').evaluate(el=>getComputedStyle(el).boxShadow),'none');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1),false,'Policy page overflow at '+width);
    for (const fixture of authFixtures) {
      await page.setContent(fixture.html,{waitUntil:'load'});
      const button=page.getByRole('button',{name:fixture.label,exact:true});
      assert.equal(await button.count(),1,'Expected exactly one Google button');
      const dimensions=await button.evaluate(el=>{
        const rect=el.getBoundingClientRect(),icon=el.querySelector('svg').getBoundingClientRect();
        const viewport=document.documentElement.clientWidth;
        return {left:rect.left,right:rect.right,height:rect.height,viewport,
          iconWidth:icon.width,iconHeight:icon.height,iconLeft:icon.left,iconRight:icon.right,
          overflow:document.documentElement.scrollWidth>viewport+1};
      });
      assert.equal(dimensions.overflow,false,`${fixture.label} page overflows at ${width}px`);
      assert.ok(dimensions.left>=-1&&dimensions.right<=dimensions.viewport+1&&dimensions.height>=44);
      assert.equal(dimensions.iconWidth,20);
      assert.equal(dimensions.iconHeight,20);
      assert.ok(dimensions.iconLeft>=dimensions.left&&dimensions.iconRight<=dimensions.right);
    }
    assert.deepEqual(errors,[],`Unexpected fixture console errors at ${width}px`);
    await page.close();
    console.log(`Responsive layout passed at ${width}px`);
  }
} finally {
  await browser?.close();
  await server.close();
}
