import assert from "node:assert/strict";
import { groundedSlots, parseSlots } from "./src/lib/slots.ts";

assert.equal(parseSlots("대전 사는 35살 남잔데").sex, "남성");
assert.equal(parseSlots("3세대").age, null);
assert.equal(parseSlots("50대 여성").age, 55);
assert.equal(parseSlots("135세").age, null);
const question = "대전 사는 35살 남잔데 월급과 부채가 궁금해요";
assert.deepEqual(groundedSlots(question, {
  age: { value: 99, evidence: "35살" },
  region: "서울",
  sex: { value: "여성", evidence: "남잔데" },
  topics: ["월급", "부채", "부채", "연금"],
}), {
  age: 35, ageText: "35살", sex: "남성", sexText: "남잔데", region: null, topics: ["월급", "부채"],
});
assert.equal(groundedSlots(question, "invalid").age, 35);
assert.equal(groundedSlots(question, { region: "대전" }).region, "대전");
