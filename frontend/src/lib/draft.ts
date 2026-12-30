// Keep in-flight tokens out of application state and browser history.
// Coalesce network bursts into one repaint without slowing down generation.
export function createDraft() {
  const listeners = new Set<() => void>();
  let words: string[] = [];
  let frame = 0;
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot: () => words,
    append(text: string) {
      words = [...words, text];
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          listeners.forEach((fn) => fn());
        });
    },
    dispose() {
      cancelAnimationFrame(frame);
    },
  };
}
export type Draft = ReturnType<typeof createDraft>;
