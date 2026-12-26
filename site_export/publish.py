"""Put a finished export into the site data folder on the Volume, quickly and without ever leaving a gap.

Every file operation on a Volume is a network round trip, so deleting and rewriting about 2,000 small files one at a
time was most of the export's run time. This copies only what changed since the last export, several files at once.

What the last export wrote is remembered in manifest.json ({path: content hash}) inside the folder itself. It is taken
away before the first change and written back at the very end, so a run that dies half way is followed by a full copy.
index.json goes last of the data files: the site is never pointed at race files that aren't there yet.
"""

import hashlib
import json
import shutil
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

MANIFEST = "manifest.json"
LAST = "index.json"
WORKERS = 16


def _retry(fn, *args, tries=3, wait=2):
    for attempt in range(tries):
        try:
            return fn(*args)
        except OSError:
            if attempt == tries - 1:
                raise
            time.sleep(wait * (attempt + 1))


def copy_many(pairs, workers=WORKERS):
    """Copy (source, destination) files at the same time. The first failure is raised once the running copies end."""
    pairs = [(Path(a), Path(b)) for a, b in pairs]
    with ThreadPoolExecutor(workers) as pool:
        list(pool.map(lambda d: d.mkdir(parents=True, exist_ok=True), {b.parent for _, b in pairs}))
        list(pool.map(lambda p: _retry(shutil.copyfile, *p), pairs))
    return len(pairs)


def _files(root):
    return {p.relative_to(root).as_posix(): p for p in Path(root).rglob("*") if p.is_file()}


def _last_export(dst):
    try:
        m = json.loads((dst / MANIFEST).read_text(encoding="utf8"))
        return m if isinstance(m, dict) else None
    except (OSError, ValueError):
        return None


def sync(src, dst, workers=WORKERS):
    """Make dst hold exactly what src holds. Returns how many files were copied, removed and left alone."""
    src, dst = Path(src), Path(dst)
    new = {k: hashlib.sha1(p.read_bytes()).hexdigest() for k, p in _files(src).items() if k != MANIFEST}
    old = _last_export(dst)
    if old is None:  # first run, or the last one didn't finish: trust nothing, copy everything
        old = dict.fromkeys(_files(dst)) if dst.is_dir() else {}
    changed = [k for k, h in new.items() if old.get(k) != h]
    gone = [k for k in old if k not in new and k != MANIFEST]
    dst.mkdir(parents=True, exist_ok=True)
    if changed or gone:
        _retry(lambda: (dst / MANIFEST).unlink(missing_ok=True))
        copy_many([(src / k, dst / k) for k in changed if k != LAST], workers)
        if LAST in changed:
            copy_many([(src / LAST, dst / LAST)])
        with ThreadPoolExecutor(workers) as pool:
            list(pool.map(lambda k: _retry(lambda: (dst / k).unlink(missing_ok=True)), gone))
        _retry(lambda: (dst / MANIFEST).write_text(json.dumps(new, separators=(",", ":")), encoding="utf8"))
    return dict(copied=len(changed), removed=len(gone), same=len(new) - len(changed))
