import { pageMetadata } from "@/lib/page-metadata";
import type { ReactNode } from "react";

export const metadata = pageMetadata("지난 뉴스", "아침결에서 공개한 기사를 제목, 발행일, 분야별로 찾고 저장한 브리핑을 다시 읽으세요.", "/archive/");

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
