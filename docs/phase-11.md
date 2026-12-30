# Phase 11 · Source-scoped retrieval

The source picker in the workspace lets each chat choose All PDFs or a subset of indexed documents. The selection is saved with that conversation and shown on each answer. Search, Chat, Verity, Chronos and Neuron all use the same scope.

## Try it

1. Open the workspace at http://127.0.0.1:5173.
2. Open Choose sources in the top bar.
3. Select only digital_guide.pdf, apply, and ask How many e-books can I borrow? The answer cites the digital guide.
4. Choose both PDFs and ask the comparison question. Both citations are available.
5. Use Ask about this passage while the passage's PDF is selected. If the source is excluded, KREVENTIQ asks you to update the selection.

The picker supports filtering, keyboard navigation, Escape, outside click and mobile layouts. Removing a selected PDF makes the source selection invalid until it is reviewed.

## API

Chat, streaming chat, search and intelligence endpoints accept an optional sources list containing exact indexed PDF filenames. The backend validates every selected name before ranking. It builds a scoped BM25 index and a scoped intelligence index, while pgvector ranks only the selected rows. A missing source returns a conflict instead of silently widening retrieval.

Follow-up citations are checked against the selected scope. A cited PDF outside the selection returns a conflict. Conversation history stores the scope that produced each turn.

## Limits

The source list is a local UI control, not an access-control boundary. This single-user app has no authentication. Sources are filenames, not IDs, and are limited to 100 per request. Retrieval quality still depends on the existing English PDF pipeline. An empty explicit selection is rejected, while omitting sources means all current PDFs. Removing a PDF never deletes saved excerpts from browser history.

Run the backend test suite from the repository root and npm test inside frontend. The browser tests assume the bundled sample PDFs and a running local API.
