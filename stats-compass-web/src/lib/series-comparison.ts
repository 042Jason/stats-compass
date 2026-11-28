import type { KosisPoint, SeriesComparison } from "./kosis-types";
import type { TimelineItem } from "./types";

function dateNumber(value: string | null | undefined): number | null {
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value ?? "");
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2] ?? 1);
  const day = Number(match[3] ?? 1);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return date.getTime();
}

function periodRange(period: string, frequency: string): [number, number] | null {
  const year = Number(period.slice(0, 4));
  if (!/^\d{4}/.test(period) || year < 1000) return null;
  const ordinal = Number(period.slice(4));
  if (frequency === "Y" && period.length === 4) return [Date.UTC(year, 0, 1), Date.UTC(year + 1, 0, 1)];
  const months = frequency === "H" ? 6 : frequency === "Q" ? 3 : frequency === "M" ? 1 : null;
  if (months && /^\d{6}$/.test(period) && ordinal >= 1 && ordinal <= 12 / months) {
    return [Date.UTC(year, (ordinal - 1) * months, 1), Date.UTC(year, ordinal * months, 1)];
  }
  if (frequency === "D" && /^\d{8}$/.test(period)) {
    const date = dateNumber(`${year}-${period.slice(4, 6)}-${period.slice(6)}`);
    if (date !== null) return [date, date + 86_400_000];
  }
  return null;
}

export function compareSeries(
  points: readonly KosisPoint[],
  units: readonly (string | null | undefined)[],
  frequency: string,
  history: readonly TimelineItem[] | null,
): SeriesComparison {
  const previous = points.at(-2);
  const latest = points.at(-1);
  const normalizedUnits = units.map((unit) => unit?.trim() || null);
  if (
    !previous || !latest || previous.value === null || latest.value === null ||
    !Number.isFinite(previous.value) || !Number.isFinite(latest.value) ||
    new Set(points.map(({ period }) => period)).size !== points.length ||
    units.length !== points.length || normalizedUnits.includes(null) || new Set(normalizedUnits).size !== 1
  ) return { status: "invalid" };

  const from = periodRange(previous.period, frequency);
  const to = periodRange(latest.period, frequency);
  if (!from || !to || from[1] !== to[0]) return { status: "invalid" };

  let unknown = false;
  let covered = false;
  for (const item of history ?? []) {
    const start = dateNumber(item.effectiveFrom);
    const end = dateNumber(item.effectiveTo);
    if (start === null || (item.effectiveTo && (end === null || end < start))) {
      unknown = true;
      continue;
    }
    if (start >= to[1] || (end !== null && end < from[0])) continue;
    if (item.seriesBreak === true && start > from[0]) {
      return { status: "break", date: item.effectiveFrom ?? "", title: item.title };
    }
    if (item.seriesBreak == null) unknown = true;
    else if (start <= from[0] && (end === null || end >= to[1] - 86_400_000)) covered = true;
  }
  if (unknown || !covered) return { status: "unknown" };
  const difference = latest.value - previous.value;
  const rate = previous.value === 0 ? null : (difference / previous.value) * 100;
  if (!Number.isFinite(difference) || (rate !== null && !Number.isFinite(rate))) return { status: "invalid" };
  return { status: "comparable", difference, rate };
}
