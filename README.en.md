<p align="center">
  <img src="assets/dy-note-logo-douyin.png" alt="DyNote logo" width="560">
</p>

<p align="center">
  <img alt="Douyin" src="https://img.shields.io/badge/Douyin-video_%2B_comments-FE2C55?style=for-the-badge">
  <img alt="Markdown" src="https://img.shields.io/badge/Markdown-learning_notes-222222?style=for-the-badge&logo=markdown">
  <img alt="License MIT" src="https://img.shields.io/badge/License-MIT-FF6699?style=for-the-badge">
</p>

<div align="center">

# DyNote

[简体中文](./README.md) · **English**

**Turn Douyin videos into Markdown study notes.** DyNote saves available subtitles, speech transcripts, comments and metadata. Reuse this archive to answer new questions without transcribing the video again.

[Quick start](#quick-start) · [Choose a workflow](#choose-a-workflow) · [Outputs](#outputs) · [Skill instructions](SKILL.md) · [Web video downloader](https://rimagination.github.io/dy-note/)

</div>

> Extract the tutorial steps with timestamps. Separate viewer suggestions from the speaker's instructions and flag anything the transcript cannot verify.

## Quick start

### 1. Install the skill

```text
Please install DyNote from https://github.com/Rimagination/dy-note
```

Local text processing requires Python 3.10+. Check [available dependencies](#environment-check) first. Online content requires network access and the necessary permissions. Confirm that the material can be shared with a web service before using Douyin AI or Doubao.

### 2. Analyze one video

Copy the full share text from Douyin and send it to your agent with this request.

```text
Use DyNote to make study notes. Start with subtitles or local transcription.
Preserve sources and evidence levels. If speech is sparse, mark the steps
that need visual confirmation.
```

Check one step in `learning_note.md` against its timestamp in `segments.json`. Verify that suggestions from comments are identified separately.

## More examples

### Analyze comments, an account or a topic

```text
Sample the first 100 top-level comments and their replies.
Summarize user needs, objections, purchase concerns and possible topics.
```

```text
Study this account's positioning, recurring series and topic selection.
```

```text
Start with a small sample of outdoor cooking videos.
Shortlist the videos worth a closer look and explain your selection.
```

### Save to a knowledge base

```text
Save the notes and source archive in D:\Knowledge\ShortVideos.
```

### Reuse existing results

```text
Inspect this output directory first. Reuse the transcript, briefs and metadata.
Do not rerun web AI, download the video or transcribe the audio again.
```

## Choose a workflow

| Goal | Evidence | Output |
| --- | --- | --- |
| Quick screening | Douyin web AI, marked as a draft | Summary and timeline |
| Study notes | Archive first, then follow `note_budget.json` | `assets/` and `learning_note.md` |
| Quotations and scripts | Subtitle track or local transcription | `transcript.cleaned.md` and `transcript.txt` |
| Shots, products and on-screen text | Transcript plus frames, OCR, visual review or Douyin AI | Scene analysis and visual evidence |
| Audience feedback | First 100 top-level comments and a reply sample, then broader review if needed | Needs and objections |
| Account or topic research | Sampling followed by detailed review | Sample table, patterns and brief |

Use subtitles or local speech recognition for factual claims. Sparse speech, silent steps, prices and on-screen text can require key frames or OCR. Douyin AI can supplement visual context but cannot provide a complete subtitle track. When its results are unavailable or weak, Doubao can generate a preliminary brief. Treat search-derived responses as hypotheses until verified.

## Outputs

Keep the underlying evidence alongside the note. Start with the manifest when you need to verify a claim, import material into a knowledge base or answer another question.

| File or directory | Purpose |
| --- | --- |
| `douyin_ai_brief.md` / `douyin_ai_brief.json` | Preliminary chapter outline, timestamps, visual context and evidence levels |
| `doubao_brief.md` / `doubao_brief.json` | Fallback draft or hypotheses |
| `transcript.cleaned.md` | Readable transcript |
| `transcript.txt` | Plain text for search and writing |
| `segments.json` | Time-aligned segments |
| `assets/transcripts/` | Original subtitles, transcripts and timing |
| `assets/comments/` | Comment samples or full visible comments in JSON, CSV, JSONL and Markdown |
| `assets/asset_manifest.json` | Starting point for archive reuse |
| `metadata.json` | Source, author, duration and output inventory |
| `note_budget.json` | Suggested length, detail and need for visual review |
| `learning_note.md` | Study note |
| `note_score.json` | Length and signal quality checks |

## Sign-in and privacy

Use a Chrome session already signed in to the corresponding service for either Douyin AI or Doubao. The browser loads the page. DyNote does not export or store cookies, local storage, tokens or request signatures. Temporary signed links are kept out of the final note.

## Environment check

Run this check from the skill directory on first use, after switching computers, when the browser route fails or before transcribing audio.

```powershell
python scripts/check_environment.py
```

| Capability | Requirements |
| --- | --- |
| Existing text and output review | Installed skill and Python 3.10+ |
| Douyin AI or Doubao | Chrome with `web-access` and a signed-in session for the selected service |
| Chinese or unspecified speech | FFmpeg and the shared Qwen3-ASR environment |
| Other languages | FFmpeg and Whisper or faster-whisper |
| Comments and research | Network access and an available retrieval method. Check reported coverage |

## Reusable assets

Inspect `assets/asset_manifest.json` before collecting more data. In `assets/comments/`, the `comments.sample.json` and `comments.sample.csv` files hold the default sample. A requested full review produces `comments.full.json` and `comments.full.csv` for visible comments. Use `comments.rows.jsonl` for clustering and `comments.text.md` for reading.

DyNote and [Bili Note](https://github.com/Rimagination/bili-note) share the model cache and Qwen3-ASR virtual environment, respectively.

```text
%USERPROFILE%\.cache\rimagination-notes
%USERPROFILE%\.cache\rimagination-notes\qwen3-asr-venv
```

## Writing and verification

- Write from the archived evidence. Use `note_budget.json` to adjust detail for transcript length, information density and discussion quality.
- Mark samples as partial. Expand comment collection for a specific dispute, comprehensive review or explicit request. Keep useful feedback, objections, cases and competing interpretations distinct.
- Check claims against transcripts, frames, comments or external sources before public use. Short or sparse recordings should remain concise.

## When to rerun

Reuse existing outputs unless the source or goal changed, a file is missing or outdated, stronger evidence is required, or the user requested a fresh run. Add `--force` to the script command when a deliberate rerun is needed.

## Scripts and reference

The following scripts live under `scripts/`.

- `check_environment.py` checks browser, media and model support.
- `archive_dy_note_assets.py` builds the source archive.
- `douyin_web_ai_brief.py` and `doubao_video_brief.py` produce preliminary briefs.
- `extract_douyin_text.py` accepts Douyin links, local audio or transcripts.
- `fetch_douyin_comments.py` collects comments in stages with checkpoints, resumable replies and coverage reports.
- `compute_note_budget.py` sets writing targets. `score_dy_note.py` checks the final Markdown.
- `inspect_workflow_state.py` inspects existing work and recommends the next step.
- `setup_qwen_asr_env.py` prepares a shared environment. `run_qwen_asr.py` runs Qwen3-ASR-0.6B in chunks to manage GPU memory.

See `references/douyin-video-text-notes.md` for implementation details, evidence levels and known limits.

## Credits and license

[Bili Note](https://github.com/Rimagination/bili-note) inspired the archive and writing budget. Thanks to [LINUX DO](https://linux.do/) for feedback. [Douyin](https://www.douyin.com/) provides the source content and [Doubao](https://www.doubao.com/) can supply a fallback brief. Optional tools include [Qwen3-ASR](https://huggingface.co/Qwen/Qwen3-ASR-0.6B), [FFmpeg](https://ffmpeg.org/), [OpenAI Whisper](https://github.com/openai/whisper) and [faster-whisper](https://github.com/SYSTRAN/faster-whisper).

MIT License. See `LICENSE`.

## About the author

<p align="center">
  <a href="https://raw.githubusercontent.com/Rimagination/easygee/main/assets/readme/author-card.webp"><img src="https://raw.githubusercontent.com/Rimagination/easygee/main/assets/readme/author-card.webp" width="800" alt="Contact card for 川柏同学 with GitHub handle Rimagination and a WeChat QR code. Open the full-size image."></a>
</p>

## Star History

<p align="center">
  <a href="https://www.star-history.com/?repos=Rimagination%2Fdy-note&amp;type=date&amp;legend=top-left">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Rimagination%2Fdy-note&amp;type=date&amp;legend=top-left&amp;theme=dark">
      <img src="https://api.star-history.com/svg?repos=Rimagination%2Fdy-note&amp;type=date&amp;legend=top-left&amp;theme=light" width="720" alt="GitHub star history for Rimagination/dy-note">
    </picture>
  </a>
</p>

[Open the interactive Star History chart](https://www.star-history.com/?repos=Rimagination%2Fdy-note&type=date&legend=top-left)
