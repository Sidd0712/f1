import json

import pytest

from site_export import publish as pb


def put(root, files):
    for k, v in files.items():
        (root / k).parent.mkdir(parents=True, exist_ok=True)
        (root / k).write_text(v, encoding="utf8")


def held(root):
    return {k: p.read_text(encoding="utf8") for k, p in pb._files(root).items() if k != pb.MANIFEST}


A = {"index.json": "1", "podium.json": "p", "races/2026-01/meta.json": "m", "races/2026-01/laps-0.json": "l"}


def test_first_run_replaces_an_old_folder(tmp_path):
    src, dst = tmp_path / "src", tmp_path / "dst"
    put(src, A)
    put(dst, {"index.json": "old", "races/2020-01/meta.json": "stale"})
    assert pb.sync(src, dst) == dict(copied=4, removed=1, same=0)
    assert held(dst) == A


def test_only_changes_are_copied(tmp_path, monkeypatch):
    src, dst = tmp_path / "src", tmp_path / "dst"
    put(src, A)
    pb.sync(src, dst)
    put(src, {"index.json": "2", "races/2026-02/meta.json": "n"})
    (src / "podium.json").unlink()
    done, real = [], pb.shutil.copyfile
    monkeypatch.setattr(pb.shutil, "copyfile", lambda a, b: (done.append(b.relative_to(dst).as_posix()), real(a, b)))
    assert pb.sync(src, dst) == dict(copied=2, removed=1, same=2)
    assert done == ["races/2026-02/meta.json", "index.json"]  # the index only once the race files are there
    assert held(dst) == held(src)
    assert pb.sync(src, dst) == dict(copied=0, removed=0, same=4)


def test_a_failed_run_is_followed_by_a_full_copy(tmp_path, monkeypatch):
    src, dst = tmp_path / "src", tmp_path / "dst"
    put(src, A)
    pb.sync(src, dst)
    put(src, {"index.json": "2", "podium.json": "q"})
    monkeypatch.setattr(pb.time, "sleep", lambda s: None)
    with monkeypatch.context() as m:
        m.setattr(pb.shutil, "copyfile", lambda a, b: (_ for _ in ()).throw(OSError("volume")))
        with pytest.raises(OSError):
            pb.sync(src, dst)
    assert held(dst) == A  # the last good export is still whole
    assert pb.sync(src, dst)["copied"] == 4
    assert held(dst) == held(src)


def test_a_broken_manifest_means_a_full_copy(tmp_path):
    src, dst = tmp_path / "src", tmp_path / "dst"
    put(src, A)
    pb.sync(src, dst)
    (dst / pb.MANIFEST).write_text("{", encoding="utf8")
    assert pb.sync(src, dst)["copied"] == 4
    assert set(json.loads((dst / pb.MANIFEST).read_text())) == set(A)
