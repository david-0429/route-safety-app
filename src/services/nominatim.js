import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { parseCoord } from '../lib/coords.js';
import { throttle } from '../lib/throttle.js';

const limited = throttle(1100); // 공개 서버: 초당 1건 이하
const cache = new Map();

/** 장소명 또는 "경도,위도" → { name, x(경도), y(위도) } */
export async function geocode(query) {
  const c = parseCoord(query);
  if (c) return c;

  const key = query.trim();
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;

  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', key);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '1');
  url.searchParams.set('countrycodes', 'kr');
  url.searchParams.set('accept-language', 'ko');

  let res;
  try {
    res = await limited(() =>
      fetch(url, { headers: { 'User-Agent': config.userAgent }, signal: AbortSignal.timeout(15000) }),
    );
  } catch (err) {
    throw new HttpError(504, `장소 검색 서버에 연결하지 못했어요 (${err.name})`);
  }
  if (!res.ok) throw new HttpError(502, `장소 검색 실패 (${res.status})`);

  const item = (await res.json())[0];
  if (!item) throw new HttpError(404, `장소를 찾을 수 없어요: ${key}`);
  const value = { name: item.name || item.display_name.split(',')[0], x: Number(item.lon), y: Number(item.lat) };
  cache.set(key, { expires: Date.now() + config.geocodeCacheTtlMs, value });
  return value;
}
