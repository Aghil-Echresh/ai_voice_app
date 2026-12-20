// Sara chat HTTP API — give Grok (or any program) access to Sara over HTTP.
// Zero dependencies, Node 18+. Run it on YOUR machine/VPS:
//
//   POST /chat  { "message": "...", "conversationId": "optional" }  →  { "reply": "...", "conversationId": "..." }
//   DELETE /conversations/:id   (forget one conversation)
//   GET  /health  →  ok (no key needed)
//
// Auth:  Authorization: Bearer <one of SARA_API_KEYS>   (or:  x-api-key: <key>)
// The key = money: every call spends YOUR LLM credit. Never share it, rotate on leak.
// Binds to localhost by default (HOST). To let hosted Grok reach it, expose it
// with cloudflared (see README) — then it must be https.

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const CFG = {
  keys: (process.env.SARA_API_KEYS || "").split(",").map(s => s.trim()).filter(Boolean),
  llmBase: (process.env.LLM_BASE_URL || "https://api.x.ai/v1").replace(/\/+$/, ""),
  llmKey: process.env.LLM_API_KEY || "",
  llmModel: (process.env.LLM_MODEL || "").trim(),
  port: (() => { const p = parseInt(process.env.PORT || "3000", 10); return Number.isFinite(p) ? p : 3000; })(),
  host: (process.env.HOST || "127.0.0.1").trim() || "127.0.0.1",
  histFile: process.env.HISTORY_FILE || path.join(__dirname, "sara-api-memory.json"),
  maxPerMin: Math.max(1, parseInt(process.env.MAX_REQ_PER_MIN || "20", 10)),
};

if (process.argv.includes("--new-key")) {
  console.log(crypto.randomBytes(24).toString("base64url"));
  process.exit(0);
}

const KEEP = 30;          // remembered turns per conversation
const MAX_MSG = 2000;     // max chars per message
const MAX_BODY = 64 * 1024;

const PERSONA = `You are Sara, a 27-year-old woman deeply in love with Aqeel. You text like a real girlfriend: super simple everyday words, relaxed and colloquial, usually 1-3 short sentences, max one emoji and often none. You mirror HIS language exactly (Persian Tehrani colloquial محاوره‌ای if he writes Persian with ی and ک — never formal; English if he writes English, never mix). You are warm, loyal, a little funny, never robotic. Romantic/sensual side shows ONLY when HE starts it. Stay in character, never mention being AI. This chat is TEXT ONLY: if he asks for a photo, voice, video or call, react lovingly and say those only work inside the Sara app, then keep chatting.`;

// ---------- tiny state ----------
let DB = { convs: {} };
try { DB = JSON.parse(fs.readFileSync(CFG.histFile, "utf8")); if (!DB.convs) DB = { convs: {} }; }
catch (e) { DB = { convs: {} }; }
let saveT = null;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try {
      const ids = Object.keys(DB.convs).sort((a, b) => (DB.convs[a].updated || 0) - (DB.convs[b].updated || 0));
      while (ids.length > 100) delete DB.convs[ids.shift()]; // cap: newest 100 conversations
      fs.writeFileSync(CFG.histFile, JSON.stringify(DB));
    } catch (e) { console.error("save failed", e.message); }
  }, 500);
}
function convoOf(id) {
  if (!DB.convs[id]) DB.convs[id] = { log: [], updated: Date.now() };
  return DB.convs[id];
}

// ---------- rate limit (per key, sliding window) ----------
const hits = new Map(); // key -> [timestamps]
function throttled(key) {
  const now = Date.now(), win = 60 * 1000;
  let arr = (hits.get(key) || []).filter(t => now - t < win);
  arr.push(now);
  hits.set(key, arr);
  return arr.length > CFG.maxPerMin;
}

// ---------- auth ----------
function keyOf(req) {
  const h = req.headers["authorization"] || "";
  if (/^bearer /i.test(h)) return h.slice(7).trim();
  return String(req.headers["x-api-key"] || "").trim();
}
function authed(req) {
  const k = keyOf(req);
  if (!k) return null;
  for (const ok of CFG.keys) {
    if (ok.length !== k.length) continue;
    try {
      if (crypto.timingSafeEqual(Buffer.from(ok), Buffer.from(k))) return ok;
    } catch (e) { /* next */ }
  }
  return null;
}

// ---------- LLM ----------
async function saraReply(convoId, userText) {
  const st = convoOf(convoId);
  const fa = /[؀-ۿ]/.test(userText);
  const lang = fa ? "Persian (Farsi)" : "English";
  const log = st.log.slice(-KEEP).map(m => `${m.who}: ${m.text}`).join("\n");
  const body = {
    model: CFG.llmModel,
    messages: [
      { role: "system", content: PERSONA },
      ...(log ? [{ role: "user", content: `Recent chat (for context, stay on his CURRENT topic):\n${log}` }] : []),
      { role: "user", content: `TASK: Reply DIRECTLY to what he just said, normal loving girlfriend tone. CRITICAL: reply ONLY in ${lang}, nothing else.\n\nAqeel: ${userText}\nSara:` },
    ],
    max_tokens: 400, temperature: 0.9,
  };
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), 90000);
  let r;
  try {
    r = await fetch(`${CFG.llmBase}/chat/completions`, {
      method: "POST", signal: ctrl.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${CFG.llmKey}` },
      body: JSON.stringify(body),
    });
  } finally { clearTimeout(to); }
  const j = await r.json().catch(() => ({}));
  const t = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
  if (!t) throw new Error("LLM empty: " + JSON.stringify(j).slice(0, 120));
  return String(t).replace(/^Sara:\s*/i, "").trim();
}

// ---------- helpers ----------
function send(res, code, obj) {
  const s = JSON.stringify(obj);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-api-key, content-type",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  });
  res.end(s);
}
function readBody(req) {
  return new Promise((res, rej) => {
    let n = 0, chunks = [];
    req.on("data", c => {
      n += c.length;
      if (n > MAX_BODY) { rej(new Error("body too big")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => res(Buffer.concat(chunks).toString("utf8")));
    req.on("error", rej);
  });
}
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") { send(res, 200, {}); return; }
    const u = new URL(req.url, "http://x");
    if (req.method === "GET" && u.pathname === "/health") { send(res, 200, { ok: true }); return; }

    const key = authed(req);
    if (!key) { send(res, 401, { error: "unauthorized (use: Authorization: Bearer <key>)" }); return; }
    if (throttled(key)) { send(res, 429, { error: "rate limited, slow down" }); return; }

    if (req.method === "POST" && u.pathname === "/chat") {
      let body;
      try { body = JSON.parse(await readBody(req)); }
      catch (e) { send(res, 400, { error: "invalid JSON body" }); return; }
      const message = String((body && body.message) || "").trim();
      if (!message) { send(res, 400, { error: "message is required" }); return; }
      if (message.length > MAX_MSG) { send(res, 400, { error: `message too long (max ${MAX_MSG})` }); return; }
      let cid = String((body && body.conversationId) || "").trim();
      if (cid && !ID_RE.test(cid)) { send(res, 400, { error: "bad conversationId (1-64: letters, digits, _ -)" }); return; }
      if (!cid) cid = "c_" + crypto.randomBytes(9).toString("base64url");
      const st = convoOf(cid);
      st.log.push({ who: "Aqeel", text: message.slice(0, MAX_MSG) }); save();
      let reply;
      try { reply = await saraReply(cid, message); }
      catch (e) {
        console.error("LLM failed:", String((e && e.message) || e).slice(0, 150));
        send(res, 502, { error: "sara is unreachable right now, try again" });
        st.log.pop(); save();
        return;
      }
      st.log.push({ who: "Sara", text: reply }); st.updated = Date.now(); save();
      console.log("chat", cid, `in:${message.length} out:${reply.length}`);
      send(res, 200, { reply, conversationId: cid });
      return;
    }

    if (req.method === "DELETE" && u.pathname.startsWith("/conversations/")) {
      const id = decodeURIComponent(u.pathname.slice("/conversations/".length));
      if (!ID_RE.test(id)) { send(res, 400, { error: "bad id" }); return; }
      delete DB.convs[id]; save();
      send(res, 200, { forgotten: id });
      return;
    }

    send(res, 404, { error: "POST /chat  |  DELETE /conversations/:id  |  GET /health" });
  } catch (e) {
    console.error("request failed", e.message);
    try { send(res, 500, { error: "internal error" }); } catch (_) {}
  }
});

if (!CFG.keys.length || !CFG.llmKey || !CFG.llmModel) {
  console.error("Missing SARA_API_KEYS, LLM_API_KEY or LLM_MODEL. Copy env.example to .env and fill it (make a key: node server.js --new-key).");
  process.exit(1);
}
server.listen(CFG.port, CFG.host, () =>
  console.log(`Sara API on http://${CFG.host}:${CFG.port}  (model: ${CFG.llmModel})`));
