import { findings } from "./api";
import type { Passage, Thread } from "./api";
import { claimWidths, chronological } from "./visuals";
import styles from "./visualReport.css?inline";

// Build detached DOM nodes so questions and PDF excerpts are always text.
function add(parent: HTMLElement, tag: string, text = "", cls = "") {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  node.textContent = text;
  parent.append(node);
  return node;
}
function anchor(parent: HTMLElement, id: string, text: string) {
  const link = add(parent, "a", text);
  link.setAttribute("href", "#" + id);
}

function visualReport(thread: Thread) {
  const body = document.createElement("body");
  const header = add(body, "header");
  header.id = "top";
  add(header, "div", "KREVENTIQ   /   RESEARCH REPORT", "kicker");
  add(header, "h1", thread.turns[0].question);
  const stats = add(header, "p");
  const passages = new Map<string, { id: string; passage: Passage }>();
  function source(node: HTMLElement, p: Passage, prefix = "") {
    const key = JSON.stringify([p.source, p.page, p.number, p.text]);
    let ref = passages.get(key);
    if (!ref) {
      ref = { id: "source-" + (passages.size + 1), passage: p };
      passages.set(key, ref);
    }
    anchor(
      node,
      ref.id,
      prefix + p.source + " · p. " + p.page + " · #" + p.number,
    );
  }
  const nav = add(body, "nav");
  add(nav, "h2", "Contents");
  const main = add(body, "main");
  const modes = {
    chat: "Chat",
    search: "Search",
    verity: "Verity",
    chronos: "Chronos",
    neuron: "Neuron",
  };
  thread.turns.forEach((t, i) => {
    const article = add(main, "article", "", t.combined ? "combined" : t.mode);
    article.id = "turn-" + (i + 1);
    const label =
      String(i + 1).padStart(2, "0") +
      "  /  " +
      (t.combined?.map((r) => modes[r.mode]).join(" + ") ?? modes[t.mode]);
    anchor(nav, article.id, label + " · " + t.question);
    add(article, "div", label, "kicker");
    add(article, "h2", t.question);
    add(
      article,
      "small",
      "Document scope · " + (t.sources?.join(", ") || "All indexed documents"),
    );
    if (t.filters?.as_of)
      add(
        article,
        "small",
        (t.combined ? "Chronos as of " : "As of ") +
          t.filters.as_of +
          (t.filters.version != null ? " · v" + t.filters.version : ""),
      );
    if (t.answer) {
      if (
        t.answer.resolved_question &&
        t.answer.resolved_question !== t.question
      )
        add(
          article,
          "small",
          "Retrieval question · " + t.answer.resolved_question,
        );
      if (t.answer.status === "insufficient_evidence")
        add(article, "b", "Insufficient evidence");
      add(article, "p", t.answer.answer);
      for (const c of t.answer.citations) source(article, c, "[" + c.id + "] ");
    }
    if (t.results) {
      if (!t.results.length) add(article, "p", "No passages found.");
      for (const [j, p] of t.results.entries()) {
        const card = add(article, "section");
        add(card, "p", p.text);
        source(card, p, "Rank " + (j + 1) + " · ");
      }
    }
    for (const { mode, analysis } of findings(t)) {
      const group = t.combined ? add(article, "div", "", mode) : article;
      if (t.combined)
        add(
          group,
          "h3",
          modes[mode] +
            (mode !== "chronos" && t.filters?.as_of ? " (all dates)" : ""),
        );
      const { status, summary, items } = analysis;
      add(group, "b", status, "status");
      if (status !== "connected" || !items.length) add(group, "p", summary);
      const ordered = mode === "chronos" ? chronological(items) : items;
      const widths = mode === "verity" ? claimWidths(items) : [];
      for (const [j, item] of ordered.entries()) {
        const card = add(group, "section", "", item.selected ? "selected" : "");
        if (item.effective || mode === "chronos")
          add(
            card,
            "small",
            (item.selected ? "Selected · " : "") +
              (item.effective || "Undated") +
              (item.version != null ? " · v" + item.version : "") +
              (item.expires ? " · Expires " + item.expires : ""),
          );
        add(
          card,
          "h3",
          (mode === "neuron" ? String(j + 1).padStart(2, "0") + "   " : "") +
            item.label,
        );
        add(card, "div", item.value, "value");
        if (widths[j] != null) {
          const bar = add(add(card, "div", "", "track"), "div");
          bar.style.width = widths[j] + "%";
        }
        source(card, item.passage);
        if (item.header) source(card, item.header, "Date source · ");
      }
    }
    anchor(article, "top", "Back to contents");
  });
  stats.textContent =
    new Date().toISOString().slice(0, 10) +
    "   /   " +
    thread.turns.length +
    (thread.turns.length === 1 ? " question   /   " : " questions   /   ") +
    passages.size +
    (passages.size === 1 ? " saved passage" : " saved passages");
  if (passages.size) {
    const appendix = add(main, "article");
    appendix.id = "evidence";
    anchor(nav, appendix.id, "Source excerpts");
    add(appendix, "h2", "Source excerpts");
    add(
      appendix,
      "p",
      "Saved with this conversation. Check the current document before relying on a passage.",
    );
    for (const { id, passage: p } of passages.values()) {
      const quote = add(appendix, "section");
      quote.id = id;
      add(quote, "h3", p.source + " · p. " + p.page + " · #" + p.number);
      add(quote, "blockquote", p.text);
      anchor(quote, "top", "Back to contents");
    }
  }
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'\">" +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    "<title>KREVENTIQ research report</title><style>" +
    styles +
    "</style></head>" +
    body.outerHTML +
    "</html>"
  );
}

export function downloadReport(thread: Thread) {
  const file = new Blob([visualReport(thread)], {
    type: "text/html;charset=utf-8",
  });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "kreventiq-report.html";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
