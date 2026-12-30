# KREVENTIQ workspace · Phase 8

Start with the [local API prerequisites](../README.md#local-api). From the repository root, run the backend in one PowerShell terminal.

```powershell
.\.venv\Scripts\python.exe api.py
```

In a second terminal, use Node.js with npm (tested with Node 26).

```powershell
cd frontend
npm ci
npm run dev
```

Open [the workspace](http://127.0.0.1:5173). The client connects directly to the local API on port 8000. Keep both servers on loopback. For this local learning app there is no user authentication.

## Try the workflow

1. Choose **Library hours** and press Enter. Select the numbered citation to inspect the passage and open the PDF page. Browser PDF support varies.
2. Switch to **Search** for ranked passages. Chat sends only the current question to the model. Each mode uses the shared local index.
3. Use **Documents** to inspect chunks or upload a text PDF up to 10 MiB. Removing an upload deletes its file and index entries. The sample files are protected.
4. Up to 30 conversations, including retrieved text, persist in this browser’s local storage. Delete conversations separately to clear their excerpts after removing a PDF. The evidence panel checks the saved excerpt against the current index before offering PDF links.

## Streaming chat

The chat submits a question to `POST /api/chat/stream`. Each newline-delimited JSON record contains a provisional `word` with text, a `final` with the complete answer and citations, or an `error` with a message. The original `POST /api/chat` remains available for clients that want a single response.

Qwen produces tokens locally. FastAPI joins fragments into words. Comparisons can arrive in larger excerpts because the backend matches generated phrases against the PDFs. The browser batches updates per display frame. Only the final record goes into history. Stop generation to discard the draft and restore the question. If an older server is still running, restart it with the updated `api.py`.

## Frontend structure

React, TypeScript, Vite and Tailwind v4 are already configured. The shadcn CLI reads `components.json`. The alias `@/components/ui` maps to `src/components/ui` inside the frontend so future CLI additions and local imports resolve to the same directory. Run `npx shadcn@latest add button` here to add a new primitive. Global styles and theme variables live in `src/index.css`. The class helper is in `src/lib/utils.ts`.

The [Aurora Silk reference](https://21st.dev/@21st/components/aurora-silk) supplied the metadata and composition demo. The Canvas2D renderer, typed metadata helper and Zod schema are local implementations. The dark welcome screen plays a silent eight-second local MP4. Playback stops when the tab is hidden or a request starts. Reduced motion uses a static WebP. To regenerate both assets after editing the source, run `node scripts/render-aurora.mjs` with the dev server running, Chrome installed and FFmpeg on PATH. The animation needs no stock photos, network assets or API keys. See [Remotion licensing](https://remotion.pro/license).

## Checks

Run `npm run build` to type-check and create the production bundle. Run `npm test` with the sample library, API and Chrome available. The Playwright suite uses a fresh browser context, reads the live library and simulates upload and removal. Run `.\.venv\Scripts\python.exe -m unittest test_api` from the repository root to exercise real file changes in a temporary library.

