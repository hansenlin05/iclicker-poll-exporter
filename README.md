# iClicker Poll Exporter

Export the full poll history of a course you are enrolled in from iClicker Cloud:
question images, correct answers, class-wide answer distributions, and your own
responses. Optional local OCR turns the images into a searchable question bank.

No paid API, no OCR credits, no cloud service. Everything runs on your machine
with your own logged-in session.

## What you get

Running the two stages on one course produces:

| File | Content |
|---|---|
| `class_sections_raw.json` | every class meeting and activity of the course |
| `ClassN_questions.json` | one file per poll: question type, correct answer(s), per-option counts, your result |
| `images/ClassN_Qk.jpg` | the question image exactly as shown in class |
| `ocr_text/ClassN_Qk.txt` | plain-text transcription of each image (stage 2) |
| `poll_question_bank.md` | one readable question bank: text + correct answer + distribution |

Each entry in the question bank looks like this (illustrative content):

```markdown
---

## Class 5 Q2 (2026-02-11)

**Correct answer: B**

**Distribution**: A=12  B=41  C=9  D=3

```
Question: a regression model has R^2 = 0.12 on the training set
Which statement best describes the model?
a. it underfits
b. it overfits
...
```
```

## How it works

The iClicker student web app already renders your class history, so the data
must be reachable with your login. It is fetched from two endpoints of the
same API the web app uses, with the OAuth token your browser holds after you
log in:

1. `GET /v2/courses/{courseId}/class-sections?...expandChild=activities`
   lists every class meeting and its activities.
2. `GET /v2/reporting/courses/{courseId}/activities/{activityId}/questions/view`
   returns the questions of one poll: type, correct answer(s), per-option
   counts, and your own result.

Each question carries an `imageUrl` pointing at an S3 pre-signed URL. The
signature is valid for roughly one hour, so images should be downloaded right
after the JSON is fetched.

Whether question images exist at all is a teacher setting
(`shareQuestionImages`). When a teacher turned it off, the field is empty and
there is nothing to download. Two poll questions per activity may also be
ungraded with no published answer; the JSON marks those with `graded=false`.

The endpoint layout was first documented by the
[clicker_autoanswer](https://github.com/tonychen-2006/clicker_autoanswer)
project; this repository is an independent, field-tested implementation of the
export side with no dependency on that code.

## Requirements

- Windows PowerShell 5.1 or later (built into Windows) for stage 1
- Node.js 18+ only if you want the OCR stage

## Stage 1 - fetch the polls

Get your access token (valid for about 24 hours):

1. Log in at `student.iclicker.com` and open any course.
2. Press F12, switch to the Console tab.
3. Type `sessionStorage.access_token`, press Enter, copy the long string.

Get your course id: it is the middle part of the page address, the segment
after `#/course/`.

Then run:

```powershell
./fetch_polls.ps1 -CourseId "paste-your-course-id" -OutDir ./iclicker_export
```

Paste the token when the script asks for it, or set it beforehand:

```powershell
$env:ICLICKER_TOKEN = "paste-your-token"
./fetch_polls.ps1 -CourseId "paste-your-course-id"
```

The script fetches every poll activity, saves one JSON file per class, then
downloads all question images and checks that each file is a real JPEG/PNG.
Between requests it pauses a few hundred milliseconds.

## Stage 2 (optional) - OCR the images

```powershell
cd ocr
npm install
node batch.js ../iclicker_export/images
node assemble.js ../iclicker_export
```

`batch.js` transcribes every image with Tesseract (WASM build, runs locally,
first run downloads a ~15 MB language model). It writes one `.txt` per image
plus a report listing which files came out with low confidence so you can
proofread those against the images.

`assemble.js` merges the transcriptions with the answers and distributions
from stage 1 into a single `poll_question_bank.md`.

To check one image on its own, `node run.js ../iclicker_export/images/Class3_Q1.jpg`
prints its text with confidence and timing.

## Cost notes

- Stage 1: plain HTTPS calls, zero cost.
- Stage 2: local OCR, zero cost.
- The only costly alternative is transcribing images with a vision model:
  roughly 1,500-2,000 tokens per screenshot. On a term with 40+ questions that
  is 60,000-90,000 tokens versus zero here. A practical hybrid is to OCR
  everything first and proofread only the low-confidence files.

## Limits and troubleshooting

| Symptom | Cause and fix |
|---|---|
| HTTP 401 | token expired; grab a fresh one (about 24 h lifetime) |
| HTTP 403 on `questions/view` | the session is not allowed to read reporting for this course; nothing to do |
| `no image` in the log | teacher disabled question-image sharing, or the question had no image |
| broken image file | the S3 pre-signed URL expired; re-run stage 1 to get fresh URLs |
| OCR mangles subscripts, Greek letters, small text | expected; proofread flagged files against `images/` |
| some questions show no answer options in the text | the option letters live only in the answering interface, not on the projected slide; the image keeps what was shown in class |

## Fair use

This tool reads data your own account can already see in the browser, at a
human-ish pace, for personal study. It does not bypass any permission: what is
exported is exactly what the teacher chose to share with the class. Do not
redistribute course materials you export; respect your instructor and the
iClicker terms of service.

## License

MIT
