# Phase 25 · Automatic question routing

New chats start in **Auto**. Type a question and look above the toolbar for the suggested mode and its purpose. Send to accept it, or choose **Chat**, **Search**, or a specific intelligence tool to override it. Manual selection stays active until you change it or open a new chat.

| Try this question | Route | What happens |
| --- | --- | --- |
| How many books can I borrow? | Chat | Streams an answer with supporting passages. |
| Do the book and e-book borrowing limits conflict? | Verity | Checks whether the numeric claims apply to comparable items. |
| How many books could I borrow as of 2024-05-01? | Chronos | Checks policy evidence for that day. Undated sources can leave the answer uncertain. |
| How does a member get an e-book when all copies are on loan? | Neuron | Traces the waiting list and collection steps across passages. |

## How the choice works

The browser checks English phrases in [router.ts](../frontend/src/lib/router.ts). Numbered citations keep the question in Chat. Time and version cues take priority over conflict checks, followed by relationship cues. Other questions go to Chat. Asking about a pinned passage selects Chat directly. Search stays manual.

Routing adds no model call. Only the chosen operation runs, with the same source selection. Chat alone receives follow-up context. Saved replies carry their actual mode and an Auto badge with a tooltip. Reopening a conversation restores the last selection.

Chronos checks one date per request. Auto can fill a date such as `2024-05-01` or `May 1, 2024` and an optional version such as `v2`. For a range, choose one date, then ask again with the other date to compare results. Check the fields before sending.

The rules can misread ambiguous questions. A tool selection does not guarantee evidence. The existing tools still focus on supported library policies and relationships.

With the API running, run `npm test -- routing.spec.ts` from `frontend` to check route selection and the live request flow.
