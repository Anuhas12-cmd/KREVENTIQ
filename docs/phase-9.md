# Phase 9 · Working with evidence

Start [the local workspace](../frontend/README.md). In the question box, choose **Tools**. Each tool offers a starter question for the bundled library. Select a result to inspect the exact passage and open its PDF. Switch back to Chat for streaming answers or Search for ranked passages.

## Verity

Ask **Do the book and e-book borrowing limits conflict?** The example returns two scopes, five books and three e-books. A second policy with a different limit for the same audience and format triggers a possible conflict. Matching values, changes across effective dates and insufficient evidence have separate outcomes. An undated statement cannot establish when a change happened.

## Chronos

Choose **As of** and ask **How many books could I borrow?** The original PDFs are undated. The two fictional PDFs below are optional and stay outside the live index until uploaded through Documents.

| Upload | Effective date | Question date | Expected result |
| --- | --- | --- | --- |
| [Version 1](samples/moonleaf-policy-v1.pdf) | 2024-01-01 | 2024-09-01 | 4 books |
| [Version 2](samples/moonleaf-policy-v2.pdf) | 2025-01-01 | 2025-09-01 | 7 books |

Upload both to see the timeline. The highlighted revision is the one in force on the requested day. Version is an optional additional filter. For example, version 1 on 2025-09-01 yields no active revision. Remove the examples through Documents to return to the original index.

Use a header such as `Version 2. Effective: 2025-01-01. Expires: 2025-12-31.` in the first chunk of a policy PDF. Expiry dates are inclusive. A local effective date in a passage overrides the file header. The latest effective date per scope wins, with integer version breaking same-day ties when every candidate has a version. Expiry never reactivates an older policy. Unselected revisions are included for inspection. If the date came from another passage, there is a separate link to that passage.

## Neuron

Ask **How does a member get an e-book when all copies are on loan?** The graph connects membership, digital loans, unavailable copies, the waiting list and the 48-hour claim window. Click each step to see its evidence. Neuron also recognizes simple named dependencies such as `Alpha requires Beta. Beta uses Gamma.` Ask how Alpha connects to Gamma. Missing paths return insufficient evidence.

## Design and limits

The FastAPI endpoint `POST /api/analyze` takes `mode` (verity, chronos or neuron), `question`, and optionally `as_of` and `version` for Chronos. The response contains a status, summary and evidence items. The client keeps results and excerpts in local chat history. Removing a PDF does not erase saved excerpts.

The backend derives a local in-memory index from the existing chunks on startup and rebuilds it when files change. Hybrid neural retrieval ranks matching claims and prioritizes graph edges. Verity and Chronos scan all extracted claims to avoid dropping contradictory records outside the top three. Neuron uses breadth-first search. The summaries use deterministic templates and retain source references.

This is a focused English library-policy prototype. The patterns cover numeric book limits, loan durations, study room reservations and claim windows. They can miss paraphrases, complex exceptions and statements split across chunks. Keep one policy collection per library. The tools assume matching topics and audiences refer to the same institution. Unqualified books and e-books are separate categories. Verity flags differences for review and cannot establish factual truth. Neuron uses explicit rules and neural retrieval, with no trained graph neural network. A missing result only means no supported match was found.

## Evaluation

Run `.\.venv\Scripts\python.exe -m unittest discover` from the repository root. Run `npm test` in the frontend with the original sample library and the local API running. The tests check expected decisions, passage identities, version filtering, graph traversal, file updates and browser controls. These examples measure behavior on a small fixture set and do not establish accuracy on arbitrary PDFs.
