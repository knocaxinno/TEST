"""일일 유가 수집기 (초안). 표준 라이브러리만 씁니다.

    python -m collector.fetch_prices

- 이전 데이터:  data/prices.json (워크플로가 data 브랜치에서 가져옴). 없으면 새로 시작.
- 국내 판매가:  오피넷 API  (환경변수 OPINET_API_KEY)  — 최근 7일 전국 평균 + 시도별 평균
- 브렌트·WTI:   EIA API     (환경변수 EIA_API_KEY)     — 최근 60일 현물가
- 두바이유 등:  config/manual_prices.csv 수동 입력 (date,series,value)

키가 하나도 없고 이전 데이터도 없으면 샘플 데이터로 채워 사이트가 비지 않게 합니다.
※ API 응답 형식은 공개 문서 기준으로 작성했습니다. 실제 키를 받은 뒤 한 번 돌려보고 확인이 필요합니다.
"""
from __future__ import annotations

import csv
import json
import os
import sys
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from .schema import SERIES, SOURCES, empty_dataset

KST = timezone(timedelta(hours=9))
DATA_DIR = Path(os.environ.get("DATA_DIR", "data"))
OUT = DATA_DIR / "prices.json"
MANUAL_CSV = Path("config/manual_prices.csv")
KEEP_DAYS = 365 * 3          # 3년치만 보관
TIMEOUT = 20

OPINET = "https://www.opinet.co.kr/api"
OPINET_PRODUCTS = {"B027": "gasoline", "D047": "diesel", "C004": "kerosene"}
EIA_SPOT = "https://api.eia.gov/v2/petroleum/pri/spt/data/"
EIA_SERIES = {"RBRTE": "brent", "RWTC": "wti"}


def get_json(url: str) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "oil-price-monitor/0.1"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as res:
        return json.loads(res.read().decode("utf-8"))


def ymd(s: str) -> str:
    """'20261210' 또는 '2026-12-10' → '2026-12-10'"""
    s = s.strip().replace("-", "")
    return f"{s[:4]}-{s[4:6]}-{s[6:8]}"


# ── 수집 ─────────────────────────────────────────────────────────────
def fetch_opinet(key: str) -> tuple[dict[str, dict], dict | None]:
    """최근 7일 전국 일일 평균(avgRecentPrice) + 시도별 평균(avgSidoPrice)."""
    by_date: dict[str, dict] = {}
    for prodcd, field in OPINET_PRODUCTS.items():
        q = urllib.parse.urlencode({"out": "json", "code": key, "prodcd": prodcd})
        res = get_json(f"{OPINET}/avgRecentPrice.do?{q}")
        for row in res.get("RESULT", {}).get("OIL", []):
            by_date.setdefault(ymd(row["DATE"]), {})[field] = round(float(row["PRICE"]), 2)

    q = urllib.parse.urlencode({"out": "json", "code": key, "prodcd": "B027"})
    res = get_json(f"{OPINET}/avgSidoPrice.do?{q}")
    items = []
    national = None
    for row in res.get("RESULT", {}).get("OIL", []):
        name, price = row.get("SIDONM", "").strip(), float(row["PRICE"])
        if name == "전국":
            national = round(price, 2)
        elif name:
            items.append({"name": name, "price": round(price, 2)})
    regions = None
    if items:
        latest = max(by_date) if by_date else datetime.now(KST).date().isoformat()
        regions = {"date": latest, "product": "gasoline", "national": national, "items": items}
    return by_date, regions


def fetch_eia(key: str) -> dict[str, dict]:
    params = [
        ("api_key", key), ("frequency", "daily"), ("data[0]", "value"),
        *[("facets[series][]", s) for s in EIA_SERIES],
        ("sort[0][column]", "period"), ("sort[0][direction]", "desc"), ("length", "120"),
    ]
    res = get_json(f"{EIA_SPOT}?{urllib.parse.urlencode(params)}")
    by_date: dict[str, dict] = {}
    for row in res.get("response", {}).get("data", []):
        field = EIA_SERIES.get(row.get("series"))
        if field and row.get("value") not in (None, ""):
            by_date.setdefault(ymd(row["period"]), {})[field] = round(float(row["value"]), 2)
    return by_date


def read_manual() -> dict[str, dict]:
    if not MANUAL_CSV.exists():
        return {}
    by_date: dict[str, dict] = {}
    with MANUAL_CSV.open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(line for line in f if not line.lstrip().startswith("#")):
            series, value = (row.get("series") or "").strip(), (row.get("value") or "").strip()
            if series in SERIES and value:
                by_date.setdefault(ymd(row["date"]), {})[series] = round(float(value), 2)
    return by_date


# ── 병합·저장 ────────────────────────────────────────────────────────
def load_previous() -> dict:
    if OUT.exists():
        data = json.loads(OUT.read_text(encoding="utf-8"))
        if not data.get("meta", {}).get("is_sample"):
            return data
    return empty_dataset()


def merge(data: dict, incoming: dict[str, dict]) -> int:
    rows = {r["date"]: r for r in data["daily"]}
    changed = 0
    for d, values in incoming.items():
        row = rows.setdefault(d, {"date": d, **{k: None for k in SERIES}})
        for k, v in values.items():
            if row.get(k) != v:
                row[k] = v
                changed += 1
    cutoff = (date.today() - timedelta(days=KEEP_DAYS)).isoformat()
    data["daily"] = sorted((r for r in rows.values() if r["date"] >= cutoff), key=lambda r: r["date"])
    return changed


def main() -> int:
    data = load_previous()
    status: dict[str, str] = {}

    jobs = [
        ("opinet", os.environ.get("OPINET_API_KEY"), fetch_opinet),
        ("eia", os.environ.get("EIA_API_KEY"), fetch_eia),
    ]
    for name, key, fn in jobs:
        if not key:
            status[name] = "키 없음 (건너뜀)"
            continue
        try:
            result = fn(key)
            if name == "opinet":
                by_date, regions = result
                if regions:
                    data["regions"] = regions
            else:
                by_date = result
            status[name] = f"성공 · {merge(data, by_date)}개 값 갱신"
        except Exception as e:  # 한 출처가 실패해도 나머지는 계속
            status[name] = f"실패 · {type(e).__name__}: {e}"[:300]

    manual = read_manual()
    if manual:
        status["manual"] = f"{merge(data, manual)}개 값 반영"

    if not data["daily"]:
        from .sample import build
        print("수집된 값이 없어 샘플 데이터로 채웁니다. (API 키를 등록하면 실제 값으로 바뀝니다)")
        data = build(datetime.now(KST).date())

    data["meta"].update({
        "updated_at": datetime.now(KST).isoformat(timespec="seconds"),
        "series": SERIES,
        "sources": SOURCES,
        "status": status,
    })
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    for k, v in status.items():
        print(f"- {k}: {v}")
    print(f"저장: {OUT} ({len(data['daily'])}일)")

    gh_out = os.environ.get("GITHUB_OUTPUT")
    failed = sum(v.startswith("실패") for v in status.values())
    if gh_out:
        with open(gh_out, "a", encoding="utf-8") as f:
            f.write(f"fail_count={failed}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
