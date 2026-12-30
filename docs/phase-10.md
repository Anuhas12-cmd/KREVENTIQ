# Phase 10 · Cited follow-up questions

Open [the workspace](http://127.0.0.1:5173) after starting the API and frontend. Select **Chat**.

1. Ask **How many books can I borrow?** The sample handbook gives five.
2. Ask **How long can I keep them?** The source for the first answer gives 14 days.
3. Ask **What about e-books?** KREVENTIQ carries over the loan-period question and searches the library for e-books. The digital guide gives 21 days.
4. Expand **Used context** to inspect the question used for retrieval.

## Controls

- **Follow-ups on** uses the most recent cited answer in the current sequence of Chat turns. Turn it off for independent questions. The setting is saved with that conversation. New chats start without references. Search and intelligence tool results end automatic carryover.
- If the previous answer cites several passages, include one number, for example **When are they due? [2]**. A clarification request preserves the last cited answer.
- Open a passage from Documents, Search, Chat or a tool and choose **Ask about this passage**. The pin restricts one question to that exact chunk. Remove the pin to return to the chat setting. Opening a passage from Documents starts a new chat.
- Source excerpts remain in browser history after file removal. Referencing changed or removed text triggers an error and restores the draft. Choose a current source or disable follow-ups.

## How it works

Both chat endpoints accept an optional context with a kind of `follow_up` or `passage`. The client sends at most three source names, pages, chunk numbers and SHA-256 text digests. It can also send the last resolved question to recognize a format change. There is no server conversation store. The backend looks up matching text in the live index. It never accepts prior assistant replies as evidence.

The resolver uses English patterns for short references and book-format changes. It scores a selected chunk with local embeddings and applies existing evidence checks. For specific loan durations and early returns it can quote an exact matching sentence immediately. Generated answers still stream. Standalone questions continue to use hybrid search. Search and the three intelligence tools remain independent.

This is bounded context. It can miss unusual phrasing, and a question about a different part of a PDF may require a new search. Check the citation and resolved question if a reference is unclear.

Run `.\.venv\Scripts\python.exe -m unittest discover` in the repository and `npm test` in the frontend. The live browser tests assume the two original sample PDFs and a running API.
