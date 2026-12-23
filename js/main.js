import {
  DURATIONS,
  MODES,
  buildWpmSeries,
  calcAccuracy,
  calcWpm,
  charStateAt,
  countCorrect,
  formatTimer,
  generateText,
  getBest,
  recordBest,
  summarizeRun,
} from "./core.js";

const STORAGE_KEY = "typerush:best:v1";
const TICK_MS = 100;
const SAMPLE_INTERVAL_MS = 250;
const MODE_LABEL = { words: "Kata Indonesia", code: "Kode" };

const state = {
  mode: "words",
  duration: 30,
  target: "",
  typed: "",
  status: "idle", // idle | running | finished
  keystrokes: 0,
  errors: 0,
  snapshots: [],
  startedAt: 0,
  elapsedMs: 0,
  lastSnapshotAt: -1,
  tickId: 0,
  best: loadBest(),
};

const $ = (id) => document.getElementById(id);

const dom = {
  modeBtns: Array.from(document.querySelectorAll(".mode-btn")),
  durBtns: Array.from(document.querySelectorAll(".dur-btn")),
  timer: $("timer"),
  bestLabel: $("best-label"),
  bestValue: $("best-value"),
  typingPanel: $("typing-panel"),
  words: $("words"),
  caret: $("caret"),
  input: $("type-input"),
  hint: $("typing-hint"),
  results: $("results"),
  recordBadge: $("record-badge"),
  resultWpm: $("result-wpm"),
  resultAcc: $("result-acc"),
  resultCorrect: $("result-correct"),
  resultErrors: $("result-errors"),
  resultBest: $("result-best"),
  retryBtn: $("retry-btn"),
  statWpm: $("stat-wpm"),
  statAcc: $("stat-acc"),
  statDur: $("stat-dur"),
  chartBars: $("chart-bars"),
  chartEmpty: $("chart-empty"),
};

let charEls = [];
let caretTimer = 0;
let resizeTimer = 0;

/* ------------------------------------------------------------------ */
/* Rekor lokal                                                         */
/* ------------------------------------------------------------------ */

function loadBest() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveBest() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.best));
  } catch {
    // localStorage bisa diblokir (mode privat) — tes tetap jalan tanpa rekor.
  }
}

/* ------------------------------------------------------------------ */
/* Render                                                              */
/* ------------------------------------------------------------------ */

function setText(node, text) {
  node.textContent = text;
}

function setTimer(ms) {
  setText(dom.timer, formatTimer(ms));
}

function setStats({ wpm, acc, dur }) {
  setText(dom.statWpm, String(wpm));
  setText(dom.statAcc, `${acc}%`);
  setText(dom.statDur, `${dur}s`);
}

function renderBest() {
  const best = getBest(state.best, state.mode, state.duration);
  setText(dom.bestLabel, `${MODE_LABEL[state.mode]} · ${state.duration}s`);
  setText(dom.bestValue, best ? `${best.wpm} WPM · ${best.acc}%` : "belum ada");
  dom.bestValue.className = best ? "font-semibold text-violet-300" : "font-semibold text-slate-500";
}

function updateHint() {
  let text = "Klik area teks, lalu mulai mengetik — timer jalan otomatis.";
  let tone = "text-slate-500";

  if (state.status === "running") {
    text = "Tes berjalan — timer tidak berhenti walau kamu berhenti mengetik. Tekan Esc untuk mengulang.";
    tone = "text-cyan-300";
  } else if (state.status === "idle" && document.activeElement === dom.input) {
    text = "Ketik huruf pertama untuk memulai · backspace untuk menghapus.";
    tone = "text-violet-300";
  }

  setText(dom.hint, text);
  dom.hint.className = `mt-4 border-t border-line/60 pt-3 font-mono text-[11px] leading-relaxed ${tone}`;
}

function updateCaret(index) {
  if (charEls.length === 0) return;

  const clamped = Math.min(index, charEls.length - 1);
  const el = charEls[clamped];
  const atEnd = index >= charEls.length;
  const x = atEnd ? el.offsetLeft + el.offsetWidth : el.offsetLeft;
  const y = el.offsetTop;
  const lineHeight = parseFloat(window.getComputedStyle(dom.words).lineHeight) || el.offsetHeight || 24;
  const caretHeight = lineHeight * 0.78;
  const topPad = (lineHeight - caretHeight) / 2;

  dom.caret.style.transform = `translate(${x}px, ${y + topPad}px)`;
  dom.caret.style.height = `${caretHeight}px`;

  // Geser teks ke atas saat baris aktif melewati baris kedua.
  const offset = Math.max(0, y - lineHeight);
  dom.words.style.transform = `translateY(-${offset}px)`;
}

function realignCaret() {
  if (charEls.length > 0) updateCaret(state.typed.length);
}

function renderText() {
  const fragment = document.createDocumentFragment();
  for (const ch of state.target) {
    const span = document.createElement("span");
    span.className = "char";
    span.textContent = ch;
    fragment.append(span);
  }

  dom.words.replaceChildren(fragment);
  dom.words.append(dom.caret);
  charEls = Array.from(dom.words.querySelectorAll(".char"));
  dom.words.style.transform = "translateY(0)";
  dom.caret.classList.remove("is-typing");
  updateCaret(0);
}

function updateCharClass(index) {
  const el = charEls[index];
  if (!el) return;
  const isSpace = state.target[index] === " ";
  const charState = charStateAt(state.target, state.typed, index);
  el.classList.toggle("is-space", isSpace);
  el.classList.toggle("correct", charState === "correct");
  el.classList.toggle("incorrect", charState === "incorrect");
}

function refreshCharRange(fromLen, toLen) {
  const lo = Math.max(0, Math.min(fromLen, toLen));
  const hi = Math.min(charEls.length - 1, Math.max(fromLen, toLen) - 1);
  for (let i = lo; i <= hi; i++) updateCharClass(i);
}

function refreshAllChars() {
  for (let i = 0; i < charEls.length; i++) updateCharClass(i);
}

function renderChart(series) {
  const hasSeries = series.length > 0;
  dom.chartEmpty.hidden = hasSeries;
  dom.chartBars.hidden = !hasSeries;

  if (!hasSeries) {
    dom.chartBars.replaceChildren();
    return;
  }

  const maxWpm = Math.max(20, ...series.map((point) => point.wpm));
  const fragment = document.createDocumentFragment();

  series.forEach((point, index) => {
    const bar = document.createElement("div");
    bar.className = "chart-bar" + (index === series.length - 1 ? " is-current" : "");
    bar.style.height = `${Math.max(5, Math.round((point.wpm / maxWpm) * 100))}%`;
    bar.title = `Detik ${point.second}: ${point.wpm} WPM`;
    fragment.append(bar);
  });

  dom.chartBars.replaceChildren(fragment);
}

function renderChartFromSnapshots() {
  renderChart(buildWpmSeries(state.snapshots, state.duration * 1000));
}

/* ------------------------------------------------------------------ */
/* Toolbar                                                             */
/* ------------------------------------------------------------------ */

function syncToolbar() {
  for (const btn of dom.modeBtns) {
    btn.setAttribute("aria-pressed", String(btn.dataset.mode === state.mode));
  }
  for (const btn of dom.durBtns) {
    btn.setAttribute("aria-pressed", String(Number(btn.dataset.duration) === state.duration));
  }
}

function focusInput() {
  try {
    dom.input.focus({ preventScroll: true });
  } catch {
    dom.input.focus();
  }
  updateHint();
}

/* ------------------------------------------------------------------ */
/* Siklus tes                                                          */
/* ------------------------------------------------------------------ */

function stopTimer() {
  if (state.tickId) {
    window.clearInterval(state.tickId);
    state.tickId = 0;
  }
}

function resetTest() {
  stopTimer();

  state.target = generateText(state.mode, Math.random);
  state.typed = "";
  state.status = "idle";
  state.keystrokes = 0;
  state.errors = 0;
  state.snapshots = [];
  state.startedAt = 0;
  state.elapsedMs = 0;
  state.lastSnapshotAt = -1;

  dom.input.disabled = false;
  dom.input.value = "";
  dom.typingPanel.hidden = false;
  dom.results.hidden = true;
  dom.recordBadge.hidden = true;

  renderText();
  setTimer(state.duration * 1000);
  setStats({ wpm: 0, acc: 100, dur: state.duration });
  renderChart([]);
  renderBest();
  focusInput();
}

function startTest() {
  state.status = "running";
  state.startedAt = performance.now();
  state.elapsedMs = 0;
  state.snapshots = [{ t: 0, correct: 0 }];
  state.lastSnapshotAt = 0;
  state.tickId = window.setInterval(tick, TICK_MS);
  updateHint();
  renderChartFromSnapshots();
}

function recordSnapshot(elapsed) {
  const t = Math.max(0, elapsed);
  const correct = countCorrect(state.target, state.typed);
  const last = state.snapshots[state.snapshots.length - 1];

  if (last && t <= last.t) {
    last.correct = correct;
  } else {
    state.snapshots.push({ t, correct });
  }
  state.lastSnapshotAt = t;
  renderChartFromSnapshots();
}

function updateLiveStats() {
  const elapsed = Math.max(state.elapsedMs, 1000);
  const correct = countCorrect(state.target, state.typed);
  setStats({
    wpm: calcWpm(correct, elapsed),
    acc: calcAccuracy(state.keystrokes, state.errors),
    dur: state.duration,
  });
}

function tick() {
  if (state.status !== "running") return;

  const durationMs = state.duration * 1000;
  state.elapsedMs = Math.min(durationMs, performance.now() - state.startedAt);
  setTimer(Math.max(0, durationMs - state.elapsedMs));
  updateLiveStats();

  if (state.elapsedMs - state.lastSnapshotAt >= SAMPLE_INTERVAL_MS || state.elapsedMs >= durationMs) {
    recordSnapshot(state.elapsedMs);
  }

  if (state.elapsedMs >= durationMs) finishTest();
}

function finishTest() {
  if (state.status !== "running") return;
  stopTimer();

  const durationMs = state.duration * 1000;
  const rawElapsed = Math.max(250, performance.now() - state.startedAt);
  const finalElapsed = Math.min(durationMs, rawElapsed);

  state.status = "finished";
  state.elapsedMs = finalElapsed;

  const result = summarizeRun({
    target: state.target,
    typed: state.typed,
    keystrokes: state.keystrokes,
    errors: state.errors,
    elapsedMs: finalElapsed,
  });

  const last = state.snapshots[state.snapshots.length - 1];
  if (last && finalElapsed <= last.t) {
    last.correct = result.correct;
  } else {
    state.snapshots.push({ t: finalElapsed, correct: result.correct });
  }

  setTimer(0);
  setStats({ wpm: result.wpm, acc: result.acc, dur: state.duration });
  renderChartFromSnapshots();

  const { isRecord, map } = recordBest(state.best, state.mode, state.duration, {
    wpm: result.wpm,
    acc: result.acc,
    at: Date.now(),
  });
  if (isRecord) {
    state.best = map;
    saveBest();
  }

  showResults(result, isRecord);
}

function showResults(result, isRecord) {
  dom.input.disabled = true;
  dom.input.blur();
  dom.typingPanel.hidden = true;
  dom.results.hidden = false;
  dom.recordBadge.hidden = !isRecord;

  setText(dom.resultWpm, String(result.wpm));
  setText(dom.resultAcc, `${result.acc}%`);
  setText(dom.resultCorrect, String(result.correct));
  setText(dom.resultErrors, String(result.errors));

  const best = getBest(state.best, state.mode, state.duration);
  setText(
    dom.resultBest,
    best
      ? `Rekor ${MODE_LABEL[state.mode]} · ${state.duration}s: ${best.wpm} WPM dengan akurasi ${best.acc}%`
      : ""
  );

  renderBest();
  updateHint();
  dom.retryBtn.focus({ preventScroll: true });
}

/* ------------------------------------------------------------------ */
/* Input                                                               */
/* ------------------------------------------------------------------ */

function pokeCaret() {
  dom.caret.classList.add("is-typing");
  window.clearTimeout(caretTimer);
  caretTimer = window.setTimeout(() => dom.caret.classList.remove("is-typing"), 550);
}

function applyInput() {
  if (state.status === "finished") return;

  let value = dom.input.value.replace(/[\r\n\t]/g, "");
  if (value.length > state.target.length) value = value.slice(0, state.target.length);
  if (value !== dom.input.value) dom.input.value = value;

  const prev = state.typed;

  if (state.status === "idle") {
    if (value.length === 0) return;
    startTest();
  }

  const isSimpleSuffix = value.startsWith(prev) || prev.startsWith(value);

  // Hitung ketikan baru yang ditambahkan di ujung (backspace tidak mengurangi hitungan).
  if (value.length > prev.length && value.startsWith(prev)) {
    for (let i = prev.length; i < value.length; i++) {
      state.keystrokes++;
      if (value[i] !== state.target[i]) state.errors++;
    }
  }

  state.typed = value;
  pokeCaret();

  if (isSimpleSuffix) {
    refreshCharRange(prev.length, value.length);
  } else {
    refreshAllChars();
  }

  updateCaret(value.length);
  updateLiveStats();

  if (value.length >= state.target.length) finishTest();
}

function restartTest() {
  resetTest();
}

/* ------------------------------------------------------------------ */
/* Event                                                               */
/* ------------------------------------------------------------------ */

function bindEvents() {
  dom.input.addEventListener("input", applyInput);

  dom.input.addEventListener("focus", updateHint);
  dom.input.addEventListener("blur", updateHint);

  dom.input.addEventListener("keydown", (event) => {
    const key = event.key;

    if (key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown" || key === "Home" || key === "End") {
      event.preventDefault();
    }

    if ((event.ctrlKey || event.metaKey) && ["a", "v", "c", "x", "z", "y"].includes(key.toLowerCase())) {
      event.preventDefault();
    }
  });

  dom.input.addEventListener("paste", (event) => event.preventDefault());
  dom.input.addEventListener("drop", (event) => event.preventDefault());

  for (const btn of dom.modeBtns) {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.mode;
      if (!MODES.includes(mode)) return;
      if (mode !== state.mode) {
        state.mode = mode;
        syncToolbar();
        resetTest();
      } else {
        focusInput();
      }
    });
  }

  for (const btn of dom.durBtns) {
    btn.addEventListener("click", () => {
      const duration = Number(btn.dataset.duration);
      if (!DURATIONS.includes(duration)) return;
      if (duration !== state.duration) {
        state.duration = duration;
        syncToolbar();
        resetTest();
      } else {
        focusInput();
      }
    });
  }

  dom.retryBtn.addEventListener("click", restartTest);

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.status !== "idle") {
      event.preventDefault();
      restartTest();
      return;
    }

    if (state.status === "finished" && event.key === "Enter") {
      if (document.activeElement instanceof HTMLButtonElement) return; // biar tombol fokus yang aktif yang menangani Enter
      event.preventDefault();
      restartTest();
      return;
    }

    if (
      state.status !== "finished" &&
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey &&
      document.activeElement !== dom.input
    ) {
      focusInput();
    }
  });

  window.addEventListener("resize", () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(realignCaret, 120);
  });

  if (document.fonts?.ready) {
    document.fonts.ready.then(realignCaret);
  }
  document.fonts?.addEventListener?.("loadingdone", realignCaret);
}

function init() {
  syncToolbar();
  bindEvents();
  resetTest();
}

init();
