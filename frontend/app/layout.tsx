import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { PwaRegister } from "@/components/PwaRegister";
import { socialCard } from "@/lib/page-metadata";

import "./globals.css";
import "./chrome.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://morningnews.coders.kr";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const suit = localFont({
  src: [
    { path: "../public/newsletter-prototypes/fonts/SUIT-Regular.woff2", weight: "400", style: "normal" },
    { path: "../public/newsletter-prototypes/fonts/SUIT-SemiBold.woff2", weight: "600", style: "normal" },
    { path: "../public/newsletter-prototypes/fonts/SUIT-Bold.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-suit",
  display: "swap",
  preload: true,
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "아침결 | 아침에 읽는 주요 뉴스",
  description: "전날의 중요한 뉴스를 읽기 쉽게 정리해 평일 오전 7시 30분 알림으로 전하는 무료 뉴스 브리핑.",
  manifest: `${basePath}/manifest.webmanifest`,
  icons: {
    icon: [{ url: `${basePath}/mail-icon.svg`, type: "image/svg+xml" }],
    shortcut: `${basePath}/mail-icon.svg`,
    apple: `${basePath}/mail-icon.svg`,
  },
  applicationName: "아침결",
  appleWebApp: { capable: true, title: "아침결", statusBarStyle: "default" },
  openGraph: {
    type: "website",
    locale: "ko_KR",
    siteName: "아침결",
    title: "아침결 | 아침에 읽는 주요 뉴스",
    description: "출처를 확인한 전날의 중요 뉴스를 모바일 브리핑으로 받아보세요.",
    images: [socialCard],
  },
  twitter: {
    card: "summary_large_image",
    title: "아침결 | 아침에 읽는 주요 뉴스",
    description: "출처를 확인한 전날의 중요 뉴스를 모바일 브리핑으로 받아보세요.",
    images: [socialCard],
  },
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <html lang="ko" className={suit.variable}>
      <body>
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
