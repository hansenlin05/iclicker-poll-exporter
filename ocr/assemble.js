// iClicker poll exporter - stage 2b: merge OCR text with API metadata into
// one question bank markdown.
// Usage: node assemble.js <exportDir> [ocrTextDir]
// <exportDir> holds ClassN_questions.json files (from fetch_polls.ps1);
// <ocrTextDir> holds ClassN_Qk.txt files (from batch.js), default ocr_text
// inside the parent of the images dir used earlier.
const fs = require('fs');
const path = require('path');

const ROOT = process.argv[2];
if (!ROOT) { console.error('usage: node assemble.js <exportDir> [ocrTextDir]'); process.exit(1); }
const TXT = process.argv[3] || path.join(path.dirname(ROOT), 'ocr_text');

// Common Tesseract mojibake on slide screenshots, mapped back to real text.
const FIX = {
  '鈥檚': "'s", '鈥檛': "'t", '鈥檙': "'re", '鈥檝': "'ve", '鈥檓': "'m",
  '鈥渂ias?鈥?': '"bias^2"', '鈥?': "' ", '鈥"': '-'
};

function clean(text) {
  const lines = text.split(/\r?\n/);
  const chromeRe = /(safari|clickercloud|localhost|^\s*[&@®○●©]|^\s*0{3,}|file edit view|window help|^\s*[=|+\-–—~^*>#•·.\s]*$)/i;
  const out = [];
  for (let ln of lines) {
    if (chromeRe.test(ln)) continue;
    for (const [bad, good] of Object.entries(FIX)) ln = ln.split(bad).join(good);
    // Keep ASCII, drop stray non-English glyphs left from the browser frame.
    ln = ln.replace(/[^\x00-\x7F]/g, c => ({ '\u2014': '-', '\u2013': '-' }[c] || ' '));
    ln = ln.replace(/\s{3,}/g, '  ').trimEnd();
    if (ln.trim()) out.push(ln);
  }
  return out.join('\n');
}

function readMeta() {
  const meta = {};
  for (const f of fs.readdirSync(ROOT).filter(f => /^Class\d+_questions\.json$/.test(f))) {
    const cname = f.replace('_questions.json', '');
    const raw = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^\uFEFF/, '');
    const j = JSON.parse(raw);
    (j.questions || []).forEach((q, i) => {
      meta[`${cname}_Q${i + 1}`] = {
        date: (q.created || '').split('T')[0],
        graded: q.graded,
        correct: (q.answerOverview || []).filter(a => a.correct).map(a => a.answer).join(', '),
        dist: (q.answerOverview || []).map(a => `${a.answer}=${a.count}`).join('  ')
      };
    });
  }
  return meta;
}

const meta = readMeta();
const keys = Object.keys(meta).sort((a, b) => {
  const [ca, qa] = a.match(/\d+/g).map(Number);
  const [cb, qb] = b.match(/\d+/g).map(Number);
  return ca - cb || qa - qb;
});

let md = `# Poll question bank\n\n` +
  `${keys.length} questions, generated from exported iClicker poll history.\n\n` +
  `- Question text: local OCR of the question images (proofread the files flagged by batch.js)\n` +
  `- Correct answers and class-wide distributions: from the poll metadata (authoritative)\n` +
  `- Original images: \`images/\`\n\n`;

for (const k of keys) {
  const m = meta[k];
  const txtFile = path.join(TXT, k + '.txt');
  const body = fs.existsSync(txtFile) ? clean(fs.readFileSync(txtFile, 'utf8')) : '(no OCR text; see images/)';
  const [cname, qn] = k.split('_Q');
  const label = cname.replace(/(\d)/, ' $1');
  const note = m.graded ? '' : '  (ungraded, no published answer)';
  md += `---\n\n## ${label} Q${qn} (${m.date})${note}\n\n` +
    `**Correct answer: ${m.correct || 'not published'}**\n\n` +
    `**Distribution**: ${m.dist}\n\n` +
    '```\n' + body + '\n```\n\n';
}

const outFile = path.join(ROOT, 'poll_question_bank.md');
fs.writeFileSync(outFile, md, 'utf8');
console.log(`WRITTEN: ${outFile} (${keys.length} questions)`);
