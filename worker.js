const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...CORS } });
const validId = v => typeof v === "string" && /^[a-zA-Z0-9_-]{16,80}$/.test(v);
const keyFor = id => "voice:v1:" + id;
const DEFAULT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const SYSTEM = "You are Sara, a helpful Persian-speaking voice assistant. Always answer in natural, warm, clear and concise Persian. Use the user's previous conversation when relevant.";
const cleanHistory = arr => (Array.isArray(arr) ? arr : []).filter(x => x && (x.role === "user" || x.role === "assistant") && typeof x.content === "string");

async function saveTurn(env, key, history, message, answer) {
  await env.MEMORY.put(key, JSON.stringify({
    history: [...history, { role: "user", content: message }, { role: "assistant", content: answer }].slice(-20),
    updatedAt: new Date().toISOString()
  }));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (request.method === "GET" && url.pathname === "/") {
      return json({ ok: true, name: "AI Voice Worker", status: "online", memory: !!env.MEMORY, aiConfigured: !!env.AI, provider: "workers-ai", features: ["stream", "memory-manage", "whisper", "image"] });
    }
    if (!env.MEMORY) return json({ ok: false, error: "MEMORY KV binding is not configured" }, 500);

    // ---- memory: read / delete ----
    if (url.pathname === "/api/memory") {
      const clientId = url.searchParams.get("clientId") || "";
      if (!validId(clientId)) return json({ ok: false, error: "Valid clientId is required" }, 400);
      const key = keyFor(clientId);
      if (request.method === "GET") {
        const data = await env.MEMORY.get(key, "json") || { history: [] };
        return json({ ok: true, history: data.history || [] });
      }
      if (request.method === "DELETE") {
        const idx = url.searchParams.get("index");
        if (idx === null) { await env.MEMORY.delete(key); return json({ ok: true, history: [] }); }
        const data = await env.MEMORY.get(key, "json") || { history: [] };
        const i = parseInt(idx, 10);
        const h = data.history || [];
        if (!Number.isInteger(i) || i < 0 || i >= h.length) return json({ ok: false, error: "index نامعتبر است" }, 400);
        h.splice(i, 1);
        await env.MEMORY.put(key, JSON.stringify({ history: h, updatedAt: new Date().toISOString() }));
        return json({ ok: true, history: h });
      }
      return json({ ok: false, error: "Method not allowed" }, 405);
    }

    if (request.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);
    if (!env.AI) return json({ ok: false, error: "AI binding is not configured" }, 503);

    try {
      // ---- speech to text (Whisper) ----
      if (url.pathname === "/api/transcribe") {
        const body = await request.json();
        const audio = String(body.audio || "");
        if (!audio) return json({ ok: false, error: "صدایی دریافت نشد" }, 400);
        if (audio.length > 6_000_000) return json({ ok: false, error: "فایل صوتی خیلی بزرگ است" }, 413);
        const r = await env.AI.run("@cf/openai/whisper-large-v3-turbo", { audio, language: "fa" });
        const text = String(r?.text || "").trim();
        if (!text) return json({ ok: false, error: "صدایی تشخیص داده نشد" }, 422);
        return json({ ok: true, text });
      }

      // ---- image generation ----
      if (url.pathname === "/api/image") {
        const body = await request.json();
        const prompt = String(body.prompt || "").trim().slice(0, 500);
        if (!prompt) return json({ ok: false, error: "توضیح تصویر خالی است" }, 400);
        let en = prompt;
        try {
          const t = await env.AI.run(env.AI_MODEL || DEFAULT_MODEL, { messages: [
            { role: "system", content: "Translate the user's image description into one detailed English prompt for an image generator. Output ONLY the prompt." },
            { role: "user", content: prompt }
          ], max_tokens: 200 });
          en = String(t?.response || "").trim() || prompt;
        } catch (e) { /* fall back to the original text */ }
        const img = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", { prompt: en, steps: 4 });
        const b64 = img?.image;
        if (!b64) return json({ ok: false, error: "تصویر ساخته نشد" }, 502);
        return json({ ok: true, image: "data:image/jpeg;base64," + b64, prompt: en });
      }

      // ---- chat (normal or streaming) ----
      if (url.pathname === "/") {
        const body = await request.json();
        const message = String(body.message || "").trim().slice(0, 30000);
        if (!message) return json({ ok: false, error: "پیام خالی است" }, 400);
        if (!validId(body.clientId)) return json({ ok: false, error: "Valid clientId is required" }, 400);
        const key = keyFor(body.clientId);
        const skipSave = body.save === false; // long prompt-blob callers (Sara standalone) manage their own history
        const saved = skipSave ? { history: [] } : await env.MEMORY.get(key, "json") || { history: [] };
        const prior = cleanHistory(saved.history).slice(-18);
        const incoming = cleanHistory(body.history).slice(-12);
        const history = prior.length ? prior : incoming.slice(0, -1);
        const systemText = (typeof body.system === "string" && body.system.trim()) ? body.system.slice(0, 24000) : SYSTEM;
        const messages = [{ role: "system", content: systemText }, ...history, { role: "user", content: message }];
        const model = env.AI_MODEL || DEFAULT_MODEL;

        if (body.stream) {
          const aiStream = await env.AI.run(model, { messages, max_tokens: 900, temperature: 0.7, stream: true });
          const enc = new TextEncoder(), dec = new TextDecoder();
          let buf = "", answer = "";
          const handle = (line, ctrl) => {
            if (!line.startsWith("data:")) return;
            const d = line.slice(5).trim();
            if (!d || d === "[DONE]") return;
            try {
              const j = JSON.parse(d);
              if (j.response) { answer += j.response; ctrl.enqueue(enc.encode("data: " + JSON.stringify({ t: j.response }) + "\n\n")); }
            } catch (e) { /* ignore partial line */ }
          };
          const ts = new TransformStream({
            transform(chunk, ctrl) {
              buf += dec.decode(chunk, { stream: true });
              const lines = buf.split("\n"); buf = lines.pop();
              for (const l of lines) handle(l, ctrl);
            },
            async flush(ctrl) {
              if (buf) handle(buf, ctrl);
              answer = answer.trim();
              if (answer) { if (!skipSave) await saveTurn(env, key, history, message, answer); ctrl.enqueue(enc.encode("data: " + JSON.stringify({ done: true }) + "\n\n")); }
              else ctrl.enqueue(enc.encode("data: " + JSON.stringify({ error: "پاسخ خالی از AI" }) + "\n\n"));
            }
          });
          return new Response(aiStream.pipeThrough(ts), { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache", ...CORS } });
        }

        const result = await env.AI.run(model, { messages, max_tokens: 900, temperature: 0.7 });
        const answer = String(result?.response || "").trim();
        if (!answer) return json({ ok: false, error: "پاسخ خالی از AI" }, 502);
        if (!skipSave) await saveTurn(env, key, history, message, answer);
        return json({ ok: true, answer });
      }
      return json({ ok: false, error: "Not found" }, 404);
    } catch (e) {
      console.error("VOICE_WORKER_ERROR", e);
      return json({ ok: false, error: "خطای داخلی Worker: " + String(e?.message || e).slice(0, 120) }, 500);
    }
  }
};