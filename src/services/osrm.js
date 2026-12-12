import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { throttle } from '../lib/throttle.js';

const limited = throttle(1100); // 공개 서버: 초당 1건 이하

/** OSRM 경로 계산. 대체 경로 포함, 경로 좌표는 [경도, 위도] */
export async function getRoutes(from, to) {
  const url = new URL(`/route/v1/driving/${from.x},${from.y};${to.x},${to.y}`, config.osrmUrl);
  url.searchParams.set('overview', 'full');
  url.searchParams.set('geometries', 'geojson');
  url.searchParams.set('alternatives', 'true');

  let res;
  try {
    res = await limited(() =>
      fetch(url, { headers: { 'User-Agent': config.userAgent }, signal: AbortSignal.timeout(15000) }),
    );
  } catch (err) {
    throw new HttpError(504, `경로 서버에 연결하지 못했어요 (${err.name})`);
  }
  if (!res.ok) throw new HttpError(502, `경로 서버 호출 실패 (${res.status})`);

  const data = await res.json();
  if (data.code !== 'Ok' || !data.routes?.length) {
    throw new HttpError(404, data.message || '경로를 찾을 수 없어요');
  }
  return data.routes.map((r) => ({
    distanceM: Math.round(r.distance),
    durationS: Math.round(r.duration),
    path: r.geometry.coordinates,
  }));
}
