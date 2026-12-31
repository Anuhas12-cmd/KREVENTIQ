import { useState, useRef } from "react";
import { Check, ChevronDown, FileText, Library, Search, X } from "lucide-react";
import type { Doc } from "./lib/api";

export function SourcePicker({
  docs,
  selected,
  apply,
  disabled,
}: {
  docs: Doc[];
  selected?: string[];
  apply: (names?: string[]) => void;
  disabled: boolean;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const [filter, search] = useState("");
  const [draft, setDraft] = useState<string[]>();
  const missing =
    selected?.filter((s) => !docs.some((d) => d.source === s)) ?? [];
  const label = selected
    ? selected.length === 1
      ? selected[0]
      : selected.length + " documents"
    : "All documents";
  const matches = docs.filter((d) =>
    d.source.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  function toggle(name: string) {
    setDraft((old) =>
      old?.includes(name)
        ? old.filter((n) => n !== name)
        : [...(old ?? []), name],
    );
  }
  return (
    <>
      <button
        className={"source-toggle " + (selected ? "restricted" : "")}
        disabled={disabled}
        aria-label={"Choose sources, " + label}
        title={selected?.join(", ") ?? "Search all indexed documents"}
        aria-haspopup="dialog"
        onClick={() => {
          search("");
          setDraft(selected?.filter((n) => !missing.includes(n)));
          panel.current?.showModal();
        }}
      >
        <Library />
        <span>{missing.length ? "Review sources" : label}</span>
        <ChevronDown />
      </button>
      <dialog
        className="source-picker"
        ref={panel}
        aria-label="Choose sources"
        onClick={(e) => {
          if (e.target === e.currentTarget) panel.current?.close();
        }}
      >
        <section>
          <header>
            <h2>Choose sources</h2>
            <button
              aria-label="Close source picker"
              onClick={() => panel.current?.close()}
            >
              <X />
            </button>
          </header>
          <p>
            Choose the documents this chat can use for answers, search and
            tools.
          </p>
          {missing.length > 0 && (
            <p role="alert">
              Unavailable files will be removed from this selection when you
              apply changes. {missing.join(", ")}
            </p>
          )}
          <label className="filter">
            <Search />
            <input
              type="search"
              aria-label="Filter documents"
              placeholder="Find a document…"
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <button
            className="source-row"
            aria-pressed={!draft}
            onClick={() => setDraft(undefined)}
          >
            <Library />
            <span>
              All documents<small>Includes future uploads</small>
            </span>
            {!draft && <Check />}
          </button>
          <div className="source-list">
            {matches.map((d) => (
              <button
                key={d.source}
                className="source-row"
                aria-pressed={!!draft?.includes(d.source)}
                onClick={() => toggle(d.source)}
              >
                <FileText />
                <span>
                  {d.source}
                  <small>
                    {d.indexed_pages} indexed{" "}
                    {d.indexed_pages === 1 ? "page" : "pages"} · {d.chunks}{" "}
                    passages
                  </small>
                </span>
                {draft?.includes(d.source) && <Check />}
              </button>
            ))}
            {!matches.length && <p>No matching documents</p>}
          </div>
          <div className="source-actions">
            <small>
              {!draft
                ? "Entire library"
                : draft.length > 100
                  ? "Choose up to 100 documents"
                  : draft.length + " selected"}
            </small>
            <button
              disabled={draft?.length === 0 || (!!draft && draft.length > 100)}
              onClick={() => {
                apply(draft?.slice().sort());
                panel.current?.close();
              }}
            >
              Apply sources
            </button>
          </div>
        </section>
      </dialog>
    </>
  );
}
