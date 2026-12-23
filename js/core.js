// Logika murni TypeRush: generator teks, hitungan WPM/akurasi, grafik per detik, dan rekor.
// Tidak menyentuh DOM/localStorage supaya bisa diuji dengan `node --test`.

export const MODES = ["words", "code"];
export const DURATIONS = [15, 30, 60];

export const WORDS = [
  "yang", "dan", "di", "ke", "dari", "untuk", "dengan", "pada", "adalah", "dalam",
  "tidak", "akan", "bisa", "lebih", "sudah", "harus", "banyak", "sedikit", "cepat", "lambat",
  "aplikasi", "website", "komputer", "kode", "data", "belajar", "membuat", "menulis", "membaca", "desain",
  "tampilan", "pengguna", "fitur", "project", "waktu", "hari", "malam", "pagi", "siang", "sekarang",
  "nanti", "besok", "kemarin", "rumah", "kampus", "kantor", "jalan", "kota", "desa", "air",
  "api", "tanah", "udara", "langit", "bintang", "bulan", "matahari", "hujan", "angin", "awan",
  "laut", "gunung", "sungai", "hutan", "pohon", "bunga", "buah", "makanan", "minuman", "kopi",
  "teh", "nasi", "roti", "gula", "garam", "manis", "asin", "pedas", "segar", "indah",
  "besar", "kecil", "tinggi", "rendah", "panjang", "pendek", "baru", "lama", "mudah", "sulit",
  "benar", "salah", "kuat", "lemah", "terang", "gelap", "bersih", "rapi", "indonesia", "jakarta",
  "bandung", "surabaya", "malang", "jogja", "bali", "sumatra", "kalimantan", "sulawesi", "papua", "senang",
  "sedih", "semangat", "istirahat", "tidur", "bangun", "berlari", "berjalan", "duduk", "berdiri", "tersenyum",
  "tertawa", "berpikir", "berkarya", "mencoba", "berhasil", "gagal", "ulangi", "lanjut", "mulai", "selesai",
  "fokus", "tenang", "sabar", "jujur", "ramah", "cerdas", "kreatif", "unik", "menarik", "seru",
  "asik", "keren", "hebat", "mantap",
];

export const CODE_SNIPPETS = [
  "const total = items.reduce((sum, item) => sum + item.price, 0);",
  "function greet(name) { return `Halo, ${name}!`; }",
  'if (!user) return res.status(401).json({ error: "Unauthorized" });',
  'document.querySelectorAll(".card").forEach((el) => el.classList.add("ready"));',
  "const [first, ...rest] = await Promise.all(tasks.map((task) => run(task)));",
  'export function slugify(text) { return text.toLowerCase().trim().replace(/\\s+/g, "-"); }',
  'localStorage.setItem("typerush:best", JSON.stringify({ wpm: 78, acc: 97 }));',
  "const sorted = [...scores].sort((a, b) => b.wpm - a.wpm).slice(0, 10);",
  '<button class="px-4 py-2 rounded-lg" onClick={() => setCount(count + 1)}>Tambah</button>',
  "fetch(url).then((res) => res.json()).catch((err) => console.error(err));",
];

export const WORDS_COUNT = 130;
export const CODE_MIN_CHARS = 640;

/* ------------------------------------------------------------------ */
/* Generator teks                                                      */
/* ------------------------------------------------------------------ */

// PRNG mulberry32 — deterministik untuk seed yang sama (berguna untuk test).
export function createRng(seed) {
  let a = (Number(seed) >>> 0) || 0x9e3779b9;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, max) {
  return Math.floor(rng() * max);
}

export function generateWords(count = WORDS_COUNT, rng = Math.random) {
  const total = Math.max(1, Math.floor(Number(count) || 1));
  const out = [];
  let prev = -1;

  for (let i = 0; i < total; i++) {
    let idx = randInt(rng, WORDS.length);
    if (idx === prev) idx = (idx + 1 + randInt(rng, WORDS.length - 1)) % WORDS.length;
    out.push(WORDS[idx]);
    prev = idx;
  }

  return out.join(" ");
}

export function generateCode(minChars = CODE_MIN_CHARS, rng = Math.random) {
  const target = Math.max(1, Math.floor(Number(minChars) || 1));
  const parts = [];
  let length = 0;
  let prev = -1;

  // akumulasi menghitung +1 untuk spasi pemisah; panjang join = akumulasi - 1
  while (length < target + 1) {
    let idx = randInt(rng, CODE_SNIPPETS.length);
    if (idx === prev) idx = (idx + 1) % CODE_SNIPPETS.length;
    parts.push(CODE_SNIPPETS[idx]);
    length += CODE_SNIPPETS[idx].length + 1;
    prev = idx;
  }

  return parts.join(" ");
}

export function generateText(mode = "words", rng = Math.random) {
  return mode === "code" ? generateCode(CODE_MIN_CHARS, rng) : generateWords(WORDS_COUNT, rng);
}

/* ------------------------------------------------------------------ */
/* Perbandingan teks                                                   */
/* ------------------------------------------------------------------ */

export function charStateAt(target, typed, index) {
  if (index < 0 || index >= target.length) return "pending";
  if (index >= typed.length) return "pending";
  return typed[index] === target[index] ? "correct" : "incorrect";
}

export function buildCharStates(target, typed) {
  const states = new Array(target.length);
  for (let i = 0; i < target.length; i++) states[i] = charStateAt(target, typed, i);
  return states;
}

export function countCorrect(target, typed) {
  const len = Math.min(target.length, typed.length);
  let correct = 0;
  for (let i = 0; i < len; i++) {
    if (typed[i] === target[i]) correct++;
  }
  return correct;
}

/* ------------------------------------------------------------------ */
/* Metrik                                                              */
/* ------------------------------------------------------------------ */

// WPM standar: 1 kata = 5 karakter benar, dihitung terhadap waktu berjalan (menit).
export function calcWpm(correctChars, elapsedMs) {
  if (!Number.isFinite(correctChars) || correctChars <= 0) return 0;
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  return Math.round(correctChars / 5 / (elapsedMs / 60_000));
}

// Akurasi = persentase ketikan yang benar dari seluruh percobaan ketik (termasuk yang dihapus).
export function calcAccuracy(keystrokes, errorKeystrokes) {
  if (!Number.isFinite(keystrokes) || keystrokes <= 0) return 100;
  const bad = Math.min(Math.max(0, Number(errorKeystrokes) || 0), keystrokes);
  return Math.max(0, Math.round(((keystrokes - bad) / keystrokes) * 100));
}

export function formatTimer(ms) {
  const totalSeconds = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function summarizeRun({ target, typed, keystrokes = 0, errors = 0, elapsedMs = 0 }) {
  const keys = Math.max(0, Number(keystrokes) || 0);
  const bad = Math.min(Math.max(0, Number(errors) || 0), keys);
  const correct = countCorrect(target ?? "", typed ?? "");
  return {
    correct,
    wpm: calcWpm(correct, elapsedMs),
    acc: calcAccuracy(keys, bad),
    errors: bad,
    keystrokes: keys,
  };
}

// Ubah snapshot {t (ms), correct} menjadi WPM per detik untuk grafik.
// Snapshot terakhir menentukan berapa detik yang sudah tercatat (dibatasi durasi tes).
export function buildWpmSeries(snapshots, durationMs) {
  if (!Array.isArray(snapshots) || snapshots.length === 0) return [];

  const totalSeconds = Math.max(1, Math.ceil(Math.max(0, Number(durationMs) || 0) / 1000));
  const lastT = Number(snapshots[snapshots.length - 1]?.t) || 0;
  const seconds = Math.min(totalSeconds, Math.max(1, Math.ceil(lastT / 1000)));

  const series = [];
  let idx = 0;
  let latest = snapshots[0];

  for (let sec = 1; sec <= seconds; sec++) {
    const cutoff = sec * 1000;
    while (idx < snapshots.length && Number(snapshots[idx].t) <= cutoff) {
      latest = snapshots[idx];
      idx++;
    }
    series.push({ second: sec, wpm: calcWpm(Number(latest.correct) || 0, cutoff) });
  }

  return series;
}

/* ------------------------------------------------------------------ */
/* Rekor lokal (disimpan sebagai map biasa, dipersist oleh main.js)    */
/* ------------------------------------------------------------------ */

export function bestKey(mode, durationSec) {
  return `${mode}:${durationSec}`;
}

export function getBest(bestMap, mode, durationSec) {
  if (!bestMap || typeof bestMap !== "object") return null;
  const entry = bestMap[bestKey(mode, durationSec)];
  if (!entry || !Number.isFinite(entry.wpm)) return null;
  return entry;
}

// Kembalikan map baru (tidak memutasi map lama) + status apakah rekor pecah.
export function recordBest(bestMap, mode, durationSec, result) {
  const map = bestMap && typeof bestMap === "object" ? { ...bestMap } : {};
  const prev = getBest(map, mode, durationSec);
  const wpm = Math.max(0, Math.round(Number(result?.wpm) || 0));
  const acc = Math.max(0, Math.min(100, Math.round(Number(result?.acc) || 0)));
  const at = Number(result?.at) || Date.now();

  const isRecord = wpm > 0 && (!prev || wpm > prev.wpm);
  if (isRecord) {
    map[bestKey(mode, durationSec)] = { wpm, acc, at };
  }

  return { isRecord, map, best: isRecord ? map[bestKey(mode, durationSec)] : prev };
}
