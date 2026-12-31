# Phase 21 · Intelligence benchmark

Open **Insights → Intelligence benchmark → Run tool checks**. Expand any question to compare its expected decision with the result. Expand a cited value to read the passage. **Download results** saves the latest report as JSON, including the sample excerpts.

| Tool | Checks |
| --- | --- |
| Verity | Distinguish print and digital limits, compare loan periods, and recognize a change between versions. |
| Chronos | Decline to date an undated rule, select four books on 2024-12-31 and seven on 2025-01-01, and reject version 1 on the latter date. |
| Neuron | Follow four steps from membership to the claim window in order, and decline a question with no supported path. |

A pass requires the expected decision, values, source names, pages, passage numbers and revision selections. Neuron must also return the expected sequence. A miss means a completed check disagreed with the expected result. An error means the check could not be completed.

Five checks use hybrid retrieval scoped to the two indexed sample PDFs. Four checks use an isolated in-memory index of [version 1](samples/moonleaf-policy-v1.pdf) and [version 2](samples/moonleaf-policy-v2.pdf). These exercise policy logic without ranking or uploading those files. Running the benchmark leaves the document library, chat history and request totals unchanged.

The local API exposes the same report through PowerShell.

```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/evaluate/tools
```

These are fixed English library-policy examples. Passing all nine checks does not establish accuracy on other documents or validate free-form answers.
