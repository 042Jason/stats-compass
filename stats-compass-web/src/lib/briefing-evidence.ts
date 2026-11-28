import type { RagTable } from "./graphrag";

export interface Observation {
  orgId: string;
  tblId: string;
  period: string;
  unit: string;
  value: number;
}

export function briefingCitations(
  selection: unknown,
  candidates: readonly RagTable[],
  observations: readonly Observation[] = [],
) {
  const selected = Array.isArray(selection) ? selection : [];
  const indices = [...new Set([...selected, ...candidates.keys()])];
  const seen = new Set<string>();
  return indices.flatMap((index) => {
    if (typeof index !== "number" || !Number.isInteger(index)) return [];
    const table = candidates[index];
    if (!table?.orgId || !table.tblId || !table.survey) return [];
    const key = JSON.stringify([table.orgId, table.tblId]);
    if (seen.has(key)) return [];
    seen.add(key);
    const observed = observations.find((entry) =>
      entry.orgId === table.orgId && entry.tblId === table.tblId &&
      entry.period.trim() !== "" && entry.unit.trim() !== "" && Number.isFinite(entry.value),
    );
    return [{
      orgId: table.orgId,
      tblId: table.tblId,
      survey: table.survey,
      label: table.label,
      observation: observed ? { period: observed.period, unit: observed.unit, value: observed.value } : null,
    }];
  }).slice(0, 3);
}
