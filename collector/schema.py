"""데이터 파일(data/prices.json) 형식. 사이트(assets/main.js)와 수집기가 함께 씁니다.

{
  "meta": {"updated_at": ISO시각, "is_sample": bool, "series": {...}, "sources": {...}, "status": {...}},
  "daily": [{"date": "YYYY-MM-DD", "dubai": 68.1, "brent": .., "wti": .., "gasoline": .., "diesel": .., "kerosene": ..}, ...],
  "regions": {"date": "YYYY-MM-DD", "product": "gasoline", "national": 1652.3, "items": [{"name": "서울", "price": 1738.1}, ...]}
}
값이 없는 날(국제 유가 휴장일 등)은 null 입니다.
"""
from __future__ import annotations

SERIES = {
    "dubai":    {"label": "두바이유",   "group": "crude",    "unit": "USD/배럴"},
    "brent":    {"label": "브렌트유",   "group": "crude",    "unit": "USD/배럴"},
    "wti":      {"label": "WTI",        "group": "crude",    "unit": "USD/배럴"},
    "gasoline": {"label": "보통휘발유", "group": "domestic", "unit": "원/리터"},
    "diesel":   {"label": "자동차용경유", "group": "domestic", "unit": "원/리터"},
    "kerosene": {"label": "실내등유",   "group": "domestic", "unit": "원/리터"},
}

SOURCES = {
    "domestic": "오피넷(Opinet) 유가정보 API — 전국 주유소 일일 평균 판매가격",
    "regions": "오피넷(Opinet) 유가정보 API — 시도별 주유소 평균 판매가격",
    "brent_wti": "미국 에너지정보청(EIA) Open Data API — 현물가격 (RBRTE, RWTC)",
    "dubai": "수동 입력 (config/manual_prices.csv) — 연동할 공개 출처 확인 필요",
}

REGIONS = [
    "서울", "부산", "대구", "인천", "광주", "대전", "울산", "세종", "경기",
    "강원", "충북", "충남", "전북", "전남", "경북", "경남", "제주",
]


def empty_dataset() -> dict:
    return {
        "meta": {"updated_at": None, "is_sample": False, "series": SERIES, "sources": SOURCES, "status": {}},
        "daily": [],
        "regions": None,
    }
