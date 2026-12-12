/* Smoke test: opens every Tools page on a phone and a desktop size and fails on an uncaught error,
   a missing file of this site (files under /games/ come from the games site and are skipped), or a page that scrolls sideways. Run: node tests/smoke.js [baseUrl] */
const { chromium } = require('playwright');
const BASE = (process.argv[2] || 'http://localhost:8765').replace(/\/$/, '');
const PAGES = ['', 'blocks', 'code', 'docs', 'draw', 'files', 'lab', 'score', 'sheet', 'slides', 'video'];
const SIZES = [{ n: 'desktop', width: 1280, height: 800 }, { n: 'phone', width: 390, height: 844 }];
(async () => {
  const b = await chromium.launch(), bad = [];
  for (const pg of PAGES) for (const s of SIZES) {
    const ctx = await b.newContext({ viewport: { width: s.width, height: s.height }, locale: 'ko-KR' }), p = await ctx.newPage(), url = BASE + '/' + pg + (pg ? '/' : '') + 'index.html', why = [];
    p.on('pageerror', e => why.push('error: ' + String(e.message).slice(0, 160)));
    p.on('response', r => { if (r.url().startsWith(BASE) && r.status() >= 400 && !r.url().startsWith(BASE + '/games/')) why.push(r.status() + ' ' + r.url().slice(BASE.length)); });
    try { await p.goto(url, { waitUntil: 'load', timeout: 30000 }); await p.waitForTimeout(1500);
      const w = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (w > 2) why.push('page scrolls sideways by ' + w + 'px');
    } catch (e) { why.push('could not open: ' + String(e.message).slice(0, 100)); }
    console.log((why.length ? 'FAIL ' : 'ok   ') + (pg || 'home') + ' ' + s.n + (why.length ? '\n     ' + why.join('\n     ') : ''));
    if (why.length) bad.push(pg + ' ' + s.n);
    await ctx.close();
  }
  await b.close();
  if (bad.length) { console.log('\n' + bad.length + ' page(s) failed'); process.exit(1); }
  console.log('\nall pages ok');
})();
