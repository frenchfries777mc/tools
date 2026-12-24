// node server/ff-ai/worker.test.mjs  (할당량 계산 시험. 네트워크·D1 없이 순수 함수만 봐요)
import { config, daysLeft, pool, share, plan, verdict, photoCheck, siteBuild, sitePick, siteLoad, siteReset, quotaUse, svcAuthed } from './worker.js';
let ok = 0, bad = 0; const t = (n, c) => { if (c) ok++; else { bad++; console.log('FAIL', n); } };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const c = config({}), D = 1e6;
const S = (o) => Object.assign({ day: '2026-11-15', before: 0, today: 0, anonToday: 0, nu: 0, na: 0 }, o);

// 기본값은 예전 한도와 같아요 ($3/day, $90/month)
t('defaults', c.dayMax === 3 * D && c.month === 90 * D);
// 남은 날 / 달 바뀜
t('days nov 1', daysLeft('2026-11-01') === 30); t('days nov 30', daysLeft('2026-11-30') === 1); t('days feb leap', daysLeft('2028-02-01') === 29); t('days dec 31', daysLeft('2026-12-31') === 1);
// 월초: 90/30 = 3 -> 하루 상한 3에 걸려요. 중순에 덜 썼으면 자동 이월
t('pool day1', near(pool(c, 0, '2026-11-01'), 3 * D));
t('pool carry', near(pool(c, 60 * D, '2026-11-16'), 2 * D) && pool(c, 75 * D, '2026-11-16') < pool(c, 60 * D, '2026-11-16'));
t('pool cap', pool(c, 0, '2026-11-15') === 3 * D);   // 90/16 = 5.6 이지만 하루 상한 3
t('pool overspent', pool(c, 95 * D, '2026-11-20') === 0);
t('rollover', near(pool(c, 0, '2026-12-01'), 90 * D / 31));   // 12월 1일: 이번 달 지출 0부터 다시
// 한 사람 몫
const us = (n) => share(c, 3 * D, n, 1);
t('one user max', us(1) === c.userMax);                       // 혼자면 상한 0.30
t('ten users', near(us(10), 0.3 * D));
t('thirty users', near(us(30), 0.1 * D));
t('floor', us(1000) === c.floor);                              // 아무리 많아도 0.02는 보장
t('anon quarter', near(share(c, 3 * D, 40, 0.25), 3 * D * 0.25 / 40) && share(c, 3 * D, 1, 0.25) === c.userMax * 0.25);
t('no money no share', share(c, 0, 5, 1) === 0);
// plan: 나 말고 로그인 9명 + 비로그인 4명 (가중치 9 + 1 + 나 1 = 11)
let p = plan(c, S({ nu: 9, na: 4 }), 0);
t('plan sumW', near(p.sumW, 11) && near(p.share, Math.min(0.3 * D, 3 * D / 11)));
t('plan anon share smaller', plan(c, S({ nu: 9, na: 4 }), 1).share < p.share);
// 갑자기 사용자가 100명 몰려도 오늘 전체는 몫의 1.25배를 못 넘어요
p = plan(c, S({ nu: 100, today: 3.7 * D }), 0);
t('surge room', near(p.room, 0.05 * D));
t('surge blocks', verdict(c, p, { n: 1, micro: 0 }, 0, 0) === null && verdict(c, plan(c, S({ nu: 100, today: 3.75 * D }), 0), { n: 1, micro: 0 }, 0, 0) === 'budget');
// 크레딧 거의 없음: 한 달 남은 돈이 1달러, 월말까지 10일
p = plan(c, S({ day: '2026-11-21', before: 89 * D }), 0);
t('low credit pool', near(p.P, 0.1 * D) && p.share <= 0.1 * D);
t('credit gone', verdict(c, plan(c, S({ before: 90 * D }), 0), { n: 1, micro: 0 }, 0, 0) === 'budget');
t('month limit even if day ok', plan(c, S({ day: '2026-11-30', before: 89.5 * D, today: 0.4 * D }), 0).room <= 0.1 * D + 1);
// 개인 상한 / 요청 횟수 / IP / 비로그인 합계
p = plan(c, S({ nu: 9 }), 0);
t('personal full', verdict(c, p, { n: 3, micro: p.share }, 0, 0) === 'day' && verdict(c, p, { n: 3, micro: p.share - 1 }, 0, 0) === null);
t('request cap', verdict(c, p, { n: 401, micro: 0 }, 0, 0) === 'day' && verdict(c, plan(c, S(), 1), { n: 101, micro: 0 }, 1, 0) === 'day');
t('ip cap', verdict(c, p, { n: 1, micro: 0 }, 0, c.ipMax) === 'day');
// IP를 많이 만들어도 비로그인 전체는 오늘 몫의 30%까지만
p = plan(c, S({ na: 500, anonToday: 0.9 * D }), 1);
t('anon pool full', near(p.anonRoom, 0) && verdict(c, p, { n: 1, micro: 0 }, 1, 0) === 'day');
t('anon pool does not block users', verdict(c, plan(c, S({ na: 500, anonToday: 0.9 * D }), 0), { n: 1, micro: 0 }, 0, 0) === null);
// 계정을 마구 만들어 몫을 늘려도(나눔 분모가 커져도) 최소 보장 아래로는 안 내려가고, 오늘 전체 상한이 막아요
t('sybil dilution floor', plan(c, S({ nu: 5000 }), 0).share === c.floor);
// 환경 변수로 조절
const c2 = config({ DAILY_USD: '5', USER_MAX_USD: '1', ANON_WEIGHT: '0.5', SURGE: '0.5', MONTH_USD: 'x' });
t('env', c2.dayMax === 5 * D && c2.userMax === D && c2.anonW === 0.5 && c2.surge === 1 && c2.month === 90 * D);
// photo.read 요청 검사: 사진 1~4장, 정해진 형식과 크기만, 질문은 선택
const B64 = 'A'.repeat(100), IMG = { media_type: 'image/jpeg', data: B64 };
const pc = photoCheck({ task: 'photo.read', prompt: ' 이거 뭐야 ', images: [IMG, { media_type: 'image/png', data: B64 }] });
t('photo ok', pc.ok && pc.messages.length === 1 && pc.messages[0].content.filter((x) => x.type === 'image').length === 2 && pc.chars === 5 + 2 * 3200);
t('photo no question', photoCheck({ images: [IMG] }).ok);
t('photo none', photoCheck({ images: [] }).status === 400 && photoCheck({}).status === 400 && photoCheck(null).status === 400);
t('photo 5 images', photoCheck({ images: [IMG, IMG, IMG, IMG, IMG] }).status === 413);
t('photo bad type', photoCheck({ images: [{ media_type: 'image/svg+xml', data: B64 }] }).status === 400 && photoCheck({ images: [{ media_type: 'image/png', data: '<x>' }] }).status === 400);
t('photo too big', photoCheck({ images: [{ media_type: 'image/png', data: 'A'.repeat(1000001) }] }).status === 413);
t('photo extra keys dropped', JSON.stringify(photoCheck({ images: [{ media_type: 'image/png', data: B64, cache_control: { type: 'ephemeral' } }] }).messages).indexOf('cache_control') < 0);

// ---------------------------------------------------------------------------------------------
// 사이트 자료 찾기 (site.ask): 최근 질문은 새 날짜순, 목록은 새것 쪽을 쓰고, 못 받으면 전에 받은 걸 써요
// ---------------------------------------------------------------------------------------------
const note = (d, n, x) => ({ t: '비콘폴 업데이트 b' + n + ' (' + d + ') ' + x, u: '/games/beaconfall/', x: '업데이트 b' + n + ': ' + x, d, n });
const IDX = { built: '2026-12-14', docs: [
  { t: 'Beaconfall (비콘폴) (게임 소개)', u: '/games/beaconfall/', x: '비콘폴은 바다 위 섬을 탐험하는 멀티플레이 서바이벌 게임이에요', k: 1 },
  note('2026-11-02', 153, '멀리 있는 컨베이어 벨트가 안 부서지던 문제를 고쳤어요'),
  note('2026-12-06', 272, '스킨 상점에 새 스킨 12종을 더했어요'), note('2026-12-06', 273, '산 스킨이 사라지던 문제를 고쳤어요'),
  note('2026-12-12', 274, '기차를 직접 만들어요'),
  { t: '스틱세움 업데이트 b9 (2026-12-13) 새 캐릭터', u: '/games/stickseum/', x: '업데이트 b9: 새 캐릭터를 더했어요', d: '2026-12-13', n: 9 },
  { t: '스틱세움 업데이트 b1 (2026-11-07) 첫 공개', u: '/games/stickseum/', x: '업데이트 b1: 스틱세움 첫 공개', d: '2026-11-07', n: 1 }
] };
const ix = siteBuild(IDX);
t('recent: newest note first', sitePick(ix, '비콘폴 최근 업데이트가 뭐야?', 5).filter((x) => x.d)[0].n === 274);
t('recent: newest first order', sitePick(ix, '비콘폴 최근 업데이트가 뭐야?', 5).filter((x) => x.u.includes('beacon') && x.d).map((x) => x.n).join() === '274,273,272,153');
t('recent: intro stays in front', sitePick(ix, '비콘폴 최신 업데이트', 5)[0].k === 1);
t('recent: other program not mixed in', sitePick(ix, '비콘폴 최근 업데이트가 뭐야?', 5).every((x) => !x.u.includes('stickseum')));
t('recent: no name -> newest on the site', sitePick(ix, '최근 업데이트 알려줘', 3).filter((x) => x.d)[0].d === '2026-12-13');
t('recent: k limit', sitePick(ix, '비콘폴 최근 업데이트가 뭐야?', 2).length === 2);
t('not recent: plain relevance, no reorder', sitePick(ix, '컨베이어 벨트 문제', 3)[0].n === 153);
t('recent word in english', sitePick(ix, 'beaconfall latest 업데이트', 5).filter((x) => x.d)[0].n === 274);
// 목록 받기
const J = (j) => new Response(JSON.stringify(j), { headers: { 'content-type': 'application/json' } });
const real = globalThis.fetch, A = 'raw.githubusercontent.com';
const mk = (auto, site) => async (u) => { u = String(u); const v = u.includes(A) ? auto : site; if (v === 'down') throw new Error('net'); return v === 404 ? new Response('no', { status: 404 }) : J(v); };
siteReset(); globalThis.fetch = mk({ built: '2026-12-14', docs: [note('2026-12-12', 274, 'auto')] }, { built: '2026-11-28', docs: [note('2026-11-02', 153, 'site')] });
t('load: newer built wins (auto)', (await siteLoad({})).docs[0].x.includes('auto'));
siteReset(); globalThis.fetch = mk({ built: '2026-11-01', docs: [note('2026-11-02', 153, 'auto')] }, { built: '2026-12-14', docs: [note('2026-12-12', 274, 'site')] });
t('load: newer built wins (site)', (await siteLoad({})).docs[0].x.includes('site'));
siteReset(); globalThis.fetch = mk(404, { built: '2026-11-28', docs: [note('2026-11-02', 153, 'site')] });
t('load: auto missing -> site', (await siteLoad({})).docs[0].x.includes('site'));
siteReset(); globalThis.fetch = mk('down', 404);
let threw = false; try { await siteLoad({}); } catch (e) { threw = e.message === 'index'; }
t('load: both down and nothing before -> index error', threw);
siteReset(); globalThis.fetch = mk({ built: '2026-12-14', docs: [note('2026-12-12', 274, 'auto')] }, 404);
const first = await siteLoad({}); globalThis.fetch = mk('down', 'down');
const realNow = Date.now; Date.now = () => realNow() + 40 * 60 * 1000;   // 30분이 지나서 다시 받아야 하는데 둘 다 안 될 때
const again = await siteLoad({}); Date.now = realNow;
t('load: keeps the old list when refresh fails', again === first);
siteReset(); let asked = [];
globalThis.fetch = async (u) => { asked.push(String(u)); return J({ built: '2026-12-14', docs: [note('2026-12-12', 274, 'env')] }); };
await siteLoad({ SITE_INDEX: 'https://example.test/i.json' }); t('load: SITE_INDEX env used alone', asked.length === 1 && asked[0] === 'https://example.test/i.json');
globalThis.fetch = real;

// 실제 목록(ai-chat/site-index.json)으로도: 이름을 붙여 "최근"을 물으면 그 프로그램의 가장 새 패치노트가 들어와야 해요
import fs from 'node:fs';
const real2 = JSON.parse(fs.readFileSync(new URL('../../ai-chat/site-index.json', import.meta.url), 'utf8')), rix = siteBuild(real2);
for (const [q, u] of [['비콘폴 최근 업데이트가 뭐야?', '/games/beaconfall/'], ['스틱세움 최신 업데이트', '/games/stickseum/'], ['Fry Sheet 최근 바뀐 거', '/tools/sheet/']]) {
  const own = real2.docs.filter((d) => d.d && d.u === u).sort((a, b) => (a.d === b.d ? (b.n || 0) - (a.n || 0) : a.d < b.d ? 1 : -1));
  const got = sitePick(rix, q, 5);
  t('real index recent: ' + q, own.length > 0 && got.some((d) => d === own[0] || (d.t === own[0].t)));
}
const tl = sitePick(rix, 'Tools에 어떤 프로그램들이 있어?', 5), gl = sitePick(rix, '이 사이트에는 어떤 게임이 있어?', 5);
t('list: Tools question gives all tool intros', tl.length >= 10 && tl.every((d) => d.k) && tl.some((d) => d.u === '/tools/sheet/') && tl.every((d) => d.x.length <= 220));
t('list: games question gives many intros', gl.length >= 8 && gl.every((d) => d.k));
t('list: normal question unaffected', sitePick(rix, '비콘폴에 어떤 보스가 있어?', 5).length === 5);
t('real index has dates', real2.docs.filter((d) => d.d).length > 1000);

// quota.use (Taloric API 키 주인의 몫): 비밀값이 맞아야 하고, 채팅과 같은 줄에서 깎고, 몫이 차면 막아요
{
  const users = new Map();   // uid -> {n, micro, ip, anon}
  let dayTotal = 0;
  const fakeDb = {
    prepare(sql) {
      return { bind(...a) {
        const o = { sql, a,
          async first() {
            if (/INSERT INTO ai_user/.test(sql)) { const k = a[1]; const r = users.get(k) || { n: 0, micro: 0, ip: a[2], anon: 0 }; r.n += a[4]; r.anon = Math.max(r.anon, a[3]); users.set(k, r); return { n: r.n, micro: r.micro, anon: r.anon }; }
            if (/FROM ai_day/.test(sql)) return { before: 0, today: dayTotal, anon_today: 0, nu: 0, na: 0, ip_today: 0 };
            return null;
          },
          async run() { if (/UPDATE ai_user SET n = MAX/.test(sql)) { const r = users.get(a[1]); r.n = Math.max(0, r.n - 1); } return {}; } };
        return o;
      }, };
    },
    async batch(list) { for (const q of list) { if (q.sql && /UPDATE ai_user SET micro/.test(q.sql)) { const r = users.get(q.a[2]); r.micro = Math.max(0, r.micro + q.a[0]); dayTotal += q.a[0]; } } return []; }
  };
  const env = { DB: fakeDb, SVC_SECRET: 'secret-secret-secret', ANTHROPIC_API_KEY: 'x', USER_MAX_USD: '0.001', USER_FLOOR_USD: '0.001' };   // 몫 $0.001 = 한 번에 $0.0005 씩 두 번
  const mkReq = (secret) => new Request('https://x/', { method: 'POST', headers: secret ? { 'x-ff-svc': secret, origin: 'https://taloric.frenchfries777.com' } : { origin: 'https://taloric.frenchfries777.com' } });
  const uid = '11111111-2222-3333-4444-555555555555';
  t('svc: wrong or missing secret rejected', !svcAuthed(mkReq(''), env) && !svcAuthed(mkReq('secret-secret-secreX'), env) && !svcAuthed(mkReq('short'), env) && svcAuthed(mkReq('secret-secret-secret'), env));
  t('svc: no secret configured = off', !svcAuthed(mkReq('secret-secret-secret'), { DB: fakeDb }));
  t('svc: 403 without secret', (await quotaUse(mkReq(''), env, { uid, mode: 'check' })).status === 403);
  t('svc: 400 bad uid / mode', (await quotaUse(mkReq('secret-secret-secret'), env, { uid: 'nope', mode: 'check' })).status === 400 && (await quotaUse(mkReq('secret-secret-secret'), env, { uid, mode: 'x' })).status === 400);
  const go = async (mode) => quotaUse(mkReq('secret-secret-secret'), env, { uid, mode });
  t('svc: check does not charge', (await go('check')).status === 200 && [...users.values()][0].micro === 0);
  const r1 = await go('charge'); t('svc: charge 1 ok and deducts', r1.status === 200 && [...users.values()][0].micro === 500);
  t('svc: left is reported', Math.abs((await r1.json()).left - 0.5) < 0.01);
  t('svc: charge 2 ok', (await go('charge')).status === 200);
  const r3 = await go('check'); t('svc: share used up -> 429 day', r3.status === 429 && (await r3.json()).error === 'day');
  t('svc: blocked charge does not add a request', [...users.values()][0].n === 2);
  t('svc: same account as login token uid (hash)', users.size === 1);
}
console.log(bad ? bad + ' failed' : 'ok ' + ok); process.exit(bad ? 1 : 0);
