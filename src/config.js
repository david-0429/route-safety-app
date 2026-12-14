import 'dotenv/config';

export const config = {
  port: Number(process.env.PORT) || 3000,
  // 기본값은 샘플 모드. USE_MOCK=false일 때 카카오 경로/교통 사용
  useMock: process.env.USE_MOCK !== 'false',
  // HTTP 헤더에는 영문, 숫자, 기호만 쓸 수 있어서 그 외 문자는 제거
  userAgent: (process.env.APP_USER_AGENT || 'route-safety-app/0.1').replace(/[^\x20-\x7E]/g, '') || 'route-safety-app/0.1',
  routeCacheTtlMs: 5 * 60 * 1000,
  geocodeCacheTtlMs: 24 * 60 * 60 * 1000,
};
