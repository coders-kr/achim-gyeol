"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import { deviceHeaders } from "@/lib/device";
import { nextAlertLabel } from "@/lib/edition";
import {
  beginNotificationChange, browserReady, finishNotificationChange, inAppBrowser, isAppleMobile, pushRequest,
  refreshNotifications, rememberEndpoint, savedEndpoint, useNotificationDevice,
} from "@/lib/notification-status";
import styles from "./PreferenceCenter.module.css";

export { useNotificationStatus } from "@/lib/notification-status";

type Action = "subscribe" | "stop" | "test";
type Props = { disabled: boolean; onBusy: (busy: boolean) => void; onRegistered: () => void };

export function PushControls({ disabled, onBusy, onRegistered }: Props) {
  const { status, issue, registered } = useNotificationDevice();
  const [working, setWorking] = useState<Action>();
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [next, setNext] = useState("");
  const active = status === "active";

  useEffect(() => {
    const update = () => setNext(nextAlertLabel());
    const first = window.setTimeout(update, 0);
    const interval = window.setInterval(update, 30_000);
    window.addEventListener("focus", update);
    return () => { window.clearTimeout(first); window.clearInterval(interval); window.removeEventListener("focus", update); };
  }, []);

  async function run(action: Action) {
    if (working || disabled || !beginNotificationChange()) return;
    onBusy(true);
    setWorking(action);
    setFeedback("");
    let result: "active" | "inactive" | undefined;
    try {
      try { deviceHeaders(); } catch { throw new Error("기기 저장소를 허용한 뒤 다시 시도해 주세요."); }
      if (action === "subscribe") {
        const endpoint = await register(issue === "renew" && !!registered);
        result = "active";
        onRegistered();
        try {
          rememberEndpoint(endpoint);
          setFeedback("등록을 마쳤어요. 테스트를 눌러 이 기기에서 알림이 오는지 확인해 보세요.");
        } catch { setFeedback("등록했지만 이 기기에 연결 정보를 저장하지 못했어요. 저장소 설정을 확인해 주세요."); }
      } else if (action === "test") {
        const subscription = await (await browserReady()).pushManager.getSubscription();
        if (!subscription) throw new Error("연결된 기기를 찾지 못했어요. 다시 등록해 주세요.");
        const receipt = await pushRequest("test", "POST", { endpoint: subscription.endpoint });
        if (receipt?.delivered !== true) throw new Error("테스트 요청이 전달되지 않았어요. 기기 권한과 등록 상태를 확인해 주세요.");
        result = "active";
        setFeedback("테스트 알림을 보냈어요. 이 기기의 알림 센터를 확인해 주세요.");
      } else {
        const subscription = await (await browserReady()).pushManager.getSubscription();
        const endpoint = subscription?.endpoint || savedEndpoint();
        if (!endpoint) throw new Error("기기의 연결 정보를 확인하지 못했어요. 새로고침 후 다시 시도해 주세요.");
        await pushRequest("subscriptions", "DELETE", { endpoint });
        result = "inactive";
        try {
          rememberEndpoint(null);
          if (subscription && !(await subscription.unsubscribe())) throw new Error();
          setFeedback("이 기기의 알림을 해지했어요. 언제든지 다시 등록할 수 있어요.");
        } catch { setFeedback("발송을 중단했지만 기기 연결을 지우지 못했어요. 브라우저의 알림 설정을 확인해 주세요."); }
      }
    } catch (error) {
      setFeedback(error instanceof Error && !(error instanceof DOMException)
        ? error.message : "알림 설정을 변경하지 못했어요. 기기 권한과 인터넷 연결을 확인해 주세요.");
    } finally {
      finishNotificationChange(result);
      onBusy(false);
      setWorking(undefined);
    }
  }

  const locked = disabled || Boolean(working) || refreshing;
  const label = status === "checking" ? "등록 상태 확인 중" : status === "unknown" ? "등록 확인 필요"
    : active ? "등록됨" : issue === "blocked" ? "권한 차단" : issue === "renew" ? "재등록 필요" : "미등록";

  return <section className={styles.notifications} id="notifications" tabIndex={-1} aria-labelledby="notification-title"
    aria-busy={!next || status === "checking"}>
    <header><h2 id="notification-title">이 기기의 알림</h2><strong aria-live="polite">{label}</strong></header>
    <p className="schedule-preference">평일 <time dateTime="07:30">오전 7시 30분</time> <span>(한국 시간)</span></p>
    {next && <p>{active ? "다음 알림" : "다음 정기 발송"} · {next}</p>}
    {issue === "ios" ? <IosInstallGuide /> : issue === "android" ?
      <p>앱 안에서는 등록할 수 없어요. <a href={buildAndroidBrowserHref()}>외부 브라우저에서 열기</a></p> :
      issue === "unsupported" ? <p>현재 브라우저는 알림을 지원하지 않아요. 최신 Chrome, Edge 또는 Safari에서 열어 주세요.</p>
        : <>
          {issue === "blocked" && <p>{permissionHelp()}</p>}
          {issue === "renew" && <p>이 기기의 알림 연결이 끊어졌어요. 받으려면 다시 등록해 주세요.</p>}
          {status === "unknown" && <p>연결 상태를 확인할 수 없어요. 인터넷 연결과 브라우저 설정을 확인해 주세요.</p>}
          {status === "inactive" && !issue && <p>등록을 누른 뒤 브라우저에서 알림을 허용해 주세요.</p>}
          <div className={styles.controls}>
            {issue === "blocked" || status === "unknown"
              ? <button type="button" disabled={locked} onClick={async () => {
                setFeedback("");
                setRefreshing(true);
                try { await refreshNotifications(); } finally { setRefreshing(false); }
              }}>{refreshing ? "확인 중…" : "상태 다시 확인"}</button>
              : status !== "checking" && !active && <button type="button" disabled={locked} onClick={() => void run("subscribe")}>
                {working === "subscribe" ? "등록 중…" : issue === "renew" ? "알림 다시 등록" : "무료 알림 받기"}
              </button>}
            {active && <button type="button" disabled={locked} onClick={() => void run("test")}>{working === "test" ? "보내는 중…" : "테스트 알림 보내기"}</button>}
            {registered && <button type="button" disabled={locked} onClick={() => void run("stop")}>{working === "stop" ? "해지 중…" : "알림 해지"}</button>}
          </div>
        </>}
    {feedback && <p className={styles.feedback} aria-live="polite">{feedback}</p>}
  </section>;
}

async function register(renew: boolean) {
  if (Notification.permission !== "granted" && await Notification.requestPermission() !== "granted") {
    throw new Error("알림 권한을 받지 못했어요. 브라우저에서 허용한 후 다시 등록해 주세요.");
  }
  const config = await pushRequest("public-key", "GET");
  if (config?.enabled !== true || typeof config.publicKey !== "string" || !config.publicKey) {
    throw new Error("알림 서비스가 잠시 중단됐어요. 잠시 후 다시 시도해 주세요.");
  }
  const { pushManager } = await browserReady();
  let subscription = await pushManager.getSubscription();
  if (subscription && (renew || !subscriptionUsesKey(subscription, config.publicKey))) {
    if (!(await subscription.unsubscribe())) throw new Error("기존 연결을 갱신하지 못했어요. 브라우저를 다시 열어 주세요.");
    subscription = null;
  }
  subscription ??= await pushManager.subscribe({
    userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(config.publicKey),
  });
  const receipt = await pushRequest("subscriptions", "POST", {
    endpoint: subscription.endpoint, keys: subscription.toJSON().keys,
    timezone: "Asia/Seoul", deliveryHour: 7, deliveryMinute: 30,
  });
  if (receipt?.subscribed !== true) throw new Error("등록 결과를 확인하지 못했어요. 이 기기의 등록 상태를 다시 확인해 주세요.");
  return subscription.endpoint;
}

function permissionHelp() {
  if (isAppleMobile()) return "아이폰 설정에서 알림 → 아침결 → 알림 허용을 켠 뒤 홈 화면에서 다시 열어 주세요.";
  if (/SamsungBrowser/i.test(navigator.userAgent)) return "삼성 인터넷 설정의 사이트 및 다운로드 → 알림에서 아침결을 허용해 주세요.";
  return "브라우저의 사이트 설정에서 아침결 알림을 허용하고, 기기 설정에서도 브라우저의 알림을 켜 주세요.";
}

function IosInstallGuide() {
  const [copied, setCopied] = useState(false);
  const safari = /Safari/i.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(navigator.userAgent) && !inAppBrowser();

  async function copyAddress() {
    const target = new URL(location.href);
    target.search = "?ios-guide=1";
    target.hash = "notifications";
    try {
      await navigator.clipboard.writeText(target.toString());
      setCopied(true);
    } catch { window.prompt("아래 주소를 복사해 Safari 주소창에 붙여넣으세요.", target.toString()); }
  }

  return <div className={styles.ios}>
    <h3>아이폰에서 알림 받기</h3>
    {!safari && <><p>먼저 주소를 복사해 Safari에서 열어 주세요.</p>
      <button type="button" onClick={() => void copyAddress()}>{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? "주소 복사됨" : "주소 복사"}</button></>}
    <ol>
      <li>Safari의 공유 메뉴에서 <b>홈 화면에 추가</b>를 선택하세요.</li>
      <li>웹 앱으로 열기를 켜고 <b>추가</b>를 누르세요.</li>
      <li>홈 화면의 아침결에서 <b>무료 알림 받기</b>를 누르고 허용하세요.</li>
    </ol>
    <details><summary>설치 화면으로 보기</summary>
      <Image src="/iphone-pwa-guide.png" width={864} height={1792}
        alt="Safari 더 보기 메뉴에서 홈 화면에 추가를 찾아 추가 버튼을 누르는 순서" />
    </details>
  </div>;
}

function urlBase64ToUint8Array(value: string) {
  const padding = "=".repeat((4 - value.length % 4) % 4);
  const raw = window.atob((value + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((character) => character.charCodeAt(0)));
}

function subscriptionUsesKey(subscription: PushSubscription, publicKey: string) {
  const applicationServerKey = subscription.options.applicationServerKey;
  if (!applicationServerKey) return false;
  const current = new Uint8Array(applicationServerKey);
  const expected = urlBase64ToUint8Array(publicKey);
  return current.length === expected.length && current.every((value, index) => value === expected[index]);
}

function buildAndroidBrowserHref() {
  const target = new URL(window.location.href);
  target.searchParams.set("subscribe", "1");
  target.hash = "";
  const destination = `${target.host}${target.pathname}${target.search}`;
  return `intent://${destination}#Intent;scheme=https;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;S.browser_fallback_url=${encodeURIComponent(target.toString())};end`;
}
