"use strict";
// Імпорт результатів екзаменів NetAcad: вставлений текст сторінки результатів → бал у трекер модулів, нечіткий пошук
// пропущених питань у банку тренажера (українською й англійською), тренування саме з них і картки для тих, яких у банку немає.
const NA_LS = "ccna.naimp";
const NA_COURSE = [[/\bSRWE\b|Switching,?\s*Routing|комутац/i, "SRWE"], [/\bENSA\b|Enterprise Networking|корпоративн/i, "ENSA"], [/\bITN\b|Introduction to Networks|вступ до мереж/i, "ITN"]];
const NA_STOP = new Set("the a an of to in on for is are be which what that this with by from as or and at it its into two three four when how why does do will can should your you які який яка яке що це на до для як чи при від за та і й з у в є не або його її їх цей ця ці".split(" "));
const naTok = s => String(s || "").toLowerCase().replace(/<[^>]+>/g, " ").replace(/[^a-zа-яіїєґ0-9./:]+/gi, " ").split(/\s+/).filter(w => w.length > 1 && !NA_STOP.has(w));
let NA_IDX = null;
function naIndex() { if (NA_IDX && NA_IDX.n === QB.length) return NA_IDX.items; const tr = window.QB_TR || {}; const items = [];
  for (const q of QB) { if (!q.q || q.custom) continue; const en = tr[q.id] && tr[q.id].q; const opts = (q.o || []).map(o => o[0]).join(" "); for (const txt of [q.q, en].filter(Boolean)) items.push({ id: q.id, t: q.t, set: new Set(naTok(txt + " " + (txt === q.q ? opts : ""))), q: new Set(naTok(txt)) }); }
  NA_IDX = { n: QB.length, items }; return items; }
function naMatch(text, k) { const T = new Set(naTok(text)); if (T.size < 3) return []; const best = new Map();
  for (const it of naIndex()) { let inter = 0, interQ = 0; for (const w of T) { if (it.set.has(w)) inter++; if (it.q.has(w)) interQ++; } if (!inter) continue; const s = (2 * interQ / (T.size + it.q.size)) * 0.75 + (inter / T.size) * 0.25; if (!best.has(it.id) || best.get(it.id) < s) best.set(it.id, s); }
  return [...best.entries()].sort((a, b) => b[1] - a[1]).slice(0, k || 3).map(([id, s]) => ({ id, s: Math.round(s * 100) / 100 })); }
function naParse(text) { const t = String(text || ""); const sc = t.match(/(?:score|result|бал|результат|оцінка)[^0-9]{0,30}(\d{1,3}(?:[.,]\d+)?)\s*%/i) || t.match(/(\d{1,3}(?:[.,]\d+)?)\s*%/);
  const score = sc ? Math.min(100, Math.round(parseFloat(sc[1].replace(",", ".")))) : null; const course = (NA_COURSE.find(([re]) => re.test(t)) || [])[1] || null;
  let mods = []; const mr = t.match(/(?:modules?|модул[іьяі]*)\s*(\d{1,2})\s*(?:[-–—]|to|до|по)\s*(\d{1,2})/i); const m1 = t.match(/(?:module|модуль)\s*(\d{1,2})\b/i);
  if (mr) { for (let i = +mr[1]; i <= +mr[2] && mods.length < 20; i++) mods.push(i); } else if (m1) mods = [+m1[1]];
  const blocks = t.replace(/\r/g, "").split(/\n\s*\n|\n(?=\s*(?:\d{1,3}[.)]|Question\s+\d+|Питання\s+\d+)\s)/i).map(b => b.replace(/^\s*(?:\d{1,3}[.)]|Question\s+\d+[.:]?|Питання\s+\d+[.:]?)\s*/i, "").replace(/\s+/g, " ").trim())
    .filter(b => b.length >= 25 && b.length <= 900 && !/^(score|result|бал|результат|your score|modules?\b|модул|ccna|checkpoint|final exam)/i.test(b) && !/\d\s*%/.test(b) && naTok(b).length >= 4);
  const qs = blocks.map(b => { const cut = b.match(/^(.{20,}?[?:])(\s|$)/); return (cut ? cut[1] : b).slice(0, 400); });
  return { score, course, mods, qs: [...new Set(qs)].slice(0, 60) }; }
let NAV = { text: "", P: null, sel: {}, ans: {}, msg: "" };
VIEWS.naimport = { html: () => { const P = NAV.P; const H = lsGet(NA_LS, []); const topics = P && P.course ? P.mods.map(m => P.course + m).filter(t => TMAP[t]) : [];
  return `<div class="card"><div class="row"><h2 class="grow" style="margin:0">📥 Результати NetAcad</h2><button class="mini ghost" data-act="home">✕</button></div>
    <p class="small muted" style="margin:6px 0 8px">Після module exam / checkpoint на netacad.com відкрийте сторінку результатів, виділіть усе (Ctrl+A), скопіюйте й вставте сюди — разом із текстами питань, де помилилися. Тренажер знайде бал, курс і модулі, а пропущені питання — у своєму банку (UA та EN), і зробить з них тренування. Текст нікуди не відправляється.</p>
    <textarea id="natext" rows="8" style="width:100%;font-size:12px" placeholder="Modules 1 – 4: Switching Concepts, VLANs… Exam&#10;Score: 81%&#10;&#10;3. Which two characteristics describe the native VLAN? …">${esc(NAV.text)}</textarea>
    <div class="row" style="margin-top:6px"><button class="primary" data-act="naparse">Розібрати</button>${NAV.text ? `<button class="ghost" data-act="naclear">Очистити</button>` : ""}</div></div>
  ${P ? `<div class="card"><h2>Знайдено</h2><div class="kv"><span>Курс</span><b>${esc(P.course || "не розпізнано")}</b></div><div class="kv"><span>Модулі</span><span>${P.mods.length ? P.mods.join(", ") : "не розпізнано"}</span></div><div class="kv"><span>Бал</span><b>${P.score != null ? P.score + "%" : "не знайдено"}</b></div>
    ${topics.length && P.score != null ? `<button data-act="nasavescore">Записати ${P.score}% у трекер модулів (${topics.join(", ")})</button>` : P.score != null ? `<p class="small muted">Щоб записати бал у трекер, у тексті має бути назва курсу (SRWE / ENSA / ITN) і номери модулів.</p>` : ""}
    <h3>Питання (${P.qs.length})</h3>${P.qs.length ? P.qs.map((q, i) => { const M = P.match[i]; const top = M[0]; const ok = top && top.s >= 0.5;
      return `<div style="border-top:1px solid var(--line);padding:6px 0" class="small"><div>${esc(q.length > 220 ? q.slice(0, 220) + "…" : q)}</div>${M.length ? M.map((m, j) => { const qq = QMAP[m.id]; return `<label style="display:block;margin:3px 0 0 6px"><input type="checkbox" data-na="${i}:${m.id}" ${NAV.sel[i + ":" + m.id] ?? (j === 0 && ok) ? "checked" : ""}> <span class="muted">${Math.round(m.s * 100)}% · ${esc(m.id)} · ${esc(qq ? qq.t : "")}</span> ${esc(qq ? qq.q.slice(0, 110) : "")}${qq && qq.q.length > 110 ? "…" : ""}</label>`; }).join("") : ""}
        ${!ok ? `<div style="margin:4px 0 0 6px">Немає в банку — картка: <input data-naa="${i}" placeholder="правильна відповідь (з NetAcad)" value="${esc(NAV.ans[i] || "")}" style="width:60%"></div>` : ""}</div>`; }).join("") : `<p class="small muted">Текстів питань не знайдено — вставте разом із ними (кожне питання з нового рядка або з номером).</p>`}
    <div class="row" style="margin-top:8px"><button class="primary" data-act="natrain">Позначити як помилки й тренувати</button><button data-act="nacards">Створити картки для відсутніх</button></div><p class="small" id="namsg">${esc(NAV.msg)}</p></div>` : ""}
  ${H.length ? `<div class="card"><h2>Імпортовано раніше</h2><ul class="small" style="padding-left:18px">${H.slice(0, 10).map(h => `<li>${new Date(h.ts).toLocaleDateString("uk-UA")} · ${esc(h.course || "?")} ${esc((h.mods || []).join("–"))}: ${h.score != null ? h.score + "%" : "—"}, питань ${h.n}, у банку ${h.found}</li>`).join("")}</ul></div>` : ""}
  <button class="ghost" data-act="home">На головну</button>`; } };
const naSync = () => { const t = $("#natext"); if (t) NAV.text = t.value; document.querySelectorAll("[data-na]").forEach(c => { NAV.sel[c.dataset.na] = c.checked; }); document.querySelectorAll("[data-naa]").forEach(c => { NAV.ans[c.dataset.naa] = c.value; }); };
const naPicked = () => { const P = NAV.P; const ids = new Set(); P.qs.forEach((q, i) => { const M = P.match[i]; M.forEach((m, j) => { const k = i + ":" + m.id; if (NAV.sel[k] ?? (j === 0 && M[0].s >= 0.5)) ids.add(m.id); }); }); return [...ids]; };
ACTS.naimport = () => { view = "naimport"; render(); scrollTop(); };
ACTS.naparse = () => { naSync(); const P = naParse(NAV.text); P.match = P.qs.map(q => naMatch(q, 3)); NAV.P = P; NAV.sel = {}; NAV.ans = {}; NAV.msg = ""; const H = lsGet(NA_LS, []); H.unshift({ ts: Date.now(), course: P.course, mods: P.mods, score: P.score, n: P.qs.length, found: P.match.filter(m => m[0] && m[0].s >= 0.5).length }); lsSet(NA_LS, H.slice(0, 30)); render(); };
ACTS.naclear = () => { NAV = { text: "", P: null, sel: {}, ans: {}, msg: "" }; render(); };
ACTS.nasavescore = () => { const P = NAV.P; const ts = P.mods.map(m => P.course + m).filter(t => TMAP[t]); for (const t of ts) mdPut(t, { exam: P.score }); NAV.msg = `Бал ${P.score}% записано для ${ts.join(", ")}.`; record("na-import", P.score >= 80); render(); };
ACTS.natrain = () => { naSync(); const ids = naPicked(); if (!ids.length) { NAV.msg = "Позначте хоча б одне знайдене питання."; render(); return; } for (const id of ids) record(id, false); startSession("train", ids.map(id => QMAP[id]).filter(Boolean), "📥 Помилки з NetAcad"); };
ACTS.nacards = () => { naSync(); const P = NAV.P; let n = 0; P.qs.forEach((q, i) => { const a = (NAV.ans[i] || "").trim(); if (!a || (P.match[i][0] && P.match[i][0].s >= 0.5)) return; const t = P.course && P.mods.length ? (P.course + P.mods[0]) : (typeof guessTopic === "function" ? guessTopic("", q + " " + a, "SRWE1") : "SRWE1");
    const rec = { id: "na-" + hashStr(q), type: "flash", t: TMAP[t] ? t : "SRWE1", q, ans: a, src: "na", ts: Date.now(), custom: true }; customQs = customQs.filter(x => x.id !== rec.id).concat([rec]); if (store.mode === "db") queueWrite(() => store.db.doc("custom/" + rec.id).set(rec)); n++; });
  lsSet(LS.custom, customQs); rebuildQB(); NA_IDX = null; NAV.msg = n ? `Створено карток: ${n}. Вони потраплять у повторення.` : "Впишіть правильні відповіді для питань, яких немає в банку."; render(); };
window.NAT = { naParse, naMatch, naTok };
