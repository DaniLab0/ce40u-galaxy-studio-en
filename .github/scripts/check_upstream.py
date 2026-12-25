#!/usr/bin/env python3
"""Read-only upstream update checker for https://ce40u.michong.vip/.

Checks /api/releases metadata (never downloads raw .bin firmware files) and
SHA-256 hashes of all frontend HTML/JS/CSS assets against a committed JSON
baseline so fresh conversations can detect updates with minimal token usage.

Exit codes:
  0  No upstream updates detected (or --write-baseline succeeded).
  2  Upstream updates detected (compact summary printed to stdout).
  1  Network or parse error.
"""

import argparse
import hashlib
import json
import os
import re
import sys
import urllib.request

BASE_URL = "https://ce40u.michong.vip/"
DEFAULT_BASELINE = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
    "upstream-hashes.json",
)
SEED_FILES = ["index.html", "app.js", "advanced-calibration.js"]
IMPORT_RE = re.compile(
    r"""(?:from\s+|import\s*\(\s*|src=|href=)['"]\.?/?([A-Za-z0-9_.-]+\.(?:js|css))(?:\?[^'"]*)?['"]"""
)


def fetch_bytes(path: str, timeout: int = 12) -> bytes:
    req = urllib.request.Request(
        BASE_URL + path, headers={"Cache-Control": "no-cache"}
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def fetch_releases() -> dict:
    raw = json.loads(fetch_bytes("api/releases").decode("utf-8"))
    catalog = json.loads(raw["catalog"])
    releases = {}
    for item in catalog.get("releases", []):
        key = f"{item.get('model')}:{item.get('family')}:{item.get('version')}"
        releases[key] = {
            "model": item.get("model"),
            "family": item.get("family"),
            "version": item.get("version"),
            "size": item.get("size"),
            "prevBuilds": len(item.get("previousBuilds", [])),
            "sha12": (item.get("sha256") or "")[:12],
            "notes": item.get("notes") or "",
        }
    return dict(sorted(releases.items()))


def fetch_frontend_hashes(known_files: list[str]) -> dict:
    queue = sorted(set(SEED_FILES + known_files))
    seen = set()
    files = {}
    while queue:
        fn = queue.pop(0)
        if fn in seen or fn.startswith(("http", "//", "/")):
            continue
        seen.add(fn)
        try:
            body = fetch_bytes(fn, timeout=10)
        except Exception:
            continue
        files[fn] = {
            "size": len(body),
            "sha256": hashlib.sha256(body).hexdigest(),
        }
        if fn.endswith((".js", ".html", ".css")):
            text = body.decode("utf-8", errors="ignore")
            for match in IMPORT_RE.findall(text):
                if match not in seen:
                    queue.append(match)
    return dict(sorted(files.items()))


def load_baseline(path: str) -> dict:
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def save_baseline(path: str, data: dict) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False, sort_keys=True)
        f.write("\n")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--baseline", default=DEFAULT_BASELINE)
    parser.add_argument("--write-baseline", action="store_true")
    parser.add_argument("--commit", default=None, help="Optional repo commit label")
    args = parser.parse_args()

    old = load_baseline(args.baseline) if os.path.exists(args.baseline) else {}
    known_files = list(old.get("files", {}).keys())

    releases = fetch_releases()
    files = fetch_frontend_hashes(known_files)
    if not files or not releases:
        print("ERROR: Upstream returned empty releases or frontend file list.")
        return 1

    current = {
        "baseUrl": BASE_URL,
        "commit": args.commit or old.get("commit", ""),
        "releases": releases,
        "files": files,
    }

    if args.write_baseline:
        save_baseline(args.baseline, current)
        print(
            f"BASELINE_WRITTEN: releases={len(releases)} files={len(files)} path={args.baseline}"
        )
        return 0

    if not old:
        print("ERROR: Baseline file not found. Run with --write-baseline first.")
        return 1

    old_rel = old.get("releases", {})
    old_files = old.get("files", {})

    rel_added = sorted(set(releases) - set(old_rel))
    rel_removed = sorted(set(old_rel) - set(releases))
    rel_changed = [
        k for k in sorted(set(releases) & set(old_rel)) if releases[k] != old_rel[k]
    ]

    files_added = sorted(set(files) - set(old_files))
    files_removed = sorted(set(old_files) - set(files))
    files_changed = [
        k
        for k in sorted(set(files) & set(old_files))
        if files[k]["sha256"] != old_files[k]["sha256"]
    ]

    if not any([rel_added, rel_removed, rel_changed, files_added, files_removed, files_changed]):
        print(f"NO_UPDATES: releases={len(releases)} files={len(files)}")
        return 0

    print(f"UPDATES_FOUND: releases={len(releases)} files={len(files)}")
    if rel_added:
        print("RELEASES_ADDED:")
        for k in rel_added:
            r = releases[k]
            print(f"  + {k} size={r['size']} prev={r['prevBuilds']} sha={r['sha12']} notes={r['notes']}")
    if rel_removed:
        print("RELEASES_REMOVED:", ", ".join(rel_removed))
    if rel_changed:
        print("RELEASES_CHANGED:")
        for k in rel_changed:
            o, n = old_rel[k], releases[k]
            print(
                f"  ~ {k} size={o['size']}->{n['size']} prev={o['prevBuilds']}->{n['prevBuilds']} sha={o['sha12']}->{n['sha12']} notes={n['notes']}"
            )
    if files_added:
        print("FILES_ADDED:", ", ".join(files_added))
    if files_removed:
        print("FILES_REMOVED:", ", ".join(files_removed))
    if files_changed:
        print(
            "FILES_CHANGED:",
            ", ".join(
                f"{k}({old_files[k]['size']}->{files[k]['size']})" for k in files_changed
            ),
        )
    return 2


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:
        print(f"ERROR: {exc}")
        sys.exit(1)
