import { DailyBriefingLetter } from "@/components/DailyBriefingLetter";
import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata("전체 뉴스", "발행일별 주요 기사와 분야별 뉴스, 문장별 근거와 관련 보도를 찾아보세요.", "/briefing/");

export default function BriefingPage() {
  return <DailyBriefingLetter />;
}
