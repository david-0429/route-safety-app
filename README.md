# SafeRoute

경로별 주행 위험 분석 웹 서비스. 현재 배포 브랜치: develop/safety-data.

## 실행
Node.js 20 이상, npm install, npm start. Render 환경변수 USE_MOCK=false 및 KAKAO_JS_KEY, KAKAO_REST_API_KEY를 설정합니다. 기상청 DATA_GO_KR_SERVICE_KEY, 화물차 사고다발지역 KOROAD_TRUCK_API_KEY, GEMINI_API_KEY, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY는 해당 기능에 사용합니다. 인증키는 저장소에 넣지 않습니다.

카카오 지도·경로·교통, 기상청 단기예보, 행정안전부 결빙·적설 취약구간 자료를 사용합니다. 일부 위험 정보는 임시 예시이며 안전점수는 검증되지 않은 시범 지표입니다. 미수신은 안전을 의미하지 않습니다.

npm test로 자동 테스트를 실행합니다. /api/health 및 /api/diagnostics로 서버 상태를 확인합니다. USE_MOCK 모드는 기존 개발 테스트 호환을 위해 유지합니다.
