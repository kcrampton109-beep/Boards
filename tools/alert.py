"""Phone alert for one board that is never lost: a failed one is kept and goes out with the board's next notification.

Run from the board's folder: python ../tools/alert.py --board "CBB board" [--title T] [--tags T] [--priority P] [--actions A] <text file>

tools/ntfy.sh does the sending (with its own retries). If it still fails, the text is saved in <board>/board/unsent.json and
committed, because the plays are already marked as announced (notified.json) and no later run would mention them. The next
run, about 30 minutes later, adds it under "MISSED EARLIER" to that run's alert, or sends it alone when there is nothing
new, then deletes the file. Added Dec 17 2026 (owner's request), after a CBB alert was lost on Dec 13.
Not covered: an alert ntfy.sh accepts but never pushes to the phone (see tools/ntfy.sh)."""
import argparse
import datetime as dt
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import time
from zoneinfo import ZoneInfo

KEEP = pathlib.Path("board/unsent.json")
MAX_BYTES = 3900   # ntfy.sh turns a longer message into a file attachment
WAIT = int(os.environ.get("NTFY_WAIT", "5"))


def git(*a, **k):
    return subprocess.run(["git", *a], capture_output=True, text=True, encoding="utf-8", **k)


def load_kept():
    """What is waiting on main right now (this run may have started from an older commit)."""
    if git("fetch", "-q", "origin", "main").returncode == 0:
        r = git("show", f"FETCH_HEAD:./{KEEP.as_posix()}")
        text = r.stdout if r.returncode == 0 else "[]"
    else:
        text = KEEP.read_text(encoding="utf-8") if KEEP.exists() else "[]"
    try:
        return json.loads(text)
    except ValueError:
        return []


def save_kept(items, msg):
    """Commit the waiting list (no file when it is empty) straight onto the latest main, leaving this run's own files alone.
    Other boards push too: when one gets in first, build the commit again on top of it."""
    top = git("rev-parse", "--show-toplevel").stdout.strip()
    path = git("rev-parse", "--show-prefix").stdout.strip() + KEEP.as_posix()
    bot = {"NAME": "github-actions[bot]", "EMAIL": "41898282+github-actions[bot]@users.noreply.github.com"}
    with tempfile.TemporaryDirectory() as d:
        env = {**os.environ, "GIT_INDEX_FILE": str(pathlib.Path(d) / "index"),
               **{f"GIT_{who}_{k}": v for who in ("AUTHOR", "COMMITTER") for k, v in bot.items()}}

        def run(*a, **k):
            r = git("-C", top, *a, env=env, **k)
            if r.returncode:
                raise RuntimeError(f"git {a[0]}: {r.stderr.strip()[:200]}")
            return r.stdout.strip()

        for i in range(1, 6):
            try:
                run("fetch", "-q", "origin", "main")
                base = run("rev-parse", "FETCH_HEAD")
                run("read-tree", base)
                if items:
                    blob = run("hash-object", "-w", "--stdin", input=json.dumps(items, indent=1) + "\n")
                    run("update-index", "--add", "--cacheinfo", f"100644,{blob},{path}")
                else:
                    run("update-index", "--force-remove", path)
                tree = run("write-tree")
                if tree != run("rev-parse", f"{base}^{{tree}}"):
                    run("push", "-q", "origin", f"{run('commit-tree', tree, '-p', base, '-m', msg)}:refs/heads/main")
                return True
            except RuntimeError as e:
                err = e
                time.sleep(i * WAIT)
    print(f"::error title=Phone alert::could not save the list of unsent alerts ({err})")
    return False


def compose(new, kept):
    parts = [new] if new else []
    if kept:
        parts.append("MISSED EARLIER - check the price and start time first")
        parts += [f"[{k['at']}]\n{k['text']}" for k in kept]
    raw = "\n\n".join(parts).encode("utf-8")
    if len(raw) <= MAX_BYTES:
        return raw
    return raw[:MAX_BYTES].decode("utf-8", "ignore").encode("utf-8") + b"\n... more on the board"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--board", required=True)
    ap.add_argument("--title", default="")
    ap.add_argument("--tags", default="")
    ap.add_argument("--priority", default="")
    ap.add_argument("--actions", default="")
    ap.add_argument("text")
    a = ap.parse_args()
    p = pathlib.Path(a.text)
    new = p.read_text(encoding="utf-8").strip() if p.exists() else ""
    kept = load_kept()
    if not new and not kept:
        print("nothing new")
        return 0
    title = (a.title.strip() or a.board) if new else f"{a.board}: missed alert"
    with tempfile.TemporaryDirectory() as d:
        body = pathlib.Path(d) / "body.txt"
        body.write_bytes(compose(new, kept))
        cmd = ["bash", (pathlib.Path(__file__).resolve().parent / "ntfy.sh").as_posix(), "-H", f"Title: {title}"]
        for k, v in (("Tags", a.tags), ("Priority", a.priority or ("" if new else "high")),
                     ("Click", os.environ.get("BOARD_URL", "")), ("Actions", a.actions)):
            if v:
                cmd += ["-H", f"{k}: {v}"]
        sys.stdout.flush()
        ok = subprocess.run(cmd + ["--data-binary", f"@{body.as_posix()}"]).returncode == 0
        if ok:
            print(f"sent: {title}\n" + body.read_text(encoding="utf-8"))
    if ok:
        if kept:
            save_kept([], f"{a.board}: missed alert sent")
        return 0
    if new:
        at = dt.datetime.now(ZoneInfo("America/New_York")).strftime("%a %b %d, %I:%M %p ET").replace(" 0", " ")
        save_kept(kept + [dict(at=at, text=new)], f"{a.board}: alert not sent, kept for the next one")
    return 1


if __name__ == "__main__":
    sys.exit(main())
