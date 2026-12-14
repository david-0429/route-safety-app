import { inventory } from '../services/winter-inventory.js';
import { Router } from 'express';
import { config } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { geocode as realGeocode } from '../services/kakao.js';
import { getRoutes as realRoutes } from '../services/kakao.js';
import { mockGeocode, mockRoutes } from '../services/mock.js';

import { assess, sampleHazards } from '../services/safety.js';
import {simulateTraffic} from '../services/traffic-demo.js';
import { randomUUID } from 'node:crypto';
import { environment } from '../services/environment.js';
import { getForecast } from '../services/forecast.js';
import { summarizeRoutes } from '../services/ai-summary.js';
const router = Router();
router.get('/winter-inventory', (_req,res)=>res.json(inventory()));
const aiInputs=new Map();
router.get('/ai-summary/:id',async(req,res)=>{const entry=aiInputs.get(req.params.id);if(!entry||Date.now()>entry.expires)return res.json({status:'unavailable'});res.set('Cache-Control','no-store').json(await summarizeRoutes(entry.routes));});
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

    const demo = config.useMock;
    const temporary = demo || process.env.USE_TEMP_RISK_DATA !== 'false';
    const hour = Number(new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Seoul",hour:"2-digit",hourCycle:"h23"}).format(new Date()));
    const scenario = (hour>=7&&hour<10)||(hour>=17&&hour<20)?"rush":hour<6||hour>=23?"clear":"normal";
    const key = JSON.stringify([from,to,demo,temporary,scenario]);
    const hit = cache.get(key);
    if (demo && hit && hit.expires > Date.now()) return res.json(hit.value);

    const a = await geocode(String(from));
    const b = await geocode(String(to));
    const candidates = await getRoutes(a, b);
    const routes = demo ? candidates.map((r,i)=>simulateTraffic(r,i,scenario)).sort((a,b)=>a.trafficDurationS-b.trafficDurationS) : candidates;

    const warnings = [];
    if (!inCoverage(a) || !inCoverage(b)) {
      warnings.push(`출발지 또는 목적지가 ${config.coverage.name} 밖이에요. 도로 정보가 제공되지 않을 수 있어요.`);
    }
    // Provider connectivity is not equivalent to route-level coverage.
    const coverage = {
      traffic: 'kakao',
      weather: demo ? 'sample' : 'kma_forecast',
      ice: 'not_integrated'
    };
    const hazards = temporary ? routes.flatMap((r,i)=>sampleHazards([r]).map(h=>({...h,id:i+'-'+h.id}))) : [];
    if (demo) warnings.push('가상 교통 및 위험 정보입니다. 실제 운전에 사용하지 마세요.');
    else if(temporary)warnings.push('지도·경로·교통은 실제 데이터이며 기상은 기상청 예보입니다. 도로·사고·결빙·CCTV 및 안전점수는 임시 예시입니다. 실제 운전 판단에 사용하지 마세요.');
    else warnings.push('경로별 위험 정보가 아직 확보되지 않아 안전점수를 산정하지 않아요.');
    // Route-specific KMA forecast: sample up to three positions at their estimated passage times.
    // The forecast is point/grid based, not road-surface observations.
    const forecasts=await Promise.all(routes.map(async route=>{
      if(demo)return null;
      const path=route.path||[];
      if(path.length<2)return null;
      const chosen=[path[0],path[Math.floor(path.length/2)],path[path.length-1]];
      const duration=route.trafficDurationS??route.durationS??0;
      const values=await Promise.all(chosen.map((p,i)=>getForecast(p[0],p[1],Date.now()+duration*1000*i/2)));
      const ok=values.filter(x=>x.status==='ok'&&x.weather);
      if(!ok.length)return {status:'unavailable',weather:null,points:[]};
      // Primary weather tile represents the route midpoint. Other sampled points are retained.
      const primary=values[1]?.status==='ok'?values[1]:ok[0];
      const points=values.map((x,i)=>({position:['출발지','경로 중간','도착지'][i],status:x.status,weather:x.weather??null}));
      return {status:'ok',weather:{...primary.weather,coverage:ok.length+'/3 지점',points},points};
    }));
    const enrichedRoutes = routes.map(route => assess(route,hazards,temporary?{traffic:demo?'sample':'kakao',weather:'sample',ice:'sample'}:coverage,{mock:temporary}));
    enrichedRoutes.forEach((r,i)=>{if(!demo){r.delayS=null;r.adjustedDurationS=null;}r.environment=environment(r,i,demo,temporary,forecasts[i]);});
    if(!demo&&forecasts.some(f=>f?.status!=='ok'))warnings.push('일부 경로의 기상청 단기예보를 받지 못했습니다. 해당 값은 미수신으로 표시합니다.');
    const fastestIndex = enrichedRoutes.length ? 0 : null;
    const lowerRiskIndex = demo && enrichedRoutes.length ? enrichedRoutes.reduce((best,r,i)=>r.safety.score>enrichedRoutes[best].safety.score?i:best,0) : null;
    const result = { recommendations:{fastestIndex,lowerRiskIndex}, from: a, to: b, routes: enrichedRoutes, warnings, mock: demo, temporaryRisk:temporary, geometrySource: config.useMock ? "sample" : "kakao", trafficSource: demo ? "sample" : "kakao" };
    {result.aiId=randomUUID();if(aiInputs.size>=256)aiInputs.delete(aiInputs.keys().next().value);aiInputs.set(result.aiId,{routes:enrichedRoutes,expires:Date.now()+Math.max(config.routeCacheTtlMs,600000)});}
    if (cache.size >= 256) cache.delete(cache.keys().next().value);
    cache.set(key, { expires: Date.now() + config.routeCacheTtlMs, value: result });
    res.set('Cache-Control','no-store').json(result);
  } catch (err) {
    next(err);
  }
});

export default router;
