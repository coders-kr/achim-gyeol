"use client";

import { useSyncExternalStore } from "react";
import { deviceHeaders } from "./device";

type DeviceState = {
  status: "checking" | "active" | "inactive" | "unknown";
  issue?: "ios" | "android" | "blocked" | "unsupported" | "renew";
  registered?: boolean;
};

const initial: DeviceState = { status: "checking" };
const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";
const serverKey = "achim-gyeol-server-subscription";
const listeners = new Set<() => void>();
let snapshot = initial;
let pending: Promise<void> | undefined;
let revision = 0;
let writing = false;

function publish(state: DeviceState) {
  snapshot = state;
  listeners.forEach(notify => notify());
}

export function beginNotificationChange() {
  if (writing) return false;
  writing = true;
  revision++;
  return true;
}

export function finishNotificationChange(status?: "active" | "inactive") {
  writing = false;
  pending = undefined;
  if (status) publish({ status, registered: status === "active" });
  else void refreshNotifications();
}

export function savedEndpoint() {
  try { return localStorage.getItem(serverKey); } catch { return null; }
}

export function rememberEndpoint(endpoint: string | null) {
  if (endpoint) {
    localStorage.setItem(serverKey, endpoint);
    localStorage.setItem("achim-gyeol-delivery", JSON.stringify({ time: "07:30" }));
  } else {
    localStorage.removeItem(serverKey);
    localStorage.removeItem("achim-gyeol-delivery");
  }
}

export function isAppleMobile() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function inAppBrowser() {
  return /KAKAOTALK|NAVER|Instagram|FBAN|FBAV/i.test(navigator.userAgent);
}

export function browserReady() {
  let timer = 0;
  const deadline = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => reject(new Error("브라우저가 아직 준비되지 않았어요. 새로고침 후 다시 시도해 주세요.")), 15_000);
  });
  return Promise.race([navigator.serviceWorker.ready, deadline]).finally(() => window.clearTimeout(timer));
}

export async function pushRequest(path: string, method: "GET" | "POST" | "DELETE", payload?: object) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(apiBase + "/api/push/" + path, {
      method, signal: controller.signal, cache: "no-store",
      headers: payload ? deviceHeaders() : undefined, body: payload ? JSON.stringify(payload) : undefined,
    });
    if (!response.ok) throw new Error();
    return method === "DELETE" ? null : await response.json();
  } catch {
    throw new Error("응답을 확인하지 못했어요. 연결과 이 기기의 등록 상태를 확인해 주세요.");
  } finally { window.clearTimeout(timer); }
}

// Opening a page must not silently subscribe, send a test push, or undo an opt-out.
async function inspectDevice(): Promise<DeviceState> {
  const standalone = matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone;
  if (!standalone && (isAppleMobile() || new URLSearchParams(location.search).get("ios-guide") === "1")) {
    return { status: "inactive", issue: "ios" };
  }
  if (inAppBrowser() && /android/i.test(navigator.userAgent)) return { status: "inactive", issue: "android" };
  if (!("serviceWorker" in navigator && "Notification" in window && "PushManager" in window)) {
    return { status: "inactive", issue: "unsupported" };
  }
  if (Notification.permission === "denied") return { status: "inactive", issue: "blocked" };
  if (Notification.permission !== "granted") return { status: "inactive" };
  const registration = await browserReady();
  const current = await registration.pushManager.getSubscription();
  if (!current) return { status: "inactive", issue: savedEndpoint() ? "renew" : undefined };
  const result = await pushRequest("subscriptions/status", "POST", { endpoint: current.endpoint });
  if (typeof result?.active !== "boolean" || typeof result.registered !== "boolean" ||
      typeof result.needsRenewal !== "boolean") throw new Error();
  if (result.active && result.registered && !result.needsRenewal) return { status: "active", registered: true };
  return { status: "inactive", issue: "renew", registered: result.registered };
}

export function refreshNotifications() {
  if (writing || pending) return pending;
  const version = ++revision;
  pending = inspectDevice()
    .then(value => { if (revision === version) publish(value); })
    .catch(() => { if (revision === version) publish({ status: "unknown" }); })
    .finally(() => { if (revision === version) pending = undefined; });
  return pending;
}

function onPageShow(event: PageTransitionEvent) {
  if (event.persisted) void refreshNotifications();
}

function onStorage(event: StorageEvent) {
  if (!event.key || event.key === serverKey) void refreshNotifications();
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) {
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", refreshNotifications);
    window.addEventListener("pageshow", onPageShow);
    void refreshNotifications();
  }
  return () => {
    listeners.delete(notify);
    if (!listeners.size) {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", refreshNotifications);
      window.removeEventListener("pageshow", onPageShow);
    }
  };
}

export function useNotificationDevice() {
  return useSyncExternalStore(subscribe, () => snapshot, () => initial);
}

export function useNotificationStatus() {
  return useNotificationDevice().status;
}
