import assert from "node:assert/strict";
import { auditHoldout, compareRuns, duplicateScore, measureRank, tableKey, WEB_SEARCH } from "./16_searchEvaluation.ts";

const { duplicates, holdout } = auditHoldout();
assert.equal(duplicates.length, 2);
assert.ok(holdout.length >= 18);
assert.equal(duplicateScore("대전 ３５살?", "대전 35살"), 1);
assert.ok(duplicateScore("서울 청년이 거주하는 주택의 분포를 찾고 싶어요.", "대전 청년이 거주하는 주택의 분포를 찾고 싶어요.") >= 0.70);
const first = tableKey({ orgId: "A", tblId: "same" });
const second = tableKey({ orgId: "B", tblId: "same" });
assert.notEqual(first, second);
assert.deepEqual(measureRank("fetch", "재생", [second, second, first], [first, second]), {
  measurement: "재생",
  reciprocalRank: 1,
  atK: [
    { k: 1, hit: 1, recall: 0.5 },
    { k: 3, hit: 1, recall: 1 },
    { k: 5, hit: 1, recall: 1 },
  ],
});
assert.equal(measureRank("search", "미측정", [], [first]).measurement, "미측정");
assert.equal(measureRank("search", "재생", [], []).measurement, "미측정");
const expectedTable = { orgId: "A", tblId: "same" };
const questions = [{
  key: "fixture", query: "모의 문항", cohort: "보류군", stages: [],
  surveyIds: ["gold"], tables: [expectedTable], forbiddenSurveyIds: ["forbidden"],
}];
const input = {
  snapshot: "fixture", embeddingVersion: "fixed", candidateCacheVersion: null, search: WEB_SEARCH,
  model: "mock", budget: "offline",
};
const before = { input, mode: "재생", rows: [{ key: "fixture", error: "timeout" }] };
const after = {
  input, mode: "재생",
  rows: [{
    key: "fixture", search: { surveyIds: ["gold", "forbidden"], tables: [expectedTable] },
    rerank: [expectedTable], fetch: [expectedTable],
  }],
};
const comparison = compareRuns(questions, before, after);
assert.equal(comparison.summary.before[1].metrics[0].mrr, 0);
assert.equal(comparison.summary.after[1].metrics[0].mrr, 1);
assert.deepEqual(comparison.after[0].forbidden, ["forbidden"]);
assert.throws(() => compareRuns(questions, before, { ...after, input: { ...input, snapshot: "other" } }));
const useCache = (run) => ({ ...run, input: { ...input, candidateCacheVersion: "fixed" } });
assert.equal(compareRuns(questions, useCache(before), useCache(after)).after[0].tableSearch.measurement, "미측정");
console.log(`평가 문항 ${duplicates.length} + ${holdout.length}개 및 모의 순위 채점 확인`);
