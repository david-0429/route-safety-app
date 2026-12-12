import { HttpError } from '../lib/errors.js';
import { parseCoord } from '../lib/coords.js';

// 키 없이 개발할 때 쓰는 경기도 샘플 장소 (경도, 위도)
const PLACES = {
  수원역: [127.0011, 37.2662],
  판교역: [127.1112, 37.3949],
  성남시청: [127.1267, 37.42],
  용인시청: [127.1775, 37.2411],
  안양역: [126.9229, 37.4014],
  부천역: [126.7833, 37.4841],
  안산역: [126.8537, 37.3268],
  화성시청: [126.8312, 37.1995],
  평택역: [127.0856, 36.9908],
  일산: [126.77, 37.6584],
  의정부역: [127.046, 37.7381],
  파주시청: [126.7798, 37.7599],
  남양주시청: [127.2165, 37.636],
  이천시청: [127.435, 37.2721],
};

export const mockPlaceNames = Object.keys(PLACES);

export async function mockGeocode(query) {
  const c = parseCoord(query);
  if (c) return c;
  const p = PLACES[query.trim()];
  if (!p) throw new HttpError(404, `샘플 모드에서는 다음 장소만 쓸 수 있어요: ${mockPlaceNames.join(', ')}`);
  return { name: query.trim(), x: p[0], y: p[1] };
}

function curve(from, to, bend) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const cx = (from.x + to.x) / 2 - dy * bend;
  const cy = (from.y + to.y) / 2 + dx * bend;
  const path = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    const u = 1 - t;
    path.push([u * u * from.x + 2 * u * t * cx + t * t * to.x, u * u * from.y + 2 * u * t * cy + t * t * to.y]);
  }
  let km = 0;
  for (let i = 1; i < path.length; i++) {
    km += Math.hypot((path[i][0] - path[i - 1][0]) * 88.8, (path[i][1] - path[i - 1][1]) * 111);
  }
  const distanceM = Math.round(km * 1000 * 1.2);
  return { distanceM, durationS: Math.round(distanceM / 16), path };
}

/** 샘플 경로: 기본 경로 1개 + 대체 경로 1개 */
export async function mockRoutes(from, to) {
  return [curve(from, to, 0.15), curve(from, to, -0.25)];
}
