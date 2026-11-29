"use strict";
// Адаптивний іспит (CAT): модель Раша (1PL), оцінка здібності EAP на сітці θ ∈ [−4; 4] з апріорним N(0, 1), підбір питання
// з потрібного домену (баланс за вагами blueprint) зі складністю, найближчою до поточної θ. Зупинка: 40 питань або SE < 0,28 після 25.
// Бал = 300 + 700 × очікувана частка правильних відповідей на всьому банку домену при θ (та сама шкала, що в симуляціях).
const CAT_LS = "ccna.cat.hist", CAT_MAX = 40, CAT_MIN = 25, CAT_SE = 0.28;
const catGrid = Array.from({ length: 81 }, (_, i) => -4 + i * 0.1);
const catP = (th, b) => 1 / (1 + Math.exp(-(th - b)));
function catB(q) { let b = 0; const g = String(q.t).replace(/\d+$/, ""); b += { ITN: -0.45, SRWE: 0, ENSA: 0.3, LNX: 0.2 }[g] || 0; if ((q.a || []).length > 1) b += 0.45; const len = String(q.q || "").length; if (len > 220) b += 0.25; else if (len < 70) b -= 0.2;
  if (q.v2) b += 0.25; if (q.img || q.fig) b += 0.2; if ((q.o || []).length > 4) b += 0.15; const h = [...String(q.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7); return Math.round((b + ((h % 100) / 100 - 0.5) * 0.5) * 100) / 100; }
function catPool(ver) { const cov = bpCoverage(ver); const doms = cov.map(d => ({ id: d.id, name: d.name, w: d.w, ids: [...new Set(d.items.flatMap(x => x.ids))].filter(id => { const q = QMAP[id]; return q && (q.type || "mc") === "mc" && Array.isArray(q.o) && q.o.length >= 2 && Array.isArray(q.a) && q.a.length; }) })).filter(d => d.ids.length);
  return doms; }
function catPost(resp) { const lp = catGrid.map(th => -th * th / 2 + resp.reduce((a, r) => { const p = catP(th, r.b); return a + Math.log(r.ok ? p : 1 - p); }, 0)); const mx = Math.max(...lp); const w = lp.map(x => Math.exp(x - mx)); const s = w.reduce((a, b) => a + b, 0);
  const th = catGrid.reduce((a, t, i) => a + t * w[i], 0) / s; const se = Math.sqrt(catGrid.reduce((a, t, i) => a + (t - th) ** 2 * w[i], 0) / s); return { th, se }; }
function catScore(doms, th) { const tw = doms.reduce((a, d) => a + d.w, 0); const pct = doms.reduce((a, d) => a + d.w / tw * d.ids.reduce((b, id) => b + catP(th, catB(QMAP[id])), 0) / d.ids.length, 0); return Math.round(300 + 700 * pct); }
function catNext(C) { const n = C.resp.length; const tw = C.doms.reduce((a, d) => a + d.w, 0); const used = new Set(C.resp.map(r => r.id));
  const dom = C.doms.map(d => ({ d, def: d.w / tw * (n + 1) - C.resp.filter(r => r.dom === d.id).length })).filter(x => x.d.ids.some(id => !used.has(id))).sort((a, b) => b.def - a.def)[0]; if (!dom) return null;
  const cand = dom.d.ids.filter(id => !used.has(id)).map(id => ({ id, b: catB(QMAP[id]), last: (prog[id] || {}).l || 0 })).sort((a, b) => Math.abs(a.b - C.th) - Math.abs(b.b - C.th) || a.last - b.last).slice(0, 6);
  const pick = cand[Math.floor(Math.random() * Math.min(3, cand.length))]; return { id: pick.id, b: pick.b, dom: dom.d.id }; }
let CATV = null;
function catStart() { const ver = bpVer(); const doms = catPool(ver); CATV = { ver, doms, resp: [], th: 0, se: 1, t0: Date.now(), cur: null, sel: [], done: false }; CATV.cur = catNext(CATV); }
function catFinish() { const C = CATV; C.done = true; const score = catScore(C.doms, C.th), lo = catScore(C.doms, C.th - C.se), hi = catScore(C.doms, C.th + C.se); const dom = {}; for (const r of C.resp) { const x = dom[r.dom] = dom[r.dom] || { n: 0, c: 0 }; x.n++; if (r.ok) x.c++; }
  C.res = { score, lo, hi }; const H = lsGet(CAT_LS, []); H.unshift({ ts: Date.now(), ver: C.ver, score, lo, hi, n: C.resp.length, th: Math.round(C.th * 100) / 100, se: Math.round(C.se * 100) / 100, dom, min: Math.round((Date.now() - C.t0) / 60000) }); lsSet(CAT_LS, H.slice(0, 50)); record("cat-run", score >= 825); }
VIEWS.cat = { html: () => { const H = lsGet(CAT_LS, []);
  if (!CATV) return `<div class="card"><div class="row"><h2 class="grow" style="margin:0">🎯 Адаптивний іспит</h2><button class="mini ghost" data-act="home">✕</button></div>
    <p class="small muted" style="margin:6px 0 8px">Як у сучасних сертифікаційних тестах: кожне наступне питання підбирається під вашу поточну оцінку (правильно — складніше, помилка — простіше), з балансом за доменами ${esc(bpVer())}. За 25–40 питань виходить бал із діапазоном похибки — швидше за повну симуляцію. Відповіді й пояснення — наприкінці. Результат іде в «📈 Коли я буду готовий?».</p>
    <button class="primary" data-act="catstart">▶ Почати (≤ ${CAT_MAX} питань, ~25 хв)</button></div>
    ${H.length ? `<div class="card"><h2>Спроби</h2><table class="small"><tr><th>Коли</th><th class="num">Бал</th><th class="num">Діапазон</th><th class="num">Питань</th></tr>${H.slice(0, 10).map(h => `<tr><td>${new Date(h.ts).toLocaleDateString("uk-UA")}</td><td class="num"><b style="color:${h.score >= 825 ? "var(--ok)" : "inherit"}">${h.score}</b></td><td class="num">${h.lo}–${h.hi}</td><td class="num">${h.n}</td></tr>`).join("")}</table></div>` : ""}<button class="ghost" data-act="home">На головну</button>`;
  const C = CATV;
  if (C.done) { const R = C.res; const wrong = C.resp.filter(r => !r.ok); return `<div class="card"><h2>Оцінка: <span style="color:${R.score >= 825 ? "var(--ok)" : "var(--bad)"}">${R.score}</span> <span class="small muted">(${R.lo}–${R.hi}, прохідний 825)</span></h2>
      <p class="small muted" style="margin:4px 0 8px">${C.resp.length} питань за ${Math.max(1, Math.round((Date.now() - C.t0) / 60000))} хв · θ = ${C.th.toFixed(2)} ± ${C.se.toFixed(2)}. ${R.lo >= 825 ? "Навіть нижня межа вище прохідного — дуже добрий знак." : R.hi < 825 ? "Навіть верхня межа нижче прохідного — потрібна робота над слабкими доменами." : "Діапазон перетинає 825 — результат на межі."}</p>
      <table class="small"><tr><th>Домен</th><th class="num">Правильно</th></tr>${C.doms.map(d => { const r = C.resp.filter(x => x.dom === d.id); const c = r.filter(x => x.ok).length; return r.length ? `<tr><td>${esc(d.id + " " + (d.name || ""))}</td><td class="num" style="color:${c / r.length >= 0.7 ? "var(--ok)" : "var(--bad)"}">${c}/${r.length}</td></tr>` : ""; }).join("")}</table></div>
    ${wrong.length ? `<div class="card"><h2>Помилки (${wrong.length})</h2>${wrong.map(r => { const q = QMAP[r.id]; return `<details style="margin:6px 0"><summary class="small">${esc(q.q.slice(0, 120))}${q.q.length > 120 ? "…" : ""}</summary><ul class="small" style="padding-left:18px">${q.o.map((o, i) => `<li style="color:${q.a.includes(i) ? "var(--ok)" : r.sel.includes(i) ? "var(--bad)" : "inherit"}">${esc(o[0])}${o[1] && (q.a.includes(i) || r.sel.includes(i)) ? `<br><span class="muted">${esc(o[1])}</span>` : ""}</li>`).join("")}</ul></details>`; }).join("")}<button data-act="catwrong">Тренувати помилки</button></div>` : ""}
    <div class="row"><button class="primary" data-act="catstart">Ще раз</button><button class="ghost" data-act="catquit">Готово</button></div>`; }
  const q = QMAP[C.cur.id]; const multi = q.a.length > 1; C.ord = C.ord && C.ord.id === q.id ? C.ord : { id: q.id, o: shuffle(q.o.map((_, i) => i)) };
  return `<div class="card"><div class="row"><span class="small muted grow">Питання ${C.resp.length + 1} · ${esc(C.cur.dom)} · ${esc(tlabel(q.t))}</span><button class="mini ghost" data-act="catquit">✕</button></div>
    <div class="progress" style="margin:6px 0"><i style="width:${Math.round(C.resp.length / CAT_MAX * 100)}%"></i></div>
    <div class="qtext" style="margin:8px 0">${esc(q.q)}</div>${C.ord.o.map(i => `<button class="opt ${C.sel.includes(i) ? "on" : ""}" style="display:block;width:100%;text-align:left;margin:4px 0" data-act="catsel" data-i="${i}">${multi ? (C.sel.includes(i) ? "☑" : "☐") : (C.sel.includes(i) ? "◉" : "○")} ${esc(q.o[i][0])}</button>`).join("")}
    <p class="small muted" style="margin:4px 0">${multi ? `Оберіть ${q.a.length}.` : "Оберіть одну відповідь."}</p><button class="primary" data-act="catans" ${C.sel.length === (multi ? q.a.length : 1) ? "" : "disabled"}>Відповісти</button></div>`; } };
ACTS.cat = () => { view = "cat"; render(); scrollTop(); };
ACTS.catstart = () => { catStart(); if (!CATV.cur) { alert("Немає питань для адаптивного іспиту"); CATV = null; return; } view = "cat"; render(); scrollTop(); };
ACTS.catquit = () => { if (CATV && !CATV.done && CATV.resp.length && !confirm("Перервати іспит? Результат не збережеться.")) return; CATV = null; render(); };
ACTS.catsel = el => { const C = CATV, q = QMAP[C.cur.id], i = Number(el.dataset.i); if (q.a.length > 1) C.sel = C.sel.includes(i) ? C.sel.filter(x => x !== i) : C.sel.length < q.a.length ? C.sel.concat(i) : C.sel; else C.sel = [i]; render(); };
ACTS.catans = () => { const C = CATV, q = QMAP[C.cur.id]; const ok = C.sel.length === q.a.length && C.sel.every(i => q.a.includes(i)); C.resp.push({ id: q.id, b: C.cur.b, dom: C.cur.dom, ok, sel: C.sel.slice() }); record(q.id, ok);
  const p = catPost(C.resp); C.th = p.th; C.se = p.se; C.sel = []; const stop = C.resp.length >= CAT_MAX || (C.resp.length >= CAT_MIN && C.se < CAT_SE); if (!stop) C.cur = catNext(C); if (stop || !C.cur) catFinish(); render(); scrollTop(); };
ACTS.catwrong = () => { const ids = CATV.resp.filter(r => !r.ok).map(r => r.id); startSession("train", ids.map(id => QMAP[id]).filter(Boolean), "🎯 Помилки адаптивного іспиту"); };
window.CATT = { catB, catPost, catScore, catP };
