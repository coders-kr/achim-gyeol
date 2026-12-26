import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import { ReceivedBriefing } from "@/components/ReceivedBriefing";

export const metadata: Metadata = {
  ...pageMetadata("받은 뉴스", "알림으로 받은 아침결의 기사와 근거를 읽고 마지막으로 읽은 기사에서 이어보세요.", "/briefing/delivery/"),
  robots: { index: false, follow: true },
};

export default function ReceivedBriefingPage() {
  return <ReceivedBriefing />;
}
