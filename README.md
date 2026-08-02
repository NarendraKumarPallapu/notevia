# Notevia

Notevia is a local-first, voice-led learning companion. Add websites, files, or notes; explain a topic aloud; and turn the explanation into clear notes, learning gaps, and recall questions.

## Run locally

1. Install Node.js 22 or newer.
2. In this folder, run `pnpm install`.
3. Run `pnpm dev`.
4. Open `http://localhost:3000`.

The app works immediately with local preview feedback. For source-grounded AI feedback at no API cost, install Ollama, download any chat model, and keep Ollama running. Notevia discovers the first installed model automatically.

## Current capabilities

- Mobile-first animated interface
- Browser speech recognition with editable transcript fallback
- Public website extraction
- TXT and Markdown content reading
- PDF and Word source registration
- Optional local Ollama analysis
- Cleaned notes, strengths, gaps, and recall questions
- Device-local source, note, and progress history

Everything is stored in the current browser. No account or paid service is required for this local prototype.
