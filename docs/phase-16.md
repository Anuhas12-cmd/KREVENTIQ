# Phase 16 · Citation checks

Open **Insights → Review queue → Check citations**. The check covers cited answers in both Pending and Reviewed, including items outside the current search or page. It reads each cited PDF's indexed passages once per run. Answers with no citations are excluded. Choose **Issues only** to narrow the active list, then select a citation to inspect it.

| Result | Meaning |
| --- | --- |
| Matched | The same filename, page, passage number and exact text are still in the index. |
| Moved | The original location no longer matches. One other passage in this document contains the exact saved text. Follow the link to its current page. |
| Multiple matches | Several other passages have identical text. No replacement link is selected. |
| Changed | The saved location contains different text. The evidence panel shows both versions. |
| Missing passage | The index has neither the saved location nor an exact text match in that document. |
| Missing PDF | The local API reports that the PDF is no longer indexed. |
| Check failed | The library could not be checked. Retry after the API is available. |

Results are a snapshot. Opening a citation checks it again, including when opened directly from chat. Use **Recheck citations** to refresh the queue after changing the library. The check preserves the original answer, citations, feedback and review status.

This compares indexed text. It cannot establish whether a claim follows from the passage, detect changes outside that passage or identify a renamed document. A change in text extraction or chunk boundaries can also affect matches.
