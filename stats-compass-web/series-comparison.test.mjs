import assert from "node:assert/strict";
import { compareSeries } from "./src/lib/series-comparison.ts";

const point = (period, value) => ({ period, value, text: null });
const change = (effectiveFrom, seriesBreak, effectiveTo = null) => ({
  effectiveFrom, effectiveTo, seriesBreak, title: "합성 개편",
});
const units = ["명", "명"];
const annual = [point("2023", 20), point("2024", 30)];
assert.deepEqual(compareSeries(annual, units, "Y", [change("2024-01-01", true)]),
  { status: "break", date: "2024-01-01", title: "합성 개편" });
assert.equal(compareSeries(annual, units, "Y", null).status, "unknown");
assert.equal(compareSeries(annual, units, "Y", [change("2024", null)]).status, "unknown");
assert.equal(compareSeries(annual, ["명", "가구"], "Y", []).status, "invalid");
assert.equal(compareSeries([annual[0], annual[0]], units, "Y", []).status, "invalid");
assert.equal(compareSeries(annual, units, "Y", [change("2000-01-01", false, "2023-12-31")]).status, "unknown");
assert.deepEqual(compareSeries([point("2023", 0), annual[1]], units, "Y", [change("2023", false)]),
  { status: "comparable", difference: 30, rate: null });
for (const [frequency, periods, date] of [
  ["M", ["202312", "202401"], "2024-01-01"],
  ["Q", ["202304", "202401"], "2024-02-01"],
  ["H", ["202301", "202302"], "2023-07-01"],
  ["D", ["20240229", "20240301"], "2024-03-01"],
]) {
  assert.equal(compareSeries(periods.map((period) => point(period, 1)), units, frequency, [change(date, true)]).status, "break");
}
