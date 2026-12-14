# CELTA Lesson Designer – Teacher Lesson Studio

A free, offline Windows app that helps English teachers build CELTA-style lessons for the smart board: from a staged 45-minute lesson plan to word-timed listening, colour-coded reading and IELTS writing feedback.

Everything runs on the teacher's own computer. No audio or student work is uploaded. Every lesson is saved as **one HTML file** that opens offline in Chrome on a smart board, laptop or phone, so teachers can share it on Telegram.

## The four tools

| Tool | What the teacher does | What the class gets |
|---|---|---|
| **Lesson Builder** | Picks a lesson type (Listening, Reading, Grammar, Vocabulary, IELTS Writing…) with ready CELTA stages and timings, then fills in activities | A full 45-minute lesson: stages, Uzbek/English instructions, timer, teacher notes (aims, ICQs, CCQs) and an Answers button |
| **Listening** | Drops in an mp3 | Karaoke text in which every word lights up as it is spoken, with tasks for three levels (Support, Core, Stretch) |
| **Reading** | Pastes a text | Sentences, reading chunks, phrases, word types and clauses in colour, with Focus and Quiz modes and Uzbek for every chunk |
| **IELTS Writing** | Pastes a student's essay and the task | PEEL structure, linking words, mistakes, sentence types, vocabulary and the four IELTS criteria with bands |

### IELTS Writing in more detail

- **Automatic analysis:** suggests the PEEL part of every sentence (Thesis, Point, Explain, Example, Link), finds the linking words by function, flags sentences that may be off-topic, and works out the question type.
- **Suggested mistakes** that the teacher accepts or dismisses: subject–verb agreement, this/these, a/an, there/their, uncountable nouns, contractions and informal words, missing commas, comma splices, sentence fragments and common learner phrases ("despite of", "discuss about").
- **Feedback:** Task Response, Coherence and Cohesion, Lexical Resource, and Grammatical Range and Accuracy. Each criterion shows automatic evidence, and the teacher adds a band and a comment. The overall band follows the IELTS rounding rule.
- **One lesson file with four parts:**
  - **Class:** walk through the essay with questions.
  - **Practice:** students label the essay, check their labels against the teacher's and improve it.
  - **Check my essay:** students get automatic feedback on their own essay.
  - **Report:** the criteria, bands and corrections.
- Students send their work back to the teacher as a short code.

## Getting started (Windows 10/11, 64-bit)

1. Download or clone this repository and unzip it somewhere simple, such as `Documents`.
2. Double-click **`Start.bat`**. The first run installs everything into a local `runtime` folder: Python 3.11, faster-whisper and spaCy, about 3 GB in total. It needs internet only this once.
3. The studio opens in your browser. Keep the black window open while you work.

Full teacher instructions are in [`README.txt`](README.txt).

## How it is built

- **`app.py`:** a small local web server (Python standard library only) that serves the tools and saves lessons to `output/`.
- **`engine_worker.py`:** runs speech timing with [faster-whisper](https://github.com/SYSTRAN/faster-whisper) in a separate process, so a crash never takes the app down.
- **`reading_nlp.py`:** text analysis with [spaCy](https://spacy.io) (`en_core_web_sm`) that finds sentences, chunks, phrases, word types, clauses and linking words.
- **`writing_nlp.py`:** builds on `reading_nlp` and adds lemmas and rule-based, teacher-explainable mistake suggestions for writing.
- **`web/textkit.js`:** the shared text library. It contains the reading renderer and the writing engine, which handles PEEL suggestions, linking words, the IELTS checks and a quick offline analyser for students. The Writing tool, its lesson files and the Lesson Builder all use it.
- **`web/`:** the tools' pages (`lesson.html`, `builder.html`, `reading.html`, `writing.html`) and the writing lesson template.
- Icons come from [Lucide](https://lucide.dev) (ISC licence) and are bundled for offline use.

To test without the speech model, run `python app.py --mock`. It returns the sample analyses in `samples/`.

## Privacy

All processing happens on the teacher's computer. Audio, texts and student essays are never sent anywhere.
