import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  return NextResponse.json(
    { error: "길잡이는 검색 결과 화면에서 확인할 수 있습니다." },
    { status: 503 },
  );
}
