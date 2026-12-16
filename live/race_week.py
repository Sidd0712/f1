"""Sends the race-week alert from GitHub Actions (.github/workflows/race-week.yml).

    python -m live.race_week race-week.json
    python -m live.race_week keys     # once: prints a new key pair to paste into the repo settings

race-week.json comes from site/scripts/race-week.ts. The keys live in the repository, not on the laptop:
VAPID_PRIVATE_KEY (secret, the raw private key, base64url) and PUSH_SUBSCRIPTIONS (secret, one device code
per line, as the site's #/preview/alerts page shows it).
"""

import json
import os
import sys

from live.push import parse_subscription

# the VAPID contact must be a mailto: on a real domain (Apple's push service rejects made-up ones);
# the repo owner's GitHub no-reply address is public and never bounces into anyone's inbox
CONTACT = "mailto:145585072+Sidd0712@users.noreply.github.com"


def subscriptions(text):
    codes = [c.strip() for c in (text or "").replace(",", "\n").splitlines() if c.strip()]
    out = []
    for c in codes:
        try:
            out.append(parse_subscription(c))
        except Exception:
            print(f"::warning::skipped a PUSH_SUBSCRIPTIONS line that isn't a device code ({c[:12]}…)")
    return out


def main(path, env=None, push=None):
    env = os.environ if env is None else env
    with open(path) as f:
        plan = json.load(f)
    alert = plan.get("alert")
    if not plan.get("send") or not alert:
        print("Not race week; nothing to send.")
        return 0
    key, subs = env.get("VAPID_PRIVATE_KEY", "").strip(), subscriptions(env.get("PUSH_SUBSCRIPTIONS", ""))
    if not key or not subs:
        print("::warning::Race week, but VAPID_PRIVATE_KEY or PUSH_SUBSCRIPTIONS isn't set, so no alert went out.")
        return 0
    if push is None:
        from pywebpush import webpush as push
    sent = 0
    for sub in subs:
        host = sub["endpoint"].split("/")[2]
        try:
            push(sub, json.dumps(alert), vapid_private_key=key, vapid_claims={"sub": env.get("VAPID_CONTACT") or CONTACT}, ttl=24 * 3600)
            sent += 1
        except Exception as e:  # pywebpush raises WebPushException; a 404/410 means the device dropped it
            status = getattr(getattr(e, "response", None), "status_code", None)
            gone = " The device unsubscribed: set it up again on #/preview/alerts." if status in (404, 410) else ""
            print(f"::warning::push to {host} failed ({status or e}).{gone}")
    print(f"Sent \"{alert['title']}\" to {sent} of {len(subs)} device(s).")
    return 0 if sent else 1


def new_keys():
    """A fresh VAPID pair: the private key raw (base64url, as pywebpush takes it), the public key as browsers want it."""
    import base64

    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    b64 = lambda b: base64.urlsafe_b64encode(b).rstrip(b"=").decode()
    k = ec.generate_private_key(ec.SECP256R1())
    pub = k.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    return b64(k.private_numbers().private_value.to_bytes(32, "big")), b64(pub)


if __name__ == "__main__":
    if sys.argv[1:] == ["keys"]:
        private, public = new_keys()
        print(f"VAPID_PUBLIC_KEY (repository variable): {public}\nVAPID_PRIVATE_KEY (repository secret):  {private}")
        sys.exit(0)
    sys.exit(main(sys.argv[1]))
