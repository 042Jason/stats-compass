import { readFileSync } from "node:fs";

export type TableKey = { orgId: string; tblId: string };
export type Stage = "search" | "rerank" | "fetch";
export type Measurement = "재생" | "실측" | "미측정";

export const WEB_SEARCH = { seedK: 14, limit: 8, role: "anon", region: "resolve_region" } as const;
export const STAGE_K = { search: [1, 3, 5, 8], rerank: [1, 3, 5, 8], fetch: [1, 3, 5] } as const;
export const DUPLICATE_THRESHOLD = 0.70;
export const BASELINE = "b8518e1d2c68df38c1d044b46dc832aaab83ae16";

export function normalizeQuestion(question: string): string {
  return question.normalize("NFKC").toLowerCase().replace(/\p{P}/gu, "").replace(/\s+/gu, " ").trim();
}

function trigrams(text: string): Set<string> {
  const chars = Array.from(text.replaceAll(" ", ""));
  return new Set(chars.slice(2).map((_, i) => chars.slice(i, i + 3).join("")));
}

export function duplicateScore(left: string, right: string): number {
  const a = normalizeQuestion(left);
  const b = normalizeQuestion(right);
  if (a === b) return 1;
  const x = trigrams(a);
  const y = trigrams(b);
  const shared = [...x].filter((term) => y.has(term)).length;
  return shared / (x.size + y.size - shared || 1);
}

export function tableKey({ orgId, tblId }: TableKey): string {
  return JSON.stringify([orgId, tblId]);
}

export function measureRank(
  stage: Stage,
  measurement: Measurement,
  ranked: readonly string[],
  expected: readonly string[],
) {
  const gold = new Set(expected);
  if (!gold.size || measurement === "미측정") return { measurement: "미측정" } as const;
  const unique = [...new Set(ranked)];
  const first = unique.findIndex((key) => gold.has(key));
  return {
    measurement,
    reciprocalRank: first < 0 ? 0 : 1 / (first + 1),
    atK: STAGE_K[stage].map((k) => {
      const hits = unique.slice(0, k).filter((key) => gold.has(key)).length;
      return { k, hit: Number(hits > 0), recall: hits / gold.size };
    }),
  };
}

interface FrozenInput {
  snapshot: string;
  embeddingVersion: string;
  candidateCacheVersion: string | null;
  search: typeof WEB_SEARCH;
  model: string;
  budget: string;
}

interface QuestionLabels {
  key: string;
  cohort: "시드 중복군" | "보류군";
  query: string;
  stages: string[];
  surveyIds: string[];
  tables: TableKey[];
  forbiddenSurveyIds: string[];
}

interface EvaluationRow {
  key: string;
  search?: { surveyIds: string[]; tables: TableKey[] };
  rerank?: TableKey[];
  fetch?: TableKey[];
  error?: string;
}

export interface EvaluationRun {
  input: FrozenInput;
  mode: Exclude<Measurement, "미측정">;
  rows: EvaluationRow[];
}

export function compareRuns(questions: readonly QuestionLabels[], before: EvaluationRun, after: EvaluationRun) {
  if (
    before.mode !== after.mode ||
    before.input.snapshot !== after.input.snapshot ||
    before.input.embeddingVersion !== after.input.embeddingVersion ||
    before.input.candidateCacheVersion !== after.input.candidateCacheVersion ||
    before.input.model !== after.input.model ||
    before.input.budget !== after.input.budget ||
    [before, after].some(({ input }) =>
      Object.entries(WEB_SEARCH).some(([key, value]) => input.search[key as keyof typeof WEB_SEARCH] !== value),
    )
  ) throw new Error("전후 평가 입력이 다릅니다");

  function report(run: EvaluationRun) {
    const byKey = new Map(run.rows.map((row) => [row.key, row]));
    if (byKey.size !== run.rows.length) throw new Error("문항 결과 키가 중복됐습니다");
    return questions.map((question) => {
      const row = byKey.get(question.key);
      const expectedTables = question.tables.map(tableKey);
      const actualSurveys = row?.search?.surveyIds ?? [];
      const searchMode = row?.search || row?.error ? run.mode : "미측정";
      return {
        key: question.key,
        cohort: question.cohort,
        error: row?.error ?? (row ? null : "문항 결과 없음"),
        forbidden: actualSurveys.filter((id) => question.forbiddenSurveyIds.includes(id)),
        surveySearch: measureRank(
          "search", run.input.candidateCacheVersion ? "미측정" : searchMode, actualSurveys, question.surveyIds,
        ),
        tableSearch: measureRank(
          "search", run.input.candidateCacheVersion ? "미측정" : searchMode,
          row?.search?.tables.map(tableKey) ?? [], expectedTables,
        ),
        rerank: measureRank("rerank", row?.rerank ? run.mode : "미측정", row?.rerank?.map(tableKey) ?? [], expectedTables),
        fetch: measureRank("fetch", row?.fetch ? run.mode : "미측정", row?.fetch?.map(tableKey) ?? [], expectedTables),
      };
    });
  }

  function summarize(rows: ReturnType<typeof report>) {
    const metrics = ["surveySearch", "tableSearch", "rerank", "fetch"] as const;
    return (["시드 중복군", "보류군"] as const).map((cohort) => {
      const group = rows.filter((row) => row.cohort === cohort);
      return {
        cohort,
        total: group.length,
        metrics: metrics.map((metric) => {
          const scored = group.map((row) => row[metric]).filter((row) => row.measurement !== "미측정");
          const count = scored.length;
          return {
            metric,
            measurement: scored[0]?.measurement ?? "미측정",
            measured: count,
            unmeasured: group.length - count,
            mrr: count ? scored.reduce((sum, row) => sum + row.reciprocalRank, 0) / count : null,
            atK: scored[0]?.atK.map(({ k }, index) => ({
              k,
              hitRate: scored.reduce((sum, row) => sum + row.atK[index].hit, 0) / count,
              recall: scored.reduce((sum, row) => sum + row.atK[index].recall, 0) / count,
            })) ?? [],
          };
        }),
      };
    });
  }

  const baseline = report(before);
  const revision = report(after);
  return {
    baseline: BASELINE,
    before: baseline,
    after: revision,
    summary: { before: summarize(baseline), after: summarize(revision) },
  };
}

export function loadSeedQuestions(): string[] {
  const file = new URL("../../data/seed/13_questions.json", import.meta.url);
  const data = JSON.parse(readFileSync(file, "utf8")) as { questions: { label: string }[] };
  return data.questions.map(({ label }) => label);
}

export function auditHoldout() {
  const scenarios = new URL("../../data/seed/16_scenarios.json", import.meta.url);
  const existing = JSON.parse(readFileSync(scenarios, "utf8")) as { scenarios: { key: string; query: string }[] };
  const seen = [...loadSeedQuestions(), ...existing.scenarios.map(({ query }) => query)];
  const file = new URL("./16_holdoutCandidates.json", import.meta.url);
  const candidates = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/u, "")) as [
    key: string, query: string, stage: string | null, proposedSurvey: string,
  ][];
  return {
    duplicates: existing.scenarios.map((question) => ({ ...question, cohort: "시드 중복군" })),
    holdout: candidates.map(([key, query, stage, proposedSurvey]) => {
      const closest = seen.reduce(
        (best, previous) => {
          const score = duplicateScore(query, previous);
          return score > best.score ? { query: previous, score } : best;
        },
        { query: seen[0], score: 0 },
      );
      if (closest.score >= DUPLICATE_THRESHOLD) throw new Error(`근접 중복 문항: ${key}`);
      seen.push(query);
      return {
        key, query, stages: stage ? [stage] : [], proposedSurvey, cohort: "보류군",
        closest, measurement: "미측정", reason: "조사 ID와 허용 표 복합키의 스냅샷 확인 대기",
      };
    }),
  };
}
