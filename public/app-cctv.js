"use strict";
// Калькулятор відеоспостереження і PoE: групи камер → бітрейт, uplink, сховище на N днів, диски й RAID, бюджет PoE комутаторів,
// поради з мережі (VLAN, без Інтернету, IGMP snooping, NTP) і специфікація для закупівлі (.md / .csv).
const CT_LS = "ccna.cctv";
const CT_RES = { "720p": [1, 2048, "1280×720"], "2MP": [2, 4096, "1920×1080"], "4MP": [4, 6144, "2560×1440"], "5MP": [5, 8192, "2592×1944"], "8MP": [8, 12288, "3840×2160 (4K)"] }; // кбіт/с H.264 при 25 к/с
const CT_CODEC = { "H.264": 1, "H.265": 0.55, "H.265+": 0.35 };
const CT_SCENE = { low: [0.6, "мало руху (коридор уночі, склад)"], mid: [1, "звичайна сцена"], high: [1.5, "багато руху (вхід, вулиця, дорога)"] };
const CT_POE = { af: [15.4, 12.95, "802.3af (Type 1)"], at: [30, 25.5, "802.3at (Type 2, PoE+)"], bt3: [60, 51, "802.3bt Type 3"], bt4: [90, 71.3, "802.3bt Type 4"] }; // Вт на порту PSE / доступно PD
const ctDef = () => ({ groups: [{ name: "Коридори", n: 16, res: "4MP", codec: "H.265", fps: 15, scene: "low", mode: "cont", motion: 30, watt: 6, poe: "af" }, { name: "Входи і периметр", n: 8, res: "4MP", codec: "H.265", fps: 25, scene: "high", mode: "cont", motion: 60, watt: 11, poe: "at" }],
  days: 30, hdd: 8, raid: "raid5", swBudget: 370, swPorts: 24, live: 4, nvrMbps: 160, headroom: 20 });
function ctBitrate(g) { const [, base] = CT_RES[g.res]; const fpsF = Math.max(0.25, Math.pow(g.fps / 25, 0.85)); return base * CT_CODEC[g.codec] * fpsF * CT_SCENE[g.scene][0]; } // кбіт/с на камеру
function ctCalc(C) { const rows = C.groups.map(g => { const kb = ctBitrate(g); const duty = g.mode === "motion" ? g.motion / 100 : 1; const mbps = kb * g.n / 1024; const tbDay = kb * 1000 * 86400 * duty * g.n / 8 / 1e12; const poe = CT_POE[g.poe]; return { g, kb, mbps, tbDay, poeOk: g.watt <= poe[1], watt: g.watt * g.n, portW: poe[0] }; });
  const inMbps = rows.reduce((a, r) => a + r.mbps, 0); const liveMbps = C.live * Math.max(...rows.map(r => r.kb), 0) / 1024; const upMbps = (inMbps + liveMbps) * (1 + C.headroom / 100);
  const tbDay = rows.reduce((a, r) => a + r.tbDay, 0); const needTB = tbDay * C.days * (1 + C.headroom / 100); const par = { raid0: 0, raid1: 1, raid5: 1, raid6: 2, raid10: 0 }[C.raid];
  let disks; if (C.raid === "raid1") disks = Math.max(2, 2 * Math.ceil(needTB / C.hdd)); else if (C.raid === "raid10") disks = Math.max(4, 2 * Math.ceil(needTB / C.hdd)); else disks = Math.max(C.raid === "raid6" ? 4 : C.raid === "raid5" ? 3 : 1, Math.ceil(needTB / C.hdd) + par);
  const usable = C.raid === "raid1" || C.raid === "raid10" ? disks / 2 * C.hdd : (disks - par) * C.hdd; const cams = C.groups.reduce((a, g) => a + g.n, 0); const watt = rows.reduce((a, r) => a + r.watt, 0);
  const switches = Math.max(Math.ceil(cams / Math.max(1, C.swPorts - 2)), Math.ceil(watt / Math.max(1, C.swBudget * 0.8))); const uplink = upMbps <= 800 ? "1 Гбіт/с" : upMbps <= 1800 ? "2×1 Гбіт/с (EtherChannel) або 10 Гбіт/с" : "10 Гбіт/с";
  return { rows, cams, inMbps, liveMbps, upMbps, tbDay, needTB, disks, usable, watt, switches, uplink, nvrOk: inMbps <= C.nvrMbps, poeBad: rows.filter(r => !r.poeOk) }; }
const ctF = (x, d = 1) => Number(x).toLocaleString("uk-UA", { maximumFractionDigits: d, minimumFractionDigits: 0 });
function ctAdvice(C, R) { const A = [];
  A.push(`Окрема VLAN для камер і NVR (наприклад VLAN 40 «CCTV»): ізоляція від користувачів і гостей, простий ACL «камери → лише NVR».`);
  A.push("Камерам не потрібен Інтернет: заборонити вихід ACL на маршрутизаторі (або не робити для VLAN NAT) — багато IP-камер мають вразливості й «дзвонять додому».");
  A.push("Порти камер: switchport mode access, port security (maximum 1, sticky), spanning-tree portfast і bpduguard; невикористані порти — shutdown у «паркувальній» VLAN.");
  A.push("NTP на камерах і NVR (час у записі — доказ), syslog/SNMP з NVR на сервер моніторингу.");
  if (C.live > 0) A.push(`Перегляд наживо (${C.live} потоків) бажано брати з другого, «субпотоку» камери меншої роздільності — так економиться uplink.`);
  A.push("Якщо камери шлють multicast (деякі VMS), увімкніть IGMP snooping, щоб потік не заливав усі порти VLAN.");
  if (R.poeBad.length) A.push(`⚠ Групи ${R.poeBad.map(r => "«" + r.g.name + "»").join(", ")}: камера споживає більше, ніж дає ${R.poeBad.map(r => CT_POE[r.g.poe][2]).join(", ")} — потрібен вищий клас PoE.`);
  if (!R.nvrOk) A.push(`⚠ Вхідний потік ${ctF(R.inMbps)} Мбіт/с більший за пропускну здатність NVR ${C.nvrMbps} Мбіт/с — потрібен потужніший NVR або два.`);
  if (R.watt > C.swBudget * R.switches * 0.8) A.push("⚠ PoE-бюджет використано понад 80% — лишіть запас на холодну погоду (ІЧ-підсвітка, обігрів) і старіння блоків живлення."); return A; }
function ctMd(C, R) { const L = ["---", "tags: [cctv, poe, закупівля]", "date: " + dkey(), "---", "# Відеоспостереження: розрахунок і специфікація", "", "| Група | Камер | Роздільність | Кодек | к/с | Сцена | Запис | Бітрейт на камеру | Разом | PoE |", "|---|---|---|---|---|---|---|---|---|---|"];
  for (const r of R.rows) L.push(`| ${r.g.name} | ${r.g.n} | ${r.g.res} | ${r.g.codec} | ${r.g.fps} | ${r.g.scene} | ${r.g.mode === "motion" ? "за рухом " + r.g.motion + "%" : "постійно"} | ${ctF(r.kb / 1024, 2)} Мбіт/с | ${ctF(r.mbps)} Мбіт/с | ${CT_POE[r.g.poe][2]}, ${r.g.watt} Вт |`);
  L.push("", "## Підсумок", "", `- Камер: **${R.cams}**`, `- Вхідний потік на NVR: **${ctF(R.inMbps)} Мбіт/с** (NVR: ${C.nvrMbps} Мбіт/с ${R.nvrOk ? "✅" : "⚠"})`, `- Uplink від комутаторів камер (із переглядом і запасом ${C.headroom}%): **${ctF(R.upMbps)} Мбіт/с** → ${R.uplink}`,
    `- Архів: ${ctF(R.tbDay, 2)} ТБ/добу × ${C.days} діб + запас = **${ctF(R.needTB)} ТБ**`, `- Диски: **${R.disks} × ${C.hdd} ТБ** (${C.raid.toUpperCase()}), корисно ${ctF(R.usable)} ТБ`, `- PoE: ${ctF(R.watt)} Вт сумарно; комутаторів PoE (${C.swPorts} портів, бюджет ${C.swBudget} Вт): **${R.switches}**`, "", "## Мережа", "", ...ctAdvice(C, R).map(a => "- " + a), "", "_Оцінка бітрейту орієнтовна: точні значення беріть із калькулятора виробника для конкретної моделі._");
  return L.join("\n"); }
function ctCsv(C, R) { const L = ["Позиція;Кількість;Примітка"]; for (const r of R.rows) L.push(`IP-камера ${r.g.res} ${r.g.codec} (${r.g.name});${r.g.n};${CT_POE[r.g.poe][2]}, до ${r.g.watt} Вт`); L.push(`Комутатор PoE ${C.swPorts} портів, бюджет ${C.swBudget} Вт;${R.switches};uplink ${R.uplink}`, `Жорсткий диск ${C.hdd} ТБ (surveillance);${R.disks};${C.raid.toUpperCase()}, корисно ${ctF(R.usable)} ТБ`, `NVR;1;вхідний потік ≥ ${Math.ceil(R.inMbps / 10) * 10} Мбіт/с, ${R.cams} каналів`); return "﻿" + L.join("\n"); }
let CTV = null;
VIEWS.cctv = { html: () => { CTV = CTV || lsGet(CT_LS, null) || ctDef(); const C = CTV, R = ctCalc(C); const sel = (k, i, v, o) => `<select data-ct="${k}" data-i="${i}">${Object.entries(o).map(([x, t]) => `<option value="${x}" ${String(x) === String(v) ? "selected" : ""}>${esc(Array.isArray(t) ? (typeof t[2] === "string" ? x + (t[2].length < 22 ? " · " + t[2] : "") : x) : t)}</option>`).join("")}</select>`;
  const num = (k, i, v, w, mn, mx) => `<input data-ct="${k}" data-i="${i}" type="number" value="${v}" min="${mn}" max="${mx}" style="width:${w}px">`;
  return `<div class="card"><div class="row"><h2 class="grow" style="margin:0">📹 Відеоспостереження і PoE</h2><button class="mini ghost" data-act="home">✕</button></div>
    <p class="small muted" style="margin:6px 0 8px">Розрахунок для закупівлі й проєкту мережі: бітрейт, uplink, архів, диски, PoE-бюджет. Бітрейт орієнтовний (25 к/с H.264 як база, H.265 ≈ ×0,55, H.265+ ≈ ×0,35).</p>
    ${C.groups.map((g, i) => `<div style="border:1px solid var(--line);border-radius:8px;padding:8px;margin:6px 0"><div class="row"><input data-ct="name" data-i="${i}" value="${esc(g.name)}" style="flex:1;min-width:120px"><button class="mini ghost" data-act="ctdel" data-i="${i}" ${C.groups.length < 2 ? "disabled" : ""}>✕</button></div>
      <div class="row small" style="margin-top:6px;gap:6px">камер ${num("n", i, g.n, 56, 1, 999)} ${sel("res", i, g.res, CT_RES)} ${sel("codec", i, g.codec, Object.fromEntries(Object.keys(CT_CODEC).map(k => [k, k])))} к/с ${num("fps", i, g.fps, 50, 1, 30)}</div>
      <div class="row small" style="margin-top:6px;gap:6px">${sel("scene", i, g.scene, Object.fromEntries(Object.entries(CT_SCENE).map(([k, v]) => [k, v[1]])))} ${sel("mode", i, g.mode, { cont: "запис постійно", motion: "запис за рухом" })}${g.mode === "motion" ? ` рух ${num("motion", i, g.motion, 50, 1, 100)}%` : ""}</div>
      <div class="row small" style="margin-top:6px;gap:6px">${sel("poe", i, g.poe, Object.fromEntries(Object.entries(CT_POE).map(([k, v]) => [k, v[2]])))} споживання ${num("watt", i, g.watt, 50, 1, 90)} Вт <span class="muted">→ ${ctF(ctBitrate(g) / 1024, 2)} Мбіт/с на камеру</span></div></div>`).join("")}
    <button class="mini" data-act="ctadd">＋ Група камер</button>
    <h3>Архів, NVR і комутатори</h3><div class="row small" style="gap:6px">діб архіву ${num("days", -1, C.days, 56, 1, 365)} диск ${num("hdd", -1, C.hdd, 50, 1, 30)} ТБ ${sel("raid", -1, C.raid, { raid0: "RAID 0 (без захисту)", raid1: "RAID 1", raid5: "RAID 5", raid6: "RAID 6", raid10: "RAID 10" })}</div>
    <div class="row small" style="gap:6px;margin-top:6px">NVR ${num("nvrMbps", -1, C.nvrMbps, 64, 8, 2000)} Мбіт/с · наживо ${num("live", -1, C.live, 46, 0, 64)} потоків · запас ${num("headroom", -1, C.headroom, 46, 0, 100)}%</div>
    <div class="row small" style="gap:6px;margin-top:6px">комутатор PoE: портів ${num("swPorts", -1, C.swPorts, 50, 4, 52)} бюджет ${num("swBudget", -1, C.swBudget, 64, 30, 1500)} Вт</div></div>
  <div class="card"><h2>Результат</h2>
    <div class="kv"><span>Камер</span><b>${R.cams}</b></div><div class="kv"><span>Потік на NVR</span><b style="color:${R.nvrOk ? "inherit" : "var(--bad)"}">${ctF(R.inMbps)} Мбіт/с</b></div>
    <div class="kv"><span>Uplink (з переглядом і запасом)</span><span>${ctF(R.upMbps)} Мбіт/с → <b>${R.uplink}</b></span></div><div class="kv"><span>Архів на ${C.days} діб</span><b>${ctF(R.needTB)} ТБ</b></div>
    <div class="kv"><span>Диски</span><b>${R.disks} × ${C.hdd} ТБ (${C.raid.toUpperCase()}), корисно ${ctF(R.usable)} ТБ</b></div><div class="kv"><span>PoE сумарно</span><span>${ctF(R.watt)} Вт</span></div><div class="kv"><span>Комутаторів PoE</span><b>${R.switches}</b></div>
    <h3>Мережа</h3><ul class="small" style="padding-left:18px;margin:0">${ctAdvice(C, R).map(a => `<li style="${/^⚠/.test(a) ? "color:var(--bad)" : ""}">${esc(a)}</li>`).join("")}</ul>
    <div class="row" style="margin-top:8px"><button class="primary" data-act="ctmd">⬇ Специфікація .md</button><button data-act="ctcsv">⬇ Для закупівлі .csv</button><button class="ghost" data-act="ctreset">Скинути</button></div></div>
  <button class="ghost" data-act="home">На головну</button>`; } };
document.addEventListener("change", ev => { const t = ev.target; if (!CTV || !t || !t.dataset || !t.dataset.ct) return; const k = t.dataset.ct, i = Number(t.dataset.i); let v = t.type === "number" ? Number(t.value) : t.value; if (t.type === "number" && !(v >= 0)) return;
  if (i >= 0) CTV.groups[i][k] = v; else CTV[k] = v; lsSet(CT_LS, CTV); if (k !== "name") render(); });
ACTS.cctv = () => { view = "cctv"; render(); scrollTop(); };
ACTS.ctadd = () => { CTV.groups.push({ name: "Нова група", n: 4, res: "2MP", codec: "H.265", fps: 15, scene: "mid", mode: "cont", motion: 30, watt: 6, poe: "af" }); lsSet(CT_LS, CTV); render(); };
ACTS.ctdel = el => { CTV.groups.splice(Number(el.dataset.i), 1); lsSet(CT_LS, CTV); render(); };
ACTS.ctreset = () => { if (!confirm("Скинути розрахунок до прикладу?")) return; CTV = ctDef(); lsSet(CT_LS, CTV); render(); };
ACTS.ctmd = () => saveDownload("Відеоспостереження — розрахунок.md", ctMd(CTV, ctCalc(CTV)), "text/markdown;charset=utf-8");
ACTS.ctcsv = () => saveDownload("cctv-закупівля.csv", ctCsv(CTV, ctCalc(CTV)), "text/csv;charset=utf-8");
window.CTT = { ctCalc, ctBitrate, ctDef, ctMd, ctCsv };
