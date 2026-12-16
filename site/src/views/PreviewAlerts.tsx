import { useState } from "react";

const b64 = (s: string) => btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const keyBytes = (k: string) => Uint8Array.from(atob(k.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (k.length % 4)) % 4)), (c) => c.charCodeAt(0));

/**
 * One-time setup for the race-week alert on a phone. There's no server to hold subscriptions: the page shows
 * this device's code, and it goes in the repository's PUSH_SUBSCRIPTIONS secret, one code per line, where the
 * weekly GitHub Actions run reads it.
 */
export function PreviewAlerts({ vapidKey = import.meta.env.VITE_VAPID_PUBLIC_KEY }: { vapidKey?: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const supported = typeof navigator !== "undefined" && "serviceWorker" in navigator && typeof window !== "undefined" && "PushManager" in window;

  const go = async () => {
    setMsg(null);
    try {
      const reg = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
      await navigator.serviceWorker.ready;
      if ((await Notification.requestPermission()) !== "granted") return setMsg("Notifications are blocked for this site. Allow them in the browser's site settings, then try again.");
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey!) }));
      const j = sub.toJSON();
      setCode(b64(JSON.stringify({ endpoint: j.endpoint, keys: j.keys })));
    } catch (e) {
      setMsg(`Couldn't turn on alerts: ${(e as Error).message}`);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code!);
      setCopied(true);
    } catch {
      setMsg("Couldn't copy. Select the code and copy it by hand.");
    }
  };

  return (
    <section className="brief">
      <article className="wrapx br br-setup">
        <h1>Race-week alerts</h1>
        <p className="br-lede">Each race week, on Thursday morning, this device gets the favourite, the odds and one thing worth watching. Tapping it opens the brief.</p>
        {!vapidKey ? (
          <p className="br-note">Alerts aren't set up for this site yet: the build has no VAPID_PUBLIC_KEY.</p>
        ) : !supported ? (
          <p className="br-note">This browser can't receive web alerts. On iPhone, add this site to your Home Screen first (Share, then Add to Home Screen) and open it from there.</p>
        ) : !code ? (
          <button className="btn" onClick={go}>Turn on alerts</button>
        ) : (
          <>
            <p>Alerts are on for this device. Add its code to the repository's <b>PUSH_SUBSCRIPTIONS</b> secret, one code per line, so the weekly run can reach it.</p>
            <textarea className="br-code" readOnly value={code} rows={4} onFocus={(e) => e.currentTarget.select()} aria-label="This device's alert code" />
            <div className="br-row">
              <button className="btn" onClick={copy}>{copied ? "Copied" : "Copy code"}</button>
              <a className="ghost" href="https://github.com/Sidd0712/f1/settings/secrets/actions" target="_blank" rel="noreferrer">Open repository secrets</a>
            </div>
          </>
        )}
        {msg && <p className="br-note" role="alert">{msg}</p>}
      </article>
    </section>
  );
}
