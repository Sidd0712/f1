import base64
import json

from live import race_week


def code(endpoint="https://push.example/abc"):
    sub = {"endpoint": endpoint, "keys": {"p256dh": "x", "auth": "y"}}
    return base64.urlsafe_b64encode(json.dumps(sub).encode()).rstrip(b"=").decode()


def plan(tmp_path, send=True):
    p = tmp_path / "rw.json"
    p.write_text(json.dumps({"send": send, "alert": {"title": "Bahrain Grand Prix, race in 3 days", "body": "b", "url": "u", "tag": "t"}}))
    return str(p)


def test_sends_to_every_device(tmp_path):
    calls = []
    env = {"VAPID_PRIVATE_KEY": "k", "PUSH_SUBSCRIPTIONS": f"{code()}\n\n{code('https://web.push.apple.com/x')}\n"}
    assert race_week.main(plan(tmp_path), env, lambda sub, data, **kw: calls.append((sub["endpoint"], json.loads(data)["title"], kw["ttl"]))) == 0
    assert [c[0] for c in calls] == ["https://push.example/abc", "https://web.push.apple.com/x"]
    assert calls[0][1].startswith("Bahrain") and calls[0][2] == 86400


def test_quiet_outside_race_week(tmp_path):
    calls = []
    assert race_week.main(plan(tmp_path, send=False), {"VAPID_PRIVATE_KEY": "k", "PUSH_SUBSCRIPTIONS": code()}, lambda *a, **k: calls.append(a)) == 0
    assert calls == []


def test_missing_keys_warn_but_dont_fail(tmp_path, capsys):
    assert race_week.main(plan(tmp_path), {}, lambda *a, **k: None) == 0
    assert "isn't set" in capsys.readouterr().out


def test_bad_lines_skipped_and_all_failing_is_an_error(tmp_path, capsys):
    def boom(*a, **k):
        raise RuntimeError("410 Gone")

    env = {"VAPID_PRIVATE_KEY": "k", "PUSH_SUBSCRIPTIONS": f"not-a-code\n{code()}"}
    assert race_week.main(plan(tmp_path), env, boom) == 1
    out = capsys.readouterr().out
    assert "skipped" in out and "failed" in out


def test_new_keys_work_with_pywebpush_format():
    import base64

    private, public = race_week.new_keys()
    pad = lambda s: base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))
    assert len(pad(private)) == 32 and len(pad(public)) == 65 and pad(public)[0] == 4
