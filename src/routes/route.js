import { Router } from 'express';
import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { geocode as realGeocode } from '../services/nominatim.js';
import { getRoutes as realRoutes } from '../services/osrm.js';
import { mockGeocode, mockRoutes } from '../services/mock.js';

import { assess, sampleHazards } from '../services/safety.js';
const router = Router();
const cache = new Map(); // key -> { expires, value }

const geocode = (q) => (config.useMock ? mockGeocode(q) : realGeocode(q));
const getRoutes = (a, b) => (config.useMock ? mockRoutes(a, b) : realRoutes(a, b));

const inCoverage = (p) => {
  const c = config.coverage;
  return p.x >= c.minX && p.x <= c.maxX && p.y >= c.minY && p.y <= c.maxY;
};

/** GET /api/geocode?q=판교역 */
router.get('/geocode', async (req, res, next) => {
  try {
    if (!req.query.q) throw new HttpError(400, 'q 값을 입력해 주세요');
    res.json({ place: await geocode(String(req.query.q)), mock: config.useMock });
  } catch (err) {
    next(err);
  }
});

/** GET /api/route?from=수원역&to=판교역  (장소명 또는 "경도,위도") */
router.get('/route', async (req, res, next) => {
  try {
    const { from, to } = req.query;
    if (!from || !to) throw new HttpError(400, 'from, to 값을 모두 입력해 주세요');

    const key = `${from}>${to}`;
    const hit = cache.get(key);
    if (hit && hit.expires > Date.now()) return res.json(hit.value);

    const a = await geocode(String(from));
    const b = await geocode(String(to));
    const routes = await getRoutes(a, b);

    const warnings = [];
    if (!inCoverage(a) || !inCoverage(b)) {
      warnings.push(`출발지 또는 목적지가 ${config.coverage.name} 밖이에요. 도로 정보가 제공되지 않을 수 있어요.`);
    }
    // Provider connectivity is not equivalent to route-level coverage.
    const coverage = {
      traffic: 'not_verified',
      weather: 'not_mapped',
      ice: 'not_integrated'
    };
    const hazards = config.useMock ? sampleHazards(routes) : [];
    if (config.useMock) warnings.push('가상 위험 정보 및 예시 점수입니다. 실제 운전에 사용하지 마세요.');
    else warnings.push('경로별 위험 정보가 아직 확보되지 않아 안전점수를 산정하지 않아요.');
    const enrichedRoutes = routes.map(route => assess(route,hazards,config.useMock?{traffic:'sample',weather:'sample',ice:'sample'}:coverage,{mock:config.useMock}));
    const result = { from: a, to: b, routes: enrichedRoutes, warnings, mock: config.useMock };
    if (cache.size >= 256) cache.delete(cache.keys().next().value);
    cache.set(key, { expires: Date.now() + config.routeCacheTtlMs, value: result });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
