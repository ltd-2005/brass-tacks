/* Brass Tacks Plumbing Co. — page behaviour
   Plain JavaScript, no libraries. Every part is wrapped so one failure can't break the rest. */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const root = document.documentElement;
  root.classList.add('js');

  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  let calm = mq.matches;
  const onCalmChange = (e) => { calm = e.matches; Pipe.kick(); };
  if (mq.addEventListener) mq.addEventListener('change', onCalmChange);
  else if (mq.addListener) mq.addListener(onCalmChange);

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pad = (n) => String(n).padStart(2, '0');
  const money = (n) => '$' + Math.round(n).toLocaleString('en-US');
  const rint = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const safe = (name, fn) => { try { fn(); } catch (err) { console.warn('[brass-tacks] ' + name + ' failed', err); } };
  const replay = (el, cls) => { if (calm || !el) return; el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
  const isNight = (d = new Date()) => { const h = d.getHours(), w = d.getDay(); return w === 0 || w === 6 || h < 7 || h >= 18; };

  /* ---------- shared: rounded polyline -> path + samples ---------- */
  function rounded(pts, radius, sampleStep = 6) {
    const P = [];
    for (const p of pts) { const l = P[P.length - 1]; if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > .5) P.push(p); }
    const lens = [0], xs = [P[0][0]], ys = [P[0][1]], corners = [], segs = [];
    const f1 = (v) => v.toFixed(1);
    let d = `M${P[0][0].toFixed(1)} ${P[0][1].toFixed(1)}`;
    let cur = P[0].slice(), acc = 0;
    const pushLine = (to) => {
      const len = Math.hypot(to[0] - cur[0], to[1] - cur[1]);
      const n = Math.max(1, Math.ceil(len / sampleStep));
      for (let i = 1; i <= n; i++) { const t = i / n; xs.push(cur[0] + (to[0] - cur[0]) * t); ys.push(cur[1] + (to[1] - cur[1]) * t); lens.push(acc + len * t); }
      if (len > .5) segs.push({ d: `M${f1(cur[0])} ${f1(cur[1])} L${f1(to[0])} ${f1(to[1])}`, L0: acc, len, y0: Math.min(cur[1], to[1]), y1: Math.max(cur[1], to[1]) });
      acc += len; d += ` L${to[0].toFixed(1)} ${to[1].toFixed(1)}`; cur = to.slice();
    };
    const pushQuad = (c, to) => {
      const n = 10; let px = cur[0], py = cur[1], sub = 0; const sx = [], sy = [], sl = [];
      for (let i = 1; i <= n; i++) {
        const t = i / n, u = 1 - t;
        const x = u * u * cur[0] + 2 * u * t * c[0] + t * t * to[0];
        const y = u * u * cur[1] + 2 * u * t * c[1] + t * t * to[1];
        sub += Math.hypot(x - px, y - py); px = x; py = y; sx.push(x); sy.push(y); sl.push(sub);
      }
      for (let i = 0; i < n; i++) { xs.push(sx[i]); ys.push(sy[i]); lens.push(acc + sl[i]); }
      corners.push(acc + sub / 2);
      segs.push({ d: `M${f1(cur[0])} ${f1(cur[1])} Q${f1(c[0])} ${f1(c[1])} ${f1(to[0])} ${f1(to[1])}`, L0: acc, len: sub, y0: Math.min(cur[1], c[1], to[1]), y1: Math.max(cur[1], c[1], to[1]) });
      acc += sub; d += ` Q${c[0].toFixed(1)} ${c[1].toFixed(1)} ${to[0].toFixed(1)} ${to[1].toFixed(1)}`; cur = to.slice();
    };
    for (let i = 1; i < P.length - 1; i++) {
      const a = P[i - 1], b = P[i], c = P[i + 1];
      const l1 = Math.hypot(a[0] - b[0], a[1] - b[1]), l2 = Math.hypot(c[0] - b[0], c[1] - b[1]);
      const r = Math.min(radius, l1 / 2, l2 / 2);
      const p1 = [b[0] + (a[0] - b[0]) / l1 * r, b[1] + (a[1] - b[1]) / l1 * r];
      const p2 = [b[0] + (c[0] - b[0]) / l2 * r, b[1] + (c[1] - b[1]) / l2 * r];
      pushLine(p1); pushQuad(b, p2);
    }
    pushLine(P[P.length - 1]);
    return { d, lens, xs, ys, corners, segs, total: acc, pts: P };
  }

  // filled in by the Daybook scrolling module further down
  const ScrollNav = { to: null };

  /* ---------- rate (weekday / night) shared state ---------- */
  const Rate = {
    v: 'day', auto: false, subs: [],
    set(v, how) { this.v = v; this.subs.forEach((f) => f(v, how)); },
    on(f) { this.subs.push(f); }
  };

  /* ---------- headline: stop clipping once the slide-up intro is done ---------- */
  safe('headline', () => {
    $$('.hero .line').forEach((line) => {
      const open = () => line.classList.add('is-open');
      const inner = line.querySelector('.line__in');
      if (calm || !inner) { open(); return; }
      inner.addEventListener('animationend', open, { once: true });
      setTimeout(open, 2000); // safety net if the animation never reports back
    });
  });

  /* ---------- status bar + clock ---------- */
  safe('status', () => {
    const clock = $('#clock'), boardClock = $('#boardClock'), crew = $('#crew'), eta = $('#avgEta');
    const tick = () => {
      const d = new Date();
      clock.textContent = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit' });
      if (boardClock) boardClock.textContent = pad(d.getHours()) + ':' + pad(d.getMinutes());
      const night = isNight(d);
      const wobble = [0, 1, -1, 0, 2, -1][Math.floor(d.getMinutes() / 10) % 6];
      crew.textContent = (night ? 5 : 9) + ' vans';
      eta.textContent = ((night ? 34 : 26) + wobble) + ' min';
    };
    tick(); setInterval(() => { if (!document.hidden) tick(); }, 1000);

    const items = $$('#stCycle .st'); let i = 0;
    setInterval(() => { if (document.hidden || !items.length) return; items[i].classList.remove('is-on'); i = (i + 1) % items.length; items[i].classList.add('is-on'); }, 3200);
  });

  /* ---------- live dispatch board ---------- */
  safe('board', () => {
    const list = $('#boardRows'); if (!list) return;
    const AREAS = ['Larkhill', 'Old Quay', 'Northgate', 'Cedar Flats', 'Hollins Park', 'Saltmarsh', 'Ferry Point', 'Brindle Heights'];
    const JOBS = ['Burst pipe', 'Clogged drain', 'Water heater', 'Sewer backup', 'Leaking valve', 'Running toilet', 'Sump pump', 'Frozen line', 'Backflow test', 'Low pressure', 'Shower valve', 'Slab leak'];
    const rows = $$('.brow', list).map((el) => {
      const txt = el.querySelector('.brow__st').textContent;
      const stage = /fixed/i.test(txt) ? 2 : /site/i.test(txt) ? 1 : 0;
      const m = txt.match(/(\d+)/);
      return { el, van: el.querySelector('.brow__van').textContent, stage, eta: m ? +m[1] : 0 };
    });
    const setSt = (r, animate) => {
      const st = r.el.querySelector('.brow__st');
      st.className = 'brow__st ' + (r.stage === 0 ? 'st-road' : r.stage === 1 ? 'st-site' : 'st-done');
      st.textContent = r.stage === 0 ? `En route ${r.eta}m` : r.stage === 1 ? 'On site' : 'Fixed';
      if (animate) replay(st, 'flip');
    };
    const vansOut = $('#vansOut'), nextFree = $('#nextFree'), cpNow = $('#cpNow');
    const foot = () => {
      vansOut.textContent = rows.filter((r) => r.stage < 2).length;
      const nf = rint(4, 12); nextFree.textContent = nf + ' min';
      if (cpNow) cpNow.textContent = `Next free van in ${nf} min`;
    };
    let visible = true;
    if ('IntersectionObserver' in window) new IntersectionObserver((es) => { visible = es[0].isIntersecting; }).observe(list);

    setInterval(() => {
      if (!visible || document.hidden) return;
      rows.forEach((r) => { if (r.stage === 0) { r.eta -= rint(1, 3); if (r.eta <= 0) { r.stage = 1; r.eta = 0; setSt(r, true); } else setSt(r, false); } });
      const onSite = rows.filter((r) => r.stage === 1);
      if (onSite.length && Math.random() < .45) { const r = pick(onSite); r.stage = 2; setSt(r, true); }
      const done = rows.filter((r) => r.stage === 2);
      if (done.length && Math.random() < .55) {
        const old = done[0];
        const used = new Set(rows.map((r) => r.van));
        let van; do { van = pad(rint(1, 9)); } while (used.has(van) && used.size < 9);
        const li = document.createElement('li');
        li.className = 'brow is-new';
        li.innerHTML = `<span class="brow__van">${van}</span><span class="brow__area">${pick(AREAS)}</span><span class="brow__job">${pick(JOBS)}</span><span class="brow__st"></span>`;
        const nr = { el: li, van, stage: 0, eta: rint(9, 28) };
        setSt(nr, false);
        const finish = () => { old.el.remove(); };
        if (calm) finish();
        else {
          // take the leaving row out of the flow so the board keeps its height while it fades
          old.el.style.top = old.el.offsetTop + 'px';
          old.el.classList.add('is-out'); setTimeout(finish, 430);
        }
        rows.splice(rows.indexOf(old), 1); rows.unshift(nr);
        list.insertBefore(li, list.firstChild);
        setTimeout(() => li.classList.remove('is-new'), 1600);
      }
      foot();
    }, 2600);
    foot();
  });

  /* ---------- copy number ---------- */
  safe('copy', () => {
    $$('[data-copy]').forEach((b) => {
      const label = b.textContent;
      b.addEventListener('click', () => {
        const text = b.dataset.copy;
        const done = (ok) => { b.textContent = ok ? 'Copied' : text; setTimeout(() => { b.textContent = label; }, 1800); };
        const fallback = () => {
          const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
          ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;'; document.body.appendChild(ta); ta.select();
          let ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
          ta.remove(); done(ok);
        };
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => done(true), fallback);
          else fallback();
        } catch (e) { fallback(); }
      });
    });
  });

  /* ---------- scroll reveal ---------- */
  safe('reveal', () => {
    const els = $$('[data-reveal]');
    if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px', threshold: .06 });
    els.forEach((e) => io.observe(e));
    // safety net: never leave anything hidden for long
    setTimeout(() => els.forEach((e) => { const r = e.getBoundingClientRect(); if (r.top < innerHeight) e.classList.add('in'); }), 2500);
  });

  /* ---------- price board + rate toggle ---------- */
  safe('prices', () => {
    const sec = $('#prices');
    const rows = $$('#priceRows .pr').map((li) => {
      const day = li.dataset.day.split(',').map(Number), night = li.dataset.night.split(',').map(Number);
      return { li, day, night, cur: day.slice(), nums: $$('.n', li), price: $('.pr__price', li) };
    });
    const opts = $$('.rate__opt'), box = $('.rate'), note = $('#rateNote'), label = $('#pbRateLabel');
    let anim = 0;

    const render = (v, how) => {
      box.dataset.active = v; sec.dataset.rate = v;
      opts.forEach((o) => o.setAttribute('aria-pressed', String(o.dataset.rate === v)));
      label.textContent = v === 'day' ? 'Weekday price' : 'Night price';
      if (how === 'auto' && v === 'night') {
        const d = new Date();
        const when = d.toLocaleString('en-US', { weekday: 'long', hour: 'numeric', minute: '2-digit' });
        note.textContent = `It's ${when} where you are, so you're seeing night and weekend prices.`;
      } else {
        note.textContent = v === 'day' ? 'Showing weekday prices. Flip the switch for nights and weekends.' : 'Showing night and weekend prices. Same jobs, same ticket, crew out of bed.';
      }
      const start = performance.now();
      const from = rows.map((r) => r.cur.slice());
      cancelAnimationFrame(anim);
      if (calm || how === 'init' || how === 'auto') {
        rows.forEach((r) => { r.cur = r[v].slice(); r.nums[0].textContent = money(r.cur[0]); r.nums[1].textContent = money(r.cur[1]); });
        return;
      }
      rows.forEach((r, i) => setTimeout(() => replay(r.price, 'bump'), i * 45));
      const dur = 700;
      const frame = (t) => {
        let busy = false;
        rows.forEach((r, i) => {
          const local = clamp((t - start - i * 45) / dur, 0, 1);
          if (local < 1) busy = true;
          const e = 1 - Math.pow(1 - local, 3);
          for (let k = 0; k < 2; k++) {
            r.cur[k] = from[i][k] + (r[v][k] - from[i][k]) * e;
            r.nums[k].textContent = money(local >= 1 ? r[v][k] : r.cur[k]);
          }
        });
        if (busy) anim = requestAnimationFrame(frame);
        else rows.forEach((r) => { r.cur = r[v].slice(); });
      };
      anim = requestAnimationFrame(frame);
    };
    Rate.on(render);
    opts.forEach((o) => o.addEventListener('click', () => Rate.set(o.dataset.rate, 'user')));
    if (isNight()) { Rate.auto = true; Rate.set('night', 'auto'); } else Rate.set('day', 'init');
  });

  /* ---------- service area map ---------- */
  const TOWNS = [
    { id: 'larkhill', name: 'Larkhill', p: [250, 110], r: [[380, 320], [380, 190], [250, 190], [250, 110]], day: '20–30', night: '25–35', van: '03' },
    { id: 'oldquay', name: 'Old Quay', p: [470, 400], r: [[380, 320], [470, 320], [470, 400]], day: '10–20', night: '15–25', van: '02' },
    { id: 'cedar', name: 'Cedar Flats', p: [130, 260], r: [[380, 320], [130, 320], [130, 260]], day: '20–30', night: '25–35', van: '06' },
    { id: 'northgate', name: 'Northgate', p: [560, 80], r: [[380, 320], [560, 320], [560, 80]], day: '25–35', night: '30–40', van: '07' },
    { id: 'hollins', name: 'Hollins Park', p: [150, 520], r: [[380, 320], [380, 470], [150, 470], [150, 520]], day: '25–35', night: '30–40', van: '08' },
    { id: 'saltmarsh', name: 'Saltmarsh', p: [560, 556], r: [[380, 320], [380, 470], [560, 470], [560, 556]], day: '25–35', night: '30–45', van: '05', left: true },
    { id: 'ferry', name: 'Ferry Point', p: [830, 250], r: [[380, 320], [830, 320], [830, 250]], day: '30–40', night: '35–50', van: '04', top: true },
    { id: 'brindle', name: 'Brindle Heights', p: [90, 70], r: [[380, 320], [380, 190], [90, 190], [90, 70]], day: '35–45', night: '40–55', van: '09' }
  ];
  TOWNS.forEach((t) => { let L = 0; for (let i = 1; i < t.r.length; i++) L += Math.hypot(t.r[i][0] - t.r[i - 1][0], t.r[i][1] - t.r[i - 1][1]); t.mi = (L / 95).toFixed(1); });

  const MapUI = { select: () => {} };
  safe('map', () => {
    const svg = $('#map'); if (!svg) return;
    const NS = 'http://www.w3.org/2000/svg';
    const mk = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
    const base = $('#mapBase'), gRoute = $('#mapRoute'), gPins = $('#mapPins');

    // seeded random so the town looks the same for everyone
    let seed = 20417; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    const smooth = (pts, closed) => {
      let d = `M${pts[0][0]} ${pts[0][1]}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
        const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
        d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0]} ${p2[1]}`;
      }
      return closed ? d + ' Z' : d;
    };
    const BAY = [[548, 612], [596, 562], [648, 526], [700, 506], [762, 494], [832, 480], [912, 472]];
    const RIVER = [[740, -12], [716, 70], [746, 150], [722, 240], [728, 320], [744, 400], [724, 466], [700, 506]];
    const PARKS = [[34, 492, 92, 92], [300, 40, 100, 52]];

    // water
    mk('path', { d: smooth(RIVER), fill: 'none', stroke: '#141414', 'stroke-width': 42, 'stroke-linecap': 'round' }, base);
    mk('path', { d: smooth(RIVER), fill: 'none', stroke: '#3CD3E6', 'stroke-width': 35, 'stroke-linecap': 'round' }, base);
    mk('path', { d: smooth(RIVER), fill: 'none', stroke: '#7FE3EF', 'stroke-width': 2, 'stroke-dasharray': '10 14' }, base);
    const bayD = smooth(BAY) + ' L912 612 Z';
    mk('path', { d: bayD, fill: '#3CD3E6', stroke: '#141414', 'stroke-width': 3.5 }, base);
    mk('path', { d: bayD, fill: 'url(#p-water)' }, base);
    mk('ellipse', { cx: 492, cy: 584, rx: 62, ry: 20, fill: 'url(#p-marsh)', opacity: .55 }, base);

    // parks
    PARKS.forEach(([x, y, w, h]) => {
      mk('rect', { x, y, width: w, height: h, rx: 16, fill: '#C9F04A', stroke: '#141414', 'stroke-width': 3 }, base);
      for (let i = 0; i < 5; i++) mk('circle', { cx: x + 14 + rnd() * (w - 28), cy: y + 14 + rnd() * (h - 28), r: 6 + rnd() * 4, fill: '#8DC21F', stroke: '#141414', 'stroke-width': 2 }, base);
    });

    // roads: every route plus a few side streets
    const EXTRA = [
      [[40, 120], [690, 120]], [[640, 120], [640, 470]], [[560, 470], [640, 470]], [[250, 320], [250, 470]],
      [[470, 400], [640, 400]], [[830, 120], [830, 440]], [[770, 180], [880, 180]], [[40, 190], [90, 190]], [[130, 400], [380, 400]]
    ];
    const segs = [];
    TOWNS.forEach((t) => { for (let i = 1; i < t.r.length; i++) segs.push([t.r[i - 1], t.r[i]]); });
    EXTRA.forEach((s) => segs.push(s));
    const roadD = segs.map(([a, b]) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`).join('');

    // little city blocks, kept off roads, water, parks and pins
    const distSeg = (p, a, b) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1;
      const t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l, 0, 1);
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    };
    const inBay = (x, y) => { // shoreline is monotonic in x, so compare with the interpolated shore height
      if (x < BAY[0][0]) return false;
      for (let i = 1; i < BAY.length; i++) if (x <= BAY[i][0]) { const a = BAY[i - 1], b = BAY[i]; const sy = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); return y > sy - 16; }
      return y > BAY[BAY.length - 1][1] - 16;
    };
    const nearRiver = (x, y) => { for (let i = 1; i < RIVER.length; i++) if (distSeg([x, y], RIVER[i - 1], RIVER[i]) < 36) return true; return false; };
    const inPark = (x, y) => PARKS.some(([px, py, w, h]) => x > px - 16 && x < px + w + 16 && y > py - 16 && y < py + h + 16);
    const fills = ['#FFFDF8', '#FFFDF8', '#FFFDF8', '#FFFDF8', '#F7D27C', '#FFFDF8', '#C9D0F7', '#FFFDF8', '#FFB19F'];
    const blocks = mk('g', {}, base);
    for (let y = 24; y < 590; y += 34) {
      for (let x = 22; x < 890; x += 34) {
        const s = 19 + rnd() * 7, cx = x + rnd() * 5, cy = y + rnd() * 5;
        if (segs.some(([a, b]) => distSeg([cx, cy], a, b) < 9 + s / 2 + 2)) continue;
        if (inBay(cx, cy) || nearRiver(cx, cy) || inPark(cx, cy)) continue;
        if (TOWNS.some((t) => Math.hypot(t.p[0] - cx, t.p[1] - cy) < 24)) continue;
        if (Math.hypot(380 - cx, 320 - cy) < 34) continue;
        if (rnd() < .12) continue;
        mk('rect', { class: 'blk', x: (cx - s / 2).toFixed(1), y: (cy - s / 2).toFixed(1), width: s.toFixed(1), height: s.toFixed(1), rx: 3, fill: fills[Math.floor(rnd() * fills.length)] }, blocks);
      }
    }
    mk('path', { class: 'road-out', d: roadD }, base);
    mk('path', { class: 'road-in', d: roadD }, base);
    mk('path', { class: 'road-mid', d: 'M40 320L690 320M770 320L880 320' }, base);

    // bridge over the river
    const br = mk('g', {}, base);
    mk('rect', { x: 690, y: 306, width: 82, height: 28, rx: 3, fill: '#E2A72E', stroke: '#141414', 'stroke-width': 3 }, br);
    for (let x = 698; x < 770; x += 12) mk('path', { d: `M${x} 306v28`, stroke: '#141414', 'stroke-width': 1.6 }, br);
    mk('text', { x: 731, y: 298, 'text-anchor': 'middle', class: 'lbl-sm' }, br).textContent = 'Mill Bridge';

    // labels
    mk('text', { x: 790, y: 560, 'text-anchor': 'middle', class: 'lbl-water' }, base).textContent = 'KETTLE BAY';
    const rl = mk('text', { x: 0, y: 0, class: 'lbl-river', transform: 'translate(762 392) rotate(88)' }, base); rl.textContent = 'MILL RIVER';
    mk('text', { x: 350, y: 30, class: 'lbl-sm', 'text-anchor': 'middle' }, base).textContent = 'Larkhill Common';
    mk('text', { x: 46, y: 312, class: 'lbl-sm' }, base).textContent = 'Foundry Row';

    // compass
    const cmp = mk('g', { transform: 'translate(850 60)' }, base);
    mk('circle', { r: 26, fill: '#FFFDF8', stroke: '#141414', 'stroke-width': 3 }, cmp);
    mk('path', { d: 'M0 -20L7 2H-7Z', fill: '#FF5A36', stroke: '#141414', 'stroke-width': 2, 'stroke-linejoin': 'round' }, cmp);
    mk('path', { d: 'M0 20L7 2H-7Z', fill: '#FFFDF8', stroke: '#141414', 'stroke-width': 2, 'stroke-linejoin': 'round' }, cmp);
    mk('text', { y: -30, 'text-anchor': 'middle', class: 'lbl-sm' }, cmp).textContent = 'N';

    // scale bar
    const sc = mk('g', { transform: 'translate(24 578)' }, base);
    mk('rect', { width: 95, height: 8, fill: '#141414' }, sc);
    mk('rect', { x: 47.5, width: 47.5, height: 8, fill: '#FFFDF8', stroke: '#141414', 'stroke-width': 2 }, sc);
    mk('text', { x: 104, y: 8, class: 'lbl-sm' }, sc).textContent = '1 mile';

    // route layers
    const rOut = mk('path', { class: 'route-out' }, gRoute);
    const rIn = mk('path', { class: 'route-in' }, gRoute);
    const rDash = mk('path', { class: 'route-dash', opacity: 0 }, gRoute);
    const van = mk('g', { class: 'van' }, gRoute);
    mk('rect', { class: 'van-body', x: -15, y: -10, width: 30, height: 20, rx: 5 }, van);
    const vanTxt = mk('text', { class: 'van-txt', 'text-anchor': 'middle', y: 4 }, van);

    // shop
    const shop = mk('g', { transform: 'translate(380 320)' }, gPins);
    mk('rect', { x: -19, y: -19, width: 38, height: 38, rx: 8, fill: '#E2A72E', stroke: '#141414', 'stroke-width': 3.5 }, shop);
    mk('use', { href: '#i-logo', x: -12, y: -14, width: 24, height: 26 }, shop);
    mk('text', { x: 0, y: 36, 'text-anchor': 'middle', class: 'lbl-sm' }, shop).textContent = 'Our shop';

    // pins + buttons
    const townsBox = $('#towns');
    const datalist = $('#townList');
    const pins = {}, btns = {};
    TOWNS.forEach((t) => {
      const g = mk('g', { class: 'pin', tabindex: 0, role: 'button', 'aria-label': `${t.name}, ${t.day} minutes on weekdays` }, gPins);
      mk('circle', { cx: t.p[0], cy: t.p[1], r: 24, fill: 'transparent' }, g);
      const inner = mk('g', { class: 'pin__g' }, g);
      mk('circle', { class: 'pin__ring', cx: t.p[0], cy: t.p[1], r: 10 }, inner);
      mk('circle', { class: 'pin__dot', cx: t.p[0], cy: t.p[1], r: 10 }, inner);
      const tx = t.top ? mk('text', { class: 'lbl', x: t.p[0], y: t.p[1] - 20, 'text-anchor': 'middle' }, g)
        : mk('text', { class: 'lbl', x: t.left ? t.p[0] - 18 : t.p[0] + 18, y: t.p[1] + 5, 'text-anchor': t.left ? 'end' : 'start' }, g);
      tx.textContent = t.name;
      g.addEventListener('click', () => select(t, true));
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(t, true); } });
      pins[t.id] = g;

      const b = document.createElement('button');
      b.type = 'button'; b.className = 'town'; b.setAttribute('aria-pressed', 'false');
      b.innerHTML = `<b>${t.name}</b><small>${t.day} min · ${t.mi} mi</small>`;
      b.addEventListener('click', () => select(t, true));
      townsBox.appendChild(b); btns[t.id] = b;
      if (datalist) { const o = document.createElement('option'); o.value = t.name; datalist.appendChild(o); }
    });

    // ticket
    const tk = { box: $('#arrTicket'), no: $('#tkNo'), town: $('#tkTown'), mi: $('#tkMi'), day: $('#tkDay'), night: $('#tkNight'), van: $('#tkVan') };
    let ticketNo = 418, raf = 0, current = null;
    const markRate = (v) => $$('.tk-rate').forEach((r) => r.classList.toggle('is-active', r.dataset.rate === v));
    Rate.on(markRate); markRate(Rate.v);

    function select(t, animate) {
      current = t;
      Object.values(pins).forEach((p) => p.classList.remove('is-on'));
      pins[t.id].classList.add('is-on');
      Object.entries(btns).forEach(([id, b]) => b.setAttribute('aria-pressed', String(id === t.id)));
      const R = rounded(t.r, 14, 4);
      [rOut, rIn, rDash].forEach((p) => p.setAttribute('d', R.d));
      vanTxt.textContent = t.van;
      tk.no.textContent = 'No. ' + pad(Math.floor(ticketNo / 100)) + pad(ticketNo % 100); ticketNo++;
      tk.town.textContent = t.name; tk.mi.textContent = t.mi + ' mi'; tk.day.textContent = t.day + ' min'; tk.night.textContent = t.night + ' min';
      tk.van.textContent = 'Van ' + t.van;
      if (animate) replay(tk.box, 'print');
      const sc = $('#mapScroll');
      if (sc && sc.scrollWidth > sc.clientWidth + 4) {
        const xs = t.r.map((p) => p[0]); const mid = (Math.min(...xs) + Math.max(...xs)) / 2 * (svg.clientWidth / 900);
        const left = clamp(mid - sc.clientWidth / 2, 0, sc.scrollWidth - sc.clientWidth);
        try { sc.scrollTo({ left, behavior: animate && !calm ? 'smooth' : 'auto' }); } catch (e) { sc.scrollLeft = left; }
      }
      cancelAnimationFrame(raf);
      const L = R.total;
      const placeVan = (len) => {
        let i = 0; while (i < R.lens.length - 1 && R.lens[i + 1] < len) i++;
        const a = R.lens[i], b = R.lens[Math.min(i + 1, R.lens.length - 1)], f = b > a ? (len - a) / (b - a) : 0;
        const x = R.xs[i] + (R.xs[Math.min(i + 1, R.xs.length - 1)] - R.xs[i]) * f;
        const y = R.ys[i] + (R.ys[Math.min(i + 1, R.ys.length - 1)] - R.ys[i]) * f;
        van.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      };
      if (!animate || calm) {
        [rOut, rIn].forEach((p) => { p.style.strokeDasharray = 'none'; p.style.strokeDashoffset = 0; });
        rDash.setAttribute('opacity', 1); placeVan(L); return;
      }
      rDash.setAttribute('opacity', 0);
      [rOut, rIn].forEach((p) => { p.style.strokeDasharray = `${L} ${L + 20}`; p.style.strokeDashoffset = L; });
      const start = performance.now(), dur = 600 + L * 1.5;
      const frame = (now) => {
        const k = clamp((now - start) / dur, 0, 1), e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        [rOut, rIn].forEach((p) => { p.style.strokeDashoffset = L * (1 - e); });
        placeVan(L * e);
        if (k < 1) raf = requestAnimationFrame(frame); else rDash.setAttribute('opacity', 1);
      };
      raf = requestAnimationFrame(frame);
    }
    MapUI.select = select;
    select(TOWNS[0], false);
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) { io.disconnect(); setTimeout(() => select(current || TOWNS[0], true), 350); } }, { threshold: .45 });
      io.observe(svg);
    }
  });

  /* ---------- customer reviews: filter + rating summary ---------- */
  safe('reviews', () => {
    const stubs = $$('#stubs .stub'), btns = $$('.rfilter__b');
    const avgEl = $('#rAvg'), starsEl = $('#rStars'), countEl = $('#rCount'), bars = $$('#rBars li');
    const over = $('#tallyOver'), under = $('#tallyUnder');
    if (!stubs.length || !avgEl) return;
    const summarize = (list) => {
      const n = list.length;
      const avg = n ? list.reduce((a, s) => a + Number(s.dataset.stars), 0) / n : 0;
      avgEl.textContent = avg.toFixed(1);
      starsEl.style.setProperty('--pct', (avg / 5 * 100).toFixed(0) + '%');
      starsEl.setAttribute('aria-label', `${avg.toFixed(1)} out of 5 stars`);
      countEl.textContent = n;
      bars.forEach((li) => {
        const c = list.filter((s) => Number(s.dataset.stars) === Number(li.dataset.star)).length;
        li.querySelector('s').style.width = (n ? c / n * 100 : 0) + '%';
        li.querySelector('em').textContent = c;
      });
      let o = 0, u = 0;
      list.forEach((s) => { const d = $('.stub__nums', s); const diff = Number(d.dataset.p) - Number(d.dataset.q); if (diff > 0) o += diff; else u -= diff; });
      over.textContent = money(o); under.textContent = money(u);
    };
    btns.forEach((b) => b.addEventListener('click', () => {
      const kind = b.dataset.kind, shown = [];
      btns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      stubs.forEach((s) => {
        const on = kind === 'all' || s.dataset.kind === kind;
        s.hidden = !on;
        if (on) { shown.push(s); s.classList.add('in'); replay(s, 'pop'); }
      });
      const sc = $('#stubs'); if (sc.scrollLeft) sc.scrollLeft = 0;
      summarize(shown);
    }));
    summarize(stubs);
  });

  /* ---------- stamps + signature ---------- */
  safe('stamps', () => {
    const stamps = $$('.stamp'), lic = $('#license'), sig = $('.sig__path');
    if (sig && sig.getTotalLength) sig.style.setProperty('--len', Math.ceil(sig.getTotalLength() + 4));
    const go = () => {
      stamps.forEach((s, i) => setTimeout(() => {
        s.classList.add('slam');
        setTimeout(() => replay(s.closest('.pcard'), 'hit'), 300);
      }, calm ? 0 : 140 + i * 330));
      setTimeout(() => lic.classList.add('signed'), calm ? 0 : 900);
    };
    if (!('IntersectionObserver' in window)) { go(); return; }
    const io = new IntersectionObserver((es) => { if (es[0].isIntersecting) { io.disconnect(); go(); } }, { threshold: .25 });
    io.observe($('#stamps'));
  });

  /* ---------- quote form ---------- */
  safe('form', () => {
    const form = $('#qform'), sel = $('#q-job'), where = $('#q-where'), hint = $('#whereHint');
    const drop = $('#drop'), file = $('#q-photo'), thumbs = $('#thumbs'), err = $('#formError');
    const receipt = $('#receipt'), rcRows = $('#rcRows'), rcNo = $('#rcNo');
    const JOBS = {
      home: ['Burst or leaking pipe', 'Clogged drain', 'Toilet problem', 'Water heater', 'Sewer backup', 'Faucet or valve', 'Sump pump', 'Something else'],
      building: ['Leak in a unit or riser', 'Main sewer or stack backup', 'Backflow test', 'Boiler or hot water plant', 'Tenant repair list', 'Maintenance plan', 'Something else'],
      industrial: ['Process line leak', 'Backflow and cross-connection', 'Boiler and steam piping', 'Planned shutdown work', 'Maintenance contract', 'Something else']
    };
    const fill = (type) => { sel.innerHTML = JOBS[type].map((j) => `<option>${j}</option>`).join(''); };
    fill('home');
    $$('input[name="client"]').forEach((r) => r.addEventListener('change', () => fill(r.value)));

    // three-way entry from the hero
    $$('[data-client]').forEach((b) => b.addEventListener('click', () => {
      const r = $('#c-' + b.dataset.client); r.checked = true; fill(r.value);
      if (ScrollNav.to) ScrollNav.to('quote'); else $('#quote').scrollIntoView({ block: 'start' });
      setTimeout(() => sel.focus({ preventScroll: true }), calm ? 0 : 700);
    }));

    // service-area checker
    const check = () => {
      const q = where.value.trim().toLowerCase();
      hint.classList.remove('ok', 'far');
      if (q.length < 3) { hint.textContent = "We'll check it against our map."; return; }
      const t = TOWNS.find((x) => q.includes(x.name.toLowerCase()) || x.name.toLowerCase().startsWith(q));
      if (t) { hint.classList.add('ok'); hint.textContent = `We cover ${t.name}. Weekday arrival ${t.day} min, no trip fee.`; }
      else { hint.classList.add('far'); hint.textContent = "Not on our map yet. Send it anyway and we'll tell you straight away if we can come."; }
    };
    where.addEventListener('input', check);

    // photos
    let photos = [];
    const draw = () => {
      thumbs.innerHTML = '';
      photos.forEach((p, i) => {
        const d = document.createElement('div'); d.className = 'thumb'; d.style.transform = `rotate(${[-4, 3, -2, 5][i % 4]}deg)`;
        d.innerHTML = `<img alt="Photo ${i + 1} you added" src="${p.url}"><button type="button" aria-label="Remove photo ${i + 1}">×</button>`;
        d.querySelector('button').addEventListener('click', () => { URL.revokeObjectURL(p.url); photos.splice(i, 1); draw(); });
        thumbs.appendChild(d);
      });
    };
    const add = (list) => {
      Array.from(list || []).filter((f) => /^image\//.test(f.type)).forEach((f) => { if (photos.length < 4) photos.push({ f, url: URL.createObjectURL(f) }); });
      draw();
    };
    file.addEventListener('change', () => { add(file.files); file.value = ''; });
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('is-over'); }));
    drop.addEventListener('drop', (e) => add(e.dataTransfer && e.dataTransfer.files));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const phone = $('#q-phone'), desc = $('#q-desc');
      const probs = [];
      [where, phone].forEach((f) => f.classList.remove('is-bad'));
      if (where.value.trim().length < 2) { probs.push('where the job is'); where.classList.add('is-bad'); }
      if (phone.value.replace(/\D/g, '').length < 7) { probs.push('a phone number we can text the price to'); phone.classList.add('is-bad'); }
      if (!desc.value.trim() && !photos.length) { probs.push('a photo or a few words about the problem'); }
      if (probs.length) {
        err.hidden = false; err.textContent = 'Almost there. Please add ' + (probs.length > 1 ? probs.slice(0, -1).join(', ') + ' and ' + probs[probs.length - 1] : probs[0]) + '.';
        replay(form, 'hit'); return;
      }
      err.hidden = true;
      const client = { home: 'A home', building: 'A building', industrial: 'A plant or warehouse' }[form.client.value];
      const rows = [['For', client], ['Problem', sel.value], ['Where', where.value.trim()], ['How soon', form.urgency.value], ['Photos', photos.length ? photos.length + ' attached' : 'None'], ['Name', $('#q-name').value.trim() || 'Not given']];
      rcRows.innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd></dd></div>`).join('');
      $$('dd', rcRows).forEach((dd, i) => { dd.textContent = rows[i][1]; });
      rcNo.textContent = 'BT-' + rint(1000, 9999);
      form.hidden = true; receipt.hidden = false; receipt.focus({ preventScroll: true });
    });
    $('#rcAgain').addEventListener('click', () => {
      form.reset(); fill('home'); photos.forEach((p) => URL.revokeObjectURL(p.url)); photos = []; draw(); check();
      receipt.hidden = true; form.hidden = false; where.focus();
    });
  });

  /* ---------- pegboard tools react to scrolling ---------- */
  safe('tools', () => {
    const box = $('.tools'); if (!box) return;
    $$('.tool', box).forEach((t) => t.style.setProperty('--k', t.dataset.swing || 1));
    let lastY = scrollY, timer = 0;
    addEventListener('scroll', () => {
      if (calm) return;
      const dy = scrollY - lastY; lastY = scrollY;
      if (scrollY > innerHeight * 1.4) return;
      box.style.setProperty('--kick', clamp(dy * .7, -18, 18).toFixed(1) + 'deg');
      clearTimeout(timer); timer = setTimeout(() => box.style.setProperty('--kick', '0deg'), 90);
    }, { passive: true });
  });

  /* ---------- THE PIPE ---------- */
  const Pipe = (() => {
    const svg = $('#pipe'), NS = 'http://www.w3.org/2000/svg', foot = $('#foot');
    let S = null, raf = 0, last = 0, prime = 0;
    const mk = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };

    function build() {
      const body = document.body, br = body.getBoundingClientRect();
      const W = root.clientWidth, H = body.offsetHeight;
      const small = W < 760;
      const pw = small ? 14 : 20, brassW = small ? 9 : 14, ch = small ? 5 : 8, rad = small ? 18 : 30;
      const wrapEl = $('#prices .wrap'), wr = wrapEl.getBoundingClientRect(), cs = getComputedStyle(wrapEl);
      const innerL = wr.left - br.left + parseFloat(cs.paddingLeft), innerR = wr.right - br.left - parseFloat(cs.paddingRight);
      const gl = innerL, gr = W - innerR;
      const xL = gl < 112 ? gl / 2 : gl - 48, xR = W - (gr < 112 ? gr / 2 : gr - 48);
      const seams = $$('[data-seam]').map((el) => ({ el, y: el.getBoundingClientRect().top - br.top }));
      // the caution tape sits on the first seam, so that crossing runs just below it
      const tape = $('.tape__band');
      if (tape && seams[0]) { const tb = tape.getBoundingClientRect().bottom - br.top; if (tb > seams[0].y - 4) seams[0].y = tb + (small ? 30 : 44); }
      const slab = $('#slab'), sr = slab.getBoundingClientRect();
      const fin = $('#faucetInlet').getBoundingClientRect();
      let side = seams.length % 2 ? 'L' : 'R';
      slab.dataset.exit = side === 'L' ? 'l' : 'r';
      const X = (s) => (s === 'L' ? xL : xR);
      const sy = sr.top - br.top + sr.height / 2;
      const pts = [[side === 'L' ? sr.left - br.left : sr.right - br.left, sy], [X(side), sy]];
      seams.forEach((s) => { pts.push([X(side), s.y]); side = side === 'L' ? 'R' : 'L'; pts.push([X(side), s.y]); });
      const fy = fin.top - br.top + fin.height / 2;
      pts.push([X(side), fy]); pts.push([fin.left - br.left, fy]);

      const R = rounded(pts, rad, 6);
      svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.textContent = '';
      const g = mk('g', {}, svg);
      mk('path', { class: 'p-out', d: R.d, 'stroke-width': pw }, g);
      mk('path', { class: 'p-body', d: R.d, 'stroke-width': brassW }, g);
      const hi = small ? 3.2 : 5.2;
      mk('path', { class: 'p-hi', d: R.d, 'stroke-width': small ? 1.2 : 2, transform: `translate(${-hi} ${-hi})`, opacity: .9 }, g);
      mk('path', { class: 'p-water', d: R.d, 'stroke-width': ch }, g);
      // The sparkle and the "still empty" overlay change all the time. As one page-long path,
      // every change repainted a strip as tall as the whole page. In short pieces, a change
      // repaints only its own piece, and pieces off screen don't animate at all.
      const sg = mk('g', {}, g), eg = mk('g', {}, g);
      const pieces = R.segs.map((sgm) => {
        let spark = null;
        if (!calm) {
          spark = mk('path', { class: 'p-spark', d: sgm.d, 'stroke-width': ch * .38, 'stroke-dasharray': '3 27' }, sg);
          // keep the dash rhythm continuous from one piece to the next
          spark.style.animationDelay = (((sgm.L0 % 30) / 30) * .7 - .7).toFixed(3) + 's';
        }
        const empty = mk('path', { class: 'p-empty', d: sgm.d, 'stroke-width': ch + .6 }, eg);
        return { ...sgm, spark, empty, run: false, dash: '' };
      });

      // couplings along the long vertical runs
      const cg = mk('g', {}, svg);
      for (let i = 1; i < R.pts.length; i++) {
        const a = R.pts[i - 1], b = R.pts[i];
        if (Math.abs(a[0] - b[0]) > 1 || b[1] - a[1] < 300) continue;
        for (let y = a[1] + 150; y < b[1] - 120; y += 440) {
          mk('rect', { class: 'p-coup', x: a[0] - pw / 2 - 4, y: y - 8, width: pw + 8, height: 16, rx: 3 }, cg);
          mk('circle', { class: 'p-bolt', cx: a[0] - pw / 2 - 0.5, cy: y, r: 1.8 }, cg);
          mk('circle', { class: 'p-bolt', cx: a[0] + pw / 2 + 0.5, cy: y, r: 1.8 }, cg);
        }
      }
      // numbered joints: corner index 0 is the first elbow after the phone; then 2 corners per seam
      const jg = mk('g', {}, svg);
      const joints = seams.map((s, i) => {
        const cornerIdx = 1 + i * 2 + 1; // the elbow where the pipe turns down into section i
        const p = R.pts[2 + i * 2 + 1] || R.pts[R.pts.length - 1];
        const gj = mk('g', { class: 'jt' }, jg);
        mk('circle', { cx: p[0], cy: p[1], r: small ? 12 : 17 }, gj);
        const t = mk('text', { x: p[0], y: p[1] + 0.5 }, gj); t.textContent = pad(i + 1);
        if (small) t.style.fontSize = '9px';
        return { g: gj, sec: s.el, len: R.corners[cornerIdx] != null ? R.corners[cornerIdx] : R.total, on: false };
      });
      const front = mk('circle', { class: 'p-front', r: small ? 4.5 : 7, cx: 0, cy: 0, opacity: 0 }, svg);

      const old = S;
      S = { R, L: R.total, pieces, front, joints, f: old ? Math.min(old.f, R.total) : 0, firstRun: R.corners[0] || 0, frontOn: null, pour: null, view: '' };
      if (old) { S.f = old.f; }
      prime = prime ? S.firstRun + 140 : 0;
      paint(S.f);
    }

    const lenAtY = (ty) => {
      const ys = S.R.ys, lens = S.R.lens;
      if (ty <= ys[0]) return 0;
      let lo = 0, hi = ys.length - 1;
      if (ty >= ys[hi]) return S.L;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (ys[mid] <= ty) lo = mid; else hi = mid - 1; }
      const n = Math.min(lo + 1, ys.length - 1);
      if (ys[n] > ys[lo]) return lens[lo] + (lens[n] - lens[lo]) * (ty - ys[lo]) / (ys[n] - ys[lo]);
      return lens[lo];
    };
    const pointAt = (len) => {
      const lens = S.R.lens; let lo = 0, hi = lens.length - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lens[mid] <= len) lo = mid; else hi = mid - 1; }
      const n = Math.min(lo + 1, lens.length - 1), f = lens[n] > lens[lo] ? (len - lens[lo]) / (lens[n] - lens[lo]) : 0;
      return [S.R.xs[lo] + (S.R.xs[n] - S.R.xs[lo]) * f, S.R.ys[lo] + (S.R.ys[n] - S.R.ys[lo]) * f];
    };

    function paint(f) {
      const L = S.L, fl = clamp(f, 0, L);
      // only the piece the water is filling right now gets a new dash; the rest keep theirs
      for (const pc of S.pieces) {
        const local = clamp(fl - pc.L0, 0, pc.len);
        const dash = local >= pc.len - .05 ? 'full' : local <= .05 ? 'none' : `0 ${local.toFixed(1)} ${(pc.len - local + 4).toFixed(1)} ${(pc.len + 20).toFixed(1)}`;
        if (dash === pc.dash) continue;
        pc.dash = dash;
        if (dash === 'full') pc.empty.style.visibility = 'hidden';
        else { pc.empty.style.visibility = ''; if (dash === 'none') pc.empty.removeAttribute('stroke-dasharray'); else pc.empty.setAttribute('stroke-dasharray', dash); }
      }
      // the water front is a small circle moved with a transform: no geometry to rebuild
      const on = fl > 1 && fl < L - 2;
      if (on) { const p = pointAt(fl); S.front.setAttribute('transform', `translate(${p[0].toFixed(1)} ${p[1].toFixed(1)})`); }
      if (on !== S.frontOn) { S.frontOn = on; S.front.setAttribute('opacity', on ? 1 : 0); }
      S.joints.forEach((j) => {
        const lit = fl >= j.len - 2;
        if (lit !== j.on) { j.on = lit; j.g.classList.toggle('lit', lit); j.sec.classList.toggle('is-lit', lit); }
      });
      const pour = fl >= L - 3;
      if (pour !== S.pour) { S.pour = pour; foot.classList.toggle('pour', pour); }
    }

    // sparkle only runs on the pieces near the screen
    function sparkView() {
      if (!S || calm) return;
      const top = scrollY - 400, bot = scrollY + innerHeight + 400;
      const key = Math.round(top / 100) + ':' + Math.round(bot / 100);
      if (key === S.view) return; S.view = key;
      for (const pc of S.pieces) {
        const run = pc.y1 >= top && pc.y0 <= bot;
        if (run !== pc.run && pc.spark) { pc.run = run; pc.spark.classList.toggle('run', run); }
      }
    }

    function target() {
      if (innerHeight + scrollY >= root.scrollHeight - 6) return S.L;
      return Math.max(lenAtY(scrollY + innerHeight * .64), prime);
    }

    function step(t) {
      raf = 0; if (!S) return;
      sparkView();
      const goal = target();
      if (calm) { S.f = goal; paint(S.f); last = 0; return; }
      const dt = last ? Math.min(64, t - last) : 16.7; last = t;
      const k = 1 - Math.pow(1 - .085, dt / 16.7);
      S.f += (goal - S.f) * k;
      if (Math.abs(goal - S.f) < .6) { S.f = goal; paint(S.f); last = 0; return; }
      paint(S.f);
      raf = requestAnimationFrame(step);
    }
    const kick = () => { if (S && !raf) raf = requestAnimationFrame(step); };

    let tmr = 0, lastSize = '';
    const rebuild = () => {
      clearTimeout(tmr);
      tmr = setTimeout(() => {
        const size = root.clientWidth + 'x' + document.body.offsetHeight;
        if (size === lastSize) return;
        lastSize = size; safe('pipe-build', build); if (S) S.view = ''; kick();
      }, 120);
    };

    return {
      init() {
        safe('pipe-build', build);
        lastSize = root.clientWidth + 'x' + document.body.offsetHeight;
        addEventListener('scroll', kick, { passive: true });
        addEventListener('resize', rebuild);
        if ('ResizeObserver' in window) new ResizeObserver(rebuild).observe(document.body);
        const force = () => { lastSize = ''; rebuild(); };
        if (document.fonts && document.fonts.ready) document.fonts.ready.then(force);
        addEventListener('load', force);
        // prime the pipe: water rushes out of the phone number once the intro settles
        setTimeout(() => { if (S) { prime = S.firstRun + 140; kick(); } }, calm ? 0 : 1700);
        kick();
      },
      kick
    };
  })();
  safe('pipe', () => Pipe.init());

  /* ---------- faucet: the stream stops on the top edge of the letters below it ---------- */
  safe('faucet', () => {
    const faucet = $('#faucet'), stream = $('.stream', faucet), spans = $$('#footName span');
    if (!faucet || !stream || !spans.length) return;
    const ctx = document.createElement('canvas').getContext('2d');
    const place = () => {
      const sr = stream.getBoundingClientRect();
      if (!sr.width) return;
      const x = sr.left + sr.width / 2, top = sr.top;
      let best = null;
      spans.forEach((sp) => {
        const range = document.createRange();
        range.selectNodeContents(sp);
        const r = range.getBoundingClientRect(); // the text itself, not the whole block
        if (x < r.left || x > r.right) return;
        const cs = getComputedStyle(sp);
        ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const m = ctx.measureText(sp.textContent.toUpperCase());
        // the range box is the font's ascent + descent; the capitals start lower than that
        const capTop = m.fontBoundingBoxAscent ? r.top + (m.fontBoundingBoxAscent - m.actualBoundingBoxAscent) : r.top + r.height * .14;
        if (capTop > top + 4 && (best === null || capTop < best)) best = capTop;
      });
      if (best !== null) faucet.style.setProperty('--fall', Math.round(best - top) + 'px');
    };
    let t = 0;
    const later = () => { clearTimeout(t); t = setTimeout(place, 80); };
    place();
    addEventListener('resize', later);
    addEventListener('load', later);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);
    if ('ResizeObserver' in window) new ResizeObserver(later).observe($('#foot'));
  });

  /* ---------- pause looping animations that are off screen ---------- */
  safe('offscreen', () => {
    if (!('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle('is-off', !e.isIntersecting)), { rootMargin: '200px 0px' });
    $$('.hero, .tape, .sec, .foot').forEach((el) => io.observe(el));
    // and when the tab is hidden, nothing needs to tick
    document.addEventListener('visibilitychange', () => root.classList.toggle('is-hidden', document.hidden));
  });

  /* ---------- Daybook scrolling: smooth wheel, section jumps, scroll spy ----------
     Ported from Đạt's Daybook app (smooth-scroll.ts + scroll-spy.ts) to plain JavaScript.
     No CSS scroll-behavior: smooth anywhere, because it fights both the glide and the jump. */
  safe('scroll', () => {
    const SPEED = 1.5;                                   // one dial for how fast jumps move
    const ms = (m) => Math.round(m / SPEED);
    const LERP = 0.15;                                   // wheel glide: settles in about half a second
    const NAV = ['top', 'prices', 'how', 'area', 'reviews', 'promise', 'quote', 'foot'];
    const has = (id) => NAV.includes(id) && document.getElementById(id);
    const setTop = (el, top) => { el.scrollTop = top; };
    const page = () => document.scrollingElement || root;

    /* -- active section + nav pill -- */
    let active = NAV[0];
    const list = $('.navlinks');
    const links = $$('.topnav a[href^="#"]').filter((a) => !a.classList.contains('logo'));
    let pill = null;
    if (list) { pill = document.createElement('li'); pill.className = 'navpill'; pill.setAttribute('aria-hidden', 'true'); list.appendChild(pill); }
    const paintNav = () => {
      let target = null;
      links.forEach((a) => {
        const on = a.getAttribute('href') === '#' + active;
        if (on) { a.setAttribute('aria-current', 'location'); if (list && list.contains(a)) target = a; }
        else a.removeAttribute('aria-current');
      });
      if (!pill) return;
      if (!target) { pill.style.opacity = '0'; return; }
      pill.style.opacity = '1';
      const li = target.parentElement;
      pill.style.width = li.offsetWidth + 'px';
      pill.style.transform = `translateX(${li.offsetLeft}px)`;
    };
    const setActive = (id) => { if (id === active) return; active = id; paintNav(); };
    addEventListener('resize', paintNav);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(paintNav);

    /* -- section jump -- */
    const topbar = () => {
      const bar = $('#status'); if (!bar) return 0;
      return bar.offsetHeight + (parseFloat(getComputedStyle(bar).top) || 0);
    };
    const sectionTop = (id) => {
      const el = document.getElementById(id);
      const max = root.scrollHeight - innerHeight;
      if (!el || id === NAV[0]) return 0;
      return Math.max(0, Math.min(max, scrollY + el.getBoundingClientRect().top - topbar()));
    };
    // Daybook's one curve, cubic-bezier(0.65, 0, 0.35, 1), solved for y at time x.
    const ease = (x) => {
      const x1 = .65, y1 = 0, x2 = .35, y2 = 1;
      const bx = (t) => 3 * (1 - t) * (1 - t) * t * x1 + 3 * (1 - t) * t * t * x2 + t * t * t;
      const by = (t) => 3 * (1 - t) * (1 - t) * t * y1 + 3 * (1 - t) * t * t * y2 + t * t * t;
      let lo = 0, hi = 1, t = x;
      for (let i = 0; i < 24; i++) { t = (lo + hi) / 2; if (bx(t) < x) lo = t; else hi = t; }
      return by(t);
    };
    let jumping = null, jraf = 0, stopJump = null;
    function toSection(id, opts = {}) {
      if (stopJump) stopJump();
      setActive(id);
      const from = scrollY;
      if (opts.instant || calm || Math.abs(sectionTop(id) - from) < 2) { setTop(page(), sectionTop(id)); spyNow(); return; }
      // Longer trips take a little longer but never drag: 0.45s to 0.8s at 1x, through the speed dial.
      const dur = ms(Math.min(800, 450 + Math.abs(sectionTop(id) - from) * 0.05));
      const start = performance.now();
      jumping = id;
      const end = () => {
        cancelAnimationFrame(jraf); jumping = null; stopJump = null;
        removeEventListener('wheel', end); removeEventListener('touchstart', end); removeEventListener('keydown', end);
        dispatchEvent(new Event('bt:jumped'));
      };
      stopJump = end;
      // Any wheel, touch or key from the visitor takes over straight away.
      addEventListener('wheel', end, { passive: true });
      addEventListener('touchstart', end, { passive: true });
      addEventListener('keydown', end);
      const frame = (now) => {
        const p = Math.min(1, (now - start) / dur);
        const to = sectionTop(id); // re-measure every frame in case the layout is still settling
        setTop(page(), from + (to - from) * ease(p));
        if (p < 1) jraf = requestAnimationFrame(frame); else end();
      };
      jraf = requestAnimationFrame(frame);
    }
    ScrollNav.to = toSection;

    /* -- scroll spy: nav highlight and the address follow the section on screen -- */
    let sraf = 0, hash = location.hash.replace(/^#/, '');
    let tops = null, barH = 0, docH = 0;
    const measure = () => {
      barH = topbar(); docH = root.scrollHeight;
      tops = NAV.map((n) => { const el = document.getElementById(n); return el ? el.getBoundingClientRect().top + scrollY : Infinity; });
    };
    const remeasure = () => { tops = null; };
    function spyNow() {
      sraf = 0;
      if (jumping) return;
      if (!tops) measure();
      const line = scrollY + barH + (innerHeight - barH) * 0.35;
      const atEnd = scrollY + innerHeight >= docH - 2;
      let id = NAV[0];
      NAV.forEach((n, i) => { if (tops[i] <= line) id = n; });
      if (scrollY < 4) id = NAV[0];
      else if (atEnd) id = NAV[NAV.length - 1];
      setActive(id);
      const want = id === NAV[0] ? '' : id;
      if (want !== hash) {
        hash = want;
        try { history.replaceState(history.state, '', want ? '#' + want : location.pathname + location.search); } catch (e) { /* frame may refuse */ }
      }
    }
    const spy = () => { if (!sraf) sraf = requestAnimationFrame(spyNow); };
    addEventListener('scroll', spy, { passive: true });
    addEventListener('resize', () => { remeasure(); spy(); });
    addEventListener('bt:jumped', spy);
    addEventListener('load', () => { remeasure(); spy(); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { remeasure(); spy(); });
    if ('ResizeObserver' in window) new ResizeObserver(() => { remeasure(); spy(); }).observe(document.body);

    /* -- any link to a section glides there instead of jumping -- */
    document.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target && e.target.closest ? e.target.closest('a[href^="#"]') : null;
      if (!a || a.getAttribute('target')) return;
      const id = a.getAttribute('href').slice(1) || 'top';
      if (!has(id)) return;
      e.preventDefault(); e.stopPropagation(); a.blur();
      toSection(id);
    }, true);

    // Opening the page at #section lands there; a new #section in the address glides there.
    addEventListener('hashchange', () => { const id = location.hash.slice(1); if (has(id) && id !== active) toSection(id); });
    const landing = location.hash.slice(1);
    if (has(landing) && landing !== 'top') {
      toSection(landing, { instant: true });
      requestAnimationFrame(() => toSection(landing, { instant: true }));
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (scrollY < 4 || active === landing) toSection(landing, { instant: true }); });
    }
    spyNow(); paintNav();

    /* -- smooth wheel: real mouse-wheel notches glide; trackpads and touch stay native -- */
    const isNotch = (e) => e.deltaMode !== 0 || (Math.abs(e.deltaY) >= 40 && Number.isInteger(e.deltaY) && e.deltaX === 0);
    const canScroll = (el, dir) => {
      if (el === page()) {
        if (root.style.overflow === 'hidden' || document.body.style.overflow === 'hidden') return false;
      } else {
        const oy = getComputedStyle(el).overflowY;
        if (oy !== 'auto' && oy !== 'scroll' && oy !== 'overlay') return false;
      }
      if (el.scrollHeight <= el.clientHeight + 1) return false;
      return dir > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0;
    };
    const CONTAINED = 'contained';
    const scrollerFor = (target, dir) => {
      let el = target instanceof Element ? target : null;
      while (el && el !== document.body && el !== root) {
        if (canScroll(el, dir)) return el;
        if (el.hasAttribute('data-scroll-contain')) return CONTAINED;
        el = el.parentElement;
      }
      return canScroll(page(), dir) ? page() : null;
    };

    let el = null, pos = 0, to = 0, last = 0, lastPos = 0, raf = 0, lastWheel = 0, moved = false;
    const stop = () => { cancelAnimationFrame(raf); raf = 0; el = null; };
    const frame = (now) => {
      raf = 0;
      if (!el || !el.isConnected) return stop();
      if (Math.abs(el.scrollTop - lastPos) > 2) return stop(); // something else moved it: let go
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      pos += (to - pos) * (1 - Math.exp(-60 * LERP * dt));
      const done = Math.abs(to - pos) < 0.5;
      if (done) pos = to;
      setTop(el, pos);
      lastPos = el.scrollTop;
      if (done) stop(); else raf = requestAnimationFrame(frame);
    };
    addEventListener('wheel', (e) => {
      if (calm || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (!isNotch(e)) {
        if (e.deltaY && scrollerFor(e.target, Math.sign(e.deltaY)) === CONTAINED) e.preventDefault();
        return;
      }
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * innerHeight : e.deltaY;
      const dir = Math.sign(delta), now = performance.now();
      const found = scrollerFor(e.target, dir);
      if (found === CONTAINED) { e.preventDefault(); return; }
      let target = found;
      // Keep spinning with the mouse still and it stays on what you started with.
      if (!moved && el && raf && now - lastWheel < 300 && Math.sign(to - pos) === dir && canScroll(el, dir)) target = el;
      lastWheel = now; moved = false;
      if (!target) return;
      e.preventDefault();
      const max = target.scrollHeight - target.clientHeight;
      if (el !== target || !raf) {
        cancelAnimationFrame(raf); raf = 0;
        el = target; pos = to = target.scrollTop;
        last = performance.now() - 1000 / 60; // first frame already moves
      }
      to = Math.max(0, Math.min(max, to + delta)); // mid-glide notches add onto the destination
      lastPos = target.scrollTop;
      if (!raf) raf = requestAnimationFrame(frame);
    }, { passive: false });
    const cancel = () => { if (el) stop(); };
    let mx = -1, my = -1;
    addEventListener('pointerdown', cancel, true);
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      if (Math.abs(e.clientX - mx) + Math.abs(e.clientY - my) > 3) moved = true;
      mx = e.clientX; my = e.clientY;
    }, { passive: true, capture: true });
    addEventListener('touchstart', cancel, { passive: true, capture: true });
    addEventListener('keydown', cancel, true);
  });
})();
