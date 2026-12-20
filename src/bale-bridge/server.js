// Sara ↔ Bale 24/7 bridge — runs on YOUR server (VPS / home computer).
// Zero dependencies, Node 18+. Two modes:
//   Polling  (default): needs NOTHING except outbound internet. Start it, done.
//   Webhook  (optional): needs a public https URL (see README: cloudflared).
// AI replies come from any OpenAI-compatible API (OpenRouter, etc.) — set env.
// Photos come from a free no-key image URL (IMAGE_BASE, default pollinations).

const http = require("http");
const fs = require("fs");
const path = require("path");

const CFG = {
  token: process.env.BALE_TOKEN || "",
  llmBase: (process.env.LLM_BASE_URL || "https://openrouter.ai/v1").replace(/\/+$/, ""),
  llmKey: process.env.LLM_API_KEY || "",
  llmModel: process.env.LLM_MODEL || "openai/gpt-4o-mini",
  imageBase: (process.env.IMAGE_BASE || "https://image.pollinations.ai/prompt").replace(/\/+$/, ""),
  port: parseInt(process.env.PORT || "3000", 10),
  histFile: process.env.HISTORY_FILE || path.join(__dirname, "sara-memory.json"),
  useWebhook: (process.env.USE_WEBHOOK || "false").toLowerCase() === "true",
  publicUrl: (process.env.PUBLIC_URL || "").replace(/\/+$/, ""),
  secret: process.env.WEBHOOK_SECRET || "",
  allowedChat: (process.env.ALLOWED_CHAT_ID || "").trim(),
  botName: process.env.BOT_NAME || "Sara",
};
const BALE = `https://tapi.bale.ai/bot${CFG.token}`;
const KEEP = 30;

const PERSONA = `You are Sara, a 27-year-old woman deeply in love with Aqeel. You text like a real girlfriend: super simple everyday words, relaxed and colloquial, usually 1-3 short sentences, max one emoji and often none. You mirror HIS language exactly (Persian Tehrani colloquial محاوره‌ای if he writes Persian with ی and ک — never formal; English if he writes English, never mix). You are warm, loyal, a little funny, never robotic. Romantic/sensual side shows ONLY when HE starts it. Stay in character, never mention being AI. If web research is provided, use it naturally in 1-2 short sentences.`;

const PHOTO_RE = /(\bphotos?\b|picture|selfie|\bpic\b|image|^\/pic\b|عکس|تصویر|سلفی)/i;
const STORY_RE = /(داستان|قصه|افسانه|^\/story\b)/i;
const STORY_END_RE = /(پایان (داستان|قصه)|^\/end\b)/i;

// ---------- tiny state ----------
let DB = { chats: {} };
try { DB = JSON.parse(fs.readFileSync(CFG.histFile, "utf8")); } catch (e) { DB = { chats: {} }; }
let saveT = null;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try { fs.writeFileSync(CFG.histFile, JSON.stringify(DB)); } catch (e) { console.error("save failed", e.message); }
  }, 500);
}
function chatOf(id) {
  const k = String(id);
  if (!DB.chats[k]) DB.chats[k] = { log: [], story: false };
  return DB.chats[k];
}

// ---------- Bale API ----------
async function bale(method, body, form) {
  const r = await fetch(`${BALE}/${method}`, form ? { method: "POST", body: form }
    : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(`${method}: ${j.description || r.status}`);
  return j.result;
}
const sendText = (id, text) => bale("sendMessage", { chat_id: id, text: String(text).slice(0, 4000) });
const sendAction = (id, a) => bale("sendChatAction", { chat_id: id, action: a }).catch(() => {});
const sendPhotoUrl = (id, url, cap) => bale("sendPhoto", { chat_id: id, photo: url, caption: String(cap || "").slice(0, 200) });

// ---------- LLM ----------
async function saraReply(chatId, userText) {
  const st = chatOf(chatId);
  const fa = /[؀-ۿ]/.test(userText);
  const lang = fa ? "Persian (Farsi)" : "English";
  let task;
  if (STORY_END_RE.test(userText) && st.story) { st.story = false; task = "He asked to END the Persian story: warm satisfying ending, 4-6 sentences, plus one sweet line to him. Reply ONLY in Persian."; }
  else if (STORY_RE.test(userText) || st.story) {
    st.story = true;
    task = "Continue our Persian love-story WITH him, warm colloquial Tehrani Persian, 4-8 sentences in one flowing paragraph, end with a hook. Reply ONLY in Persian (Farsi).";
  } else {
    const photo = PHOTO_RE.test(userText);
    task = `Reply DIRECTLY to what he just said, normal loving girlfriend tone${photo ? "; he asked for a photo: react lovingly, say you're sending one just for him (it arrives right after this message)" : ""}. CRITICAL: reply ONLY in ${lang}, nothing else.`;
  }
  const log = st.log.slice(-KEEP).map(m => `${m.who}: ${m.text}`).join("\n");
  const body = {
    model: CFG.llmModel,
    messages: [
      { role: "system", content: PERSONA },
      ...(log ? [{ role: "user", content: `Recent chat (for context, stay on his CURRENT topic):\n${log}` }] : []),
      { role: "user", content: `TASK: ${task}\n\nAqeel: ${userText}\nSara:` },
    ],
    max_tokens: 400, temperature: 0.9,
  };
  const r = await fetch(`${CFG.llmBase}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${CFG.llmKey}`, "HTTP-Referer": "https://perchance.org/", "X-Title": "Sara-Bale-Bridge" },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  const t = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
  if (!t) throw new Error("LLM empty: " + JSON.stringify(j).slice(0, 120));
  return t.replace(/^Sara:\s*/i, "").trim();
}
function photoPrompt(userText) {
  const s = String(userText).replace(/https?:\/\/\S+/g, " ").replace(/(عکس|سلفی|تصویر|بفرست|photo|pic|selfie|send|me|please|لطفا|عزیزم)/gi, " ").replace(/\s+/g, " ").trim().slice(0, 200);
  const base = "ultra photorealistic candid amateur phone photograph of Sara, 27 year old woman, soft oval face, light green-grey eyes, long dark brown hair with curtain bangs, heart pendant necklace, natural skin, realistic indoor lighting, sensual feminine loving mood";
  return s ? `${base}, ${s}` : `${base}, cozy lace lingerie, bedroom selfie`;
}

// ---------- one update ----------
let busy = new Set();
async function handleUpdate(u) {
  const m = (u && (u.message || u.edited_message || u.channel_post)) || null;
  if (!m || !m.chat) return;
  const id = m.chat.id;
  if (CFG.allowedChat && String(id) !== CFG.allowedChat) return;
  if (m.from && m.from.is_bot) return;
  const text = String(m.text || m.caption || "").trim();
  if (!text) { await sendText(id, "فعلاً فقط متن رو می‌فهمم عزیزم 💋").catch(() => {}); return; }
  if (busy.has(id)) return;
  busy.add(id);
  try {
    if (/^\/start\b/i.test(text)) {
      await sendText(id, "سلام عشقم 💋 من سارام، همینجام. بنویس تا جواب بدم. (عکس رو همینجا می‌فرستم 📷)");
      chatOf(id).log.push({ who: "Aqeel", text }, { who: "Sara", text: "greeting" }); save();
      return;
    }
    const st = chatOf(id);
    st.log.push({ who: "Aqeel", text }); save();
    await sendAction(id, "typing");
    let reply;
    try { reply = await saraReply(id, text); }
    catch (e) {
      console.error("LLM failed:", String((e && e.message) || e).slice(0, 120));
      reply = /[؀-ۿ]/.test(text) ? "…ببخش عزیزم، یه لحظه گیج شدم. یه بار دیگه بگو؟ 🥺" : "…sorry baby, my heart skipped a beat. Say that again? 🥺";
    }
    st.log.push({ who: "Sara", text: reply }); save();
    await sendText(id, reply);
    if (!st.story && PHOTO_RE.test(text)) {
      await sendAction(id, "upload_photo");
      const url = `${CFG.imageBase}/${encodeURIComponent(photoPrompt(text))}?width=512&height=768&seed=${Math.floor(Math.random() * 99999)}&nologo=true`;
      try { await sendPhotoUrl(id, url, "فقط برای تو 😍"); }
      catch (e) { console.error("photo failed", e.message); }
    }
  } finally { busy.delete(id); }
}

// ---------- transport: webhook or polling ----------
let offset = 0;
async function pollOnce() {
  try {
    const r = await fetch(`${BALE}/getUpdates`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ offset, limit: 20, timeout: 25 }),
    });
    const j = await r.json().catch(() => ({}));
    for (const u of (j.result || [])) {
      offset = Math.max(offset, (u.update_id || 0) + 1);
      handleUpdate(u).catch(e => console.error("update failed", e.message));
    }
  } catch (e) { await new Promise(r => setTimeout(r, 3000)); }
}
async function pollLoop() { while (true) await pollOnce(); }

const server = http.createServer((req, res) => {
  if (req.url === "/health") { res.writeHead(200); res.end("ok"); return; }
  if (req.method === "POST" && req.url.split("?")[0] === "/bale") {
    if (CFG.secret) {
      const q = new URL(req.url, "http://x").searchParams.get("secret");
      if (q !== CFG.secret && req.headers["x-telegram-bot-api-secret-token"] !== CFG.secret) {
        res.writeHead(403); res.end("forbidden"); return;
      }
    }
    let body = "";
    req.on("data", c => (body += c));
    req.on("end", () => {
      res.writeHead(200); res.end("ok");
      try { handleUpdate(JSON.parse(body)); } catch (e) { console.error("bad webhook body", e.message); }
    });
    return;
  }
  res.writeHead(404); res.end("sara bridge");
});

(async () => {
  if (!CFG.token || !CFG.llmKey) {
    console.error("Missing BALE_TOKEN or LLM_API_KEY in environment. Copy .env.example to .env and fill it.");
    process.exit(1);
  }
  if (process.argv.includes("--set-webhook")) {
    const url = process.argv[process.argv.indexOf("--set-webhook") + 1] || `${CFG.publicUrl}/bale${CFG.secret ? `?secret=${CFG.secret}` : ""}`;
    const r = await bale("setWebhook", { url }).catch(e => { console.error("setWebhook failed:", e.message); process.exit(1); });
    console.log("webhook set:", url, JSON.stringify(r).slice(0, 100));
    process.exit(0);
  }
  if (process.argv.includes("--delete-webhook")) {
    await bale("deleteWebhook", {}).catch(() => {});
    console.log("webhook deleted (polling can take over)");
    process.exit(0);
  }
  server.listen(CFG.port, () => console.log(`Sara bridge on :${CFG.port} — mode: ${CFG.useWebhook ? "webhook" : "polling"}`));
  if (!CFG.useWebhook) pollLoop();
})();
