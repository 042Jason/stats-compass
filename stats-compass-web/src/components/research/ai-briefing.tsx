import { Sparkles } from "lucide-react";
import { selectBriefingTables } from "@/lib/answer";
import { briefingCitations, type Observation } from "@/lib/briefing-evidence";
import { kosisTableUrl, type RagResult } from "@/lib/graphrag";
import type { ResolvedSlots } from "@/lib/slots";

export async function AiBriefing({
  question,
  slots,
  result,
  observations = [],
}: {
  question: string;
  slots: ResolvedSlots;
  result: RagResult;
  observations?: readonly Observation[];
}) {
  if (result.surveys.length === 0) return null;
  const selection = await selectBriefingTables(question, slots, result);
  const citations = briefingCitations(selection, result.tables.slice(0, 18), observations);

  return (
    <section aria-labelledby="briefing" className="rounded-xl border border-primary/25 bg-primary-soft/40 p-5">
      <h2 id="briefing" className="flex items-center gap-2 text-lg font-bold text-primary">
        <Sparkles className="size-5" aria-hidden />
        이렇게 보시면 됩니다
      </h2>
      {!citations.some(({ observation }) => observation !== null) && (
        <p className="mt-3 text-sm text-muted-foreground">
          검증된 관측값이 없습니다. 아래 원표에서 조회 조건·시점·단위를 확인하세요.
        </p>
      )}
      {citations.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          {citations.map(({ orgId, tblId, survey, label, observation }) => (
            <li key={JSON.stringify([orgId, tblId])}>
              {survey} ·{" "}
              <a href={kosisTableUrl(orgId, tblId) ?? undefined} className="underline">
                {label} ({tblId})
              </a>
              {observation && (
                <> · {observation.period} · {observation.value.toLocaleString("ko-KR")} {observation.unit}</>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
