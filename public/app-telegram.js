"use strict";
// Telegram «питання дня» без сервера: GitHub Actions (.github/workflows/daily-question.yml) щоранку надсилає 3 питання.
// Застосунок вивантажує чергу повторення і слабкі теми у файл репозиторію (vault або інший) — workflow читає його.
const TG_LS = "ccna.tg";
const tgCfg = () => Object.assign({ repo: opts.obRepo || "", path: ".ccna/tg-queue.json", auto: false, last: 0 }, lsGet(TG_LS, {}));
function tgQueue() { const due = (typeof reviewQueue === "function" ? reviewQueue() : []).map(q => q.id).filter(id => QMAP[id] && (QMAP[id].type || "mc") === "mc").slice(0, 40);
  const weak = TOPICS.map(t => [t.id, topicReady(t.id)]).filter(([, r]) => r && r.seen >= 3).sort((a, b) => a[1].p - b[1].p).slice(0, 5).map(x => x[0]); return { v: 1, ts: Date.now(), due, weak }; }
async function tgPush() { const c = tgCfg(); const tok = (() => { try { return localStorage.getItem(GH_TOK) || ""; } catch (e) { return ""; } })(); if (!tok) throw new Error("немає токена GitHub (розділ «Імпорт з Obsidian»)"); if (!/^[\w.-]+\/[\w.-]+$/.test(c.repo)) throw new Error("вкажіть репозиторій власник/назва");
  const br = (await ghJson("https://api.github.com/repos/" + c.repo, tok)).default_branch; const Q = tgQueue(); await ghPut(c.repo, br, c.path.replace(/^\//, ""), JSON.stringify(Q), tok); c.last = Date.now(); lsSet(TG_LS, c); return Q; }
setTimeout(() => { const c = tgCfg(); if (c.auto && c.repo && Date.now() - (c.last || 0) > 20 * 3600e3) tgPush().catch(() => { }); }, 7000);
let TGV = { msg: "" };
VIEWS.telegram = { html: () => { const c = tgCfg(); const Q = tgQueue(); const app = location.origin + location.pathname.replace(/index\.html$/, "");
  return `<div class="card"><div class="row"><h2 class="grow" style="margin:0">📨 Telegram: питання дня</h2><button class="mini ghost" data-act="home">✕</button></div>
    <p class="small muted" style="margin:6px 0 8px">Щоранку бот надсилає 3 питання: спершу з вашої черги повторення, потім зі слабких тем. Відповідь схована під спойлером, посилання відкриває питання в тренажері. Сервер не потрібен: усе робить GitHub Actions у репозиторії тренажера.</p>
    <h3>Налаштування (один раз, ~5 хв)</h3><ol class="small" style="padding-left:18px">
      <li>У Telegram напишіть <b>@BotFather</b> → <code>/newbot</code> → отримаєте токен бота.</li>
      <li>Напишіть своєму боту будь-що, потім відкрийте <code>https://api.telegram.org/bot&lt;токен&gt;/getUpdates</code> — у <code>"chat":{"id":…}</code> ваш chat id.</li>
      <li>Репозиторій тренажера (форк) → Settings → Secrets and variables → Actions → <b>Secrets</b>: <code>TG_TOKEN</code>, <code>TG_CHAT</code>; для приватного репозиторію черги ще <code>QUEUE_TOKEN</code> (fine-grained PAT лише з Contents: Read на нього).</li>
      <li>Там само → <b>Variables</b>: <code>APP_URL</code> = <code>${esc(app)}</code>, <code>QUEUE_REPO</code> = <code>${esc(c.repo || "власник/vault")}</code>, <code>QUEUE_PATH</code> = <code>${esc(c.path)}</code>.</li>
      <li>Actions → «Telegram — питання дня» → Run workflow — перевірка. Далі щодня автоматично (GitHub вимикає розклад після 60 днів без комітів у репозиторії — тоді просто ввімкніть знову).</li></ol>
    <h3>Черга для бота</h3><div class="row"><label class="small">Репозиторій <input id="tgrepo" value="${esc(c.repo)}" placeholder="Maxkor17/obsidian-vault" style="width:190px"></label><label class="small">Файл <input id="tgpath" value="${esc(c.path)}" style="width:170px"></label></div>
    <label class="small" style="display:block;margin-top:6px"><input type="checkbox" id="tgauto" ${c.auto ? "checked" : ""}> вивантажувати автоматично раз на день, коли відкриваю тренажер</label>
    <div class="row" style="margin-top:8px"><button class="primary" data-act="tgpush">⬆ Вивантажити чергу зараз</button><button class="ghost" data-act="tgdl">⬇ tg-queue.json</button></div>
    <p class="small" id="tgmsg" style="margin:6px 0 0">${esc(TGV.msg || (c.last ? "Останнє вивантаження: " + new Date(c.last).toLocaleString("uk-UA") : ""))}</p>
    <div class="kv" style="margin-top:6px"><span>У черзі повторення (тип «один варіант»)</span><b>${Q.due.length}</b></div><div class="kv"><span>Слабкі теми</span><span>${esc(Q.weak.join(", ") || "—")}</span></div>
    <p class="small muted" style="margin:6px 0 0">У файлі лише ID питань і коди тем. Без черги бот бере випадкові питання з банку.</p></div>
  <button class="ghost" data-act="home">На головну</button>`; } };
const tgRead = () => { const c = tgCfg(); const v = id => ($("#" + id) || {}).value; if (v("tgrepo") != null) c.repo = v("tgrepo").trim().replace(/^https:\/\/github\.com\//, "").replace(/\/$/, ""); if (v("tgpath") != null) c.path = v("tgpath").trim() || ".ccna/tg-queue.json"; const a = $("#tgauto"); if (a) c.auto = a.checked; lsSet(TG_LS, c); return c; };
ACTS.telegram = () => { view = "telegram"; render(); scrollTop(); };
ACTS.tgdl = () => { tgRead(); saveDownload("tg-queue.json", JSON.stringify(tgQueue()), "application/json"); };
ACTS.tgpush = async () => { tgRead(); const m = $("#tgmsg"); const say = t => { TGV.msg = t; if (m) m.textContent = t; }; say("Вивантажую…"); try { const Q = await tgPush(); say(`Готово ✅ ${Q.due.length} питань у черзі, слабкі теми: ${Q.weak.join(", ") || "—"}`); } catch (e) { say("Помилка: " + e.message); } };
