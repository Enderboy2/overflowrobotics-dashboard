"use client";

import * as React from "react";
import { Bell, BellOff, Smartphone } from "lucide-react";
import { Button, Toggle, useToast } from "./ui";
import { pushPublicKey, removePushSubscription, savePushSubscription, setEmailMeetings, testPush } from "@/lib/actions/push";

function keyBytes(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

type State = "unsupported" | "ios-install" | "denied" | "off" | "on" | "loading";

export function usePush() {
  const [state, setState] = React.useState<State>("loading");
  const check = React.useCallback(async () => {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return setState(ios && !standalone ? "ios-install" : "unsupported");
    if (Notification.permission === "denied") return setState("denied");
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    setState(sub ? "on" : "off");
  }, []);
  React.useEffect(() => {
    check();
  }, [check]);
  const enable = async () => {
    setState("loading");
    try {
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState(perm === "denied" ? "denied" : "off");
      const k = await pushPublicKey();
      if (!k.ok) throw new Error(k.error);
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(k.data) });
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const ua = navigator.userAgent;
      const device = /iphone|ipad/i.test(ua) ? "iPhone / iPad" : /android/i.test(ua) ? "Android" : /mac/i.test(ua) ? "Mac" : /windows/i.test(ua) ? "Windows" : "Browser";
      const r = await savePushSubscription({ endpoint: json.endpoint, keys: json.keys, device });
      if (!r.ok) throw new Error(r.error);
      setState("on");
      return true;
    } catch (e) {
      console.error(e);
      await check();
      throw e;
    }
  };
  const disable = async () => {
    const reg = await navigator.serviceWorker.getRegistration("/sw.js");
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await removePushSubscription(sub.endpoint);
      await sub.unsubscribe();
    }
    setState("off");
  };
  return { state, enable, disable };
}

export function NotificationSettings({ emailMeetings }: { emailMeetings: boolean }) {
  const toast = useToast();
  const { state, enable, disable } = usePush();
  const [email, setEmail] = React.useState(emailMeetings);
  return (
    <div className="space-y-5 p-4">
      <div>
        <div className="mb-1 flex items-center gap-2 text-[13px] font-medium">
          <Smartphone className="size-4 text-muted" />
          Push notifications on this device
        </div>
        <p className="mb-3 text-xs text-muted">Meeting reminders, invites, assignments, mentions and approvals pop up on your phone or computer, even when the dashboard is closed. Turn it on separately on each device you use.</p>
        {state === "on" ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => testPush().then((r) => toast(r.ok ? "Test sent. It should arrive in a few seconds." : (r.error ?? "Failed"), r.ok ? undefined : "error"))}>
              <Bell />
              Send a test
            </Button>
            <Button size="sm" variant="ghost" onClick={() => disable().then(() => toast("Push turned off on this device"))}>
              <BellOff />
              Turn off here
            </Button>
          </div>
        ) : state === "off" ? (
          <Button size="sm" variant="primary" onClick={() => enable().then(() => toast("Push notifications are on"), () => toast("Couldn't turn on notifications in this browser.", "error"))}>
            <Bell />
            Turn on notifications
          </Button>
        ) : state === "ios-install" ? (
          <p className="rounded-md bg-surface-2 px-3 py-2 text-[13px]">On iPhone, first add the dashboard to your Home Screen: tap the Share button in Safari, then “Add to Home Screen”. Open it from there and come back to this page.</p>
        ) : state === "denied" ? (
          <p className="rounded-md bg-surface-2 px-3 py-2 text-[13px]">Notifications are blocked for this site. Allow them in your browser&apos;s site settings (the icon left of the address bar), then reload.</p>
        ) : state === "unsupported" ? (
          <p className="text-[13px] text-subtle">This browser doesn&apos;t support push notifications.</p>
        ) : (
          <p className="text-[13px] text-subtle">Checking…</p>
        )}
      </div>
      <div className="border-t border-line pt-4">
        <Toggle
          checked={email}
          onChange={(v) => {
            setEmail(v);
            setEmailMeetings(v).then((r) => !r.ok && toast(r.error ?? "Failed", "error"));
          }}
          label="Email me meeting invites and reminders (adds them to my calendar)"
        />
      </div>
    </div>
  );
}

/** Small prompt shown on Home until push is on (dismissible). */
export function PushPrompt() {
  const { state, enable } = usePush();
  const toast = useToast();
  const [hidden, setHidden] = React.useState(true);
  React.useEffect(() => {
    try {
      setHidden(localStorage.getItem("push-prompt-dismissed") === "1");
    } catch {
      setHidden(false);
    }
  }, []);
  if (hidden || (state !== "off" && state !== "ios-install")) return null;
  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem("push-prompt-dismissed", "1");
    } catch {}
  };
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3">
      <Bell className="size-4 text-accent" />
      <span className="min-w-0 flex-1 text-[13px]">{state === "ios-install" ? "Add the dashboard to your Home Screen (Share → Add to Home Screen) to get meeting reminders as notifications." : "Get meeting reminders and mentions as notifications on this device."}</span>
      {state === "off" && (
        <Button size="sm" variant="primary" onClick={() => enable().then(() => toast("Notifications are on"), () => toast("Couldn't turn on notifications in this browser.", "error"))}>
          Turn on
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={dismiss}>
        Not now
      </Button>
    </div>
  );
}
