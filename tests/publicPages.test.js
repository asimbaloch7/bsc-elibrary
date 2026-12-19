import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToReadableStream } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { createServer } from 'vite';

// Render the actual route tree without live credentials or database traffic.
// CI may be run with production build variables; never use those for tests.
test('public policy routes and homepage are accessible without exposing private routes', async () => {
  const keys = ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_PROJECT_ID', 'VITE_FIREBASE_AUTH_DOMAIN'];
  const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  for (const key of keys) process.env[key] = '';
  let server;
  try {
    server = await createServer({ mode: 'test', server: { middlewareMode: true, ws: false }, appType: 'custom' });
    const { LibraryRoutes } = await server.ssrLoadModule('/src/App.jsx');
    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    async function render(path) {
      const tree = h(MemoryRouter, { initialEntries: [path] }, h(AuthProvider, null, h(ToastProvider, null, h(LibraryRoutes))));
      const stream = await renderToReadableStream(tree);
      await stream.allReady;
      return new Response(stream).text();
    }
    const home = await render('/');
    assert.match(home, /Read, learn and share/);
    assert.match(home, /<strong>BSC Peshawar<\/strong>/);
    assert.doesNotMatch(home, /BSC E-Library/);
    assert.match(home, /href="\/privacy-policy"/);
    assert.match(home, /href="\/terms-of-service"/);
    assert.match(home, /href="\/register"/);
    assert.match(home, /Education Secretary/);
    assert.doesNotMatch(home, /Search books|My books|Admin dashboard/i);
    const privacy = await render('/privacy-policy');
    assert.match(privacy, /<h1>Privacy Policy<\/h1>/);
    assert.match(privacy, /<strong>BSC Peshawar<\/strong>/);
    assert.doesNotMatch(privacy, /BSC E-Library/);
    assert.match(privacy, /Google Sign-In and passwords/);
    assert.match(privacy, /Retention and account deletion/);
    assert.match(privacy, /Education Secretary/);
    const { PublicHeaderView } = await server.ssrLoadModule('/src/pages/PublicPages.jsx');
    const { FooterView } = await server.ssrLoadModule('/src/components/Footer.jsx');
    const session = (role,status='active',verified=true)=>({
      user:{uid:'u'},profile:{id:'u',role,status},loading:false,verified,
    });
    async function renderNavigation(auth) {
      const tree=h(MemoryRouter,null,h(PublicHeaderView,{session:auth}),h(FooterView,{session:auth}));
      const stream=await renderToReadableStream(tree);
      await stream.allReady;
      return new Response(stream).text();
    }
    const member=await renderNavigation(session('student'));
    assert.match(member,/Sign out/);
    assert.doesNotMatch(member,/href="\/login"/);
    assert.match(member,/href="\/my-books"/);
    assert.doesNotMatch(member,/href="\/admin\//);
    const staff=await renderNavigation(session('secretary'));
    assert.match(staff,/href="\/admin\/dashboard"/);
    assert.match(staff,/href="\/my-books"/);
    const pending=await renderNavigation(session('student','pending'));
    assert.match(pending,/Sign out/);
    assert.doesNotMatch(pending,/href="\/my-books"|href="\/admin\//);
    const terms = await render('/terms-of-service');
    assert.match(terms, /<h1>Terms of Service<\/h1>/);
    assert.match(terms, /<strong>BSC Peshawar<\/strong>/);
    assert.doesNotMatch(terms, /BSC E-Library/);
    assert.match(terms, /Maximum reading period: two months/);
    assert.match(terms, /must pay the full price of that book/);
    assert.match(terms, /href="\/privacy-policy"/);
    for (const path of ['/login', '/register']) {
      const page = await render(path);
      if (path === '/login') assert.match(page, /<h1>BSC Peshawar<\/h1>/);
      assert.match(page, /href="\/privacy-policy"/);
      assert.match(page, /href="\/terms-of-service"/);
      const googleButton = page.match(/<button[^>]*class="btn btn-ghost google-auth"[^>]*>[\s\S]*?<\/button>/)?.[0];
      assert.ok(googleButton, 'Google authentication button exists');
      assert.match(googleButton, /type="button"/);
      assert.match(googleButton, /disabled=""/);
      assert.match(googleButton, /aria-hidden="true"/);
      for (const color of ['#EA4335', '#4285F4', '#FBBC05', '#34A853']) {
        assert.ok(googleButton.includes(color), 'Google mark uses all four brand colors');
      }
      assert.ok(googleButton.includes(path === '/login' ? 'Continue with Google' : 'Sign up with Google'));
    }
    for (const path of ['/books/some-book', '/my-books', '/admin/members', '/admin/reports']) {
      const page = await render(path);
      // Navigate renders nothing during SSR; a signed-out browser is redirected to login.
      assert.equal(page.replace(/<!--.*?-->/gs, '').trim(), '<div class="toast-stack" aria-live="polite"></div>', `Private route must not render for guests: ${path}`);
    }
  } finally {
    if (server) await server.close();
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
});
