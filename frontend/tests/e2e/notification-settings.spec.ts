import { expect, test, type Page } from "@playwright/test";

async function mockDevice(page: Page, permission: NotificationPermission, enrolled = false) {
  await page.addInitScript(({ permission, enrolled }) => {
    Object.defineProperty(navigator, "userAgent", { configurable: true, value: "Desktop regression browser" });
    Object.defineProperty(navigator, "platform", { configurable: true, value: "test" });
    const state = {
      permission,
      async requestPermission() { state.permission = "granted"; return state.permission; },
    };
    Object.defineProperty(window, "Notification", { configurable: true, value: state });
    Object.defineProperty(window, "PushManager", { configurable: true, value: {} });
    const subscription = {
      endpoint: "https://notifications.invalid/mock",
      options: { applicationServerKey: new Uint8Array([1, 2, 3]).buffer },
      toJSON: () => ({ keys: {} }),
      async unsubscribe() { enrolled = false; return true; },
    };
    const registration = {
      async update() {},
      pushManager: {
        async getSubscription() { return enrolled ? subscription : null; },
        async subscribe() { enrolled = true; return subscription; },
      },
    };
    const serviceWorker = Object.assign(new EventTarget(), {
      ready: Promise.resolve(registration),
      async register() { return registration; },
      async getRegistration() { return registration; },
    });
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: serviceWorker });
  }, { permission, enrolled });
}

async function pushRoutes(page: Page, active = false, registered = active) {
  const calls: string[] = [];
  await page.route("**/api/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/reader/preferences") return route.fulfill({ json: { categories: "경제,금융", digestSize: "standard", consent: true } });
    if (!path.startsWith("/api/push/")) return route.fulfill({ status: 404 });
    const request = route.request();
    calls.push(request.method() + " " + path.slice("/api/push/".length));
    if (path.endsWith("/public-key")) return route.fulfill({ json: { enabled: true, publicKey: "AQID" } });
    if (path.endsWith("/status")) return route.fulfill({ json: { registered, active, needsRenewal: registered && !active } });
    if (path.endsWith("/test")) return route.fulfill({ json: { delivered: active } });
    if (path.endsWith("/subscriptions")) {
      if (request.method() === "DELETE") {
        active = registered = false;
        return route.fulfill({ status: 204 });
      }
      expect(request.postDataJSON()).toMatchObject({ timezone: "Asia/Seoul", deliveryHour: 7, deliveryMinute: 30 });
      active = registered = true;
      return route.fulfill({ status: 201, json: { subscribed: true } });
    }
    return route.fulfill({ status: 400 });
  });
  return calls;
}

test("device registration, explicit test, cancellation and sign-up are distinct actions", async ({ page }) => {
  await mockDevice(page, "default");
  const calls = await pushRoutes(page);
  await page.goto("/preferences/#notifications");
  const device = page.locator("#notifications");
  await expect(device).toContainText("미등록");
  const subscribe = device.getByRole("button", { name: "무료 알림 받기" });
  await expect(subscribe).toBeEnabled();
  await subscribe.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect(device).toContainText("등록됨");
  expect(calls.filter(name => name === "POST subscriptions")).toHaveLength(1);
  expect(calls).not.toContain("POST test");
  await device.getByRole("button", { name: "테스트 알림 보내기" }).click();
  await expect(device).toContainText("테스트 알림을 보냈어요");
  await device.getByRole("button", { name: "알림 해지" }).click();
  await expect(device).toContainText("해지했어요");
  await expect(subscribe).toBeEnabled();
  expect(calls).toContain("DELETE subscriptions");
  await subscribe.click();
  await expect(device).toContainText("등록됨");
  expect(calls.filter(name => name === "POST subscriptions")).toHaveLength(2);
  expect(calls.filter(name => name === "POST test")).toHaveLength(1);
});

test("inactive saved endpoint cannot reactivate itself on page open", async ({ page }) => {
  await mockDevice(page, "granted", true);
  const calls = await pushRoutes(page, false, true);
  await page.goto("/preferences/");
  const device = page.locator("#notifications");
  await expect(device).toContainText("재등록 필요");
  expect(calls).not.toContain("POST subscriptions");
  await device.getByRole("button", { name: "알림 다시 등록" }).click();
  await expect(device).toContainText("등록됨");
  expect(calls.filter(call => call === "POST subscriptions")).toHaveLength(1);
});

test("a failed device lookup is not reported as inactive and can be retried", async ({ page }) => {
  await mockDevice(page, "granted", true);
  await pushRoutes(page, true);
  await page.route("**/api/push/subscriptions/status", route => route.fulfill({ status: 503 }));
  await page.goto("/preferences/");
  const device = page.locator("#notifications");
  await expect(device).toContainText("등록 확인 필요");
  await expect(device.getByRole("button", { name: "무료 알림 받기" })).toHaveCount(0);
  await page.unroute("**/api/push/subscriptions/status");
  await device.getByRole("button", { name: "상태 다시 확인" }).click();
  await expect(device).toContainText("등록됨");
});

test("blocked permission explains recovery and the iPhone entry explains installation", async ({ page }) => {
  const calls = await pushRoutes(page);
  await mockDevice(page, "denied");
  await page.goto("/preferences/#notifications");
  const device = page.locator("#notifications");
  await expect(device).toContainText("권한 차단");
  await expect(device).toContainText("사이트 설정");
  await page.goto("/preferences/?ios-guide=1#notifications");
  await expect(device).toContainText("홈 화면에 추가");
  await expect(device).toContainText("Safari");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(calls).toEqual([]);
});

test("server refusal during unsubscribe keeps registration and offers retry", async ({ page }) => {
  await mockDevice(page, "granted", true);
  const calls = await pushRoutes(page, true);
  await page.route("**/api/push/subscriptions", route => route.fulfill({ status: 503 }), { times: 1 });
  await page.goto("/preferences/#notifications");
  const device = page.locator("#notifications");
  const stop = device.getByRole("button", { name: "알림 해지" });
  await stop.click();
  await expect(device).toContainText("응답을 확인하지 못했어요");
  await expect(device).toContainText("등록됨");
  await expect(stop).toBeEnabled();
  await stop.click();
  await expect(device).toContainText("해지했어요");
  expect(calls).not.toContain("POST subscriptions");
});
