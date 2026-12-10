# 일일 유가 모니터링 (테스트 사이트 초안)

국제 원유가격(두바이·브렌트·WTI)과 국내 주유소 평균 판매가격(휘발유·경유·등유)을 매일 모아 한 화면에서 보는 정적 사이트입니다.
GitHub Actions가 매일 데이터를 수집하고 GitHub Pages로 배포합니다.

> ⚠️ 현재는 **샘플 데이터**로 화면만 동작합니다. API 키를 등록하면 실제 값으로 바뀝니다.

## 화면 구성

| 영역 | 내용 |
|---|---|
| 기간 필터 | 1주 / 1개월 / 3개월 / 1년 — 아래 타일·차트·표 전체에 적용, CSV 내려받기 |
| 오늘의 유가 | 6개 지표 타일: 현재값, 전일 대비(▲▼), 기간 등락률, 추이 스파크라인 |
| 국제 원유가격 추이 | 두바이·브렌트·WTI 라인 차트 (마우스·키보드로 날짜별 값 확인, 표로 보기) |
| 국내 판매가격 추이 | 보통휘발유·자동차용경유·실내등유 라인 차트 |
| 시도별 보통휘발유 | 17개 시도 가격 비교 + 전국 평균 기준선 |
| 기간 요약 | 계열별 현재·평균·최고·최저·등락률 |

라이트/다크 모드, 모바일 화면을 지원합니다. 외부 라이브러리 없이(CDN 불필요) 동작합니다.

## 폴더 구조

```
index.html                  페이지
assets/style.css            스타일 (색 토큰, 라이트/다크)
assets/chart.js             SVG 차트 (라인·점 차트·스파크라인)
assets/main.js              데이터 불러오기·화면 그리기
sample/prices.json          화면 확인용 샘플 데이터 (실제 가격 아님)
collector/fetch_prices.py   수집기 (오피넷·EIA·수동 입력 → data/prices.json)
collector/sample.py         샘플 데이터 생성기
collector/schema.py         데이터 형식·계열 정의
config/manual_prices.csv    API가 없는 값(두바이유 등) 수동 입력
.github/workflows/update.yml  매일 10:00(KST) 수집 → data 브랜치 저장 → Pages 배포
```

사이트는 `data/prices.json`(수집 결과)을 먼저 읽고, 없으면 `sample/prices.json`을 보여 줍니다.

## 로컬에서 보기

```powershell
python -m http.server 8765
```

브라우저에서 http://localhost:8765 를 엽니다. (파일을 더블클릭해 열면 데이터 불러오기가 막힙니다)

## 실제 데이터 연결

1. **오피넷 API 키** — 오피넷(opinet.co.kr) 유가정보 API 이용 신청 후 받은 인증키
2. **EIA API 키** — 미국 에너지정보청(eia.gov/opendata) 무료 등록 키
3. 저장소 **Settings → Secrets and variables → Actions** 에 `OPINET_API_KEY`, `EIA_API_KEY` 로 등록
4. **Actions → 유가 수집·배포 → Run workflow** 로 한 번 실행해 결과 확인

로컬에서 시험하려면:

```powershell
$env:OPINET_API_KEY = "발급받은키"; $env:EIA_API_KEY = "발급받은키"; python -m collector.fetch_prices
```

### 확인이 필요한 부분 (초안이라 아직 검증 못 함)

- **오피넷 응답 형식**: 공개 문서 기준(`avgRecentPrice.do`, `avgSidoPrice.do`)으로 작성했습니다. 실제 키로 응답 필드명을 확인해야 합니다.
- **해외 IP 차단 여부**: GitHub Actions 러너는 해외(미국) IP입니다. 오피넷이 해외 접속을 막으면 국내 서버나 자체 러너(self-hosted runner)가 필요합니다.
- **두바이유 출처**: 무료 공개 API를 찾지 못해 지금은 `config/manual_prices.csv` 수동 입력입니다. 내부 데이터나 페트로넷 등 연동할 출처를 정해야 합니다.
- **EIA 갱신 주기**: EIA 현물가는 며칠 늦게 올라올 수 있어, 최신 날짜는 브렌트·WTI가 비어 있을 수 있습니다.

## GitHub Pages 켜기 (처음 한 번)

저장소 **Settings → Pages → Build and deployment → Source: GitHub Actions** 를 선택합니다.
이후 main에 코드를 올리면 사이트만 다시 배포되고, 매일 10:00에는 수집 후 배포됩니다.

## 샘플 데이터 다시 만들기

```powershell
python -m collector.sample 2026-12-10
```

## 다음 단계 후보

- 원/달러 환율(한국수출입은행 API) 추가 → 원화 환산 원유가
- 임계값 알림 (예: 휘발유 전일 대비 ±10원 이상이면 메일)
- 시도별 가격 이력 누적 → 지역 추이 차트
- 수집 현황 페이지 (출처별 성공/실패 기록)
