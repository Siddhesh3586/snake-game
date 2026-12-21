(function () {
  "use strict";

  var GRID = 21;
  var SPEEDS = { slow: 195, normal: 148, turbo: 106 };
  var MODE_LABEL = { classic: "Classic", wrap: "Deewar-paar", maze: "Maze" };
  var MODE_HINT = {
    classic: "Deewar = game over",
    wrap: "Deewar ke paar nikal jao",
    maze: "Patharon se bach ke chalo"
  };
  var SKINS = {
    hara:    { head: "#bef264", body: "#a3e635", tail: "#4d7c0f" },
    sunehra: { head: "#fde68a", body: "#fbbf24", tail: "#b45309" },
    gulabi:  { head: "#fda4af", body: "#fb7185", tail: "#be123c" },
    barf:    { head: "#ffffff", body: "#e7e5e4", tail: "#78716c" }
  };
  var DIRS = {
    up:    { x: 0, y: -1 },
    down:  { x: 0, y: 1 },
    left:  { x: -1, y: 0 },
    right: { x: 1, y: 0 }
  };
  // Maze pathar — beech wala raasta hamesha khula rakha hai
  var MAZE = [];
  (function buildMaze() {
    var blocks = [
      [4, 4], [5, 4], [6, 4], [14, 4], [15, 4], [16, 4],
      [4, 16], [5, 16], [6, 16], [14, 16], [15, 16], [16, 16],
      [4, 8], [4, 9], [16, 11], [16, 12],
      [9, 6], [11, 6], [9, 14], [11, 14]
    ];
    blocks.forEach(function (b) { MAZE.push({ x: b[0], y: b[1] }); });
  })();

  function $(id) { return document.getElementById(id); }
  var canvas = $("game"), ctx = canvas.getContext("2d");
  var els = {
    score: $("scoreVal"), best: $("bestVal"), len: $("lenVal"), level: $("levelVal"),
    levelBar: $("levelBar"), levelBarWrap: $("levelBarWrap"), levelHint: $("levelHint"),
    overlay: $("overlay"), overlayEmoji: $("overlayEmoji"), overlayTitle: $("overlayTitle"),
    overlayText: $("overlayText"), overlayScore: $("overlayScore"), overlayNote: $("overlayNote"),
    startBtn: $("startBtn"), pauseBtn: $("pauseBtn"), restartBtn: $("restartBtn"),
    speedSel: $("speedSel"), modeHint: $("modeHint"), toast: $("toast"),
    bonusTimer: $("bonusTimer"), bonusBar: $("bonusBar"),
    scoreList: $("scoreList"), scoreEmpty: $("scoreEmpty"),
    soundBtn: $("soundBtn"), boardWrap: $("boardWrap")
  };

  function load(key, fallback) {
    try { var v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); }
    catch (e) { return fallback; }
  }
  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
  }

  var state = {
    mode: "classic",
    skin: load("saanpdost-skin", "hara"),
    sound: load("saanpdost-sound", true),
    speed: "normal",
    snake: [], prevSnake: [], dir: DIRS.right, queue: [],
    food: null, bonus: null,
    score: 0, apples: 0, level: 1,
    running: false, paused: false, over: false,
    tickMs: SPEEDS.normal, lastTick: 0,
    best: load("saanpdost-best", 0),
    scores: load("saanpdost-scores", [])
  };
  if (!SKINS[state.skin]) state.skin = "hara";

  /* ---------- awaaz ---------- */
  var audioCtx = null;
  function beep(freq, dur, delay, type) {
    if (!state.sound) return;
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      var t = audioCtx.currentTime + (delay || 0);
      var osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
      osc.type = type || "sine"; osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(t); osc.stop(t + dur);
    } catch (e) { /* awaaz na chale toh game rukna nahi chahiye */ }
  }
  function buzz(ms) { if (navigator.vibrate) { try { navigator.vibrate(ms); } catch (e) {} } }

  /* ---------- helpers ---------- */
  function sameCell(a, b) { return a && b && a.x === b.x && a.y === b.y; }
  function obstacles() { return state.mode === "maze" ? MAZE : []; }
  function isObstacle(cell) {
    return obstacles().some(function (o) { return sameCell(o, cell); });
  }
  function freeCell() {
    for (var tries = 0; tries < 600; tries++) {
      var cell = { x: Math.floor(Math.random() * GRID), y: Math.floor(Math.random() * GRID) };
      var taken = state.snake.some(function (s) { return sameCell(s, cell); }) ||
        isObstacle(cell) || sameCell(state.food, cell) ||
        (state.bonus && sameCell(state.bonus.pos, cell));
      if (!taken) return cell;
    }
    return { x: 1, y: 1 };
  }
  function tickForLevel() {
    var base = SPEEDS[state.speed];
    return Math.max(68, base - (state.level - 1) * 9);
  }

  var toastTimer = null;
  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    els.toast.style.animation = "none";
    void els.toast.offsetWidth;
    els.toast.style.animation = "";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.hidden = true; }, 1900);
  }

  function countUp(el, to) {
    var from = parseInt(el.textContent, 10) || 0;
    if (from === to) { el.textContent = to; return; }
    var start = performance.now(), dur = 420;
    function frame(now) {
      var p = Math.min(1, (now - start) / dur);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(from + (to - from) * eased);
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function renderStats() {
    countUp(els.score, state.score);
    countUp(els.best, state.best);
    els.len.textContent = state.snake.length;
    els.level.textContent = state.level;
    var inLevel = state.apples % 5;
    var pct = (inLevel / 5) * 100;
    els.levelBar.style.width = pct + "%";
    els.levelBarWrap.setAttribute("aria-valuenow", String(pct));
    var left = 5 - inLevel;
    els.levelHint.textContent = left + (left === 1 ? " seb baaki" : " seb baaki");
  }

  function renderScores() {
    els.scoreList.innerHTML = "";
    els.scoreEmpty.style.display = state.scores.length ? "none" : "";
    state.scores.forEach(function (entry, i) {
      var li = document.createElement("li");
      var date = new Date(entry.date);
      var dateStr = date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
      li.innerHTML =
        '<span class="rank">' + (i + 1) + "</span>" +
        '<span class="meta"><b></b><span></span></span>' +
        '<span class="pts"></span>';
      li.querySelector(".meta b").textContent = MODE_LABEL[entry.mode] || entry.mode;
      li.querySelector(".meta span").textContent = dateStr + " · lambai " + entry.len;
      li.querySelector(".pts").textContent = entry.score;
      els.scoreList.appendChild(li);
    });
  }

  /* ---------- game flow ---------- */
  function resetSnake() {
    var mid = Math.floor(GRID / 2);
    state.snake = [
      { x: mid, y: mid }, { x: mid - 1, y: mid }, { x: mid - 2, y: mid }
    ];
    state.prevSnake = state.snake.map(function (s) { return { x: s.x, y: s.y }; });
    state.dir = DIRS.right;
    state.queue = [];
    state.food = freeCell();
    state.bonus = null;
    els.bonusTimer.hidden = true;
  }

  function showOverlay(kind) {
    els.overlay.hidden = false;
    if (kind === "ready") {
      els.overlayEmoji.textContent = "🐍";
      els.overlayTitle.textContent = "Tayyaar ho?";
      els.overlayText.textContent = "Seb khao, score badhao. Arrow keys, WASD, swipe ya neeche wale buttons — jo easy lage.";
      els.overlayScore.hidden = true;
      els.startBtn.textContent = "▶ Khel shuru karo";
      els.overlayNote.textContent = "Space = pause · R = restart";
    } else if (kind === "paused") {
      els.overlayEmoji.textContent = "⏸";
      els.overlayTitle.textContent = "Ruka hua hai";
      els.overlayText.textContent = "Saans lo. Score " + state.score + " pe atka hai, saanp tumhara intezaar kar raha hai.";
      els.overlayScore.hidden = true;
      els.startBtn.textContent = "▶ Aage badho";
      els.overlayNote.textContent = "Space dabao ya button — dono chalega";
    } else if (kind === "over") {
      var isBest = state.score > 0 && state.score >= state.best;
      els.overlayEmoji.textContent = isBest ? "🏆" : "💥";
      els.overlayTitle.textContent = isBest ? "Naya record!" : "Game over!";
      els.overlayText.textContent = isBest
        ? "Kya baat hai — yeh tumhara sabse bada score hai."
        : "Saanp thak gaya, tum mat thako. Ek aur try?";
      els.overlayScore.hidden = false;
      els.overlayScore.textContent = "Score " + state.score + " · Lambai " + state.snake.length + " · Level " + state.level;
      els.startBtn.textContent = "↻ Phir se khelo";
      els.overlayNote.textContent = "Best score: " + state.best;
    }
  }

  function toReady() {
    state.running = false; state.paused = false; state.over = false;
    state.score = 0; state.apples = 0; state.level = 1;
    state.tickMs = tickForLevel();
    resetSnake();
    els.pauseBtn.disabled = true;
    els.pauseBtn.textContent = "⏸ Ruko";
    showOverlay("ready");
    renderStats();
    draw(1);
  }

  function startGame() {
    state.score = 0; state.apples = 0; state.level = 1;
    state.tickMs = tickForLevel();
    resetSnake();
    state.running = true; state.paused = false; state.over = false;
    state.lastTick = performance.now();
    els.overlay.hidden = true;
    els.pauseBtn.disabled = false;
    els.pauseBtn.textContent = "⏸ Ruko";
    renderStats();
    beep(523, 0.12, 0, "triangle"); beep(784, 0.14, 0.1, "triangle");
    toast("Chalo shuru! 🐍");
  }

  function pauseGame() {
    if (!state.running || state.over) return;
    state.paused = true;
    els.pauseBtn.textContent = "▶ Aage badho";
    showOverlay("paused");
  }
  function resumeGame() {
    if (!state.running || state.over) return;
    state.paused = false;
    state.lastTick = performance.now();
    els.overlay.hidden = true;
    els.pauseBtn.textContent = "⏸ Ruko";
  }

  function gameOver(reason) {
    state.running = false; state.over = true; state.paused = false;
    els.pauseBtn.disabled = true;
    els.bonusTimer.hidden = true;
    state.bonus = null;
    buzz([90, 60, 140]);
    beep(392, 0.18, 0, "triangle"); beep(311, 0.18, 0.16, "triangle"); beep(233, 0.3, 0.32, "triangle");
    if (state.score > state.best) {
      state.best = state.score;
      save("saanpdost-best", state.best);
    }
    if (state.score > 0) {
      state.scores.push({
        score: state.score, mode: state.mode,
        len: state.snake.length, date: Date.now()
      });
      state.scores.sort(function (a, b) { return b.score - a.score; });
      state.scores = state.scores.slice(0, 8);
      save("saanpdost-scores", state.scores);
      renderScores();
    }
    renderStats();
    draw(1);
    setTimeout(function () { showOverlay("over"); }, 420);
    if (reason) toast(reason);
  }

  function setDirection(name) {
    var next = DIRS[name];
    if (!next) return;
    var last = state.queue.length ? state.queue[state.queue.length - 1] : state.dir;
    // ulta mudna mana hai (apni hi poonchh mein ghus jaoge)
    if (last.x === -next.x && last.y === -next.y) return;
    if (last.x === next.x && last.y === next.y) return;
    if (state.queue.length < 3) state.queue.push(next);
  }

  function tick() {
    if (state.queue.length) state.dir = state.queue.shift();
    state.prevSnake = state.snake.map(function (s) { return { x: s.x, y: s.y }; });

    var head = { x: state.snake[0].x + state.dir.x, y: state.snake[0].y + state.dir.y };

    if (state.mode === "wrap") {
      head.x = (head.x + GRID) % GRID;
      head.y = (head.y + GRID) % GRID;
    } else if (head.x < 0 || head.y < 0 || head.x >= GRID || head.y >= GRID) {
      gameOver("Deewar se takra gaye! 🧱");
      return;
    }
    if (isObstacle(head)) { gameOver("Pathar se takra gaye! 🪨"); return; }

    var eating = sameCell(head, state.food);
    var eatingBonus = state.bonus && sameCell(head, state.bonus.pos);
    var bodyToCheck = (eating || eatingBonus) ? state.snake : state.snake.slice(0, -1);
    if (bodyToCheck.some(function (s) { return sameCell(s, head); })) {
      gameOver("Apni hi poonchh kaat li! 🌀");
      return;
    }

    state.snake.unshift(head);
    if (eating) {
      state.score += 10;
      state.apples += 1;
      beep(880, 0.09, 0, "triangle");
      buzz(18);
      var newLevel = Math.floor(state.apples / 5) + 1;
      if (newLevel > state.level) {
        state.level = newLevel;
        state.tickMs = tickForLevel();
        toast("Level " + state.level + "! Speed badhi ⚡");
        beep(659, 0.12, 0.05, "triangle"); beep(988, 0.16, 0.16, "triangle");
      }
      state.food = freeCell();
      if (state.apples % 5 === 0 && !state.bonus) {
        state.bonus = { pos: freeCell(), expires: performance.now() + 6000 };
        els.bonusTimer.hidden = false;
        toast("⭐ Golden seb aaya — jaldi pakdo!");
        beep(1175, 0.14, 0, "sine"); beep(1568, 0.18, 0.12, "sine");
      }
    } else if (eatingBonus) {
      state.score += 50;
      state.bonus = null;
      els.bonusTimer.hidden = true;
      toast("+50! Golden seb pakad liya ⭐");
      beep(988, 0.12, 0, "triangle"); beep(1319, 0.12, 0.1, "triangle"); beep(1760, 0.2, 0.2, "triangle");
      buzz([25, 40, 25]);
    } else {
      state.snake.pop();
    }
    if (state.score > state.best) {
      state.best = state.score;
      save("saanpdost-best", state.best);
    }
    renderStats();
  }

  /* ---------- drawing ---------- */
  function resizeCanvas() {
    var size = els.boardWrap.clientWidth;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr);
    canvas.height = Math.round(size * dpr);
  }

  function lerp(a, b, t) { return a + (b - a) * t; }
  function mixColor(hexA, hexB, t) {
    function rgb(h) {
      return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    }
    var a = rgb(hexA), b = rgb(hexB);
    return "rgb(" + a.map(function (v, i) { return Math.round(lerp(v, b[i], t)); }).join(",") + ")";
  }

  function draw(progress) {
    var W = canvas.width, cell = W / GRID;
    var now = performance.now();

    // board — halka checker
    ctx.fillStyle = "#0a1f13";
    ctx.fillRect(0, 0, W, W);
    ctx.fillStyle = "rgba(163,230,53,0.045)";
    for (var y = 0; y < GRID; y++) {
      for (var x = 0; x < GRID; x++) {
        if ((x + y) % 2 === 0) ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }

    // pathar (maze)
    obstacles().forEach(function (o) {
      var px = o.x * cell, py = o.y * cell, pad = cell * 0.08;
      ctx.fillStyle = "#44403c";
      roundRect(px + pad, py + pad, cell - pad * 2, cell - pad * 2, cell * 0.22);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.14)";
      roundRect(px + pad, py + pad, cell - pad * 2, cell * 0.3, cell * 0.18);
      ctx.fill();
    });

    // seb
    if (state.food) drawApple(state.food, cell, "#ef4444", 1 + Math.sin(now / 280) * 0.07);
    // golden seb
    if (state.bonus) {
      var pulse = 1 + Math.sin(now / 130) * 0.16;
      var cx = (state.bonus.pos.x + 0.5) * cell, cy = (state.bonus.pos.y + 0.5) * cell;
      var glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, cell * 1.1);
      glow.addColorStop(0, "rgba(245,158,11,0.5)");
      glow.addColorStop(1, "rgba(245,158,11,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(cx - cell * 1.1, cy - cell * 1.1, cell * 2.2, cell * 2.2);
      drawApple(state.bonus.pos, cell, "#f59e0b", pulse);
    }

    // saanp — smooth interpolation ke saath
    var skin = SKINS[state.skin];
    var points = state.snake.map(function (seg, i) {
      var prev = state.prevSnake[Math.min(i, state.prevSnake.length - 1)] || seg;
      var jump = Math.abs(seg.x - prev.x) > 1 || Math.abs(seg.y - prev.y) > 1;
      var px = jump ? seg.x : lerp(prev.x, seg.x, progress);
      var py = jump ? seg.y : lerp(prev.y, seg.y, progress);
      return { x: (px + 0.5) * cell, y: (py + 0.5) * cell };
    });

    // poonchh se sir tak, patla hota hua
    for (var i = points.length - 1; i >= 0; i--) {
      var t = points.length <= 1 ? 0 : i / (points.length - 1);
      var r = cell * (0.42 - t * 0.2);
      ctx.fillStyle = i === 0 ? skin.head : mixColor(skin.body, skin.tail, t);
      ctx.beginPath();
      ctx.arc(points[i].x, points[i].y, Math.max(r, cell * 0.16), 0, Math.PI * 2);
      ctx.fill();
      if (i > 0 && i % 2 === 0) {
        ctx.fillStyle = "rgba(0,0,0,0.14)";
        ctx.beginPath();
        ctx.arc(points[i].x, points[i].y, Math.max(r, cell * 0.16), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // aankhein — direction ki taraf
    if (points.length) {
      var headP = points[0], d = state.dir;
      var ex = d.x * cell * 0.14, ey = d.y * cell * 0.14;
      var ox = d.y * cell * 0.17, oy = d.x * cell * 0.17;
      [[headP.x + ex + ox, headP.y + ey + oy], [headP.x + ex - ox, headP.y + ey - oy]].forEach(function (eye) {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.arc(eye[0], eye[1], cell * 0.13, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#16290a";
        ctx.beginPath();
        ctx.arc(eye[0] + d.x * cell * 0.05, eye[1] + d.y * cell * 0.05, cell * 0.065, 0, Math.PI * 2);
        ctx.fill();
      });
      // jeebh kabhi-kabhi
      if (Math.floor(now / 900) % 3 === 0 && state.running && !state.paused) {
        ctx.strokeStyle = "#f43f5e";
        ctx.lineWidth = Math.max(2, cell * 0.06);
        ctx.lineCap = "round";
        var tx = headP.x + d.x * cell * 0.42, ty = headP.y + d.y * cell * 0.42;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(tx + d.x * cell * 0.22, ty + d.y * cell * 0.22);
        ctx.stroke();
      }
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawApple(pos, cell, color, scale) {
    var cx = (pos.x + 0.5) * cell, cy = (pos.y + 0.58) * cell;
    var r = cell * 0.34 * scale;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath(); ctx.arc(cx - r * 0.35, cy - r * 0.35, r * 0.28, 0, Math.PI * 2); ctx.fill();
    // dandi + patta
    ctx.strokeStyle = "#92400e";
    ctx.lineWidth = Math.max(2, cell * 0.07);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 0.85);
    ctx.quadraticCurveTo(cx + cell * 0.06, cy - r * 1.25, cx + cell * 0.14, cy - r * 1.35);
    ctx.stroke();
    ctx.fillStyle = "#65a30d";
    ctx.beginPath();
    ctx.ellipse(cx + cell * 0.2, cy - r * 1.22, cell * 0.16, cell * 0.08, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  /* ---------- main loop ---------- */
  function loop(now) {
    requestAnimationFrame(loop);
    if (state.running && !state.paused) {
      var elapsed = now - state.lastTick;
      if (elapsed >= state.tickMs) {
        // tab background mein raha ho toh ek saath sau tick nahi
        state.lastTick = elapsed > state.tickMs * 4 ? now : state.lastTick + state.tickMs;
        tick();
      }
      if (state.bonus) {
        var leftMs = state.bonus.expires - now;
        if (leftMs <= 0) {
          state.bonus = null;
          els.bonusTimer.hidden = true;
          toast("Golden seb gaya… 🍂");
        } else {
          els.bonusBar.style.width = (leftMs / 6000 * 100) + "%";
        }
      }
      var progress = Math.min(1, (now - state.lastTick) / state.tickMs);
      draw(progress);
    } else {
      draw(1);
    }
  }

  /* ---------- controls ---------- */
  els.startBtn.addEventListener("click", function () {
    if (state.paused) resumeGame(); else startGame();
  });
  els.restartBtn.addEventListener("click", startGame);
  els.pauseBtn.addEventListener("click", function () {
    if (state.paused) resumeGame(); else pauseGame();
  });
  els.speedSel.addEventListener("change", function () {
    state.speed = els.speedSel.value;
    state.tickMs = tickForLevel();
    toast("Speed: " + els.speedSel.options[els.speedSel.selectedIndex].text);
  });

  document.querySelectorAll(".mode-tab").forEach(function (tab) {
    tab.addEventListener("click", function () {
      document.querySelectorAll(".mode-tab").forEach(function (t) {
        t.classList.toggle("is-active", t === tab);
        t.setAttribute("aria-selected", t === tab ? "true" : "false");
      });
      state.mode = tab.getAttribute("data-mode");
      els.modeHint.textContent = MODE_HINT[state.mode];
      beep(700, 0.07, 0, "triangle");
      toReady();
    });
  });

  document.querySelectorAll(".skin").forEach(function (btn) {
    var active = btn.getAttribute("data-skin") === state.skin;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
    btn.addEventListener("click", function () {
      state.skin = btn.getAttribute("data-skin");
      save("saanpdost-skin", state.skin);
      document.querySelectorAll(".skin").forEach(function (b) {
        var on = b === btn;
        b.classList.toggle("is-active", on);
        b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      beep(760, 0.07, 0, "triangle");
      draw(1);
    });
  });

  els.soundBtn.textContent = state.sound ? "🔊" : "🔇";
  els.soundBtn.setAttribute("aria-pressed", state.sound ? "true" : "false");
  els.soundBtn.addEventListener("click", function () {
    state.sound = !state.sound;
    save("saanpdost-sound", state.sound);
    els.soundBtn.textContent = state.sound ? "🔊" : "🔇";
    els.soundBtn.setAttribute("aria-pressed", state.sound ? "true" : "false");
    if (state.sound) beep(880, 0.1, 0, "triangle");
    toast(state.sound ? "Awaaz on 🔊" : "Awaaz band 🔇");
  });

  $("clearScores").addEventListener("click", function () {
    if (!state.scores.length) { toast("Saaf karne ko kuch hai hi nahi 😄"); return; }
    state.scores = [];
    save("saanpdost-scores", state.scores);
    renderScores();
    toast("Top scores saaf ho gaye 🧹");
  });

  var KEYMAP = {
    ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
    w: "up", s: "down", a: "left", d: "right",
    W: "up", S: "down", A: "left", D: "right"
  };
  document.addEventListener("keydown", function (e) {
    if (e.target && (e.target.tagName === "SELECT" || e.target.tagName === "INPUT")) return;
    if (KEYMAP[e.key]) {
      e.preventDefault();
      if (!state.running && !state.over) startGame();
      else if (state.paused) resumeGame();
      setDirection(KEYMAP[e.key]);
    } else if (e.key === " " || e.key === "Spacebar") {
      e.preventDefault();
      if (!state.running) startGame();
      else if (state.paused) resumeGame();
      else pauseGame();
    } else if (e.key === "r" || e.key === "R") {
      startGame();
    } else if (e.key === "Enter" && !state.running) {
      startGame();
    }
  });

  document.querySelectorAll(".dpad button").forEach(function (btn) {
    btn.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      if (!state.running && !state.over) startGame();
      else if (state.paused) resumeGame();
      setDirection(btn.getAttribute("data-dir"));
    });
  });

  // swipe
  var touchStart = null;
  els.boardWrap.addEventListener("pointerdown", function (e) {
    touchStart = { x: e.clientX, y: e.clientY };
  });
  els.boardWrap.addEventListener("pointerup", function (e) {
    if (!touchStart) return;
    var dx = e.clientX - touchStart.x, dy = e.clientY - touchStart.y;
    touchStart = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    if (!state.running && !state.over) startGame();
    else if (state.paused) resumeGame();
    setDirection(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
  });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden && state.running && !state.paused) pauseGame();
  });
  window.addEventListener("resize", function () { resizeCanvas(); draw(1); });

  /* ---------- shuruaat ---------- */
  resizeCanvas();
  renderScores();
  toReady();
  requestAnimationFrame(loop);

  // QA / debugging ke liye chhota sa hook
  window.__saanp = {
    state: function () {
      return {
        mode: state.mode, score: state.score, best: state.best,
        len: state.snake.length, level: state.level, apples: state.apples,
        running: state.running, paused: state.paused, over: state.over,
        head: state.snake[0], food: state.food,
        bonus: !!state.bonus, scores: state.scores.length
      };
    },
    start: startGame,
    dir: setDirection,
    pause: pauseGame,
    resume: resumeGame
  };
})();
