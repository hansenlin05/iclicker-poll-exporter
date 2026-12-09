// iClicker poll exporter - stage 2a: OCR every question image locally.
// Usage: node batch.js <imagesDir> [outDir]
// Writes one .txt per image, a batch_report.json, and a NEED_VISION_FIX list
// naming the files whose transcription came out with low confidence.
const { createWorker } = require('tesseract.js');
const fs = require('fs');
const path = require('path');

const IMG_DIR = process.argv[2];
if (!IMG_DIR) { console.error('usage: node batch.js <imagesDir> [outDir]'); process.exit(1); }
const OUT_DIR = process.argv[3] || path.join(path.dirname(IMG_DIR), 'ocr_text');

// Slide screenshots often include a browser frame. Tesseract turns stray UI
// glyphs into garbage outside ASCII, so counting those flags noisy files.
const NOISE_CHARS = /[^\x00-\x7F\u2018\u2019\u201C\u201D\u2013\u2014]/g;
// Word shapes that usually mean the actual question line survived.
const QUESTION_RE = /(which of the following|what (is|are|does|would)|consider the|how (do|would|does)|suppose|true\?|false\?|best (course|describes)|select (all|one)|\?$)/i;

(async () => {
  if (!fs.existsSync(IMG_DIR)) { console.error('images dir not found: ' + IMG_DIR); process.exit(1); }
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const files = fs.readdirSync(IMG_DIR).filter(f => /\.(jpe?g|png)$/i.test(f)).sort();
  if (!files.length) { console.error('no images in ' + IMG_DIR); process.exit(1); }

  const worker = await createWorker('eng');
  const report = [];

  for (const f of files) {
    const start = Date.now();
    const { data } = await worker.recognize(path.join(IMG_DIR, f));
    const secs = ((Date.now() - start) / 1000).toFixed(1);
    const text = data.text || '';
    const base = f.replace(/\.(jpe?g|png)$/i, '');
    fs.writeFileSync(path.join(OUT_DIR, base + '.txt'), text, 'utf8');

    const noise = (text.match(NOISE_CHARS) || []).length;
    const hasQuestion = QUESTION_RE.test(text);
    report.push({ file: base, conf: Math.round(data.confidence ?? 0), noise, hasQuestion, secs });
    console.log(`${base} conf=${Math.round(data.confidence ?? 0)} noise=${noise} q=${hasQuestion ? 1 : 0} ${secs}s`);
  }

  await worker.terminate();
  fs.writeFileSync(path.join(OUT_DIR, 'batch_report.json'), JSON.stringify(report, null, 2), 'utf8');

  const needFix = report.filter(r => !r.hasQuestion || r.noise > 3 || r.conf < 60).map(r => r.file);
  console.log(`\n=== NEED_VISION_FIX (${needFix.length}) ===`);
  console.log(needFix.length ? needFix.join('\n') : '(none)');
  console.log('\nProofread these against the images; the rest are fine for search and skimming.');
})();
