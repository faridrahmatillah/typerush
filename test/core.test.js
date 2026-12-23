import test from "node:test";
import assert from "node:assert/strict";

import {
  CODE_MIN_CHARS,
  CODE_SNIPPETS,
  DURATIONS,
  MODES,
  WORDS,
  WORDS_COUNT,
  bestKey,
  buildCharStates,
  buildWpmSeries,
  calcAccuracy,
  calcWpm,
  charStateAt,
  countCorrect,
  createRng,
  formatTimer,
  generateCode,
  generateText,
  generateWords,
  getBest,
  recordBest,
  summarizeRun,
} from "../js/core.js";

test("konstanta dasar valid", () => {
  assert.deepEqual(MODES, ["words", "code"]);
  assert.deepEqual(DURATIONS, [15, 30, 60]);
  assert.ok(WORDS.length >= 100);
  assert.ok(CODE_SNIPPETS.length >= 5);
  assert.ok(WORDS_COUNT > 0);
  assert.ok(CODE_MIN_CHARS > 0);
});

test("daftar kata unik, huruf kecil, tanpa spasi", () => {
  assert.equal(new Set(WORDS).size, WORDS.length, "ada kata duplikat di WORDS");
  for (const word of WORDS) {
    assert.match(word, /^[a-z]+$/, `kata tidak valid: ${word}`);
  }
});

test("snippet kode tidak kosong dan tanpa newline", () => {
  for (const snippet of CODE_SNIPPETS) {
    assert.equal(typeof snippet, "string");
    assert.ok(snippet.trim().length > 20, `snippet terlalu pendek: ${snippet}`);
    assert.ok(!snippet.includes("\n"), "snippet tidak boleh multi-baris");
  }
});

test("createRng deterministik untuk seed yang sama", () => {
  const a = createRng(12345);
  const b = createRng(12345);
  const seqA = [a(), a(), a(), a()];
  const seqB = [b(), b(), b(), b()];
  assert.deepEqual(seqA, seqB);
  for (const value of seqA) {
    assert.ok(value >= 0 && value < 1);
  }
  assert.notDeepEqual([createRng(1)(), createRng(2)()], [createRng(3)(), createRng(4)()]);
});

test("generateWords menghasilkan jumlah kata sesuai & tidak ada pengulangan berurutan", () => {
  const text = generateWords(40, createRng(7));
  const words = text.split(" ");
  assert.equal(words.length, 40);
  for (let i = 1; i < words.length; i++) {
    assert.notEqual(words[i], words[i - 1], `kata berurutan sama di indeks ${i}`);
  }
  for (const word of words) assert.ok(WORDS.includes(word));
});

test("generateWords deterministik dengan seed sama", () => {
  assert.equal(generateWords(20, createRng(99)), generateWords(20, createRng(99)));
  assert.notEqual(generateWords(20, createRng(99)), generateWords(20, createRng(100)));
});

test("generateWords menangani jumlah minimal", () => {
  assert.equal(generateWords(0, createRng(1)).split(" ").length, 1);
  assert.equal(generateWords(-5, createRng(1)).split(" ").length, 1);
});

test("generateCode mencapai panjang minimum dan berisi snippet yang dikenal", () => {
  const text = generateCode(500, createRng(42));
  assert.ok(text.length >= 500, `panjang ${text.length} < 500`);
  const parts = text.split(" ");
  assert.ok(parts.length > 0);
  // Setiap snippet muncul utuh di dalam teks gabungan
  const matched = CODE_SNIPPETS.some((snippet) => text.includes(snippet));
  assert.ok(matched);
});

test("generateText memilih generator sesuai mode", () => {
  const words = generateText("words", createRng(5));
  const code = generateText("code", createRng(5));
  assert.equal(words.split(" ").length, WORDS_COUNT);
  assert.ok(code.length >= CODE_MIN_CHARS);
  // mode tidak dikenal jatuh ke kata-kata
  assert.equal(generateText("lainnya", createRng(5)).split(" ").length, WORDS_COUNT);
});

test("charStateAt & buildCharStates menandai benar/salah/pending", () => {
  const target = "halo dunia";
  const typed = "halo duniz";
  assert.equal(charStateAt(target, typed, 0), "correct");
  assert.equal(charStateAt(target, typed, 3), "correct");
  assert.equal(charStateAt(target, typed, 8), "correct"); // 'i'
  assert.equal(charStateAt(target, typed, 9), "incorrect"); // 'z' vs 'a'
  assert.equal(charStateAt(target, typed, 10), "pending");
  assert.equal(charStateAt(target, typed, -1), "pending");
  assert.equal(charStateAt(target, typed, 99), "pending");

  assert.deepEqual(buildCharStates("abc", "ax"), ["correct", "incorrect", "pending"]);
  assert.deepEqual(buildCharStates("abc", ""), ["pending", "pending", "pending"]);
  assert.deepEqual(buildCharStates("", "abc"), []);
});

test("countCorrect hanya menghitung karakter yang sama persis", () => {
  assert.equal(countCorrect("halo dunia", "halo duniz"), 9);
  assert.equal(countCorrect("halo", "halo"), 4);
  assert.equal(countCorrect("halo", "ha"), 2);
  assert.equal(countCorrect("halo", "xxxx"), 0);
  assert.equal(countCorrect("halo", "halo lebih panjang"), 4);
  assert.equal(countCorrect("", "apa"), 0);
  assert.equal(countCorrect("abc", ""), 0);
});

test("calcWpm memakai standar 5 karakter per kata", () => {
  assert.equal(calcWpm(250, 60_000), 50);
  assert.equal(calcWpm(250, 30_000), 100);
  assert.equal(calcWpm(10, 30_000), 4);
  assert.equal(calcWpm(0, 30_000), 0);
  assert.equal(calcWpm(100, 0), 0);
  assert.equal(calcWpm(100, -5), 0);
  assert.equal(calcWpm(NaN, 1000), 0);
  assert.equal(calcWpm(50, 6000), 100);
});

test("calcAccuracy menghitung persentase ketikan benar", () => {
  assert.equal(calcAccuracy(0, 0), 100);
  assert.equal(calcAccuracy(100, 0), 100);
  assert.equal(calcAccuracy(100, 3), 97);
  assert.equal(calcAccuracy(10, 10), 0);
  assert.equal(calcAccuracy(3, 1), 67);
  assert.equal(calcAccuracy(10, 99), 0); // error di-clamp ke jumlah ketikan
  assert.equal(calcAccuracy(10, -4), 100);
  assert.equal(calcAccuracy(10, NaN), 100);
});

test("formatTimer menghasilkan MM:SS dengan pembulatan ke atas", () => {
  assert.equal(formatTimer(0), "00:00");
  assert.equal(formatTimer(-500), "00:00");
  assert.equal(formatTimer(1), "00:01");
  assert.equal(formatTimer(999), "00:01");
  assert.equal(formatTimer(1000), "00:01");
  assert.equal(formatTimer(1001), "00:02");
  assert.equal(formatTimer(30_000), "00:30");
  assert.equal(formatTimer(61_000), "01:01");
  assert.equal(formatTimer(3_600_000), "60:00");
  assert.equal(formatTimer(undefined), "00:00");
  assert.equal(formatTimer("abc"), "00:00");
});

test("summarizeRun menggabungkan hitungan dengan benar", () => {
  const target = "halo dunia";
  const typed = "halo duniz"; // 10 karakter diketik, 9 benar, 1 salah
  const result = summarizeRun({
    target,
    typed,
    keystrokes: 12, // 2 kesalahan lain sudah dihapus sebelumnya
    errors: 3,
    elapsedMs: 30_000,
  });

  assert.equal(result.correct, 9);
  assert.equal(result.wpm, calcWpm(9, 30_000)); // 4
  assert.equal(result.acc, 75); // (12-3)/12 = 75%
  assert.equal(result.errors, 3);
  assert.equal(result.keystrokes, 12);
});

test("summarizeRun aman untuk input kosong", () => {
  const result = summarizeRun({ target: "abc", typed: "", keystrokes: 0, errors: 0, elapsedMs: 0 });
  assert.deepEqual(result, { correct: 0, wpm: 0, acc: 100, errors: 0, keystrokes: 0 });
});

test("buildWpmSeries mengubah snapshot menjadi WPM per detik", () => {
  const snapshots = [
    { t: 0, correct: 0 },
    { t: 500, correct: 4 },
    { t: 1000, correct: 5 },
    { t: 2000, correct: 10 },
    { t: 2500, correct: 14 },
  ];

  const series = buildWpmSeries(snapshots, 30_000);
  // snapshot terakhir di 2.5s → 3 bar (detik 1..3)
  assert.equal(series.length, 3);

  // detik 1: snapshot terakhir <= 1000ms → correct 5 pada 1000ms → 60 WPM
  assert.deepEqual(series[0], { second: 1, wpm: 60 });
  // detik 2: correct 10 pada 2000ms → 60 WPM
  assert.deepEqual(series[1], { second: 2, wpm: 60 });
  // detik 3: snapshot terakhir tetap (14, 2500ms) → calcWpm(14, 3000) = 56
  assert.deepEqual(series[2], { second: 3, wpm: calcWpm(14, 3000) });
});

test("buildWpmSeries dibatasi durasi tes", () => {
  const snapshots = [{ t: 0, correct: 0 }, { t: 5000, correct: 25 }];
  assert.equal(buildWpmSeries(snapshots, 3000).length, 3);
  assert.equal(buildWpmSeries([{ t: 0, correct: 0 }], 30_000).length, 1);
  assert.deepEqual(buildWpmSeries([], 30_000), []);
  assert.deepEqual(buildWpmSeries(null, 30_000), []);

  // bar dengan nol karakter benar tetap 0 WPM
  const zero = buildWpmSeries([{ t: 0, correct: 0 }, { t: 1000, correct: 0 }], 30_000);
  assert.deepEqual(zero, [{ second: 1, wpm: 0 }]);
});

test("bestKey & getBest membaca rekor per mode dan durasi", () => {
  assert.equal(bestKey("words", 30), "words:30");
  const map = { "words:30": { wpm: 78, acc: 97, at: 1 } };
  assert.deepEqual(getBest(map, "words", 30), { wpm: 78, acc: 97, at: 1 });
  assert.equal(getBest(map, "words", 60), null);
  assert.equal(getBest(map, "code", 30), null);
  assert.equal(getBest(null, "words", 30), null);
  assert.equal(getBest({ "words:30": { wpm: "tinggi" } }, "words", 30), null);
});

test("recordBest mencatat rekor baru tanpa memutasi map lama", () => {
  const original = {};
  const first = recordBest(original, "words", 30, { wpm: 55, acc: 91, at: 1000 });

  assert.equal(first.isRecord, true);
  assert.deepEqual(original, {}, "map lama tidak boleh berubah");
  assert.deepEqual(first.best, { wpm: 55, acc: 91, at: 1000 });
  assert.deepEqual(first.map["words:30"], { wpm: 55, acc: 91, at: 1000 });

  // lebih rendah → bukan rekor, map tetap sama isinya
  const lower = recordBest(first.map, "words", 30, { wpm: 40, acc: 100, at: 2000 });
  assert.equal(lower.isRecord, false);
  assert.deepEqual(lower.map["words:30"], { wpm: 55, acc: 91, at: 1000 });
  assert.deepEqual(lower.best, { wpm: 55, acc: 91, at: 1000 });

  // seri → bukan rekor
  const tie = recordBest(first.map, "words", 30, { wpm: 55, acc: 100, at: 3000 });
  assert.equal(tie.isRecord, false);
  assert.deepEqual(tie.best, { wpm: 55, acc: 91, at: 1000 });

  // lebih tinggi → rekor baru
  const better = recordBest(first.map, "words", 30, { wpm: 80, acc: 98, at: 4000 });
  assert.equal(better.isRecord, true);
  assert.deepEqual(better.map["words:30"], { wpm: 80, acc: 98, at: 4000 });

  // mode/durasi lain punya slot terpisah
  const other = recordBest(better.map, "code", 60, { wpm: 45, acc: 88, at: 5000 });
  assert.equal(other.isRecord, true);
  assert.deepEqual(other.map["words:30"], { wpm: 80, acc: 98, at: 4000 });
  assert.deepEqual(other.map["code:60"], { wpm: 45, acc: 88, at: 5000 });
});

test("recordBest menolak hasil 0 WPM sebagai rekor & membulatkan angka", () => {
  const zero = recordBest({}, "words", 15, { wpm: 0, acc: 100, at: 10 });
  assert.equal(zero.isRecord, false);
  assert.deepEqual(zero.map, {});

  const rounded = recordBest({}, "words", 15, { wpm: 61.6, acc: 96.7, at: 10 });
  assert.equal(rounded.isRecord, true);
  assert.deepEqual(rounded.best, { wpm: 62, acc: 97, at: 10 });

  // map tidak valid tetap aman
  const safe = recordBest(null, "words", 15, { wpm: 30, acc: 90 });
  assert.equal(safe.isRecord, true);
  assert.equal(safe.best.wpm, 30);
  assert.ok(Number.isFinite(safe.best.at));
});
