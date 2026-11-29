// NetDevOps CI для мережевих конфігурацій: застосовує configs/*.cfg до топології topology.json у CLI-симуляторі тренажера,
// перевіряє синтаксис, правила безпеки й тести досяжності з tests.yaml і пише звіт Markdown.
// Node:    node netci.mjs [--dir .] [--cli ./cli.js] [--report report.md]   (код виходу 1, якщо є помилки)
// Браузер: const { runCI } = await import("./netci.mjs"); runCI({ CLI, topology, configs, tests })
export const SKIP = /^(Building configuration|Current configuration|version |end$|!|boot-(start|end)-marker|no service pad|spanning-tree extend system-id|no service password-encryption|crypto key generate)/;
export function parseTests(text) { const out = []; let cur = null; for (const raw of String(text || "").replace(/\r/g, "").split("\n")) { const l = raw.replace(/\s+#.*$/, ""); if (!l.trim() || /^\s*(tests:|---)\s*$/.test(l)) continue;
    const m = l.match(/^\s*-\s*(\w+):\s*(.*)$/); const k = l.match(/^\s+(\w+):\s*(.*)$/); if (m) { cur = {}; out.push(cur); cur[m[1]] = m[2].replace(/^["']|["']$/g, "").trim(); } else if (k && cur) cur[k[1]] = k[2].replace(/^["']|["']$/g, "").trim(); }
  return out.map(t => ({ name: t.name || `${t.from} → ${t.to}${t.port ? ":" + t.port : ""}`, from: t.from, to: t.to, proto: (t.proto || "icmp").toLowerCase(), port: t.port ? Number(t.port) : null, expect: /^(block|deny|fail|false|no)$/i.test(t.expect || "") ? false : true })); }
// startup-config: інтерфейс без "shutdown" піднімається; хеші секретів не відновити — підставляємо тестовий пароль
export function prepare(text) { const L = []; let inIf = false, sh = false; const close = () => { if (inIf && !sh) L.push(" no shutdown"); };
  for (const raw of String(text || "").replace(/\r/g, "").split("\n")) { let l = raw.replace(/\s+$/, ""); if (/^interface\s/.test(l)) { close(); inIf = true; sh = false; } else if (/^\S/.test(l) && inIf) { close(); inIf = false; } if (/^\s+shutdown$/.test(l)) sh = true;
    l = l.replace(/^(enable secret|username \S+(?: privilege \d+)? secret) (?:[0-9] )?\S+$/, "$1 CI-Test-Pass1!").replace(/^(enable password|username \S+(?: privilege \d+)? password) (?:7 )?\S+$/, "$1 CI-Test-Pass1!").replace(/^(\s*password) 7 \S+$/, "$1 CI-Test-Pass1!"); L.push(l); }
  close(); return L; }
export function lint(name, text) { const F = []; const t = String(text || ""); const add = (sev, msg) => F.push({ dev: name, sev, msg }); const h = (t.match(/^hostname\s+(\S+)/m) || [])[1];
  if (!h) add("error", "немає hostname"); else if (h !== name) add("warn", `hostname ${h} не збігається з назвою файлу ${name}.cfg`);
  if (/^enable password /m.test(t)) add("error", "enable password зберігається слабко — використовуйте enable secret"); else if (!/^enable secret /m.test(t)) add("warn", "немає enable secret");
  if (!/^service password-encryption/m.test(t)) add("warn", "немає service password-encryption");
  const vty = t.split(/\n(?=\S)/).filter(b => /^line vty/.test(b)); for (const b of vty) { if (/transport input (telnet|all)/.test(b)) add("error", `${b.split("\n")[0]}: дозволено Telnet`); else if (!/transport input (ssh|none)/.test(b)) add("warn", `${b.split("\n")[0]}: не обмежено transport input ssh`); if (!/login local|login authentication/.test(b) && !/transport input none/.test(b)) add("warn", `${b.split("\n")[0]}: немає login local`); }
  if (/^ip http server/m.test(t)) add("warn", "увімкнено ip http server (HTTP без шифрування)");
  if (!/^banner (motd|login)/m.test(t)) add("info", "немає банера motd");
  const ifs = t.split(/\n(?=\S)/).filter(b => /^interface /.test(b)); for (const b of ifs) { const n = b.split("\n")[0].replace("interface ", ""); if (/switchport mode trunk/.test(b) && !/switchport trunk native vlan (?!1\b)\d+/.test(b)) add("warn", `${n}: trunk з native VLAN 1`); if (/switchport mode access/.test(b) && !/shutdown/.test(b) && !/spanning-tree portfast/.test(b)) add("info", `${n}: access-порт без spanning-tree portfast`); }
  return F; }
export function runCI({ CLI, topology, configs, tests }) { const T0 = Date.now(); const R = { invalid: [], lint: [], tests: [], devices: [], ok: true }; const def = topology && topology.devices ? topology : { devices: {}, links: [] };
  const { N, ses } = CLI.startNet({ def: () => JSON.parse(JSON.stringify(def)) });
  for (const [name, text] of Object.entries(configs)) { const s = ses[name]; if (!s) { R.invalid.push({ dev: name, line: "(файл)", err: "пристрою немає в topology.json" }); continue; } R.devices.push(name); s.exec("enable"); s.exec("configure terminal");
    for (const raw of prepare(text)) { const l = raw.trim(); if (!l || SKIP.test(l)) continue; const o = s.exec(l); if (/% (Invalid|Incomplete|Ambiguous)/.test(o)) R.invalid.push({ dev: name, line: l, err: o.trim().split("\n").pop() }); }
    if (/^ip domain[- ]name/m.test(text) && /^ip ssh version 2|^line vty[\s\S]*transport input ssh/m.test(text)) s.exec("crypto key generate rsa general-keys modulus 2048"); s.exec("end"); R.lint.push(...lint(name, text)); }
  N.recompute(); for (const [n, d] of Object.entries(N.dev)) if (d.dhcp) { try { N.dhcp(n); } catch (e) { } } for (let i = 0; i < 2; i++) N.recompute();
  for (const t of tests) { let got = false, why = ""; try { const dst = /^\d+\.\d+\.\d+\.\d+$/.test(t.to) ? t.to : (N.dev[t.to] || {}).ip; if (!N.dev[t.from]) why = "немає пристрою " + t.from; else if (!dst) why = "немає адреси " + t.to; else { const f = N.flow(t.from, dst, t.proto === "tcp" || t.proto === "udp" ? t.proto : "icmp", t.port); got = !!f.ok; why = f.why || (f.hops ? f.hops.map(h => h.dev || h).join(" → ") : ""); } } catch (e) { why = e.message; }
    R.tests.push(Object.assign({ got, pass: got === t.expect, why }, t)); }
  R.errors = R.invalid.length + R.lint.filter(f => f.sev === "error").length + R.tests.filter(t => !t.pass).length; R.ok = R.errors === 0; R.ms = Date.now() - T0; return R; }
export function report(R, meta) { const L = [`## ${R.ok ? "✅" : "❌"} NetDevOps CI: ${R.ok ? "усі перевірки пройдено" : R.errors + " помилок"}`, "", meta ? meta + "\n" : "", `Пристроїв: ${R.devices.length} · тестів досяжності: ${R.tests.length} · ${R.ms} мс`, ""];
  L.push("### Синтаксис (симулятор)", "", R.invalid.length ? R.invalid.map(x => `- ❌ **${x.dev}**: \`${x.line}\` — ${x.err}`).join("\n") : "- ✅ усі команди прийнято", "");
  L.push("### Тести досяжності", "", "| Тест | Очікується | Результат |", "|---|---|---|", ...R.tests.map(t => `| ${t.pass ? "✅" : "❌"} ${t.name} | ${t.expect ? "доступ є" : "заблоковано"} | ${t.got ? "доступ є" : "заблоковано"}${!t.pass && t.why ? " — " + String(t.why).replace(/\|/g, "/") : ""} |`), "");
  const lv = { error: "❌", warn: "⚠️", info: "ℹ️" }; L.push("### Правила безпеки", "", R.lint.length ? R.lint.sort((a, b) => ["error", "warn", "info"].indexOf(a.sev) - ["error", "warn", "info"].indexOf(b.sev)).map(f => `- ${lv[f.sev]} **${f.dev}**: ${f.msg}`).join("\n") : "- ✅ зауважень немає", "", "_Згенеровано netci.mjs з [ccna-trainer](https://github.com/Maxkor17/ccna-trainer)._"); return L.join("\n"); }
// ---- запуск у Node ----
if (typeof process !== "undefined" && process.argv && process.argv[1] && /netci\.mjs$/.test(process.argv[1])) {
  const fs = await import("fs"), path = await import("path"), url = await import("url"); const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
  const dir = path.resolve(arg("--dir") || "."); const cli = path.resolve(arg("--cli") || path.join(path.dirname(url.fileURLToPath(import.meta.url)), "cli.js"));
  globalThis.window = globalThis.window || {}; const { createRequire } = await import("module"); createRequire(import.meta.url)(cli); const CLI = globalThis.window.CLI;
  const topology = JSON.parse(fs.readFileSync(path.join(dir, "topology.json"), "utf8")); const cdir = path.join(dir, "configs"); const configs = {};
  for (const f of fs.readdirSync(cdir).filter(f => /\.cfg$/.test(f)).sort()) configs[f.replace(/\.cfg$/, "")] = fs.readFileSync(path.join(cdir, f), "utf8");
  const tf = ["tests.yaml", "tests.yml"].map(f => path.join(dir, f)).find(f => fs.existsSync(f)); const tests = tf ? parseTests(fs.readFileSync(tf, "utf8")) : [];
  const R = runCI({ CLI, topology, configs, tests }); const md = report(R, process.env.GITHUB_SHA ? "Коміт `" + process.env.GITHUB_SHA.slice(0, 7) + "`" : ""); const out = arg("--report"); if (out) fs.writeFileSync(out, md); console.log(md); process.exit(R.ok ? 0 : 1); }
