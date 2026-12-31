# Phase 18 · Custom retrieval tests

Open **Insights → Custom retrieval tests → Add test**. Enter a standalone question and choose the PDF you expect the search to find. Optionally specify a one-based page number. For example, try “What are the library hours?” with `moonleaf.pdf`, page 1. Choose **No passages** for a question that should return nothing.

You can also select **Create test** on a flagged answer in the review queue. KREVENTIQ fills in the standalone version of the question when available. Check the wording and choose the expected result yourself.

**Run tests** searches every indexed PDF for each question. The expected PDF and page are used only for grading. Each search counts as a request in local telemetry. No answer is generated.

| Result | Meaning |
| --- | --- |
| Pass | The expected PDF and optional page appear in the top three passages, or a no-passages test returns an empty list. |
| Miss | Search completed but the expectation was unmet. |
| Error | Search failed. Check the error before rerunning. |

Rank 1 means the first passage matched. Open a ranked passage to inspect its text. A passing test cannot establish whether the text supports a claim or whether a generated answer would be correct.

The browser stores the questions, expectations and last two outcomes separately from chat history. Passage previews last until you leave Insights. Stopping a run keeps completed results and leaves other scores untouched. Check timestamps to see when each test last ran. Editing the question or expectation resets its scores. Removing a test leaves the original chat and local request logs intact.
