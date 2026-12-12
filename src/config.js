import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT) || 3000,
  // 기본값은 샘플 모드. USE_MOCK=false 일 때만 실제 OSRM, Nominatim 호출
  useMock: process.env.USE_MOCK !== 'false',
  osrmUrl: process.env.OSRM_URL || 'https://router.project-osrm.org',
  // HTTP 헤더에는 영문, 숫자, 기호만 쓸 수 있어서 그 외 문자는 제거
  userAgent: (process.env.APP_USER_AGENT || 'route-safety-app/0.1').replace(/[^\x20-\x7E]/g, '') || 'route-safety-app/0.1',
  routeCacheTtlMs: 5 * 60 * 1000,
  geocodeCacheTtlMs: 24 * 60 * 60 * 1000,
  // 서비스 대상 지역: 경기도 (대략적인 사각형 범위. 정확한 경계는 이후 단계에서 교체)
  coverage: { name: '경기도', minX: 126.37, maxX: 127.85, minY: 36.89, maxY: 38.3 },
};
