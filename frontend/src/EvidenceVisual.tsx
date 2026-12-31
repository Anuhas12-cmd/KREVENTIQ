import { useState } from "react";
import { ArrowDown, CalendarDays, FileText } from "lucide-react";
import type { Analysis, Mode, Passage } from "./lib/api";

type Item = Analysis["items"][number];
type Inspect = (passage: Passage) => void;

function Sources({ item, inspect }: { item: Item; inspect: Inspect }) {
  const { passage, header } = item;
  return (
    <div className="visual-sources">
      <button onClick={() => inspect(passage)}>
        <FileText />
        {passage.source} · p. {passage.page} · #{passage.number}
      </button>
      {header && (
        <button onClick={() => inspect(header)}>
          <CalendarDays />
          Date source · {header.source} · p. {header.page}
        </button>
      )}
    </div>
  );
}

// Durations share a scale in minutes. Never compare time with item counts.
function quantity(value: string) {
  const match = /^(\d+)\s+(books?|e-books?|minutes?|hours?|days?)$/i.exec(
    value,
  );
  if (!match) return;
  const unit = match[2].toLowerCase();
  const count = unit.includes("book");
  const factor = unit.startsWith("day")
    ? 1440
    : unit.startsWith("hour")
      ? 60
      : 1;
  return { count, amount: Number(match[1]) * factor };
}

function Claims({ items, inspect }: { items: Item[]; inspect: Inspect }) {
  const quantities = items.map((item) => quantity(item.value));
  const comparable = quantities.every(
    (q) => q && q.count === quantities[0]?.count,
  );
  const max = quantities.reduce((n, q) => Math.max(n, q?.amount ?? 0), 0);
  return (
    <div className="claim-chart">
      {items.map((item, i) => (
        <div key={i} className="visual-claim">
          <div className="claim-value">
            <span>{item.label}</span>
            <b>{item.value}</b>
          </div>
          {comparable && max > 0 && (
            <div className="claim-scale" aria-hidden="true">
              <div
                style={{
                  width: (100 * (quantities[i]?.amount ?? 0)) / max + "%",
                }}
              />
            </div>
          )}
          {item.effective && (
            <small>
              Effective {item.effective}
              {item.expires && " through " + item.expires}
              {item.version != null && " · v" + item.version}
            </small>
          )}
          <Sources item={item} inspect={inspect} />
        </div>
      ))}
    </div>
  );
}

function Timeline({
  items,
  asOf,
  inspect,
}: {
  items: Item[];
  asOf?: string;
  inspect: Inspect;
}) {
  const ordered = items
    .slice()
    .sort(
      (a, b) =>
        (a.effective ?? "~").localeCompare(b.effective ?? "~", "en") ||
        (a.version ?? 0) - (b.version ?? 0),
    );
  const dated = ordered.filter((item) => item.effective);
  const undated = ordered.filter((item) => !item.effective);
  const marker =
    asOf && dated.length > 0 ? (
      <div className="timeline-marker">
        <CalendarDays />
        As of {asOf}
      </div>
    ) : null;
  const cutoff = asOf
    ? dated.filter((item) => item.effective! <= asOf).length
    : 0;
  function event(item: Item, i: number) {
    return (
      <div className="policy-event" data-selected={!!item.selected} key={i}>
        <div className="policy-date">
          {item.effective && (
            <time dateTime={item.effective}>{item.effective}</time>
          )}
          {item.version != null && <span>v{item.version}</span>}
          {item.selected && <b>Selected</b>}
        </div>
        <div className="claim-value">
          <span>{item.label}</span>
          <b>{item.value}</b>
        </div>
        {item.expires && <small>Expires {item.expires}</small>}
        <Sources item={item} inspect={inspect} />
      </div>
    );
  }
  return (
    <>
      {dated.length > 0 && (
        <div className="policy-line">
          {dated.slice(0, cutoff).map(event)}
          {marker}
          {dated.slice(cutoff).map(event)}
        </div>
      )}
      {undated.length > 0 && (
        <div className="undated-events">
          <small>No effective date supplied</small>
          {undated.map(event)}
        </div>
      )}
    </>
  );
}

function Path({ items, inspect }: { items: Item[]; inspect: Inspect }) {
  const [index, select] = useState(0);
  const current = items[index];
  const edges = items.map((item) => item.label.split(" → "));
  if (
    !current ||
    edges.some(
      ([from, to, ...extra], i) =>
        !from || !to || extra.length || (i > 0 && from !== edges[i - 1][1]),
    )
  )
    return (
      <div>
        {items.map((item, i) => (
          <div key={i}>
            {item.label} · {item.value}
            <Sources item={item} inspect={inspect} />
          </div>
        ))}
      </div>
    );
  return (
    <div className="connection-map">
      <div className="path-steps" role="group" aria-label="Connections">
        <div className="path-start">{edges[0][0]}</div>
        {edges.map(([from, to], i) => (
          <button
            key={i}
            aria-pressed={index === i}
            aria-label={from + " to " + to}
            onClick={() => select(i)}
          >
            <ArrowDown />
            <span>{to}</span>
          </button>
        ))}
      </div>
      <div className="edge-detail" aria-live="polite">
        <small>
          Connection {index + 1} of {items.length}
        </small>
        <b>{current.label}</b>
        <p>{current.value}</p>
        <Sources item={current} inspect={inspect} />
      </div>
    </div>
  );
}

export function EvidenceVisual({
  mode,
  items,
  asOf,
  inspect,
}: {
  mode: Mode;
  items: Item[];
  asOf?: string;
  inspect: Inspect;
}) {
  return (
    <div className="evidence-visual">
      {mode === "verity" ? (
        <Claims items={items} inspect={inspect} />
      ) : mode === "chronos" ? (
        <Timeline items={items} asOf={asOf} inspect={inspect} />
      ) : (
        <Path items={items} inspect={inspect} />
      )}
    </div>
  );
}
