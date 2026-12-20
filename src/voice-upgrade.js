/* Sara voice controls: engine, recognition language, speech rate/pitch, quick test. */
(function (root) {
  "use strict";
  var DEFAULTS = { engine: "neural", recognitionLanguage: "auto", rate: 1, pitch: 1.4 };
  function clamp(n, min, max, fallback) {
    if (n == null || n === "") return fallback;
    n = Number(n);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  }
  function normalizeSettings(input) {
    input = input && typeof input === "object" ? input : {};
    return {
      engine: input.engine === "system" ? "system" : "neural",
      recognitionLanguage: ["auto", "fa", "en"].includes(input.recognitionLanguage) ? input.recognitionLanguage : "auto",
      rate: clamp(input.rate, 0.7, 1.4, DEFAULTS.rate),
      pitch: clamp(input.pitch, 0.7, 1.8, DEFAULTS.pitch)
    };
  }
  root.SaraVoiceUpgradeCore = { defaults: DEFAULTS, normalizeSettings: normalizeSettings };
  if (!root.document) return;
  var doc = root.document;
  var settings = normalizeSettings(root.SARA_VOICE_SETTINGS);
  root.SARA_VOICE_SETTINGS = settings;
  function save() {
    root.SARA_VOICE_SETTINGS = settings;
    try { root.localStorage.setItem("saraVoiceSettings", JSON.stringify(settings)); } catch (e) {}
    updateValues();
  }
  var style = doc.createElement("style");
  style.textContent = [
    "#saraVoicePanel{margin:12px 14px;padding:14px;border:1px solid rgba(255,111,160,.28);border-radius:16px;background:rgba(255,255,255,.045);color:#fff;direction:rtl}",
    "#saraVoicePanel h3{margin:0 0 10px;font-size:14px}",
    "#saraVoicePanel .sv-row{display:grid;grid-template-columns:1fr auto;align-items:center;gap:10px;margin:11px 0;font-size:12px}",
    "#saraVoicePanel select{max-width:155px;background:#21151f;color:#fff;border:1px solid #68445a;border-radius:8px;padding:7px}",
    "#saraVoicePanel input[type=range]{width:130px;accent-color:#ff78a8}",
    "#saraVoicePanel .sv-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}",
    "#saraVoicePanel button{background:linear-gradient(135deg,#ff78a8,#a855f7);color:#fff;border:0;border-radius:9px;padding:8px 12px;font:inherit;cursor:pointer}",
    "#saraVoicePanel .sv-note{font-size:11px;line-height:1.8;color:#c8b9c4;margin-top:8px}",
    "#saraVoicePanel output{min-width:34px;text-align:left;color:#ffc0d7;font-variant-numeric:tabular-nums}"
  ].join("");
  (doc.head || doc.documentElement).appendChild(style);
  function el(tag, attrs, text) {
    var n = doc.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (text != null) n.textContent = text;
    return n;
  }
  function row(label, control) {
    var r = el("div", { class: "sv-row" });
    r.appendChild(el("label", {}, label));
    r.appendChild(control);
    return r;
  }
  var panel, engine, language, rate, rateOut, pitch, pitchOut;
  function updateValues() {
    if (!panel) return;
    engine.value = settings.engine;
    language.value = settings.recognitionLanguage;
    rate.value = String(settings.rate);
    pitch.value = String(settings.pitch);
    rateOut.textContent = settings.rate.toFixed(2) + "×";
    pitchOut.textContent = settings.pitch.toFixed(2);
  }
  panel = el("section", { id: "saraVoicePanel", "aria-label": "تنظیمات صدای سارا" });
  panel.appendChild(el("h3", {}, "🎙 تنظیمات پیشرفتهٔ صدا"));
  engine = el("select", { "aria-label": "موتور صدا" });
  engine.appendChild(el("option", { value: "neural" }, "صدای عصبی فارسی"));
  engine.appendChild(el("option", { value: "system" }, "صدای سیستم گوشی"));
  engine.addEventListener("change", function () { settings.engine = engine.value; save(); });
  panel.appendChild(row("موتور گفتار", engine));
  language = el("select", { "aria-label": "زبان تشخیص گفتار" });
  [["auto","تشخیص خودکار"],["fa","فارسی"],["en","انگلیسی"]].forEach(function (p) {
    language.appendChild(el("option", { value: p[0] }, p[1]));
  });
  language.addEventListener("change", function () { settings.recognitionLanguage = language.value; save(); });
  panel.appendChild(row("زبان میکروفون", language));
  var rateWrap = el("div", { class: "sv-actions" });
  rate = el("input", { type: "range", min: "0.7", max: "1.4", step: "0.05", "aria-label": "سرعت صدا" });
  rateOut = el("output");
  rateWrap.appendChild(rate); rateWrap.appendChild(rateOut);
  rate.addEventListener("input", function () { settings.rate = clamp(rate.value, .7, 1.4, 1); save(); });
  panel.appendChild(row("سرعت صحبت", rateWrap));
  var pitchWrap = el("div", { class: "sv-actions" });
  pitch = el("input", { type: "range", min: "0.7", max: "1.8", step: "0.05", "aria-label": "زیر و بمی صدا" });
  pitchOut = el("output");
  pitchWrap.appendChild(pitch); pitchWrap.appendChild(pitchOut);
  pitch.addEventListener("input", function () { settings.pitch = clamp(pitch.value, .7, 1.8, 1.4); save(); });
  panel.appendChild(row("زیر و بمی صدای سیستم", pitchWrap));
  var hf = el("input", { type: "password", placeholder: "hf_... (رایگان)", "aria-label": "توکن Hugging Face", dir: "ltr", autocomplete: "off" });
  hf.style.cssText = "max-width:170px;background:#21151f;color:#fff;border:1px solid #68445a;border-radius:8px;padding:7px;direction:ltr";
  try { hf.value = root.localStorage.getItem("saraHfToken") || ""; } catch (e) {}
  hf.addEventListener("input", function () { try { root.localStorage.setItem("saraHfToken", hf.value.trim()); } catch (e) {} });
  panel.appendChild(row("توکن Hugging Face", hf));
  var actions = el("div", { class: "sv-actions" });
  var test = el("button", { type: "button" }, "▶ آزمایش صدا");
  test.addEventListener("click", function () {
    var fa = !root.convoLang || root.convoLang() !== "en";
    if (typeof root.speakSara === "function") root.speakSara(fa ? "سلام عقیل، صدای من رو می‌شنوی؟" : "Hey Aqeel, can you hear me?", true);
  });
  actions.appendChild(test);
  panel.appendChild(actions);
  panel.appendChild(el("p", { class: "sv-note" }, "تنظیمات روی همین دستگاه ذخیره می‌شود. برای فارسی اول Hugging Face رسمی (توکن رایگان بالا، از huggingface.co/settings/tokens) بعد مدل محلی مرورگر و بعد سرویس جایگزین. تشخیص گفتار به پشتیبانی مرورگر وابسته است؛ برای حفظ حریم خصوصی، مجوز میکروفون را فقط هنگام استفاده فعال کن."));
  function mount() {
    var rows = doc.querySelector(".profRows");
    if (rows && !doc.getElementById("saraVoicePanel")) rows.appendChild(panel);
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
  updateValues();
})(typeof window !== "undefined" ? window : globalThis);
