# Phase 20 · Retrieval baselines

Go to **Insights → Custom retrieval tests**. Run all your tests and choose **Save baseline**. After changing the library or retrieval settings, run the same tests again. The baseline stays fixed until you explicitly replace or clear it.

The comparison lists improvements and regressions by question, expected PDF and optional page. Moving from rank 1 to rank 2 counts as a regression even though both are hits. Finding a previously missed passage counts as an improvement. For questions expecting no results, returning a passage after previously returning none counts as a regression.

The three [retrieval metrics](phase-19.md) show the baseline and current values. They measure search performance. They cannot tell you why a rank changed or whether a generated answer is true. Keep the document collection fixed if you want to isolate a retrieval algorithm change.

## Comparison rules

- The questions and expectations must match exactly. Order can change.
- Every case must come from one complete run without search errors. Misses are valid results. Rerun tests saved before Phase 20 to record a run ID.
- Stopping a batch keeps completed case scores. Mixed runs cannot be saved as a baseline.
- The browser stores one baseline locally, including questions, expectations and scores. It survives removal of individual tests. Use **Clear baseline** to delete it. No PDF text is copied.

## Command line

Start the local API, then run these commands from the project root using Node.js with native TypeScript support. The two runs use the same suite. Make your retrieval change between runs.

```powershell
node frontend/scripts/retrieval.mjs docs/samples/retrieval-tests.json --report before.json
node frontend/scripts/retrieval.mjs docs/samples/retrieval-tests.json --baseline before.json --report after.json
```

Reports include test questions and source names. Keep private reports outside version control. Choose a fresh output filename each time. The runner refuses to overwrite an existing file.

Exit code 0 means all tests passed without regressions. Code 1 means a miss or a regression, including a rank drop. Code 2 indicates a file, suite compatibility or search error. Search errors suppress comparison. CLI reports and browser baselines are stored separately.
