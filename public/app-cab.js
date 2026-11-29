"use strict";
// «Перевірка змін (CAB)»: запит на зміну з diff конфігурації → передбачити, що зміниться, і схвалити або відхилити.
// Відповідь не задана вручну: зміна застосовується до розв'язаної лаби симулятора, і перевірки до/після показують реальний наслідок.
const CAB_LS = "ccna.cab";
// probe: [підпис, специфікація, бажаний результат після зміни або undefined (має не змінитися)]
const CAB = [
  { id: "trunk-allowed", lab: "net-trunk", t: "SRWE3", title: "Додати VLAN 30 на trunk S1–S2", intent: "Відділ отримує нову VLAN 30 — її треба пропустити через trunk між комутаторами.",
    ch: [["S1", ["interface GigabitEthernet0/1", "switchport trunk allowed vlan 30"]]], show: ["S1", "show interfaces trunk"],
    probes: [["PC1 ↔ PC2 (VLAN 10 між комутаторами)", ["ping", "PC1", "PC2"]], ["PC3 ↔ PC4 (VLAN 20 між комутаторами)", ["ping", "PC3", "PC4"]]],
    why: "Без слова add команда switchport trunk allowed vlan 30 ЗАМІНЮЄ список: на trunk лишається тільки VLAN 30, а 10 і 20 відрізаються. Правильно: switchport trunk allowed vlan add 30." },
  { id: "trunk-add", lab: "net-trunk", t: "SRWE3", title: "Додати VLAN 30 на trunk S1–S2 (варіант 2)", intent: "Та сама задача — інший інженер підготував зміну.",
    ch: [["S1", ["interface GigabitEthernet0/1", "switchport trunk allowed vlan add 30"]]], show: ["S1", "show interfaces trunk"],
    probes: [["PC1 ↔ PC2 (VLAN 10)", ["ping", "PC1", "PC2"]], ["PC3 ↔ PC4 (VLAN 20)", ["ping", "PC3", "PC4"]]],
    why: "add додає VLAN до наявного списку — нічого не ламається. (Якщо allowed ще не задавали, список уже «all», і зміна взагалі нічого не робить, але й не шкодить.)" },
  { id: "ospf-wild", lab: "net-ospf", t: "ENSA2", title: "Спростити network на R2", intent: "Замінити два рядки network для лінків одним «загальним».",
    ch: [["R2", ["router ospf 10", "no network 10.0.12.0 0.0.0.3 area 0", "no network 10.0.23.0 0.0.0.3 area 0", "network 10.0.0.0 0.0.0.255 area 0"]]], show: ["R2", "show ip protocols"],
    probes: [["PC1 ↔ PC2", ["ping", "PC1", "PC2"]], ["PC2 ↔ PC3", ["ping", "PC2", "PC3"]], ["PC1 ↔ PC3", ["ping", "PC1", "PC3"]], ["R2 має 2 сусідства FULL", ["nb", "R2", 2]]],
    why: "Wildcard 0.0.0.255 від 10.0.0.0 охоплює лише 10.0.0.0–10.0.0.255, а лінки — 10.0.12.0/30 і 10.0.23.0/30. Обидва інтерфейси випадають з OSPF, сусідства падають. Правильно: network 10.0.0.0 0.0.255.255 area 0." },
  { id: "ospf-wide", lab: "net-ospf", t: "ENSA2", title: "Спростити network на R2 (варіант 2)", intent: "Замінити два рядки network для лінків одним.",
    ch: [["R2", ["router ospf 10", "no network 10.0.12.0 0.0.0.3 area 0", "no network 10.0.23.0 0.0.0.3 area 0", "network 10.0.0.0 0.0.255.255 area 0"]]], show: ["R2", "show ip protocols"],
    probes: [["PC1 ↔ PC2", ["ping", "PC1", "PC2"]], ["PC2 ↔ PC3", ["ping", "PC2", "PC3"]], ["R2 має 2 сусідства FULL", ["nb", "R2", 2]]],
    why: "0.0.255.255 від 10.0.0.0 охоплює всі 10.0.x.x — обидва лінки лишаються в area 0. Мінус: будь-який новий інтерфейс 10.0.x.x теж автоматично потрапить в OSPF." },
  { id: "ospf-passive", lab: "net-ospf", t: "ENSA2", title: "Passive за замовчуванням на R2", intent: "Аудит безпеки: не розсилати hello туди, де немає маршрутизаторів.",
    ch: [["R2", ["router ospf 10", "passive-interface default"]]], show: ["R2", "show ip ospf interface brief"],
    probes: [["PC1 ↔ PC3", ["ping", "PC1", "PC3"]], ["R2 має 2 сусідства FULL", ["nb", "R2", 2]], ["LAN R2 (Gi0/0) passive", ["cmd", "R2", "show ip protocols", /Passive Interface\(s\):[\s\S]*GigabitEthernet0\/0/], true]],
    why: "passive-interface default робить passive ВСІ інтерфейси, зокрема лінки до R1 і R3 — hello не надсилаються, сусідства падають. Потрібно ще no passive-interface g0/1 і no passive-interface g0/2." },
  { id: "dhcp-excl", lab: "net-dhcp", t: "SRWE7", title: "Зарезервувати адреси під принтери", intent: "Принтерам потрібні статичні адреси в LAN10 — виключити їх із пулу DHCP.",
    ch: [["R1", ["ip dhcp excluded-address 192.168.10.1 192.168.10.254"]]], show: ["R1", "show ip dhcp pool"],
    probes: [["PC1 отримує адресу після ipconfig /renew", ["dhcp", "PC1"]], ["PC3 (LAN20 через relay) отримує адресу", ["dhcp", "PC3"]]],
    why: "Виключено весь діапазон 192.168.10.1–254: пулу LAN10 нічого видавати, нові й оновлені клієнти лишаються без адреси (169.254.x.x). Виключайте лише потрібні адреси, напр. 192.168.10.240 192.168.10.250." },
  { id: "acl-place", lab: "net-acl-std", t: "ENSA5", title: "Перенести ACL 10 ближче до джерела", intent: "«Фільтрувати якомога ближче до джерела»: перенести стандартний ACL 10 (заборона LAN10 → сервери) з Gi0/2 out на Gi0/0 in.",
    ch: [["R1", ["interface GigabitEthernet0/2", "no ip access-group 10 out", "interface GigabitEthernet0/0", "ip access-group 10 in"]]], show: ["R1", "show access-lists"],
    probes: [["PC1 → SRV заблоковано (як і було)", ["ping", "PC1", "SRV"]], ["PC1 ↔ PC2", ["ping", "PC1", "PC2"]], ["PC2 → SRV", ["ping", "PC2", "SRV"]]],
    why: "Стандартний ACL перевіряє лише джерело: на Gi0/0 in він блокує ВЕСЬ трафік LAN10, зокрема до PC2. Стандартні ACL ставлять ближче до призначення; ближче до джерела — розширені." },
  { id: "static-sum", lab: "net-static", t: "SRWE15", title: "Підсумований статичний маршрут на R1", intent: "Майбутні мережі 192.168.x.0 будуть за R2 — замінити маршрут одним підсумованим.",
    ch: [["R1", ["no ip route 192.168.2.0 255.255.255.0 10.0.0.2", "ip route 192.168.0.0 255.255.0.0 10.0.0.2"]]], show: ["R1", "show ip route static"],
    probes: [["PC1 ↔ PC2", ["ping", "PC1", "PC2"]]],
    why: "192.168.0.0/16 охоплює 192.168.2.0/24, а власна мережа R1 192.168.1.0/24 — connected і точніша (longest match), тому нічого не ламається." },
  { id: "static-nh", lab: "net-static", t: "SRWE15", title: "Перебити статичний маршрут на R2 після заміни адреси", intent: "Інженер переписує маршрут до LAN R1 «з новою адресою next-hop».",
    ch: [["R2", ["no ip route 192.168.1.0 255.255.255.0 10.0.0.1", "ip route 192.168.1.0 255.255.255.0 10.0.0.3"]]], show: ["R2", "show ip route static"],
    probes: [["PC1 ↔ PC2", ["ping", "PC1", "PC2"]]],
    why: "10.0.0.3 у /30 — broadcast-адреса лінку, такого сусіда немає: маршрут не працює, зворотний шлях до LAN R1 зникає." },
  { id: "stp-root", lab: "net-stp", t: "SRWE5", title: "Зробити S1 root bridge VLAN 1", intent: "S1 — ядро мережі, root має бути на ньому.",
    ch: [["S1", ["spanning-tree vlan 1 priority 4096"]]], show: ["S1", "show spanning-tree"],
    probes: [["S1 — root bridge VLAN 1", ["cmd", "S1", "show spanning-tree", /This bridge is the root/], true], ["S2 бачить S1 як root", ["cmd", "S2", "show spanning-tree", /Root ID\s+Priority\s+4097/], true]],
    why: "4096 (+1 sys-id-ext) нижче за пріоритети S2/S3 (root primary = 24576) — S1 стає root, топологія перебудовується без петель. Зміна досягає мети." },
  { id: "acl-out", lab: "net-acl-ext", t: "ENSA5", title: "Ще одне правило в LAN10-IN", intent: "Дозволити PC1 DNS-запити до SRV (udp 53).",
    ch: [["R1", ["ip access-list extended LAN10-IN", "permit udp 192.168.10.0 0.0.0.255 host 192.168.30.10 eq 53"]]], show: ["R1", "show access-lists"],
    probes: [["PC1 → SRV веб (TCP 80)", ["tcp", "PC1", "SRV", 80]], ["PC1 ↔ PC2", ["ping", "PC1", "PC2"]], ["PC1 → SRV SSH заблоковано", ["tcp", "PC1", "SRV", 22]]],
    why: "Новий рядок додається в КІНЕЦЬ (номер 40), після deny ip … host SRV — він ніколи не спрацює. Зламано нічого не буде, але й мета не досягнута; потрібен номер послідовності менший за deny, напр. 15 permit udp …" , goalNote: "DNS для PC1 не запрацює" },
  { id: "psec-max", lab: "net-psec", t: "SRWE11", title: "Port security на Fa0/1: максимум 1 → 2", intent: "До PC1 через IP-телефон підключать ще один пристрій.",
    ch: [["S1", ["interface FastEthernet0/1", "switchport port-security maximum 2"]]], show: ["S1", "show port-security interface FastEthernet0/1"],
    probes: [["PC1 → R1", ["ping", "PC1", "192.168.10.1"]], ["PC2 → R1", ["ping", "PC2", "192.168.10.1"]]],
    why: "Збільшення maximum нічого не ламає: sticky-адреса PC1 лишається, з'являється місце для ще однієї. (Зменшення нижче кількості вже вивчених адрес викликало б помилку.)" }];
function cabProbe(N, ses, p) { const ipOf = x => /^\d/.test(x) ? x : (N.dev[x] || {}).ip; try {
  if (p[0] === "ping") return N.flow(p[1], ipOf(p[2]), "icmp").ok; if (p[0] === "tcp") return N.flow(p[1], ipOf(p[2]), "tcp", p[3]).ok;
  if (p[0] === "nb") { const s = ses[p[1]]; s.exec("end"); s.exec("enable"); return s.exec("show ip ospf neighbor").split("\n").filter(l => /FULL/.test(l)).length >= p[2]; }
  if (p[0] === "dhcp") { N.release(p[1]); N.dhcp(p[1]); N.recompute(); return !!N.dev[p[1]].ip; }
  if (p[0] === "hsrp") return (N.hsrpState(p[1], p[2], p[3]) || {}).state === p[4]; if (p[0] === "cmd") { const s = ses[p[1]]; s.exec("end"); s.exec("enable"); return p[3].test(s.exec(p[2])); } } catch (e) { return false; } return false; }
function cabEval(c) { const sc = CLI.NETSCEN.find(s => s.id === c.lab); const N = CLI.solveNet(sc); const ses = CLI.sessionsFor(N); for (const s of Object.values(ses)) { s.exec("enable"); } N.recompute();
  const before = c.probes.map(p => cabProbe(N, ses, p[1])); const shB = (() => { const s = ses[c.show[0]]; s.exec("end"); return s.exec(c.show[1]); })(); const errs = [];
  for (const [d, L] of c.ch) { const s = ses[d]; s.exec("end"); s.exec("configure terminal"); for (const l of L) { const o = s.exec(l); if (/% (Invalid|Incomplete)/.test(o)) errs.push(d + ": " + l); } s.exec("end"); } for (let i = 0; i < 3; i++) N.recompute();
  const after = c.probes.map(p => cabProbe(N, ses, p[1])); const shA = (() => { const s = ses[c.show[0]]; s.exec("end"); return s.exec(c.show[1]); })();
  const good = c.probes.every((p, i) => p[2] === undefined ? after[i] === before[i] : after[i] === p[2]) && !c.goalNote; return { before, after, shB, shA, errs, verdict: good ? "approve" : "reject" }; }
let CABV = null;
function cabDiff(c) { return c.ch.map(([d, L]) => `<div class="small muted" style="margin-top:4px">${d}(config)#</div>` + L.map(l => { const neg = /^no\s/.test(l), ctx = /^(interface|router|ip access-list|line)\s/.test(l); return `<div style="font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;${ctx ? "opacity:.75" : neg ? "color:var(--bad)" : "color:var(--ok)"}">${ctx ? "&nbsp;&nbsp;" : neg ? "− " : "+ "}${esc(l)}</div>`; }).join("")).join(""); }
VIEWS.cab = { html: () => { const H = lsGet(CAB_LS, {});
  if (!CABV) { const done = CAB.filter(c => H[c.id]); const ok = done.filter(c => H[c.id].v).length;
    return `<div class="card"><div class="row"><h2 class="grow" style="margin:0">📝 Перевірка змін (CAB)</h2><button class="mini ghost" data-act="home">✕</button></div>
      <p class="small muted" style="margin:6px 0 8px">Ви — рецензент Change Advisory Board. Для кожного запиту: мета зміни, поточний стан і diff. Передбачте, що зміниться, і схваліть або відхиліть. Потім зміну застосовують у симуляторі — і видно, що сталося насправді.</p>
      ${done.length ? `<div class="kv"><span>Розглянуто</span><span>${done.length}/${CAB.length}</span></div><div class="kv"><span>Вердикт правильний</span><b>${ok}/${done.length}</b></div>` : ""}
      <ul class="small" style="padding-left:0;list-style:none">${CAB.map(c => `<li style="margin:4px 0"><button class="${H[c.id] ? "" : "primary"}" style="width:100%;text-align:left" data-act="cabopen" data-id="${c.id}">${H[c.id] ? (H[c.id].v ? "✅" : "❌") : "🆕"} ${esc(c.title)} <span class="muted">· ${esc(tlabel(c.t))}</span></button></li>`).join("")}</ul></div><button class="ghost" data-act="home">На головну</button>`; }
  const c = CAB.find(x => x.id === CABV.id); const R = CABV.res; const shB = R ? R.shB : CABV.shB;
  return `<div class="card"><div class="row"><h2 class="grow" style="margin:0">📝 ${esc(c.title)}</h2><button class="mini ghost" data-act="cabquit">✕</button></div>
    <p class="small" style="margin:6px 0"><b>Мета:</b> ${esc(c.intent)} <span class="muted">(лаба «${esc((CLI.NETSCEN.find(s => s.id === c.lab) || {}).title || c.lab)}»)</span></p>
    <h3>Зміна</h3>${cabDiff(c)}
    <details style="margin-top:8px"><summary class="small">Поточний стан: ${esc(c.show[0])}# ${esc(c.show[1])}</summary><div class="cmdline" style="display:block;font-size:11px;max-height:220px;overflow:auto;white-space:pre">${esc(shB || "")}</div></details></div>
  <div class="card"><h2>Ваш прогноз</h2><p class="small muted" style="margin:0 0 6px">Позначте перевірки, результат яких ЗМІНИТЬСЯ після зміни.</p>
    ${c.probes.map((p, i) => `<label style="display:block;margin:4px 0" class="small"><input type="checkbox" id="cabp${i}" ${CABV.pred[i] ? "checked" : ""} ${R ? "disabled" : ""}> ${esc(p[0])}${p[2] !== undefined ? ` <span class="muted">(мета зміни: ${p[2] ? "має запрацювати / стати так" : "має перестати працювати"})</span>` : ""}</label>`).join("")}
    <div class="row" style="margin-top:8px">${R ? "" : `<button class="primary" data-act="cabvote" data-v="approve">✅ Схвалити</button><button data-act="cabvote" data-v="reject">⛔ Відхилити</button>`}</div></div>
  ${R ? `<div class="card"><h2>${CABV.v === R.verdict ? "✅ Вердикт правильний" : "❌ Вердикт неправильний"}: ${R.verdict === "approve" ? "зміну можна схвалити" : "зміну треба відхилити"}</h2>
    <table class="small"><tr><th>Перевірка</th><th>До</th><th>Після</th><th>Ваш прогноз</th></tr>${c.probes.map((p, i) => { const chg = R.before[i] !== R.after[i]; return `<tr><td>${esc(p[0])}</td><td>${R.before[i] ? "✅" : "⛔"}</td><td>${R.after[i] ? "✅" : "⛔"}</td><td>${!!CABV.pred[i] === chg ? "✔ вірно" : "✘ " + (chg ? "змінилось" : "не змінилось")}</td></tr>`; }).join("")}</table>
    ${c.goalNote ? `<p class="small" style="color:var(--bad);margin:6px 0">Мета не досягнута: ${esc(c.goalNote)}.</p>` : ""}<p class="small" style="margin:8px 0">${esc(c.why)}</p>${R.errs.length ? `<p class="small muted">Не прийнято симулятором: ${esc(R.errs.join("; "))}</p>` : ""}
    <details><summary class="small">Після зміни: ${esc(c.show[0])}# ${esc(c.show[1])}</summary><div class="cmdline" style="display:block;font-size:11px;max-height:220px;overflow:auto;white-space:pre">${esc(R.shA)}</div></details>
    <div class="row" style="margin-top:8px">${(() => { const k = CAB.findIndex(x => x.id === c.id); const nx = CAB.slice(k + 1).concat(CAB.slice(0, k)).find(x => !H[x.id]); return nx ? `<button class="primary" data-act="cabopen" data-id="${nx.id}">Наступний запит</button>` : ""; })()}<button class="ghost" data-act="cabquit">До списку</button></div></div>` : ""}`; } };
ACTS.cab = () => { view = "cab"; render(); scrollTop(); };
ACTS.cabopen = el => { const c = CAB.find(x => x.id === el.dataset.id); const sc = CLI.NETSCEN.find(s => s.id === c.lab); const N = CLI.solveNet(sc); const s = CLI.sessionsFor(N)[c.show[0]]; s.exec("enable"); CABV = { id: c.id, pred: [], res: null, shB: s.exec(c.show[1]) }; view = "cab"; render(); scrollTop(); };
ACTS.cabquit = () => { CABV = null; render(); };
ACTS.cabvote = el => { const c = CAB.find(x => x.id === CABV.id); CABV.pred = c.probes.map((_, i) => !!($("#cabp" + i) || {}).checked); CABV.v = el.dataset.v; CABV.res = cabEval(c); const ok = CABV.v === CABV.res.verdict; const pr = c.probes.every((_, i) => CABV.pred[i] === (CABV.res.before[i] !== CABV.res.after[i]));
  const H = lsGet(CAB_LS, {}); H[c.id] = { v: ok, p: pr, ts: Date.now() }; lsSet(CAB_LS, H); record("cab-" + c.id, ok && pr); render(); };
window.CABT = { CAB, cabEval };
