// Telegram «питання дня»: щоранку надсилає 3 питання з черги повторення тренажера (або зі слабких тем, або випадкові).
// Запуск: node scripts/daily-question.mjs [--dry-run] [--n 3]
// Змінні середовища: TG_TOKEN, TG_CHAT (обов'язкові для надсилання), APP_URL (посилання на тренажер),
//   QUEUE_REPO + QUEUE_PATH (+ QUEUE_TOKEN для приватного репозиторію) — файл черги, який вивантажує застосунок.
import { createRequire } from "module"; import fs from "fs"; import path from "path"; import { fileURLToPath } from "url";
const require = createRequire(import.meta.url); const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public");
const args = process.argv.slice(2); const DRY = args.includes("--dry-run"); const N = Number(args[args.indexOf("--n") + 1]) || 3; const env = process.env;
globalThis.window = {}; for (const f of fs.readdirSync(root).filter(f => /^questions.*\.js$/.test(f)).sort()) { try { require(path.join(root, f)); } catch (e) { console.warn("пропускаю " + f + ": " + e.message); } }
const all = Object.keys(window).filter(k => k.startsWith("QB_") && Array.isArray(window[k])).flatMap(k => window[k]);
const pool = all.filter(q => (q.type || "mc") === "mc" && Array.isArray(q.o) && q.o.length >= 2 && Array.isArray(q.a) && q.a.length === 1 && q.q.length < 600 && !q.img);
const byId = new Map(pool.map(q => [q.id, q]));
async function queue() { if (!env.QUEUE_REPO || !env.QUEUE_PATH) return null; const url = `https://api.github.com/repos/${env.QUEUE_REPO}/contents/${env.QUEUE_PATH.split("/").map(encodeURIComponent).join("/")}`;
  const r = await fetch(url, { headers: Object.assign({ Accept: "application/vnd.github.raw+json", "User-Agent": "ccna-daily" }, env.QUEUE_TOKEN ? { Authorization: "Bearer " + env.QUEUE_TOKEN } : {}) });
  if (!r.ok) { console.warn("черга недоступна: HTTP " + r.status); return null; } try { return JSON.parse(await r.text()); } catch (e) { console.warn("черга: не JSON"); return null; } }
const day = Math.floor(Date.now() / 864e5); const rnd = (() => { let s = day * 2654435761 % 2 ** 32; return () => (s = (s * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32; })();
const pick = (arr, n, taken) => { const a = arr.filter(q => !taken.has(q.id)); const out = []; while (a.length && out.length < n) out.push(a.splice(Math.floor(rnd() * a.length), 1)[0]); out.forEach(q => taken.add(q.id)); return out; };
const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const strip = s => String(s).replace(/<[^>]+>/g, "").replace(/\*\*/g, "").trim();
function fmt(q0, k, total, src) { const L = "ABCDEFGH"; const ord = q0.o.map((_, i) => i).sort(() => rnd() - 0.5); const q = Object.assign({}, q0, { o: ord.map(i => q0.o[i]), a: [ord.indexOf(q0.a[0])] }); const ok = q.a[0];
  const ex = strip((q.o[ok] || [])[1] || q.x || "").replace(/^(Правильно|Вірно|Так|Correct|Right)[.!:,]?\s*/i, "").slice(0, 350);
  const link = env.APP_URL ? `\n<a href="${esc(env.APP_URL.replace(/\/?$/, "/") + "#q=" + encodeURIComponent(q.id))}">Відкрити в тренажері</a>` : "";
  return `<b>📨 Питання дня ${k}/${total}</b> · ${esc(q.t)}${src ? " · " + esc(src) : ""}\n\n${esc(strip(q.q))}\n\n${q.o.map((o, i) => `${L[i]}) ${esc(strip(o[0]))}`).join("\n")}\n\nВідповідь: <tg-spoiler>${L[ok]}) ${esc(strip(q.o[ok][0]))}${ex ? " — " + esc(ex) : ""}</tg-spoiler>${link}`; }
async function send(text) { const r = await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: env.TG_CHAT, text, parse_mode: "HTML", disable_web_page_preview: true }) });
  const j = await r.json().catch(() => ({})); if (!j.ok) throw new Error("Telegram: " + (j.description || r.status)); }
const Q = await queue(); const taken = new Set(); let chosen = [];
if (Q && Array.isArray(Q.due)) chosen.push(...pick(Q.due.map(id => byId.get(id)).filter(Boolean), N, taken).map(q => [q, "з черги повторення"]));
if (chosen.length < N && Q && Array.isArray(Q.weak) && Q.weak.length) chosen.push(...pick(pool.filter(q => Q.weak.includes(q.t)), N - chosen.length, taken).map(q => [q, "слабка тема"]));
if (chosen.length < N) chosen.push(...pick(pool, N - chosen.length, taken).map(q => [q, ""]));
const msgs = chosen.map(([q, src], i) => fmt(q, i + 1, chosen.length, src)); if (Q && Q.ts) console.log("черга від " + new Date(Q.ts).toISOString() + ": due " + (Q.due || []).length + ", weak " + (Q.weak || []).join(","));
if (DRY || !env.TG_TOKEN || !env.TG_CHAT) { if (!DRY) console.log("TG_TOKEN або TG_CHAT не задано — лише показую повідомлення (додайте секрети в Settings → Secrets and variables → Actions)."); for (const m of msgs) console.log("\n" + m); process.exit(0); }
for (const m of msgs) await send(m); console.log("Надіслано " + msgs.length + " питань.");
