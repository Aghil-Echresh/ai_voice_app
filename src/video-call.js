// src/video-call.js — video call on top of Sara's voice-call loop (classic script, after sara.js + nika.js + sara-sounds.js)
// Remote = Sara's live portrait (Ken Burns avatar + speaking glow + live captions).
// If src/videos/idle.mp4 / talking.mp4 / smile.mp4 exist, they play instead of the
// avatar (graceful fallback to avatar when missing) — see src/videos/README.md.
// Local = user's camera PiP (getUserMedia, toggleable, front/back switchable).
// Conversation reuses startCall/endCall.
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  var vcStream = null, vcTimerInt = null, vcStartAt = 0, vcMuted = false, vcOurs = false, vcStateInt = null;
  var vcFacing = "user"; // front camera by default; 🔄 toggles to "environment"
  var vcCamOn = true;

  // Optional Sara clips. Put files at src/videos/idle.mp4, talking.mp4, smile.mp4.
  // Missing files → avatar fallback (no error surfaced to Aqeel).
  var SARA_VIDEOS = {
    idle: "src/videos/idle.mp4",
    talking: "src/videos/talking.mp4",
    smile: "src/videos/smile.mp4"
  };
  var vcVideoOk = { idle: null, talking: null, smile: null }; // null=untested, true/false=cached
  var vcVideoCur = "";

  function vcSound(type) {
    try { if (window.SaraSounds) window.SaraSounds.play(type); } catch (e) {}
  }

  function vcSaraVideoEl() { try { return $("vcSaraVideo"); } catch (e) { return null; } }

  // Try to play one of the Sara clips; on any failure fall back to the avatar.
  var vcPlayToken = 0, vcPlayTimer = null;
  function vcHideSaraVideo() {
    try {
      var vv = vcSaraVideoEl(), rm = $("vcRemote");
      if (vv) { try { vv.pause(); } catch (e) {} vv.removeAttribute("src"); vv.style.display = "none"; }
      if (rm) rm.classList.remove("has-video");
      vcVideoCur = "";
    } catch (e) {}
  }
  function playSaraVideo(type) {
    // Only ever SHOW the clip once it actually plays frames ('playing' event).
    // Missing files (404) fire 'error' or stall -> avatar stays, nothing breaks.
    try {
      var vb = vcSaraVideoEl();
      var remote = $("vcRemote");
      if (!vb || !remote) return;
      if (type && vcVideoOk[type] === false) type = "";
      if (!type || !SARA_VIDEOS[type]) { vcHideSaraVideo(); return; }
      if (vcVideoCur === type && !vb.paused && vb.style.display !== "none") return;
      vcVideoCur = type;
      var src = SARA_VIDEOS[type];
      var my = ++vcPlayToken;
      var show = function () {
        if (my !== vcPlayToken || vcVideoCur !== type) return;
        vcVideoOk[type] = true;
        vb.style.display = "block";
        remote.classList.add("has-video");
      };
      var hide = function () {
        if (my !== vcPlayToken || vcVideoCur !== type) return;
        vcVideoOk[type] = false;
        vcHideSaraVideo();
      };
      vb.onplaying = show;
      vb.onerror = hide;
      try { clearTimeout(vcPlayTimer); } catch (e) {}
      vcPlayTimer = setTimeout(function () {
        try { if (my === vcPlayToken && vcVideoCur === type && (vb.paused || vb.readyState < 3)) hide(); } catch (e) {}
      }, 5000);
      var cur = "";
      try { cur = vb.getAttribute("src") || ""; } catch (e) {}
      if (cur !== src) {
        vb.muted = true; vb.loop = true; vb.setAttribute("playsinline", "");
        vb.setAttribute("src", src);
        try { vb.load(); } catch (e) {}
        try { var pr = vb.play(); if (pr && pr.catch) pr.catch(function () {}); } catch (e) {}
      } else if (!vb.paused && vb.readyState >= 3) show();
    } catch (e) {}
  }
  // "روبرو"-style presence line: گوش می‌دهم / در حال حرف زدن / وصل است
  function vcPaintState() {
    try {
      var el = $("vcState");
      if (!el || $("videoCallModal").hidden) return;
      var l = false;
      try { l = (typeof listening !== "undefined") && listening; } catch (e) {}
      var speaking = false;
      try { speaking = $("vcRemote").classList.contains("speaking"); } catch (e) {}
      el.textContent = l ? "گوش می‌دهم…" : (speaking ? "در حال حرف زدن…" : "وصل است");
      // Keep Sara's clip in sync with her state (no-op while on avatar fallback).
      if (speaking) playSaraVideo("talking");
      else if (vcVideoCur !== "idle" && vcVideoOk.idle !== false) playSaraVideo("idle");
    } catch (e) {}
  }

  function fmt(s) {
    var m = Math.floor(s / 60), ss = s % 60;
    return (m < 10 ? "0" + m : m) + ":" + (ss < 10 ? "0" + ss : ss);
  }
  function tick() {
    try { $("vcTimer").textContent = fmt(Math.floor((Date.now() - vcStartAt) / 1000)); } catch (e) {}
  }

  // Wrap speakSara once → drive the "speaking" glow + equalizer in the video UI.
  try {
    if (typeof speakSara === "function" && !speakSara._vcWrapped) {
      var _speak = speakSara;
      var wrapped = async function (text, force) {
        var r = $("vcRemote");
        if (r) r.classList.add("speaking");
        try { playSaraVideo("talking"); } catch (e) {}
        try { return await _speak(text, force); }
        finally {
          if (r) r.classList.remove("speaking");
          try { if (vcOurs) playSaraVideo("idle"); } catch (e) {}
        }
      };
      wrapped._vcWrapped = true;
      speakSara = wrapped;
    }
  } catch (e) {}

  // Wrap endCall once → if OUR video call is up, take the UI down with it
  // (e.g. user taps the header 📞 mid video-call).
  try {
    if (typeof endCall === "function" && !endCall._vcWrapped) {
      var _end = endCall;
      var endWrapped = function () {
        _end();
        if (vcOurs) closeVideoUI();
      };
      endWrapped._vcWrapped = true;
      endCall = endWrapped;
    }
  } catch (e) {}

  // Mute: block the auto-restart of speech recognition while muted.
  try {
    if (typeof startListening === "function" && !startListening._vcWrapped) {
      var _sl = startListening;
      var slWrapped = function () {
        if (vcMuted) return;
        return _sl();
      };
      slWrapped._vcWrapped = true;
      startListening = slWrapped;
    }
  } catch (e) {}

  // Live captions: mirror Sara's latest bubble into the video overlay.
  try {
    var chat = $("chatCtn");
    if (chat && window.MutationObserver) {
      new MutationObserver(function () {
        try {
          if ($("videoCallModal").hidden) return;
          var bubbles = chat.querySelectorAll(".msg.sara");
          if (!bubbles.length) return;
          var last = bubbles[bubbles.length - 1];
          var t = (last.innerText || last.textContent || "").replace(/^Sara 💋\s*/, "").trim();
          if (t) $("vcCaption").textContent = t.slice(0, 300);
        } catch (e) {}
      }).observe(chat, { childList: true });
    }
  } catch (e) {}

  async function camera(on, facing) {
    var wrap = $("vcLocalWrap"), v = $("vcSelfView");
    vcCamOn = !!on;
    if (facing) vcFacing = facing;
    try {
      if (on) {
        var constraints = {
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: vcFacing },
          audio: false
        };
        var s = await navigator.mediaDevices.getUserMedia(constraints);
        if (vcStream) { vcStream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); }
        vcStream = s;
        v.srcObject = s;
        // Mirror only the front camera (rear camera should not be mirrored).
        try { v.style.transform = (vcFacing === "environment") ? "none" : "scaleX(-1)"; } catch (e) {}
        await v.play().catch(function () {});
        wrap.classList.remove("camoff");
        $("vcCamBtn").classList.remove("off");
      } else {
        if (vcStream) { vcStream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); vcStream = null; }
        v.srcObject = null;
        wrap.classList.add("camoff");
        $("vcCamBtn").classList.add("off");
      }
    } catch (e) {
      // permission denied / no camera → stay in voice+portrait mode, honestly say so
      try {
        wrap.classList.add("camoff");
        $("vcCamBtn").classList.add("off");
        $("vcStatus").textContent = "دوربین در دسترس نیست — تماس صوتی + تصویر زنده سارا 🎙";
      } catch (e2) {}
    }
  }

  async function switchCamera() {
    try {
      if (!vcCamOn) { camera(true, vcFacing); return; }
      vcFacing = (vcFacing === "user") ? "environment" : "user";
      await camera(true, vcFacing);
      try { $("vcStatus").textContent = (vcFacing === "user") ? "دوربین جلو 📷" : "دوربین عقب 📷"; } catch (e) {}
    } catch (e) {
      try { $("vcStatus").textContent = "تعویض دوربین ممکن نشد"; } catch (e2) {}
    }
  }

  function openVideoUI() {
    var m = $("videoCallModal");
    if (!m) return;
    m.hidden = false; m.style.display = "flex";
    try {
      var av = $("avatarImg"), vv = $("vcAvatar");
      if (av && vv && av.src) vv.src = av.src;
    } catch (e) {}
    try { $("vcCaption").textContent = ""; } catch (e) {}
    vcStartAt = Date.now(); tick();
    try { clearInterval(vcTimerInt); } catch (e) {}
    vcTimerInt = setInterval(tick, 1000);
    try { clearInterval(vcStateInt); } catch (e) {}
    vcStateInt = setInterval(vcPaintState, 600);
    try { var cw = $("vcChatWrap"); if (cw) { cw.hidden = true; cw.style.display = "none"; } var cb = $("vcChatBtn"); if (cb) cb.classList.remove("on"); } catch (e) {}
    vcPaintSpk();
    // Prefer real clips when present; harmless no-op on avatar fallback.
    try { playSaraVideo("idle"); } catch (e) {}
    try { if (typeof holdAwake === "function") holdAwake(); } catch (e) {}
  }
  function closeVideoUI() {
    vcOurs = false; vcMuted = false;
    try { vcPlayToken++; } catch (e) {}
    try { clearInterval(vcTimerInt); } catch (e) {}
    try { clearInterval(vcStateInt); } catch (e) {}
    try {
      if (vcStream) { vcStream.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); vcStream = null; }
      var v = $("vcSelfView"); if (v) v.srcObject = null;
    } catch (e) {}
    try {
      var sv = vcSaraVideoEl();
      if (sv) { try { sv.pause(); } catch (e) {} sv.removeAttribute("src"); sv.style.display = "none"; }
      vcVideoCur = "";
    } catch (e) {}
    try {
      var m = $("videoCallModal");
      if (m) { m.hidden = true; m.style.display = "none"; }
      var r = $("vcRemote"); if (r) { r.classList.remove("speaking"); r.classList.remove("has-video"); }
      var mb = $("vcMicBtn"); if (mb) mb.classList.remove("off");
      var cb = $("vcCamBtn"); if (cb) cb.classList.remove("off");
      var lw = $("vcLocalWrap"); if (lw) lw.classList.remove("camoff");
    } catch (e) {}
    
  }

  window.openVideoCall = function () {
    if (vcOurs) return;
    openVideoUI();
    vcOurs = true;
    
    // camera is best-effort; the call works fine without it
    camera(true, vcFacing);
    try {
      if (typeof liveCall !== "undefined" && liveCall) {
        $("vcStatus").textContent = "متصل — حرف بزن عزیزم 💋";
        return;
      }
      if (typeof generating !== "undefined" && generating) {
        $("vcStatus").textContent = "…Sara is finishing her message, then video starts";
        var wait = setInterval(function () {
          try {
            if (!generating) {
              clearInterval(wait);
              if (vcOurs) { startCall(); $("vcStatus").textContent = "متصل — حرف بزن عزیزم 💋"; }
            }
          } catch (e) { clearInterval(wait); }
        }, 800);
        return;
      }
      startCall();
      $("vcStatus").textContent = "…connecting";
      setTimeout(function () {
        try { if (vcOurs && typeof liveCall !== "undefined" && liveCall) $("vcStatus").textContent = "متصل — حرف بزن عزیزم 💋"; } catch (e) {}
      }, 2500);
    } catch (e) {
      $("vcStatus").textContent = "Video failed in this browser 🥺 — voice call still works via 📞";
    }
  };
  window.closeVideoCall = function () {
    try { if (typeof endCall === "function") endCall(); } catch (e) {}
    closeVideoUI();
  };

  // controls
  try { $("videoBtn").onclick = function () { window.openVideoCall(); }; } catch (e) {}
  try {
    $("vcEndBtn").onclick = function () { window.closeVideoCall(); };
    $("vcMicBtn").onclick = function () {
      vcMuted = !vcMuted;
      this.classList.toggle("off", vcMuted);
      try {
        if (vcMuted) { if (typeof recog !== "undefined" && recog) recog.stop(); if (typeof setListening === "function") setListening(false); }
        else if (vcOurs && typeof liveCall !== "undefined" && liveCall && typeof generating !== "undefined" && !generating) startListening();
      } catch (e) {}
    };
    $("vcCamBtn").onclick = function () {
      var off = $("vcLocalWrap").classList.contains("camoff");
      camera(off, vcFacing);
    };
    var swb = $("vcSwitchBtn");
    if (swb) swb.onclick = function () { switchCamera(); };
  } catch (e) {}

  // ---- in-call chat drawer (روبرو-style: type while talking) ----
  function vcRenderTurns() {
    try {
      var box = $("vcTurns");
      if (!box || typeof messages === "undefined") return;
      box.innerHTML = "";
      var list = messages.slice(-30);
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        var ci = m.indexOf(":");
        if (ci < 0) continue;
        var me = m.slice(0, ci).trim().toLowerCase().indexOf("aqeel") === 0;
        var p = document.createElement("p");
        p.className = me ? "me" : "her";
        p.textContent = m.slice(ci + 1).trim().slice(0, 400);
        box.appendChild(p);
      }
      box.scrollTop = box.scrollHeight;
    } catch (e) {}
  }
  window.vcRenderTurns = vcRenderTurns;
  try {
    var chatObs = new MutationObserver(function () {
      try {
        var cw = $("vcChatWrap");
        if (cw && !cw.hidden) vcRenderTurns();
      } catch (e) {}
    });
    if (chatObs && window.MutationObserver && $("chatCtn")) chatObs.observe($("chatCtn"), { childList: true });
  } catch (e) {}
  try {
    $("vcChatBtn").onclick = function () {
      var cw = $("vcChatWrap");
      if (!cw) return;
      var show = cw.hidden;
      if (show) { vcRenderTurns(); cw.hidden = false; cw.style.display = "flex"; try { $("vcChatInput").focus(); } catch (e) {} }
      else { cw.hidden = true; cw.style.display = "none"; }
      this.classList.toggle("on", show);
    };
    $("vcChatForm").onsubmit = function (ev) {
      try { ev.preventDefault(); } catch (e) {}
      try {
        var inp = $("vcChatInput");
        var t = inp.value.trim();
        if (!t) return;
        inp.value = "";
        if (typeof sendUserMessage === "function") sendUserMessage(t);
      } catch (e) {}
    };
  } catch (e) {}

  // ---- speaker: Sara's voice on/off inside the call ----
  function vcPaintSpk() {
    try {
      var on = (typeof voiceOn !== "undefined") ? voiceOn : true;
      var b = $("vcSpkBtn");
      if (b) { b.textContent = on ? "🔊" : "🔇"; b.classList.toggle("off", !on); }
    } catch (e) {}
  }
  try {
    $("vcSpkBtn").onclick = function () {
      try {
        voiceOn = !(typeof voiceOn !== "undefined" && voiceOn);
        try { localStorage.saraVoice = voiceOn ? "1" : "0"; } catch (e) {}
        try { if (typeof paintVoiceBtn === "function") paintVoiceBtn(); } catch (e) {}
        if (!voiceOn && typeof stopVoice === "function") stopVoice();
        vcPaintSpk();
      } catch (e) {}
    };
  } catch (e) {}
})();
