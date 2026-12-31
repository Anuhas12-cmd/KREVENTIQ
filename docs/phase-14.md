# Phase 14 · Answer feedback

Use the thumbs below a completed Chat answer to mark it **Useful** or **Needs review**. Choose the other thumb to change your rating. A failed save leaves the previous rating in place so you can retry.

Open **Insights** to see the totals. Each answer contributes one rating, even if you change your mind. Asking the same question twice produces two separate answers that you can rate independently. Feedback does not affect the request count, evidence rate, timing or benchmark.

The browser identifies each answer by conversation ID and turn number. Calling `POST /api/feedback` appends the ID, rating and timestamp to the local telemetry file. Calling `GET /api/feedback` restores the latest ratings when the app loads. Feedback adds no copy of the question or answer. The separate [request log](phase-12.md) includes questions.

Deleting browser chat history leaves ratings in the local totals. Anyone using the same backend sees those totals. Marking an answer for review records your assessment locally. It does not contact a reviewer or train the model.
