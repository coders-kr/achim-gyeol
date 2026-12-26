"use client";

import Link from "next/link";
import { type ReactNode } from "react";
import { useNotificationStatus } from "@/lib/notification-status";

export function SubscriptionTrigger({ className, children }: { className?: string; children: ReactNode }) {
  const status = useNotificationStatus();
  return <Link className={className} href="/preferences/#notifications">
    {status === "active" ? "알림 관리" : status === "inactive" ? children : "알림 설정"}
  </Link>;
}
