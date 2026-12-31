# Phase 26 · Multi-tool answers

Start a new chat in **Auto** and try this question with the two sample library documents selected.

> As of 2024-05-01, do book and e-book limits conflict and how are members connected to the waiting list?

The preview lists **Chronos + Verity + Neuron**. Send once to get one saved reply. Each section has its own conclusion. Expand **View evidence** to inspect a passage or switch to that tool's visual view.

| Tool | What to look for in the sample documents |
| --- | --- |
| Chronos | The original guides have no effective date. The historical answer stays unresolved. |
| Verity | Five physical books and three e-books cover different formats. The numbers alone do not establish a conflict. |
| Neuron | The path through digital loans and the waiting list leads to the 48-hour claim window. |

For a two-tool example, ask “Do book and e-book limits conflict and how is membership connected to the waiting list?” To run a single tool, select it manually before sending.

## How the evidence is handled

The English routing rules detect each intent independently. Numbered citation follow-ups stay in Chat. The browser sends the full question, selected tools and document scope to `POST /api/analyze/combined`. The backend ranks once and runs two or three distinct tools against the same index snapshot. Each tool can inspect other relevant passages within that scope. A combined request counts once in Insights.

Chronos requires one date and accepts an optional version. Only Chronos applies those filters. Verity compares the selected documents across dates, and Neuron follows their connections. A finding from one tool cannot establish a missing date or settle another tool's uncertainty.

The answer groups existing tool findings without a second language model call. It does not split unrelated subjects into independent searches. Ask separate questions when the tools need different document selections or topics. Markdown and offline HTML reports retain the separate findings and sources.

## Checks

Run `python -m unittest tests.test_api.ApiTests.test_combined` from the repository with the virtual environment active. With the API running, run `npm test -- combined.spec.ts` from `frontend`.
