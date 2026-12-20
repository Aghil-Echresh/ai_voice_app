// Inference worker: G2P (wasm) + Pocket-TTS FlowLM / Mimi (WebGPU)
// Enhanced for Sara – long-context, high-memory, natural Persian TTS
// Version: sara-enhanced-v2 | Optimized for long emotional/roleplay responses

import * as ort from "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/ort.webgpu.min.mjs";

// ---------------------------------------------------------------------------
// Persian text front-end (heavily expanded)
// ---------------------------------------------------------------------------
const ZWNJ = "‌";
const PERSIAN_LETTERS = "آابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی" + "ئ";
const KEPT_PUNCT = ".،؛؟!:";
const ALLOWED = new Set([...PERSIAN_LETTERS, ZWNJ, ...KEPT_PUNCT, " "]);
const CHAR_MAP = {
  "ي": "ی", "ى": "ی", "ۍ": "ی", "ې": "ی", "ك": "ک", "ڪ": "ک",
  "ة": "ه", "ۀ": "ه", "أ": "ا", "إ": "ا", "ٱ": "ا", "ٲ": "ا",
  "ٳ": "ا", "ؤ": "و", "ۂ": "ه", "ۃ": "ه", "ء": "", "ـ": "",
};
const DIACRITICS = /[ً-ٰٕۖ-ۭٖ-ٟ]/g;
const INVISIBLES = /[‍‎‏‪-‮⁦-⁩﻿­]/g;
const PUNCT_MAP = {
  ",": "،", "?": "؟", ";": "؛", "٬": "", "٫": ".", "…": ".", "»": " ", "«": " ", "“": " ", "”": " ",
  "‘": " ", "’": " ", '"': " ", "'": " ", "`": " ", "(": " ", ")": " ", "[": " ", "]": " ", "{": " ",
  "}": " ", "–": " ", "—": " ", "−": " ", "-": " ", "‐": " ", "/": " ", "\\": " ", "*": " ", "_": " ",
  "|": " ", "×": " ", "=": " ", "+": " ",
};

const ONES = ["", "یک", "دو", "سه", "چهار", "پنج", "شش", "هفت", "هشت", "نه"];
const TEENS = ["ده", "یازده", "دوازده", "سیزده", "چهارده", "پانزده", "شانزده", "هفده", "هجده", "نوزده"];
const TENS = ["", "", "بیست", "سی", "چهل", "پنجاه", "شصت", "هفتاد", "هشتاد", "نود"];
const HUNDREDS = ["", "صد", "دویست", "سیصد", "چهارصد", "پانصد", "ششصد", "هفتصد", "هشتصد", "نهصد"];
const SCALES = [[10n ** 12n, "تریلیون"], [10n ** 9n, "میلیارد"], [10n ** 6n, "میلیون"], [10n ** 3n, "هزار"]];
const FRACTION_UNITS = { 1: "دهم", 2: "صدم", 3: "هزارم" };
const JOIN = " و ";

function underThousand(n) {
  const parts = [];
  if (n >= 100) { parts.push(HUNDREDS[Math.floor(n / 100)]); n %= 100; }
  if (n >= 20) { parts.push(TENS[Math.floor(n / 10)]); n %= 10; }
  if (n >= 10 && n < 20) { parts.push(TEENS[n - 10]); n = 0; }
  if (n > 0) parts.push(ONES[n]);
  return parts.join(JOIN);
}

function numberToWords(n) {
  n = BigInt(n);
  if (n === 0n) return "صفر";
  const parts = [];
  for (const [value, name] of SCALES) {
    if (n >= value) {
      const count = n / value; n %= value;
      const head = count === 1n && value === 1000n ? "" : underThousand(Number(count)) + " ";
      parts.push((head + name).trim());
    }
  }
  if (n > 0n) parts.push(underThousand(Number(n)));
  return parts.join(JOIN);
}

const oneByOne = (d) => [...d].map((c) => (c === "0" ? "صفر" : ONES[+c])).join(" ");

function numberToken(_, whole, frac) {
  if (whole.length > 12 || (whole.startsWith("0") && whole.length > 1))
    return " " + oneByOne(whole) + (frac ? " " + oneByOne(frac) : "") + " ";
  whole = whole.replace(/^0+/, "") || "0";
  let words = numberToWords(whole);
  if (frac) {
    frac = frac.replace(/0+$/, "");
    if (!frac) return " " + words + " ";
    const unit = FRACTION_UNITS[frac.length];
    words += unit ? " ممیز " + numberToWords(frac) + " " + unit : " ممیز " + oneByOne(frac);
  }
  return " " + words + " ";
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function normalize(text) {
  text = text.normalize("NFC").replace(INVISIBLES, "").replace(DIACRITICS, "");
  text = [...text].map((c) => (c in CHAR_MAP ? CHAR_MAP[c] : c)).join("");
  text = text.replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660));
  text = text.replace(/٬/g, "").replace(/٫/g, ".");
  text = text.replace(/[٪%]/g, " درصد ");
  text = text.replace(/(?<=\d),(?=\d\d\d\b)/g, "");
  text = text.replace(/(\d+)(?:[.](\d+))?/g, numberToken);
  text = [...text].map((c) => (c in PUNCT_MAP ? PUNCT_MAP[c] : c)).join("");
  text = [...text].map((c) => (ALLOWED.has(c) ? c : " ")).join("");
  text = text.replace(/‌+/g, ZWNJ);
  text = text.replace(/\s*‌\s*/g, (m) => (m.includes(" ") ? " " : ZWNJ));
  const L = `[${PERSIAN_LETTERS}]`;
  text = text.replace(new RegExp(`(?<!${L})‌|‌(?!${L})`, "g"), "");
  const P = `[${esc(KEPT_PUNCT)}]`;
  text = text.replace(new RegExp(`\\s+(${P})`, "g"), "$1");
  text = text.replace(new RegExp(`(${P})\\1+`, "g"), "$1");
  text = text.replace(/\s+/g, " ").trim();
  return text.replace(new RegExp(`^[${esc(KEPT_PUNCT)} ]+`), "");
}

const isPhonemic = (t) =>
  ![...t].some((c) => PERSIAN_LETTERS.includes(c)) && /[A-Za-z]/.test(t);

// Sentences and clauses – improved for long emotional text
function splitPersian(text) {
  const out = [];
  for (const s of text.split(/(?<=[.!؟])\s+/)) {
    const clauses = s.split(/(?<=[،؛:])\s+/).filter((c) => c.trim());
    clauses.forEach((c, i) => out.push({
      text: c.trim(),
      end: i === clauses.length - 1 ? "sentence" : "clause"
    }));
  }
  return out.filter((c) => /[^\s.!؟،؛:]/.test(c.text));
}

const g2pInput = (clause) => clause.replace(/[.!؟?،؛:]/g, " ").replace(/\s+/g, " ").trim();

const TO_PH = { "/": "a", a: "A", "@": "?", $: "S", c: "C" };
const toPhonemes = (raw) => [...raw].map((c) => TO_PH[c] ?? c).join("").replace(/\s+/g, " ").trim();
const stripEzafe = (t) => t.replace(/1/g, "");

// ---------------------------------------------------------------------------
// SentencePiece BPE (larger cache)
// ---------------------------------------------------------------------------
class BPE {
  constructor(pieces) {
    this.map = new Map();
    pieces.forEach(([p, score, type], id) => {
      if (type === 1) this.map.set(p, { id, score });
    });
    this.cache = new Map();
    this.maxCache = 4096; // increased memory
  }
  encodeWord(w) {
    let syms = [...w];
    for (;;) {
      let best = -1, bestScore = -Infinity;
      for (let i = 0; i < syms.length - 1; i++) {
        const e = this.map.get(syms[i] + syms[i + 1]);
        if (e && e.score > bestScore) {
          best = i;
          bestScore = e.score;
        }
      }
      if (best < 0) break;
      syms.splice(best, 2, syms[best] + syms[best + 1]);
    }
    return syms.map((s) => (this.map.has(s) ? this.map.get(s).id : 0));
  }
  encode(text) {
    text = text.normalize("NFKC").replace(/\s+/g, " ").trim();
    if (!text) return [];
    const ids = [];
    for (const w of text.split(" ")) {
      const key = "▁" + w;
      let r = this.cache.get(key);
      if (!r) {
        r = this.encodeWord(key);
        if (this.cache.size >= this.maxCache) {
          // simple LRU-ish: delete oldest
          const first = this.cache.keys().next().value;
          this.cache.delete(first);
        }
        this.cache.set(key, r);
      }
      ids.push(...r);
    }
    return ids;
  }
}

// ---------------------------------------------------------------------------
// Advanced chunking – designed for long Sara-style responses
// ---------------------------------------------------------------------------
const bindsToNext = (w) => w.endsWith("1") || w === "va" || w === "ke";

function pack(words, count, fits, nChunks, target) {
  const out = [];
  let cur = "";
  for (const w of words) {
    const trial = (cur + " " + w).trim();
    const owed = out.length < nChunks - 1;
    const bound = !!cur && bindsToNext(cur.split(" ").at(-1));
    if (cur && !bound && (!fits(trial) || (owed && count(trial) > target))) {
      out.push(cur);
      cur = w;
    } else {
      cur = trial;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function packWords(piece, count, maxTokens) {
  const fits = (s) => count(s) <= maxTokens;
  if (fits(piece)) return [piece];
  const words = piece.split(" ");
  const total = count(piece);
  let n = Math.max(1, Math.ceil(total / maxTokens));
  let chunks;
  for (let k = 0; k < 6; k++) { // more attempts
    chunks = pack(words, count, fits, n, Math.ceil(total / n));
    if (chunks.length <= n) return chunks;
    n = chunks.length;
  }
  return chunks;
}

function planChunks(clauses, count, maxTokens = 32, minTokens = 10) {
  const fits = (s) => count(s) <= maxTokens;
  const parts = [];
  for (const c of clauses) {
    const ps = packWords(c.ph, count, maxTokens);
    ps.forEach((p, i) => parts.push({
      text: p,
      end: i === ps.length - 1 ? c.end : "none"
    }));
  }

  // Merge short pieces while respecting natural pauses
  const merged = [];
  for (const p of parts) {
    const prev = merged.at(-1);
    const keepApart = prev && prev.end !== "none" && count(prev.text) >= minTokens;
    if (prev && !keepApart && fits(prev.text + " " + p.text)) {
      prev.text += " " + p.text;
      prev.end = p.end;
    } else {
      merged.push({ ...p });
    }
  }

  // Back-fill very short final chunks
  for (let i = merged.length - 1; i > 0; i--) {
    if (count(merged[i].text) >= minTokens || merged[i - 1].end !== "none") continue;
    while (count(merged[i].text) < minTokens) {
      const ws = merged[i - 1].text.split(" ");
      if (ws.length < 2 || count(ws.slice(0, -1).join(" ")) < minTokens) break;
      if (bindsToNext(ws.at(-2))) break;
      merged[i - 1].text = ws.slice(0, -1).join(" ");
      merged[i].text = ws.at(-1) + " " + merged[i].text;
    }
  }
  return merged;
}

function g2pWindows(text, maxWords = 40) { // larger windows
  const ws = text.split(" ").filter(Boolean);
  const out = [];
  for (let i = 0; i < ws.length; i += maxWords) {
    out.push(ws.slice(i, i + maxWords).join(" "));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Model & runtime config – tuned for quality + long responses
// ---------------------------------------------------------------------------
let REPO = "https://huggingface.co/mrfakename/pocket-tts-farsi-v2-ONNX/resolve/main/";
const CACHE = "pocket-tts-farsi-v2-onnx-sara-v2";
ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/";
ort.env.wasm.numThreads = 1;

const SR = 24000;
const FRAME = 1920;
const L = 6;
const H = 16;
const HD = 64;
const DIM = 1024;
const LD = 32;

// Higher quality defaults for Sara
const TEMP = 0.28;          // slightly lower = more stable emotional tone
const EOS_THR = -2.15;
const MAX_TOK = 32;         // significantly increased (was 18)
const CAP_RATIO = 0.96;
const PAUSE = {
  none: 0.10,
  clause: 0.20,
  sentence: 0.36,
  paragraph: 0.55
};

const post = (type, data = {}, transfer = []) => self.postMessage({ type, ...data }, transfer);

// ---------------------------------------------------------------------------
// Downloads with stronger caching & progress
// ---------------------------------------------------------------------------
async function fetchCached(path, onProgress) {
  const url = REPO + path;
  let cache = null;
  try { cache = await caches.open(CACHE); } catch {}
  if (cache) {
    const hit = await cache.match(url);
    if (hit) {
      const buf = await hit.arrayBuffer();
      onProgress(buf.byteLength, buf.byteLength, true);
      return buf;
    }
  }
  let out = null, total = 0, attempt = 0;
  for (;;) {
    try {
      const res = attempt === 0
        ? await fetch(url).catch(() => null)
        : await new Promise(r => setTimeout(r, 1800 * attempt)).then(() => fetch(url).catch(() => null));
      if (!res) throw new Error("network error");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      total = +res.headers.get("content-length") || 0;
      const reader = res.body.getReader();
      const parts = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got += value.length;
        onProgress(got, total || got, false);
      }
      out = new Uint8Array(got);
      let o = 0;
      for (const p of parts) { out.set(p, o); o += p.length; }
      break;
    } catch (e) {
      attempt++;
      if (attempt > 4) throw new Error(`${path}: ${e && e.message || e}`);
      post("progress", { file: path, got: 0, total: total || 0, cached: false, retry: attempt });
    }
  }
  if (cache) {
    try {
      await cache.put(url, new Response(out.slice().buffer, {
        headers: { "content-type": "application/octet-stream" }
      }));
    } catch {}
  }
  onProgress(out.length, out.length, false);
  return out.buffer;
}

function loadAll(files) {
  return Promise.all(files.map((f) =>
    fetchCached(f, (got, total, cached) => post("progress", { file: f, got, total, cached }))
  ));
}

// ---------------------------------------------------------------------------
// State – larger memory footprint
// ---------------------------------------------------------------------------
let flow, dec, venc = null, g2pE, g2pD, bpe, lut, W, bos;
let device = "webgpu", f16 = false, variant = "";

const voiceCache = new Map();     // name -> presents
const g2pCache = new Map();       // text -> phonemes (large)
const MAX_G2P_CACHE = 2048;
const MAX_VOICE_CACHE = 12;

function f16ToF32(h) {
  const s = (h & 0x8000) >> 15, e = (h & 0x7c00) >> 10, f = h & 0x03ff;
  if (e === 0) return (s ? -1 : 1) * Math.pow(2, -14) * (f / 1024);
  if (e === 31) return f ? NaN : (s ? -Infinity : Infinity);
  return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + f / 1024);
}
const F16 = new Float32Array(65536);
for (let i = 0; i < 65536; i++) F16[i] = f16ToF32(i);

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------
async function init(opts) {
  if (opts.repo) REPO = opts.repo;
  const t0 = performance.now();
  let adapter = null;
  if (opts.device !== "wasm" && "gpu" in navigator) {
    try {
      adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
    } catch {}
  }
  device = adapter ? "webgpu" : "wasm";
  f16 = !!adapter && adapter.features.has("shader-f16");
  const pref = opts.precision || "auto";
  variant = pref === "auto"
    ? (device === "webgpu" ? (f16 ? "q4f16" : "q4") : "q4")
    : pref;
  if (!f16 && (variant === "q4f16" || variant === "fp16")) {
    variant = variant === "fp16" ? "fp32" : "q4";
  }

  const flowFile = `onnx/flow_lm_step${variant === "fp32" ? "" : "_" + variant}.onnx`;
  const decF16 = opts.dec === "fp16";
  const decFile = `onnx/mimi_decoder${decF16 ? "_fp16" : ""}.onnx`;

  post("info", { device, f16, variant, files: [flowFile, decFile], maxTok: MAX_TOK });

  const files = [
    flowFile, decFile,
    "onnx/g2p_encoder_kv.onnx", "onnx/g2p_decoder_kv.onnx",
    "text_embeddings.f16.bin", "latent_proj.f32.bin", "bos_emb.f32.bin",
    "tokenizer_ph.json"
  ];
  const [flowB, decB, geB, gdB, lutB, wB, bosB, tokB] = await loadAll(files);
  const tDl = performance.now();

  lut = new Uint16Array(lutB);
  W = new Float32Array(wB);
  bos = new Float32Array(bosB);
  bpe = new BPE(JSON.parse(new TextDecoder().decode(tokB)).pieces);

  post("status", { text: "compiling model…" });
  const gpuOpts = { executionProviders: [device], graphOptimizationLevel: "all" };
  const flowOpts = { ...gpuOpts };
  if (device === "webgpu") {
    flowOpts.preferredOutputLocation = {};
    for (let i = 0; i < L; i++) {
      flowOpts.preferredOutputLocation[`present_key_${i}`] = "gpu-buffer";
      flowOpts.preferredOutputLocation[`present_value_${i}`] = "gpu-buffer";
    }
  }

  flow = await ort.InferenceSession.create(flowB, flowOpts);
  [dec, g2pE, g2pD] = await Promise.all([
    ort.InferenceSession.create(decB, gpuOpts),
    ort.InferenceSession.create(geB, { executionProviders: ["wasm"] }),
    ort.InferenceSession.create(gdB, { executionProviders: ["wasm"] }),
  ]);

  const tInit = performance.now();
  // Warm-up with a short emotional phrase
  const vs = await voiceState(opts.voice || "female_short");
  await generateChunk(vs, "salAm eshgh man", 4);

  post("ready", {
    device, f16, variant,
    downloadMs: tDl - t0,
    initMs: tInit - tDl,
    warmMs: performance.now() - tInit,
    maxTokens: MAX_TOK,
    g2pCacheLimit: MAX_G2P_CACHE
  });
}

// ---------------------------------------------------------------------------
// G2P – larger cache + better long text handling
// ---------------------------------------------------------------------------
async function g2p(text) {
  if (g2pCache.has(text)) return g2pCache.get(text);

  const bytes = new TextEncoder().encode(text);
  const ids = new BigInt64Array(bytes.length + 1);
  bytes.forEach((b, i) => (ids[i] = BigInt(b + 3)));
  ids[bytes.length] = 1n;

  const enc = await g2pE.run({
    input_ids: new ort.Tensor("int64", ids, [1, ids.length])
  });

  const feed = {};
  for (const i of [0, 1]) {
    feed[`cross_key_${i}`] = enc[`cross_key_${i}`];
    feed[`cross_value_${i}`] = enc[`cross_value_${i}`];
    feed[`past_key_${i}`] = new ort.Tensor("float32", new Float32Array(0), [1, 6, 0, 64]);
    feed[`past_value_${i}`] = new ort.Tensor("float32", new Float32Array(0), [1, 6, 0, 64]);
  }

  const out = [];
  let tok = 0;
  const maxLen = Math.min(768, bytes.length * 2 + 24); // increased

  for (let s = 0; s < maxLen; s++) {
    feed.token = new ort.Tensor("int64", BigInt64Array.from([BigInt(tok)]), [1, 1]);
    const r = await g2pD.run(feed);
    const v = r.logits.data;
    let best = 0;
    for (let i = 1; i < v.length; i++) if (v[i] > v[best]) best = i;
    for (const i of [0, 1]) {
      feed[`past_key_${i}`] = r[`present_key_${i}`];
      feed[`past_value_${i}`] = r[`present_value_${i}`];
    }
    if (best === 1) break;
    out.push(best);
    tok = best;
  }

  const res = new TextDecoder().decode(
    new Uint8Array(out.filter((x) => x >= 3).map((x) => x - 3))
  );

  // Manage cache size
  if (g2pCache.size >= MAX_G2P_CACHE) {
    const first = g2pCache.keys().next().value;
    g2pCache.delete(first);
  }
  g2pCache.set(text, res);
  return res;
}

// ---------------------------------------------------------------------------
// FlowLM core
// ---------------------------------------------------------------------------
function gauss() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const noiseT = (temp = TEMP) => {
  const n = new Float32Array(LD);
  const sd = Math.sqrt(temp);
  for (let i = 0; i < LD; i++) n[i] = gauss() * sd;
  return new ort.Tensor("float32", n, [1, LD]);
};

function emptyPast() {
  const p = [];
  for (let i = 0; i < 2 * L; i++) {
    p.push(new ort.Tensor("float32", new Float32Array(0), [1, H, 0, HD]));
  }
  return p;
}

async function step(embeds, S, past, temp = TEMP) {
  const feed = {
    inputs_embeds: new ort.Tensor("float32", embeds, [1, S, DIM]),
    noise: noiseT(temp)
  };
  for (let i = 0; i < L; i++) {
    feed[`past_key_${i}`] = past[2 * i];
    feed[`past_value_${i}`] = past[2 * i + 1];
  }
  const o = await flow.run(feed);
  const presents = [];
  for (let i = 0; i < L; i++) {
    presents.push(o[`present_key_${i}`], o[`present_value_${i}`]);
  }
  return { latent: o.latent.data, eos: o.eos_logit.data[0], presents };
}

const dispose = (ts) => ts.forEach((t) => { try { t.dispose(); } catch {} });

function proj(lat) {
  const x = new Float32Array(DIM);
  for (let r = 0; r < DIM; r++) {
    let s = 0;
    const o = r * LD;
    for (let c = 0; c < LD; c++) s += W[o + c] * lat[c];
    x[r] = s;
  }
  return x;
}

async function voiceFromEmbeds(emb, frames) {
  const r = await step(emb, frames, emptyPast());
  return r.presents;
}

async function voiceState(name) {
  if (voiceCache.has(name)) return voiceCache.get(name);
  const buf = await fetchCached(`voices/${name}.f32.bin`, () => {});
  const emb = new Float32Array(buf);
  const pres = await voiceFromEmbeds(emb, emb.length / DIM);

  // Limit voice cache size
  if (voiceCache.size >= MAX_VOICE_CACHE) {
    const first = voiceCache.keys().next().value;
    const old = voiceCache.get(first);
    if (old) dispose(old);
    voiceCache.del