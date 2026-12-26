"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Bell, Mail } from "lucide-react";
import { useNotificationStatus } from "@/lib/notification-status";

export function NotificationLink({ className }: { className?: string }) {
  const status = useNotificationStatus();
  const label = status === "active" ? "알림 관리" : status === "inactive" ? "무료 알림 받기" : "알림 설정";
  return <Link href="/preferences/#notifications" prefetch={false} className={className}>
    <Bell size={17} aria-hidden="true" />{label}
  </Link>;
}

export function SiteHeader({ context }: { context?: string }) {
  const path = usePathname();
  const settings = path?.includes("/preferences");
  return (
    <header className="site-header">
      <Link className="site-brand" href="/" aria-label="아침결 홈">
        <i aria-hidden="true"><Mail size={18} strokeWidth={2.2}/></i>
        <strong>아침결</strong>
      </Link>
      <nav aria-label="주요 메뉴">
        <Link className={settings ? undefined : "wide-menu"} href="/briefing/" prefetch={false}>전체 뉴스</Link>
        <Link href="/archive/" aria-current={path?.includes("/archive") ? "page" : undefined} prefetch={false}>지난 뉴스</Link>
        <Link className="wide-menu" href="/trust/" prefetch={false}>서비스 원칙</Link>
        {settings ? null
          : context === "EDITORIAL WORKSPACE" ? <span>편집실</span> : <NotificationLink className="site-context" />}
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="enterprise-footer">
      <div>
        <strong>아침결</strong>
        <p>평일 아침, 주요 뉴스와 근거를 함께 전합니다.</p>
      </div>
      <nav aria-label="정책 문서">
        <Link href="/trust/" prefetch={false}>서비스 원칙</Link>
        <Link href="/archive/" prefetch={false}>지난 뉴스</Link>
        <Link href="/preferences/" prefetch={false}>읽기 설정</Link>
        <Link href="/privacy/" prefetch={false}>개인정보처리방침</Link>
        <Link href="/terms/" prefetch={false}>이용약관</Link>
        <a href="https://github.com/boclair98/achim-gyeol" target="_blank" rel="noreferrer">GitHub <ArrowUpRight size={14} aria-hidden="true"/></a>
      </nav>
    </footer>
  );
}
