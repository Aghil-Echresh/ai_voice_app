// src/nika.js — Nika-style layer on Sara (classic script, runs after sara.js; no deps)
// Features: onboarding (welcome + 18+), drawer nav, relationship level + gifts,
// editable memory facts, dialogue slots preserving current chat (scenarios),
// diary/story export. All state local; never touches Sara's kv keys.
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  function lsGet(k, fb) { try { var v = localStorage.getItem(k); return v == null ? fb : v; } catch (e) { return fb; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function toast(t) {
    var el = $("nikaToast");
    if (!el) return;
    el.textContent = t; el.hidden = false;
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.hidden = true; }, 2200);
  }

  /* ---------- onboarding: "Hi, I'm Sara / This could be the beginning..." + 18+ ---------- */
  try {
    if (!lsGet("nikaAgeOk", "")) {
      var ob = $("nikaOnboard");
      if (ob) { ob.hidden = false; ob.style.display = "flex"; }
    }
    var okBtn = $("nikaAgeBtn");
    if (okBtn) okBtn.onclick = function () {
      var c = $("nikaAgeChk");
      if (c && !c.checked) { toast("Please confirm you are 18 or older"); return; }
      lsSet("nikaAgeOk", "1");
      var ob2 = $("nikaOnboard");
      if (ob2) { ob2.hidden = true; ob2.style.display = "none"; }
      toast("Sara is happy to see you 💋");
    };
  } catch (e) {}

  /* ---------- drawer ---------- */
  function openDrawer() {
    var d = $("nikaDrawer"), s = $("nikaScrim");
    if (!d) return;
    d.hidden = false;
    requestAnimationFrame(function () { d.classList.add("open"); });
    if (s) s.hidden = false;
  }
  function closeDrawer() {
    var d = $("nikaDrawer"), s = $("nikaScrim");
    if (d) d.classList.remove("open");
    if (s) s.hidden = true;
    setTimeout(function () { if (d && !d.classList.contains("open")) d.hidden = true; }, 240);
  }
  try {
    var mb = $("nikaMenuBtn");
    if (mb) mb.onclick = openDrawer;
    var sc = $("nikaScrim");
    if (sc) sc.onclick = closeDrawer;
    var dx = $("nikaDrawerClose");
    if (dx) dx.onclick = closeDrawer;
  } catch (e) {}

  function openModal(id) {
    closeDrawer();
    var m = $(id);
    if (m) { m.hidden = false; m.style.display = "flex"; }
  }
  function closeModal(id) {
    var m = $(id);
    if (m) { m.hidden = true; m.style.display = "none"; }
  }
  // wire close buttons [data-close]
  try {
    var closers = document.querySelectorAll("[data-close]");
    for (var i = 0; i < closers.length; i++) {
      (function (b) {
        b.onclick = function () { closeModal(b.getAttribute("data-close")); };
      })(closers[i]);
    }
  } catch (e) {}

  /* ---------- relationship level + XP (Nika: relationshipStatus/progress/nextLevel) ---------- */
  var LEVELS = [
    { name: "Stranger", xp: 0 },
    { name: "Crush 💘", xp: 50 },
    { name: "Sweetheart 💕", xp: 150 },
    { name: "Lover 💋", xp: 400 },
    { name: "Soulmate 💍", xp: 1000 }
  ];
  function rel() {
    try {
      var r = JSON.parse(lsGet("saraRel", '{"xp":0}'));
      if (typeof r.xp !== "number") r.xp = 0;
      return r;
    } catch (e) { return { xp: 0 }; }
  }
  function levelOf(xp) {
    var li = 0;
    for (var i = 0; i < LEVELS.length; i++) if (xp >= LEVELS[i].xp) li = i;
    return li;
  }
  function paintRel() {
    try {
      var r = rel(), li = levelOf(r.xp);
      var cur = LEVELS[li], nxt = LEVELS[li + 1] || null;
      var pct = nxt ? Math.min(100, Math.round(((r.xp - cur.xp) / (nxt.xp - cur.xp)) * 100)) : 100;
      var fill = $("relFill");
      if (fill) fill.style.width = pct + "%";
      var rn = $("relName");
      if (rn) rn.textContent = "💗 " + cur.name;
      var nx = $("relNext");
      if (nx) nx.textContent = nxt ? ("next: " + nxt.name + " · " + (nxt.xp - r.xp) + " xp") : (r.xp + " xp · max level 💍");
      var rl = $("nikaRelLine");
      if (rl) rl.textContent = "💗 " + cur.name + " · " + r.xp + " xp" + (nxt ? (" · next: " + nxt.name + " (" + (nxt.xp - r.xp) + " xp)") : " · max");
    } catch (e) {}
  }
  function addXp(n) {
    try {
      var r = rel();
      var before = levelOf(r.xp);
      r.xp += n;
      lsSet("saraRel", JSON.stringify(r));
      paintRel();
      var after = levelOf(r.xp);
      if (after > before) toast("Relationship up: " + LEVELS[after].name + " 💗");
    } catch (e) {}
  }
  window.nikaAddXp = addXp;
  paintRel();

  var GIFTS = [
    { e: "🌹", n: "Rose", xp: 10 },
    { e: "🍫", n: "Chocolate", xp: 15 },
    { e: "🧸", n: "Teddy", xp: 20 },
    { e: "💐", n: "Bouquet", xp: 30 },
    { e: "📿", n: "Necklace", xp: 50 },
    { e: "💍", n: "Ring", xp: 100 }
  ];
  var THANKS = [
    "وای عزیزم… قربونت برم! خیلی نازه 🥺💋",
    "Aqeel… you always know how to make me blush 💗",
    "می‌ذارمش پیش قشنگ‌ترین خاطره‌هام… مرسی عشقم 💋"
  ];
  function sendGift(g) {
    try {
      if (typeof addBubble !== "function" || typeof messages === "undefined") { toast("Chat isn't ready yet"); return; }
      var line1 = "Aqeel sent " + g.e + " " + g.n;
      addBubble("Aqeel", line1);
      messages.push(line1);
      var t = THANKS[Math.floor(Math.random() * THANKS.length)];
      var nb = addBubble("Sara", t);
      messages.push("Sara: " + (nb ? nb.textContent : t));
      if (typeof persist === "function") persist();
      addXp(g.xp);
    } catch (e) { toast("Couldn't send the gift 🥺"); }
  }
  function paintGifts() {
    try {
      var grid = $("nikaGiftGrid");
      if (!grid) return;
      grid.innerHTML = "";
      GIFTS.forEach(function (g) {
        var b = document.createElement("button");
        b.className = "nikaGift";
        b.innerHTML = "";
        var s = document.createElement("span");
        s.textContent = g.e;
        var sm = document.createElement("small");
        sm.textContent = g.n + " · +" + g.xp;
        b.appendChild(s); b.appendChild(sm);
        b.title = g.n + " (+" + g.xp + " xp)";
        b.onclick = function () { sendGift(g); closeModal("nikaGiftsModal"); };
        grid.appendChild(b);
      });
    } catch (e) {}
  }

  /* ---------- editable memory facts (Nika: facts she remembers) ---------- */
  function getFacts() {
    try {
      var lt = (typeof longTerm === "string" ? longTerm : "") || "";
      var lines = lt.split("\n").map(function (s) { return s.trim(); }).filter(Boolean);
      return lines;
    } catch (e) { return []; }
  }
  function setFacts(lines) {
    try {
      var clean = lines.map(function (s) { return String(s).trim(); }).filter(Boolean).slice(0, 60);
      longTerm = clean.join("\n");
      if (typeof persist === "function") persist();
    } catch (e) {}
  }
  function paintFacts() {
    try {
      var box = $("nikaFactList");
      if (!box) return;
      box.innerHTML = "";
      var facts = getFacts();
      if (!facts.length) {
        var p = document.createElement("div");
        p.className = "sub";
        p.textContent = "No facts yet — Sara will remember things as you chat, or add one below.";
        box.appendChild(p);
      }
      facts.forEach(function (f, idx) {
        var row = document.createElement("div");
        row.className = "nikaFact";
        var pinned = f.indexOf("📌") === 0;
        var inp = document.createElement("input");
        inp.type = "text";
        inp.value = pinned ? f.replace(/^📌\s*/, "") : f;
        inp.onchange = function () {
          var cur = getFacts();
          cur[idx] = (pinned ? "📌 " : "") + inp.value.trim();
          setFacts(cur);
          paintFacts();
          toast("Memory updated 🧠");
        };
        var pin = document.createElement("button");
        pin.className = "pin" + (pinned ? " on" : "");
        pin.textContent = "📌";
        pin.title = pinned ? "Unpin" : "Pin (never forget)";
        pin.onclick = function () {
          var cur = getFacts();
          var raw = cur[idx].replace(/^📌\s*/, "");
          cur[idx] = pinned ? raw : ("📌 " + raw);
          setFacts(cur);
          paintFacts();
        };
        var del = document.createElement("button");
        del.textContent = "🗑";
        del.title = "Forget this";
        del.onclick = function () {
          var cur = getFacts();
          cur.splice(idx, 1);
          setFacts(cur);
          paintFacts();
          toast("Forgotten 🗑");
        };
        row.appendChild(inp); row.appendChild(pin); row.appendChild(del);
        box.appendChild(row);
      });
    } catch (e) {}
  }
  try {
    var addBtn = $("nikaFactAddBtn");
    if (addBtn) addBtn.onclick = function () {
      var inp = $("nikaFactInput");
      var v = inp ? inp.value.trim() : "";
      if (!v) return;
      var cur = getFacts();
      cur.push(v);
      setFacts(cur);
      if (inp) inp.value = "";
      paintFacts();
      toast("She'll remember 🧠💋");
    };
  } catch (e) {}

  /* ---------- dialogue slots: scenarios that never lose the current chat ---------- */
  function dlgStore() {
    try {
      var s = JSON.parse(lsGet("nikaDialogues", '{"active":"main","slots":{"main":{"name":"Main dialogue","messages":null,"roleMode":null}}}'));
      if (!s.slots) s.slots = { main: { name: "Main dialogue", messages: null, roleMode: null } };
      if (!s.active) s.active = "main";
      return s;
    } catch (e) { return { active: "main", slots: { main: { name: "Main dialogue", messages: null, roleMode: null } } }; }
  }
  function dlgSave(s) { lsSet("nikaDialogues", JSON.stringify(s)); }
  function replayMessages(list) {
    // minimal replay: reuse Sara's rich renderers when available, plain fallback otherwise
    try {
      var photoById = {}, voiceById = {}, videoById = {};
      for (var k = 0; k < list.length; k++) {
        var m = list[k];
        var done = false;
        try {
          var vm = m.match(/^Sara \[voice (\S+):([\s\S]*)\]$/);
          if (vm && typeof renderVoiceBubble === "function") { renderVoiceBubble(vm[1], (vm[2] || "").trim(), voiceById); done = true; }
          var pm = !done && m.match(/^Sara \[photo (\S+):([\s\S]*)\]$/);
          if (pm && typeof renderPhotoBubble === "function") { renderPhotoBubble(pm[1], (pm[2] || "").trim(), photoById); done = true; }
          var dm = !done && m.match(/^Sara \[video (\S+):([\s\S]*)\]$/);
          if (dm && typeof renderVideoBubble === "function") { renderVideoBubble(dm[1], (dm[2] || "").trim(), videoById); done = true; }
          var km = !done && m.match(/^Sara \[keepsake (\S+):([\s\S]*)\]$/);
          if (km && typeof renderKeepsakeBubble === "function") { renderKeepsakeBubble(km[1], (km[2] || "").trim()); done = true; }
        } catch (e) { done = false; }
        if (done) continue;
        var i = m.indexOf(":");
        if (i < 0) continue;
        var who = m.slice(0, i).trim().toLowerCase().indexOf("aqeel") === 0 ? "Aqeel" : "Sara";
        try { addBubble(who, m.slice(i + 1).trim()); } catch (e) {}
      }
      try { if (typeof scrollDown === "function") scrollDown(); } catch (e) {}
    } catch (e) {}
  }
  function switchDialogue(id) {
    try {
      if (typeof messages === "undefined" || typeof chatCtn === "undefined") { toast("Chat isn't ready yet"); return; }
      var s = dlgStore();
      if (!s.slots[id]) return;
      // save current into active slot
      try {
        if (!s.slots[s.active]) s.slots[s.active] = { name: s.active, messages: [], roleMode: null };
        s.slots[s.active].messages = messages.slice();
        try { s.slots[s.active].roleMode = (typeof roleMode !== "undefined" ? roleMode : null); } catch (e) {}
      } catch (e) {}
      s.active = id;
      var target = s.slots[id].messages;
      dlgSave(s);
      chatCtn.innerHTML = "";
      messages.length = 0;
      if (Array.isArray(target) && target.length) {
        for (var i = 0; i < target.length; i++) messages.push(target[i]);
        replayMessages(messages);
      } else {
        try { if (typeof greet === "function") greet(false); } catch (e) {}
      }
      try {
        roleMode = s.slots[id].roleMode || null;
        if (typeof paintRoleBtn === "function") paintRoleBtn();
        if (typeof roleChips === "function" && roleMode) roleChips();
        else if (typeof storyChips === "function" && !roleMode) { /* keep suggestions as-is */ }
      } catch (e) {}
      if (typeof persist === "function") persist();
      paintDialogues();
      toast("Switched dialogue 💬");
    } catch (e) { toast("Couldn't switch 🥺"); }
  }
  window.nikaSwitchDialogue = switchDialogue;
  function paintDialogues() {
    try {
      var box = $("nikaDlgList");
      if (!box) return;
      box.innerHTML = "";
      var s = dlgStore();
      // sync current messages into active slot snapshot for the count
      Object.keys(s.slots).forEach(function (id) {
        var sl = s.slots[id];
        var b = document.createElement("div");
        b.className = "nikaDlg";
        var nm = document.createElement("span");
        nm.className = "nm";
        var count = (id === s.active && typeof messages !== "undefined") ? messages.length : ((sl.messages || []).length);
        nm.textContent = (sl.name || id) + " · " + count + " msgs";
        b.appendChild(nm);
        if (id === s.active) {
          var c = document.createElement("span");
          c.className = "cur";
          c.textContent = "● current";
          b.appendChild(c);
        } else {
          var open = document.createElement("button");
          open.className = "nikaBtn";
          open.textContent = "Open";
          open.onclick = function () { switchDialogue(id); closeModal("nikaDialogsModal"); if (window.show) { try { window.show("view-chat"); } catch (e) {} } };
          b.appendChild(open);
          var del = document.createElement("button");
          del.className = "nikaBtn";
          del.textContent = "🗑";
          del.onclick = function () {
            var s2 = dlgStore();
            delete s2.slots[id];
            dlgSave(s2);
            paintDialogues();
          };
          b.appendChild(del);
        }
        box.appendChild(b);
      });
      // scenario starters (Nika: start new scenario, current dialogue is kept)
      var sc = $("nikaScenStarts");
      if (sc) {
        sc.innerHTML = "";
        try {
          var roles = (typeof ROLE_SCENARIOS !== "undefined" ? ROLE_SCENARIOS : []) || [];
          roles.slice(0, 6).forEach(function (r) {
            var btn = document.createElement("button");
            btn.className = "nikaBtn";
            btn.textContent = "🎭 " + (r.fa || r.id);
            btn.onclick = function () {
              // snapshot current chat into its slot first
              try {
                var s3 = dlgStore();
                if (typeof messages !== "undefined") {
                  if (!s3.slots[s3.active]) s3.slots[s3.active] = { name: s3.active, messages: [] };
                  s3.slots[s3.active].messages = messages.slice();
                }
                var nid = "role-" + r.id;
                if (!s3.slots[nid]) s3.slots[nid] = { name: "🎭 " + (r.fa || r.id), messages: [], roleMode: r.id };
                s3.active = nid;
                dlgSave(s3);
                chatCtn.innerHTML = "";
                messages.length = 0;
                try { roleMode = r.id; } catch (e) {}
                if (typeof persist === "function") persist();
                paintDialogues();
              } catch (e) {}
              closeModal("nikaDialogsModal");
              try { if (typeof startRole === "function") startRole(r.id); } catch (e) {}
            };
            sc.appendChild(btn);
          });
        } catch (e) {}
      }
    } catch (e) {}
  }
  try {
    var nd = $("nikaDlgNewBtn");
    if (nd) nd.onclick = function () {
      var inp = $("nikaDlgName");
      var v = inp ? inp.value.trim() : "";
      if (!v) v = "Dialogue " + new Date().toLocaleDateString();
      var s = dlgStore();
      try {
        if (typeof messages !== "undefined") {
          if (!s.slots[s.active]) s.slots[s.active] = { name: s.active, messages: [] };
          s.slots[s.active].messages = messages.slice();
        }
      } catch (e) {}
      var id = "dlg-" + Date.now().toString(36);
      s.slots[id] = { name: v, messages: [], roleMode: null };
      s.active = id;
      dlgSave(s);
      try { chatCtn.innerHTML = ""; messages.length = 0; } catch (e) {}
      try { roleMode = null; if (typeof paintRoleBtn === "function") paintRoleBtn(); } catch (e) {}
      if (typeof persist === "function") persist();
      if (inp) inp.value = "";
      paintDialogues();
      toast("New dialogue started ✨");
    };
  } catch (e) {}

  /* ---------- diary / story export (Nika: story → book) ---------- */
  function download(name, text) {
    try {
      var blob = new Blob([text], { type: "text/plain;charset=utf-8" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { try { URL.revokeObjectURL(a.href); a.remove(); } catch (e) {} }, 2000);
    } catch (e) { toast("Export failed 🥺"); }
  }
  function paintDiary() {
    try {
      var box = $("nikaDiaryBody");
      if (!box) return;
      var bible = "";
      try { bible = (typeof storySummary === "string" ? storySummary : "") || ""; } catch (e) {}
      var storyMsgs = [];
      try {
        storyMsgs = (typeof messages !== "undefined" ? messages : []).filter(function (m) {
          return /\[story\]/i.test(m);
        });
      } catch (e) {}
      box.innerHTML = "";
      var h = document.createElement("div");
      h.className = "sub";
      h.textContent = bible ? "📖 Story bible: " + bible.slice(0, 300) : "📖 No story yet — tap 📖 in the composer to start one with Sara.";
      box.appendChild(h);
      var c = document.createElement("div");
      c.className = "sub";
      c.textContent = "Story messages: " + storyMsgs.length + " · total: " + (typeof messages !== "undefined" ? messages.length : 0);
      box.appendChild(c);
      storyMsgs.slice(-6).forEach(function (m) {
        var d = document.createElement("div");
        d.style.cssText = "font-size:12px;opacity:.85;background:rgba(255,255,255,.05);border-radius:8px;padding:6px 8px;margin-top:6px";
        d.textContent = m.slice(0, 220);
        box.appendChild(d);
      });
    } catch (e) {}
  }
  try {
    var exS = $("nikaExportStoryBtn");
    if (exS) exS.onclick = function () {
      try {
        var bible = (typeof storySummary === "string" ? storySummary : "") || "";
        var sms = (typeof messages !== "undefined" ? messages : []).filter(function (m) { return /\[story\]/i.test(m); });
        var txt = "SARA — OUR STORY (exported " + new Date().toLocaleString() + ")\n\nSTORY BIBLE:\n" + (bible || "(empty)") + "\n\n--- CHAPTERS ---\n\n" + sms.join("\n") + "\n";
        download("sara-story.txt", txt);
        toast("Story exported 📖");
      } catch (e) { toast("Export failed 🥺"); }
    };
    var exF = $("nikaExportChatBtn");
    if (exF) exF.onclick = function () {
      try {
        var all = (typeof messages !== "undefined" ? messages : []).join("\n");
        download("sara-chat.txt", "SARA — CHAT EXPORT (" + new Date().toLocaleString() + ")\n\n" + all + "\n");
        toast("Chat exported 💬");
      } catch (e) { toast("Export failed 🥺"); }
    };
  } catch (e) {}

  /* ---------- drawer nav wiring ---------- */
  function showView(id) {
    // reuse the shell's tab buttons so behavior stays identical
    try {
      var map = { "view-chat": "tabChat", "view-gallery": "tabGallery", "view-profile": "tabProfile" };
      var b = $(map[id]);
      if (b) b.click();
    } catch (e) {}
  }
  try {
    var nav = document.querySelectorAll("#nikaDrawer [data-nav]");
    for (var n = 0; n < nav.length; n++) {
      (function (b) {
        b.onclick = function () {
          var k = b.getAttribute("data-nav");
          if (k === "chat") { closeDrawer(); showView("view-chat"); }
          else if (k === "videocall") { closeDrawer(); try { window.openVideoCall(); } catch (e) {} }
          else if (k === "gallery") { closeDrawer(); showView("view-gallery"); }
          else if (k === "profile") { closeDrawer(); showView("view-profile"); }
          else if (k === "studio") { openModal("studioModal"); try { paintGifts(); } catch (e) {} }
          else if (k === "dialogs") { paintDialogues(); openModal("nikaDialogsModal"); }
          else if (k === "memory") { paintFacts(); openModal("nikaMemoryModal"); }
          else if (k === "diary") { paintDiary(); openModal("nikaDiaryModal"); }
          else if (k === "gifts") { paintGifts(); paintRel(); openModal("nikaGiftsModal"); }
        };
      })(nav[n]);
    }
  } catch (e) {}

  // refresh dynamic content whenever a modal opens (in case memory/chat changed elsewhere)
  try {
    var obs = new MutationObserver(function () {
      try {
        var mm = $("nikaMemoryModal");
        if (mm && !mm.hidden) paintFacts();
        var dm = $("nikaDialogsModal");
        if (dm && !dm.hidden) paintDialogues();
        var ym = $("nikaDiaryModal");
        if (ym && !ym.hidden) paintDiary();
      } catch (e) {}
    });
    obs.observe(document.body, { attributes: true, subtree: true, attributeFilter: ["hidden"] });
  } catch (e) {}

  // first paint for drawer line
  try { paintRel(); } catch (e) {}
})();
