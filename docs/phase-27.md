# Phase 27 · Evidence support

Ask “How many books can I borrow?” and open the source below the answer. The label describes how directly the answer matches that passage.

| API field `support` | Meaning |
| --- | --- |
| `quoted` | Every answer line matches text in its own citation after whitespace and case normalization. |
| `partial` | A generated paraphrase shares a content term with the source. Numbers and recognized units also pass basic checks. |
| `insufficient` | Retrieval or validation could not establish support. The final answer has no citations. |

[Validation](../backend/grounding.py) checks the citation count and order. For example, “5 books for 14 days” cannot justify “14 books” just because both numbers appear. The same check runs after normal and streamed generation. Streaming previews are provisional until the final event.

These are qualitative signals. A shared word can mask a wrong subject or a reversed meaning. Even an exact excerpt can answer the wrong question. Check the evidence before relying on it.
