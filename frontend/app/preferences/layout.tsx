import { pageMetadata } from "@/lib/page-metadata";
import type { ReactNode } from "react";

export const metadata = pageMetadata("알림과 읽기 설정", "이 기기의 알림 상태와 다음 정기 알림을 확인하고 관심 분야와 본문 길이를 설정하세요.", "/preferences/");

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
