// src/sara-sounds.js — Sara sound effects (Web Audio API, no external files)
// Global SaraSounds + auto-wiring into the Sara app (loaded AFTER src/sara.js).
// Sounds: send / receive / typing / success / callStart / callEnd / error / notify.
// Settings persist in localStorage: saraSoundsOn (1/0), saraSoundsVol (0..1).
(function () {
  "use strict";

  var DEFAULT_VOL = 0.45;

  function lsGet(k, fb) { try { var v = localStorage.getItem(k); return v == null ? fb : v; } catch (e) { return fb; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  var Sounds = {
    enabled: lsGet("saraSoundsOn", "1") !== "0",
    volume: (function () {
      var v = parseFloat(lsGet("saraSoundsVol", String(DEFAULT_VOL)));
      if (!isFinite(v)) return DEFAULT_VOL;
      return Math.max(0, Math.min(1, v));
    })(),
    ctx: null,

    init: function () {
      try {
        if (this.ctx) return;
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
      } catch (e) { this.ctx = null; }
    },

    play: function (type) {
      if (!this.enabled) return;
      try {
        if (!this.ctx) this.init();
        if (!this.ctx) return;
        if (this.ctx.state === "suspended") { this.ctx.resume().catch(function () {}); }
        var now = this.ctx.currentTime;
        var osc = this.ctx.createOscillator();
        var gain = this.ctx.createGain();
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        try { gain.gain.value = 0; } catch (e) {}
        var vol = this.volume;

        switch (type) {
          case "send":
            osc.type = "sine";
            osc.frequency.setValueAtTime(880, now);
            osc.frequency.exponentialRampToValueAtTime(660, now + 0.08);
            gain.gain.linearRampToValueAtTime(vol * 0.3, now + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
            osc.start(now); osc.stop(now + 0.13);
            break;
          case "receive":
            osc.type = "sine";
            osc.frequency.setValueAtTime(520, now);
            osc.frequency.exponentialRampToValueAtTime(780, now + 0.12);
            gain.gain.linearRampToValueAtTime(vol * 0.35, now + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
            osc.start(now); osc.stop(now + 0.3);
            break;
          case "typing":
            osc.type = "triangle";
            osc.frequency.setValueAtTime(420, now);
            gain.gain.linearRampToValueAtTime(vol * 0.15, now + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
            osc.start(now); osc.stop(now + 0.1);
            break;
          case "success":
            osc.type = "sine";
            osc.frequency.setValueAtTime(660, now);
            osc.frequency.setValueAtTime(880, now + 0.1);
            osc.frequency.setValueAtTime(1100, now + 0.2);
            gain.gain.linearRampToValueAtTime(vol * 0.3, now + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
            osc.start(now); osc.stop(now + 0.42);
            break;
          case "callStart":
            osc.type = "sine";
            osc.frequency.setValueAtTime(440, now);
            osc.frequency.setValueAtTime(554, now + 0.15);
            gain.gain.linearRampToValueAtTime(vol * 0.32, now + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
            osc.start(now); osc.stop(now + 0.37);
            break;
          case "callEnd":
            osc.type = "sine";
            osc.frequency.setValueAtTime(554, now);
            osc.frequency.setValueAtTime(440, now + 0.15);
            gain.gain.linearRampToValueAtTime(vol * 0.28, now + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
            osc.start(now); osc.stop(now + 0.34);
            break;
          case "error":
            osc.type = "triangle";
            osc.frequency.setValueAtTime(240, now);
            osc.frequency.setValueAtTime(180, now + 0.12);
            gain.gain.linearRampToValueAtTime(vol * 0.25, now + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
            osc.start(now); osc.stop(now + 0.3);
            break;
          case "notify":
            osc.type = "sine";
            osc.frequency.setValueAtTime(700, now);
            osc.frequency.exponentialRampToValueAtTime(900, now + 0.08);
            gain.gain.linearRampToValueAtTime(vol * 0.28, now + 0.01);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
            osc.start(now); osc.stop(now + 0.24);
            break;
          default:
            try { osc.disconnect(); gain.disconnect(); } catch (e) {}
            break;
        }
      } catch (e) {}
    },

    setVolume: function (v) {
      v = Math.max(0, Math.min(1, Number(v) || 0));
      this.volume = v;
      lsSet("saraSoundsVol", String(v));
      try {
        var sb = document.getElementById("soundToggleBtn");
      if (sb && !sb._saraWired) {
        sb._saraWired = true;
        sb.onclick = function () { Sounds.toggle(!Sounds.enabled); paintSoundUI(); };
      }
      var r = document.getElementById("soundVolumeRange");
        if (r && String(r.value) !== String(v)) r.value = String(v);
      } catch (e) {}
    },

    toggle: function (on) {
      this.enabled = !!on;
      lsSet("saraSoundsOn", this.enabled ? "1" : "0");
      try {
        var t = document.getElementById("soundToggle");
        if (t && t.checked !== this.enabled) t.checked = this.enabled;
      } catch (e) {}
    }
  };

  window.SaraSounds = Sounds;

  // Unlock audio on first touch (mobile Safari / Chrome autoplay policy).
  try {
    var unlock = function () { Sounds.init(); };
    document.addEventListener("pointerdown", unlock, { once: true });
    document.addEventListener("touchend", unlock, { once: true });
    document.addEventListener("click", unlock, { once: true });
  } catch (e) {}

  function paintSoundBtn() {
    try {
      var b = document.getElementById("soundToggleBtn");
      if (b) { var t = Sounds.enabled ? "🔔" : "🔕"; if (b.textContent !== t) b.textContent = t; b.classList.toggle("off", !Sounds.enabled); }
    } catch (e) {}
  }
  function paintSoundUI() {
    try {
      var t = document.getElementById("soundToggle");
      if (t) t.checked = Sounds.enabled;
      var r = document.getElementById("soundVolumeRange");
      if (r) r.value = String(Sounds.volume);
      var v = document.getElementById("soundVolVal");
      if (v) v.textContent = Math.round(Sounds.volume * 100) + "%";
      paintSoundBtn();
    } catch (e) {}
  }

  function wireSoundUI() {
    try {
      var t = document.getElementById("soundToggle");
      if (t && !t._saraWired) {
        t._saraWired = true;
        t.addEventListener("change", function (e) { Sounds.toggle(e.target.checked); });
      }
      var r = document.getElementById("soundVolumeRange");
      if (r && !r._saraWired) {
        r._saraWired = true;
        r.addEventListener("input", function (e) {
          Sounds.setVolume(parseFloat(e.target.value));
          try {
            var v = document.getElementById("soundVolVal");
            var t2 = Math.round(Sounds.volume * 100) + "%";
            if (v && v.textContent !== t2) v.textContent = t2;
          } catch (e2) {}
        });
      }
      paintSoundUI();
    } catch (e) {}
  }

  // Profile rows are static — wire once at load, re-wire when the profile tab opens
  // (no document-wide observer: assigning textContent inside the observer would
  // re-trigger it forever and starve the event loop).
  try {
    wireSoundUI();
    document.addEventListener("click", function (ev) {
      try {
        var t = ev.target;
        if (t && t.closest && (t.closest("#tabProfile") || t.closest('[data-nav="profile"]'))) {
          setTimeout(wireSoundUI, 50);
        }
      } catch (e2) {}
    });
    setTimeout(wireSoundUI, 1500);
  } catch (e) {}

  // ---- auto-wiring into chat / calls (wraps, never replaces logic) ----
  function safeWrap(name, fn) {
    try {
      var prev = window[name];
      if (typeof prev !== "function" || prev._saraSoundsWrapped) return;
      var w = function () {
        try { fn.apply(null, arguments); } catch (e) {}
        return prev.apply(this, arguments);
      };
      w._saraSoundsWrapped = true;
      // preserve previously attached flags (e.g. video-call wraps)
      try {
        for (var k in prev) { if (k[0] === "_" || k === "length" || k === "name") continue; try { w[k] = prev[k]; } catch (e2) {} }
        if (prev._vcWrapped) w._vcWrapped = prev._vcWrapped;
      } catch (e) {}
      window[name] = w;
    } catch (e) {}
  }

  try {
    // Aqeel sends → send blip. Sara bubble appears → receive blip.
    // (addBubble is also used for the empty streaming bubble; the extra
    // receive there is harmless and matches the "typing → message" feel.
    // To avoid double-blips during streaming we only blip non-empty Sara text.)
    var _addBubble = null;
    var poll = setInterval(function () {
      try {
        if (typeof addBubble === "function" && window.addBubble !== _addBubble) {
          _addBubble = window.addBubble;
          if (!_addBubble._saraSoundsWrapped) {
            var origAdd = _addBubble;
            var wrappedAdd = function (who, text) {
              var r = origAdd.apply(this, arguments);
              try {
                if (who === "Aqeel") Sounds.play("send");
                else if (who === "Sara" && String(text || "").trim()) Sounds.play("receive");
              } catch (e) {}
              return r;
            };
            wrappedAdd._saraSoundsWrapped = true;
            try {
              for (var k in origAdd) { try { wrappedAdd[k] = origAdd[k]; } catch (e) {} }
            } catch (e) {}
            window.addBubble = wrappedAdd;
            _addBubble = wrappedAdd;
          }
        }
        if (typeof setBusy === "function" && !window.setBusy._saraSoundsWrapped) {
          safeWrap("setBusy", function (busy) { if (busy) Sounds.play("typing"); });
        }
        if (typeof startCall === "function" && !window.startCall._saraSoundsWrapped) {
          safeWrap("startCall", function () { Sounds.play("callStart"); });
        }
        if (typeof endCall === "function" && !window.endCall._saraSoundsWrapped) {
          safeWrap("endCall", function () { Sounds.play("callEnd"); });
        }
        // Media success / failure sounds: wrap the renderers once they exist.
        ["renderPhotoResult", "renderVideoResult", "renderSecretsBubble"].forEach(function (n) {
          try {
            if (typeof window[n] === "function" && !window[n]._saraSoundsWrapped) {
              safeWrap(n, function () { Sounds.play("success"); });
            }
          } catch (e) {}
        });
      } catch (e) {}
    }, 1000);
    // keep polling (renders are cheap, functions appear late via hoisting order)
    try { poll.unref && poll.unref(); } catch (e) {}
  } catch (e) {}
})();
