# Phase 17 · Compare saved and current answers

Open **Insights → Review queue** and choose **Compare answers** on a pending or reviewed item. Check the displayed question and PDF selection, then choose **Run comparison**. The saved answer stays visible while the new one streams. Select a citation on either side to inspect its evidence.

The rerun uses the standalone question saved for a follow-up when available. Otherwise it uses the original wording. It searches the current index with the PDF selection recorded on that specific turn. An unrestricted turn searches all currently indexed documents. If a selected PDF is missing, the rerun stops. Prior messages and pinned passages are excluded, so context-dependent questions may produce different results.

The summary compares exact answer text. A retained citation matches the filename, page, passage number and text, even if its citation number changed. A moved or edited passage can appear as both a dropped citation and a new one. Use [citation checks](phase-16.md) to investigate. Differences alone do not establish that the library changed or that either answer is correct.

**Export comparison** downloads both answers, the questions, PDF scope, time and citation changes as Markdown. A stopped or failed rerun leaves the last completed comparison available. Closing the panel discards the comparison. Chat history, ratings and review status stay unchanged. The local API records reruns under its usual [request logging](phase-12.md).
