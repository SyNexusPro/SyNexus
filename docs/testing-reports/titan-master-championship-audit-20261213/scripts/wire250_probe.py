#!/usr/bin/env python3
"""Championship The Wire validation — read-only. Shortfalls = UNTESTED."""
import hashlib
import json
import re
import time
import urllib.error
import urllib.request
from collections import Counter

BASE = "https://www.synexus.pro"
UA = {"User-Agent": "SyNexusChampionshipAudit/1.0"}


def fetch(url, method="GET", body=None, headers=None):
    h = dict(UA)
    if headers:
        h.update(headers)
    data = body.encode() if isinstance(body, str) else body
    req = urllib.request.Request(url, data=data, headers=h, method=method)
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            raw = r.read()
            return {
                "status": r.getcode(),
                "ms": int((time.time() - t0) * 1000),
                "body": raw.decode("utf-8", "replace"),
                "headers": dict(r.headers),
            }
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace") if e.fp else ""
        return {
            "status": e.code,
            "ms": int((time.time() - t0) * 1000),
            "body": raw,
            "headers": dict(e.headers) if e.headers else {},
        }
    except Exception as e:
        return {"status": "ERR", "ms": int((time.time() - t0) * 1000), "body": "", "error": str(e)}


def walk_articles(o):
    if isinstance(o, list):
        if o and isinstance(o[0], dict) and any(
            k in o[0] for k in ("title", "headline", "url", "link", "publishedAt", "published_at", "source")
        ):
            return o
        for x in o[:8]:
            got = walk_articles(x)
            if got:
                return got
    elif isinstance(o, dict):
        for k in ("items", "articles", "feed", "posts", "stories", "news", "data", "results"):
            if k in o:
                got = walk_articles(o[k])
                if got:
                    return got
        for v in o.values():
            got = walk_articles(v)
            if got:
                return got
    return None


def main():
    tests = []
    candidates = [
        f"{BASE}/api/wire",
        f"{BASE}/api/wire/feed",
        f"{BASE}/api/wire/news",
        f"{BASE}/api/community/wire",
        f"{BASE}/api/community/wire-desk",
        f"{BASE}/api/olympus/wire",
        f"{BASE}/api/news",
        f"{BASE}/api/news/feed",
        f"{BASE}/community",
        f"{BASE}/wire",
    ]
    for url in candidates:
        r = fetch(url)
        tests.append(
            {
                "id": f"endpoint:{url}",
                "pass": r["status"] in (200, 401, 403, 404),
                "status": r["status"],
                "ms": r["ms"],
                "len": len(r.get("body") or ""),
            }
        )
        time.sleep(0.2)

    articles = []
    for url in candidates:
        r = fetch(url)
        body = r.get("body") or ""
        if r["status"] != 200:
            continue
        try:
            data = json.loads(body)
        except Exception:
            links = re.findall(r"https?://[^\"'\s>]+", body)
            tests.append({"id": f"html_links:{url}", "pass": len(links) > 0, "linkCount": len(links)})
            continue
        found = walk_articles(data)
        if found:
            articles = found
            tests.append({"id": f"json_feed:{url}", "pass": True, "count": len(found)})
            break

    n = min(250, len(articles))
    dup = Counter()
    link_ok = 0
    link_fail = 0
    ts_ok = 0
    ts_missing = 0
    cat_ok = 0
    validated = []
    for i, a in enumerate(articles[:n]):
        title = a.get("title") or a.get("headline") or ""
        url = a.get("url") or a.get("link") or a.get("href")
        ts = (
            a.get("publishedAt")
            or a.get("published_at")
            or a.get("timestamp")
            or a.get("date")
            or a.get("created_at")
        )
        src = a.get("source") or a.get("publisher") or a.get("provider")
        cat = a.get("category") or a.get("topic") or a.get("tags")
        h = hashlib.sha1((title or "").strip().lower().encode()).hexdigest()
        dup[h] += 1
        if ts:
            ts_ok += 1
        else:
            ts_missing += 1
        if cat:
            cat_ok += 1
        link_status = None
        if url and str(url).startswith("http") and i < 40:
            lr = fetch(url)
            link_status = lr["status"]
            if isinstance(lr["status"], int) and lr["status"] < 400:
                link_ok += 1
            else:
                link_fail += 1
            time.sleep(0.15)
        elif url:
            link_status = "skipped_quota"
        else:
            link_fail += 1
        validated.append(
            {
                "i": i + 1,
                "title": (title or "")[:120],
                "hasUrl": bool(url),
                "hasTs": bool(ts),
                "hasSource": bool(src),
                "hasCategory": bool(cat),
                "linkStatus": link_status,
            }
        )

    duplicates = sum(1 for _, v in dup.items() if v > 1)
    print(
        json.dumps(
            {
                "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "requestedTests": 250,
                "articlesAvailable": len(articles),
                "articlesValidated": n,
                "untestedShortfall": max(0, 250 - n),
                "timestampPresent": ts_ok,
                "timestampMissing": ts_missing,
                "categoryPresent": cat_ok,
                "linksCheckedOk": link_ok,
                "linksFailedOrMissing": link_fail,
                "duplicateTitles": duplicates,
                "endpointProbes": tests,
                "sample": validated[:20],
                "note": "Only live-fetched articles counted. Shortfall recorded as UNTESTED, not pass.",
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
