import { BriefingApp } from "@/components/BriefingApp";
import { pageMetadata } from "@/lib/page-metadata";
import "./landing.css";

export const metadata = pageMetadata("아침에 읽는 주요 뉴스", "최근 발행한 주요 뉴스 세 건을 한눈에 보고, 궁금한 내용과 근거를 바로 읽어보세요.", "/");

export default function HomePage() {
  return <BriefingApp />;
}
