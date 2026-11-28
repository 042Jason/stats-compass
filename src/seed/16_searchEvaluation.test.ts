import assert from "node:assert/strict";
import { auditHoldout, duplicateScore, measureRank, tableKey } from "./16_searchEvaluation.ts";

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
console.log(`평가 문항 ${duplicates.length} + ${holdout.length}개 및 모의 순위 채점 확인`);
