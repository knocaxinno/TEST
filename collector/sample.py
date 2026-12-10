"""화면 확인용 샘플 데이터를 만듭니다. (실제 가격이 아닙니다)

    python -m collector.sample            # 오늘(한국시간)까지 400일치 → sample/prices.json
    python -m collector.sample 2026-12-10  # 끝 날짜 지정

같은 끝 날짜면 언제 실행해도 같은 값이 나옵니다(난수 시드 고정).
"""
from __future__ import annotations

import json
import math
import random
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from .schema import REGIONS, SERIES, empty_dataset

KST = timezone(timedelta(hours=9))
DAYS = 400
FX = 1400.0          # 샘플용 고정 환율 (원/달러)
LITERS_PER_BBL = 158.987


def build(end: date) -> dict:
    rng = random.Random(20261210)
    start = end - timedelta(days=DAYS - 1)

    # 1) 두바이유: 평균 회귀 랜덤워크 (주말 포함 매일 계산, 표시는 평일만)
    dubai_all: list[float] = []
    d = 69.0
    for i in range(DAYS):
        target = 68.0 + 4.0 * math.sin(i / 55.0)
        d += 0.06 * (target - d) + rng.gauss(0, 0.85)
        dubai_all.append(d)

    rows = []
    gas = diesel = kero = None
    for i in range(DAYS):
        day = start + timedelta(days=i)
        weekend = day.weekday() >= 5
        dub = dubai_all[i]
        brent = dub + 1.9 + rng.gauss(0, 0.25)
        wti = brent - 3.7 + rng.gauss(0, 0.25)

        # 2) 국내 판매가: 약 2주 전 원유가를 따라 천천히 움직임
        lagged = dubai_all[max(0, i - 14)]
        crude_won_l = lagged * FX / LITERS_PER_BBL
        t_gas = 1045 + crude_won_l
        t_die = 945 + crude_won_l
        t_ker = 720 + crude_won_l
        if gas is None:
            gas, diesel, kero = t_gas, t_die, t_ker
        gas += 0.08 * (t_gas - gas) + rng.gauss(0, 0.6)
        diesel += 0.08 * (t_die - diesel) + rng.gauss(0, 0.6)
        kero += 0.04 * (t_ker - kero) + rng.gauss(0, 0.3)

        rows.append({
            "date": day.isoformat(),
            "dubai": None if weekend else round(dub, 2),
            "brent": None if weekend else round(brent, 2),
            "wti": None if weekend else round(wti, 2),
            "gasoline": round(gas, 2),
            "diesel": round(diesel, 2),
            "kerosene": round(kero, 2),
        })

    # 3) 시도별 보통휘발유 (전국 평균 대비 대략적인 차이)
    offsets = {
        "서울": 86, "제주": 47, "강원": 16, "경기": 9, "인천": 6, "전남": 5, "세종": 2,
        "충북": -2, "충남": -5, "부산": -6, "경남": -9, "대전": -11, "경북": -13,
        "울산": -18, "전북": -21, "광주": -26, "대구": -29,
    }
    nat = rows[-1]["gasoline"]
    regions = [
        {"name": name, "price": round(nat + offsets[name] + rng.gauss(0, 2.5), 2)}
        for name in REGIONS
    ]

    data = empty_dataset()
    data["meta"].update({
        "is_sample": True,
        "updated_at": datetime.combine(end, datetime.min.time(), KST).replace(hour=10).isoformat(),
        "note": "화면 확인용 샘플 데이터입니다. 실제 가격이 아닙니다.",
    })
    data["daily"] = rows
    data["regions"] = {"date": end.isoformat(), "product": "gasoline", "national": nat, "items": regions}
    return data


def main() -> None:
    end = date.fromisoformat(sys.argv[1]) if len(sys.argv) > 1 else datetime.now(KST).date()
    out = Path("sample/prices.json")
    out.parent.mkdir(parents=True, exist_ok=True)
    data = build(end)
    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"샘플 저장: {out} ({len(data['daily'])}일, {data['daily'][0]['date']} ~ {data['daily'][-1]['date']}, 계열 {len(SERIES)}개)")


if __name__ == "__main__":
    main()
