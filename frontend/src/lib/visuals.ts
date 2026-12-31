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

export function claimWidths(items: { value: string }[]) {
  const quantities = items.map((item) => quantity(item.value));
  const comparable = quantities.every(
    (q) => q && q.count === quantities[0]?.count,
  );
  const max = quantities.reduce((n, q) => Math.max(n, q?.amount ?? 0), 0);
  return quantities.map((q) =>
    comparable && max > 0 && q && Number.isFinite(max)
      ? (100 * q.amount) / max
      : null,
  );
}

export function chronological<
  T extends { effective?: string; version?: number },
>(items: T[]) {
  return items
    .slice()
    .sort(
      (a, b) =>
        (a.effective ?? "9999-99-99").localeCompare(
          b.effective ?? "9999-99-99",
          "en",
        ) || (a.version ?? 0) - (b.version ?? 0),
    );
}
