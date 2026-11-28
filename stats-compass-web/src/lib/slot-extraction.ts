import "server-only";
import { groundedSlots, SLOT_SCHEMA } from "@/lib/slots";

export async function extractSlots(question: string) {
  const fallback = () => groundedSlots(question, null);
  const key = process.env.OPENAI_API_KEY;
  if (!key) return fallback();

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      cache: "no-store",
      signal: AbortSignal.timeout(1_500),
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
        max_tokens: 250,
        response_format: {
          type: "json_schema",
          json_schema: { name: "question_slots", strict: true, schema: SLOT_SCHEMA },
        },
        messages: [
          {
            role: "system",
            content: "통계 질문의 슬롯을 추출합니다. 근거, 지역, 주제는 질문 원문에서 그대로 인용합니다. 불명확한 필드는 null 또는 빈 배열로 반환합니다. 50대처럼 연령대만 있으면 중앙값을 씁니다.",
          },
          { role: "user", content: question },
        ],
      }),
    });
    if (!response.ok) return fallback();
    const payload = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    const content = payload.choices?.[0]?.message?.content;
    return content ? groundedSlots(question, JSON.parse(content)) : fallback();
  } catch {
    return fallback();
  }
}
