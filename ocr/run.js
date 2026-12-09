// OCR a single image and print the text. Handy for proofreading one file.
// Usage: node run.js <imagePath>
const { createWorker } = require('tesseract.js');

(async () => {
  const file = process.argv[2];
  if (!file) { console.error('usage: node run.js <imagePath>'); process.exit(1); }
  const worker = await createWorker('eng');
  const start = Date.now();
  const { data } = await worker.recognize(file);
  console.log(data.text);
  console.log(`--- time ${((Date.now() - start) / 1000).toFixed(1)}s, confidence ${Math.round(data.confidence ?? 0)} ---`);
  await worker.terminate();
})();
