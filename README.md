# 경로 안전 브리핑 (백엔드)

경기도 지역 경로 위의 사고, 블랙아이스, CCTV 정보를 모아 보여주는 앱의 백엔드입니다.
현재는 **1단계(경로 API)와 2단계(Leaflet 지도 화면)** 까지 구현되어 있습니다. 서버를 실행하고 http://localhost:3000 을 열면 화면이 나옵니다.

## 실행 방법
1. Node.js 20 이상 설치 (`node -v`로 확인)
2. 이 폴더에서 `npm install`
3. `.env.example`을 복사해 `.env` 만들기 (없어도 기본값은 샘플 모드)
   - `USE_MOCK=true`(기본): 인터넷 없이 샘플 데이터로 동작
   - `USE_MOCK=false`: 실제 OSRM 공개 서버와 Nominatim 호출
4. `npm run dev` 실행 후 확인
   - http://localhost:3000/api/health
   - http://localhost:3000/api/geocode?q=판교역
   - http://localhost:3000/api/route?from=수원역&to=판교역

## 실제 서버 확인 (터미널 없이)
`docs/colab_check.py`를 구글 코랩 셀에 붙여넣어 실행하면, OSRM과 Nominatim의 실제 응답을 확인할 수 있습니다.

## API
- `GET /api/geocode?q=판교역` → `place`: { name, x(경도), y(위도) }
- `GET /api/route?from=수원역&to=판교역` (장소명 또는 `경도,위도`)
  - 응답: `from`, `to`, `routes`(기본 경로와 대체 경로 배열: `distanceM`, `durationS`, `path`), `warnings`, `mock`
- 같은 요청은 5분간(경로), 24시간(장소) 메모리에 캐싱됩니다.

## 이용 규칙 (공개 서버)
- OSRM 공개 서버와 Nominatim은 비영리, 가벼운 사용만 허용하며 초당 1건 이하로 호출해야 합니다 (코드에서 자동 조절).
- `APP_USER_AGENT`에 연락처를 넣어 앱을 식별해야 합니다.
- 화면에는 "© OpenStreetMap contributors, 경로: OSRM" 출처 표시가 필요합니다.

## 폴더 구조
```
src/server.js            서버 시작, 에러 처리
src/config.js            환경 변수
src/routes/route.js      /api/route
src/services/osrm.js     OSRM 경로 계산
src/services/nominatim.js 장소 검색 (OSM Nominatim)
src/lib/                 오류, 좌표 해석, 호출 간격 조절
docs/colab_check.py      코랩용 실제 응답 확인 스크립트
src/services/mock.js     샘플 모드 데이터
public/index.html       지도 화면 (Leaflet + OSM 타일)
```

## 다음 단계
3. 돌발정보(ITS) 수집기 → CCTV → 도로기상·결빙구간 → 경로 주변 지점 매칭과 안전 점수 → 화면에 위험 정보 표시

## Render에 배포하기 (터미널 없이)
1. GitHub 저장소를 만들고, 이 폴더의 파일을 웹에서 업로드합니다 (Add file > Upload files).
   - `node_modules`, `.env`는 올리지 않습니다. (현재 코드에는 비밀 키가 없습니다.)
2. render.com에 GitHub 계정으로 가입 후 New > Web Service에서 저장소를 선택합니다.
3. 설정: Build Command `npm install`, Start Command `npm start`, Instance Type `Free`.
4. Environment Variables에 다음을 입력합니다 (또는 New > Blueprint로 `render.yaml` 사용).
   - `USE_MOCK` = `false`
   - `APP_USER_AGENT` = `route-safety-app/0.1 (contact: 내 이메일)` (영문만)
5. Deploy 후 `https://서비스이름.onrender.com` 을 엽니다. `/api/health`가 `{"ok":true,"mock":false}`이면 실제 모드입니다.

무료 플랜은 15분간 요청이 없으면 꺼지고, 다시 켜지는 데 약 1분 걸립니다.
