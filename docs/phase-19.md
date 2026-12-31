# Phase 19 · Portable retrieval tests

Open **Insights → Custom retrieval tests**. Choose **Export tests** to download a JSON file containing your questions, expected PDF names and optional page numbers. Review the questions and filenames before sharing. Scores, document text and chat history stay out of the file.

Choose **Import tests** to preview a file. **Add to suite** merges unique tests and preserves existing scores. The same question with a different expectation is a separate test. Invalid entries reject the whole import. Importing never starts a search. To try it, use the [sample suite](samples/retrieval-tests.json).

## Running without the browser

With the local API running on port 8000, use a recent Node.js version with native TypeScript support (tested with Node 26). Run from the repository root.

```powershell
node frontend/scripts/retrieval.mjs docs/samples/retrieval-tests.json
```

Replace the sample path with your exported file. The runner prints JSON with per-question results and a summary. Exit code 0 means all passed, 1 means at least one miss, and 2 indicates a file or search error. The runner uses the current library and records searches in local telemetry. It does not change browser scores. Use the same indexed documents when comparing runs.

## Reading the scores

- **Hit rate @3** measures how often the expected PDF and optional page appeared in the first three passages.
- **MRR @3** averages reciprocal ranks. First place earns 1, second earns 0.5, third earns 0.333 and a miss earns 0.
- **No-result accuracy** scores only tests with `"source": null`. A pass requires an empty result list.

The first two metrics use only tests expecting a document. Errors and untested cases are excluded from all three metrics and counted separately. A dash in the browser or JSON `null` means no eligible cases. Browser scores use each test's latest result, so a stopped batch may include older results. Run the whole suite for a fresh comparison.

These tests evaluate passage retrieval. They cannot determine whether an answer is factually correct.
