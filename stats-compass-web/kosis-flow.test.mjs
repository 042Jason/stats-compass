import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

const historyCalls = [];
let history = null;
globalThis.kosisTestHistory = async (orgId, tblId) => {
  historyCalls.push({ orgId, tblId });
  return history;
};
const mockedModules = {
  "server-only": "export {}",
  "next/server": "export const NextResponse = Response;",
  "@/lib/queries/statistics": "export const getHistoryForTable = globalThis.kosisTestHistory;",
};
registerHooks({
  resolve(specifier, context, next) {
    if (Object.hasOwn(mockedModules, specifier)) {
      return { url: "data:text/javascript," + encodeURIComponent(mockedModules[specifier]), shortCircuit: true };
    }
    if (specifier.startsWith("@/lib/")) {
      return next(new URL(specifier.replace("@/", "./src/") + ".ts", import.meta.url).href, context);
    }
    return next(specifier, context);
  },
});

const requests = [];
let rows = [];
let dataStatus = 200;
process.env.KOSIS_API_KEY = "synthetic-kosis-key";
process.env.OPENAI_API_KEY = "synthetic-model-key";
process.env.OPENAI_MODEL = "synthetic-model";
globalThis.fetch = async (input) => {
  const url = new URL(input);
  requests.push({ host: url.host, path: url.pathname, params: url.searchParams });
  if (url.host === "api.openai.com") {
    assert.equal(url.pathname, "/v1/chat/completions");
    return Response.json({ choices: [{ message: { tool_calls: [{ function: {
      name: "select_classification",
      arguments: JSON.stringify({ itemCode: "I1", dimensionCodes: ["DJ"] }),
    } }] } }] });
  }
  assert.equal(url.host, "kosis.kr");
  if (url.pathname === "/openapi/statisticsData.do") {
    assert.equal(url.searchParams.get("type"), "ITM");
    return Response.json([
      { OBJ_ID: "ITEM", ITM_ID: "I1", ITM_NM: "모의 항목", UNIT_NM: "명" },
      { OBJ_ID: "REGION", OBJ_NM: "지역", ITM_ID: "DJ", ITM_NM: "대전" },
      { OBJ_ID: "REGION", OBJ_NM: "지역", ITM_ID: "KR", ITM_NM: "전국" },
    ]);
  }
  assert.equal(url.pathname, "/openapi/Param/statisticsParameterData.do");
  return Response.json(rows, { status: dataStatus });
};

const { fetchKosisSeries } = await import("./src/lib/kosis.ts");
const { POST } = await import("./src/app/api/kosis/route.ts");
const opts = { orgId: "TEST", tblId: "SYNTHETIC", knownPrdSe: "Y", question: "대전 모의 관측값" };
const observation = (period, value, code = "DJ") => ({
  PRD_DE: period, DT: String(value), UNIT_NM: "명", TBL_NM: "모의 표",
  ITM_ID: "I1", ITM_NM: "모의 항목", C1: code, C1_NM: code === "DJ" ? "대전" : "전국",
});

test("메타·모의 모델·관측값을 연결하고 개편 전후 증감을 보류한다", async () => {
  rows = [observation("2023", 20), observation("2024", 30), observation("2024", 999, "KR")];
  history = [{ effectiveFrom: "2024-01-01", seriesBreak: true, title: "합성 개편" }];
  const result = await fetchKosisSeries(opts);
  assert.equal(result.error, null);
  assert.equal(result.selection, "model");
  assert.equal(result.itemCode, "I1");
  assert.equal(result.dims[0].chosen, "DJ");
  assert.deepEqual(result.points.map(({ value }) => value), [20, 30]);
  assert.deepEqual(result.comparison, { status: "break", date: "2024-01-01", title: "합성 개편" });
  assert.deepEqual(historyCalls, [{ orgId: "TEST", tblId: "SYNTHETIC" }]);
  assert.deepEqual(requests.map(({ host }) => host), ["kosis.kr", "api.openai.com", "kosis.kr"]);
  const dataRequest = requests.at(-1).params;
  assert.equal(dataRequest.get("itmId"), "I1");
  assert.equal(dataRequest.get("objL1"), "DJ");
});

test("요청 지역과 다른 계열만 받으면 값을 반환하지 않는다", async () => {
  rows = [observation("2024", 999, "KR")];
  const result = await fetchKosisSeries(opts);
  assert.match(result.error, /일치하는 관측값이 없습니다/);
  assert.deepEqual(result.points, []);
  assert.equal(historyCalls.length, 1);
});

test("자료 서버가 거부하면 오류를 표시하며 다른 분류로 확대 호출하지 않는다", async () => {
  rows = [];
  dataStatus = 503;
  const start = requests.length;
  const result = await fetchKosisSeries(opts);
  assert.match(result.error, /KOSIS 응답 503/);
  assert.equal(requests.slice(start).filter(({ host }) => host === "kosis.kr").length, 1);
  assert.ok(!result.error.includes("synthetic-kosis-key"));
});

test("공개 수치 라우트의 보류 상태에서 외부 요청이 발생하지 않는다", async () => {
  const start = requests.length;
  const response = await POST();
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /조회.*보류/);
  assert.equal(requests.length, start);
});
