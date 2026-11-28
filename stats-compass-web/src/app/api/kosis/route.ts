import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  // 후보의 서버 확인과 공유 호출 예산을 적용하기 전에는 KOSIS에 요청하지 않습니다.
  return NextResponse.json(
    { error: "수치 조회를 보류하고 있습니다. 검색 결과에서 KOSIS 원표를 열 수 있습니다." },
    { status: 503 },
  );
}
