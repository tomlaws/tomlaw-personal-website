export const SPARK_STAGGER_MS = 120;
export const SPARK_FULL_HOLD_MS = 260;

// Pause after the firefly that fills the bar so the full meter is visible.
export function sparkArrivalOffset(index, progress, canWrap, threshold) {
  const untilFull = threshold - progress;
  return index * SPARK_STAGGER_MS + (canWrap && untilFull > 0 && index >= untilFull ? SPARK_FULL_HOLD_MS : 0);
}
