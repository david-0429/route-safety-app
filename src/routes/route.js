import {getAccidentAreas,areaSummary} from '../services/accident-areas.js';
import {replay,scoringData,historyForAnalysis} from '../services/seoul-replay.js';
import {roadRiskForRoute} from '../services/roadRisk.js';
import { loadRoadEnvironment, matchRoadEnvironment } from '../services/roadEnvironment.js';
import { inventory } from '../services/winter-inventory.js';
import { matchWinterRoute } from '../services/winter-route.js';
import { getTruckHotspotsForRoutes } from '../services/truck-hotspots.js';
import { getAccidentHistoryForRoutes } from '../services/accident-history.js';
import { segmentRouteScore } from '../services/segment-score.js';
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
const analysisJobs=new Map();
router.get('/route-analysis/:id',async(req,res)=>{
 const job=analysisJobs.get(req.params.id);
 if(!job||job.expires<Date.now())return res.status(404).json({status:'unavailable'});
 res.set('Cache-Control','no-store');
 const result=await job.promise;
 return result?res.json(result):res.status(503).json({status:'unavailable'});
});
const roadEnvironmentJobs=new Map();
router.get('/road-environment/:id',(req,res)=>{
 const job=roadEnvironmentJobs.get(req.params.id);
 res.set('Cache-Control','no-store');
 return res.json(job&&job.expires>Date.now()?job.value:{status:'unavailable'});
});
function startRoadEnvironment(id,routes){
 const job={expires:Date.now()+600000,value:{status:'pending'}};
 if(roadEnvironmentJobs.size>=64)roadEnvironmentJobs.delete(roadEnvironmentJobs.keys().next().value);
 roadEnvironmentJobs.set(id,job);
 job.promise=Promise.resolve().then(async()=>{
  const source=await loadRoadEnvironment();
  const results=routes.map(r=>{
   const match=matchRoadEnvironment(r.path,source.items);
   const counts=Object.fromEntries(['slope','curve'].map(kind=>{
    const status=source.sources?.find(s=>s.kind===kind)?.status;
    const count=match.groups?.filter(g=>g.kinds.includes(kind)).length;
    return [kind,{status:match.status!=='ok'?'unavailable':source.status==='stale'?'stale':status==='complete'?'ok':status==='partial'&&source.items.some(x=>x.kind===kind)?'partial':'unavailable',count:count??null}];
   }));
   return {...counts,hazards:(match.groups||[]).map(g=>({id:'road-env-'+g.ids.join('-'),kind:g.kinds.length>1?'compound':g.kinds[0],title:g.kinds.length>1?'급경사·급커브':g.kinds[0]==='slope'?'급경사':'급커브',detail:'과거 등록 취약구간 · 도로 일치 미확인',x:g.point[0],y:g.point[1],km:g.routeOffsetM/1000,offM:g.distanceM,roadEnvironment:true,roadName:match.matches?.find(m=>g.ids.includes(m.id)&&m.address)?.address||null}))};
  });
  job.value={status:'ready',routes:results};
 }).catch(()=>{job.value={status:'unavailable'};});
}
const riskJobs=new Map();
router.get('/road-risk/:id',(req,res)=>{const j=riskJobs.get(req.params.id);res.set('Cache-Control','no-store');res.json(j&&j.until>Date.now()?j.value:{status:'unavailable'});});
function startRoadRisk(id,routes){
 if(riskJobs.size>=64)riskJobs.delete(riskJobs.keys().next().value);
 const j={until:Date.now()+600000,value:{status:'pending'}};riskJobs.set(id,j);
 j.promise=Promise.all(routes.map(r=>roadRiskForRoute(r.path).catch(()=>({status:'unavailable'})))).then(results=>{j.value={status:'ready',routes:results};}).catch(()=>{j.value={status:'unavailable'};});
}
const cache = new Map(); // key -> { expires, value }

const geocode = (q) => (config.useMock ? mockGeocode(q) : realGeocode(q));
const getRoutes = (a, b) => (config.useMock ? mockRoutes(a, b) : realRoutes(a, b));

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
    const vehicleClass=req.query.vehicleClass==='light'?'light':'heavy';
    if (!from || !to) throw new HttpError(400, 'from, to 값을 모두 입력해 주세요');

    const demo = config.useMock;
    const temporary = demo;
    const hour = Number(new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Seoul",hour:"2-digit",hourCycle:"h23"}).format(new Date()));
    const scenario = (hour>=7&&hour<10)||(hour>=17&&hour<20)?"rush":hour<6||hour>=23?"clear":"normal";
    const key = JSON.stringify([from,to,demo,temporary,scenario,vehicleClass]);
    const hit = cache.get(key);
    if (req.query.progressive!=='1' && demo && hit && hit.expires > Date.now()) return res.json(hit.value);

    const started=Date.now();
    const [a,b]=await Promise.all([geocode(String(from)),geocode(String(to))]);
    const geocodeMs=Date.now()-started;
    const candidates = await getRoutes(a, b);
    const trafficFetchedAt=new Date().toISOString();
    const directionsMs=Date.now()-started-geocodeMs;
    const routes = demo ? candidates.map((r,i)=>simulateTraffic(r,i,scenario)).sort((a,b)=>a.trafficDurationS-b.trafficDurationS) : candidates;

    const replayData=demo?[]:routes.map(replay);
    const warnings = [];
    // Provider connectivity is not equivalent to route-level coverage.
    const coverage = {
      traffic: 'kakao',
      weather: demo ? 'sample' : 'kma_forecast',
      ice: demo ? 'sample' : 'administrative_inventory'
    };
    const hazards = temporary ? routes.flatMap((r,i)=>sampleHazards([r]).filter(h=>demo||h.kind!=='ice').map(h=>({...h,id:i+'-'+h.id}))) : [];
    if (demo) warnings.push('가상 교통 및 위험 정보입니다. 실제 운전에 사용하지 마세요.');
    else if(temporary)warnings.push('교통은 카카오 데이터, 기상은 기상청 예보, 결빙·적설 취약구간은 행정안전부 정적 자료입니다. 사고·공사·CCTV 및 일부 위험 정보는 예시입니다. 과거 일반·결빙 사고 이력은 한국도로교통공단 자료로 별도 표시하며 안전점수는 검증되지 않은 시범 지표입니다. 실제 운전 판단에 사용하지 마세요.');
    else warnings.push('결빙·적설 취약구간은 행정자료의 위치를 직선 근사해 경로와 비교합니다. 현재 결빙·적설 관측은 아니며 안전점수를 산정하지 않습니다.');
    const progressive=req.query.progressive==='1'&&!demo;
    const analysisId=randomUUID();
    if(!demo)startRoadEnvironment(analysisId,routes);
    if(!demo)startRoadRisk(analysisId,routes);
    const analyze=async()=>{
    // Route-specific KMA forecast: sample up to three positions at their estimated passage times.
    // The forecast is point/grid based, not road-surface observations.
    const forecastTask=Promise.all(routes.map(async route=>{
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
    const timed=async(fn)=>{const t=Date.now();const value=await fn();return {value,ms:Date.now()-t};};
    const [forecastResult,truckResult,historyResult,winterResult,areaResult]=await Promise.all([
      timed(()=>forecastTask),timed(()=>demo?routes.map(()=>null):getTruckHotspotsForRoutes(routes)),
      timed(()=>demo?routes.map(()=>null):getAccidentHistoryForRoutes(routes)),
      timed(()=>routes.map(r=>demo?null:matchWinterRoute(r.path))),
      timed(()=>demo?[]:getAccidentAreas(routes))
    ]);
    const forecasts=forecastResult.value,truck=truckResult.value,history=historyResult.value,winter=winterResult.value;

    const enrichedRoutes = routes.map((route,i) => {
      const assessed=assess(route,hazards,temporary?{traffic:demo?'sample':'kakao',weather:'sample',ice:demo?'sample':'administrative_inventory'}:coverage,{mock:temporary});
      if(!demo&&truck[i]){
        assessed.truck={status:truck[i].status,year:truck[i].year,count:truck[i].count,displayCount:truck[i].displayCount??0,totalAccidents:truck[i].totalAccidents??null,truncated:truck[i].truncated??false,matches:(truck[i].matches||[]).map(({id,name,x,y,km,offM,year,fatalities,seriousInjuries})=>({id,name,x,y,km,offM,year,fatalities,seriousInjuries}))};
        // Truck hotspots inform the analysis profile only; no map markers.
      }
      if(!demo)assessed.accidentAreas=areaResult.value[i];
      if(!demo&&history[i])assessed.accidentHistory=history[i];
      if(!demo&&winter[i]){
        assessed.hazards=[...assessed.hazards,...winter[i].matches].sort((a,b)=>a.km-b.km);
        assessed.safety.coverage.ice=winter[i].status;
        assessed.winter={status:winter[i].status,counts:winter[i].counts,truncated:winter[i].truncated,radiusM:winter[i].radiusM,method:winter[i].method};
      }
      assessed.hazards.sort((a,b)=>(a.km??0)-(b.km??0));
      return assessed;
    });
    const roadJob=roadEnvironmentJobs.get(analysisId);
    const riskJob=riskJobs.get(analysisId);
    await Promise.all([roadJob?.promise,riskJob?.promise]);
    enrichedRoutes.forEach((r,i)=>{
      if(!demo){r.delayS=null;r.adjustedDurationS=null;}
      r.environment=environment(r,i,demo,temporary,forecasts[i]);
      r.environment.vehicleClass=vehicleClass;
      r.environment.vehicleWeightBasis="gross_5t_app_convention";
      if(!demo){
        const indicator=segmentRouteScore(r,vehicleClass,roadJob?.value?.routes?.[i],riskJob?.value?.routes?.[i],scoringData(replayData[i]));
        r.safety.score=indicator?.score??null;
        r.safety.level='unknown'; // Not a calibrated safety classification.
        r.safety.indicator=indicator;
        r.environment.score=indicator?.score??null;
        r.environment.scoreStatus=indicator?'experimental':'unavailable';
        r.environment.profile=indicator?.profile??[null,null,null,null,null];
        r.environment.safetyProfile=indicator?.safetyProfile??[null,null,null,null,null];
        r.environment.profileVersion=indicator?.version??'segment-bounds-v3';
        const re=roadJob?.value?.routes?.[i], rr=riskJob?.value?.routes?.[i];
        r.environment.finalAnalysis={
          ...historyForAnalysis(replayData[i],indicator),
          accidentAreas:areaSummary(r.accidentAreas),
          roadStructure:{slope:re?.slope??null,curve:re?.curve??null},roadRisk:rr?{status:rr.status,min:rr.min,max:rr.max,count:rr.count,vehicleCode:rr.vehicleCode}:null,scoreRange:indicator?[indicator.score,indicator.upperScore]:null,observedProfile:indicator?.observedProfile??null,coverage:indicator?.coverage??null,accidentSource:indicator?.accidentSource??null,externalCoverage:indicator?.externalCoverage??null,segmentSummary:indicator?.segments?.length?{count:indicator.segments.length,peakLow:Math.max(...indicator.segments.map(s=>s.low)),peakHigh:Math.max(...indicator.segments.map(s=>s.high)),highRiskDistanceM:indicator.segments.reduce((a,s)=>a+(s.low>=60?s.endM-s.startM:0),0)}:null};
      }
    });
    if(!demo&&forecasts.some(f=>f?.status!=='ok'))warnings.push('일부 경로의 기상청 단기예보를 받지 못했습니다. 해당 값은 미수신으로 표시합니다.');
    if(!demo&&winter.some(w=>w?.status!=='ok'))warnings.push('일부 결빙·적설 취약구간 자료를 불러오지 못했습니다.');
    if(!demo&&areaResult.value.some(x=>x.status!=='ok'))warnings.push('사고위험지역 일부 또는 전체 미수신 · 확인된 통과 구간만 반영했습니다.');
    if(!demo&&history.some(x=>x?.general?.status!=='ok'||x?.freezing?.status!=='ok'))warnings.push('과거 사고다발지역의 일부 지역 조회가 완료되지 않았습니다. 미확보 자료는 0건으로 처리하지 않습니다.');
    if(!demo)warnings.push('취약구간 근접 판정은 행정자료 양 끝 좌표를 이은 근사 선형이며 실제 도로와 일치하거나 통행 위험을 입증하지 않습니다.');
    const fastestIndex = enrichedRoutes.length ? 0 : null;
    const lowerRiskIndex = demo && enrichedRoutes.length ? enrichedRoutes.reduce((best,r,i)=>r.safety.score>enrichedRoutes[best].safety.score?i:best,0) : null;
    const result = { replay:replayData, trafficFetchedAt,timingMs:{geocode:geocodeMs,directions:directionsMs,forecast:forecastResult.ms,truck:truckResult.ms,history:historyResult.ms,accidentAreas:areaResult.ms,winter:winterResult.ms,total:Date.now()-started}, recommendations:{fastestIndex,lowerRiskIndex}, from: a, to: b, routes: enrichedRoutes, warnings, mock: demo, temporaryRisk:temporary, geometrySource: config.useMock ? "sample" : "kakao", trafficSource: demo ? "sample" : "kakao" };
    {result.aiId=randomUUID();if(aiInputs.size>=256)aiInputs.delete(aiInputs.keys().next().value);aiInputs.set(result.aiId,{routes:enrichedRoutes,expires:Date.now()+Math.max(config.routeCacheTtlMs,600000)});}
    if(demo){if (cache.size >= 256) cache.delete(cache.keys().next().value);
    cache.set(key, { expires: Date.now() + config.routeCacheTtlMs, value: result });}
    return result;
    };
    if(progressive){
      const initialRoutes=routes.map((r,i)=>{
        const v=assess(r,[],{traffic:'kakao',weather:'pending',ice:'pending'},{mock:false});
        v.environment=environment(v,i,false,false,null);
        return v;
      });
      if(analysisJobs.size>=64)analysisJobs.delete(analysisJobs.keys().next().value);
      const promise=Promise.resolve().then(analyze).catch(()=>null);
      analysisJobs.set(analysisId,{promise,expires:Date.now()+600000});
      return res.set('Cache-Control','no-store').json({replay:replayData,analysisId,analysisStatus:'loading',trafficFetchedAt,timingMs:{geocode:geocodeMs,directions:directionsMs,total:Date.now()-started},recommendations:{fastestIndex:0,lowerRiskIndex:null},from:a,to:b,routes:initialRoutes,warnings:['경로 및 교통 조회 완료 · 위험 정보 분석 중'],mock:false,temporaryRisk:false,geometrySource:'kakao',trafficSource:'kakao'});
    }
    const result=await analyze();
    res.set('Cache-Control','no-store').json(result);
  } catch (err) {
    next(err);
  }
});


let roadTestCache,roadTestPending;
router.get('/road-environment-match-test',async(_req,res)=>{
 if(config.useMock)return res.json({status:'disabled_in_mock'});
 if(roadTestCache&&Date.now()-roadTestCache.time<600000)return res.json(roadTestCache.value);
 if(!roadTestPending)roadTestPending=(async()=>{
 const data=await loadRoadEnvironment();
 const pairs=[['안양 석수동','126.8992256668,37.4147321578','126.9004538918,37.4142865038'],['인천 청라·가정','126.6360696761,37.5198600448','126.6779279756,37.5228462073'],['서울역 → 강남역','서울역','강남역']];
 const results=[];
 for(const [name,from,to] of pairs){
 try{const [a,b]=await Promise.all([geocode(from),geocode(to)]);const routes=await getRoutes(a,b);
 results.push({name,routes:routes.map(r=>({distanceM:r.distanceM,vertexCount:r.path?.length??0,...matchRoadEnvironment(r.path,data.items)}))});
 }catch{results.push({name,status:'route_unavailable'});}
 }
 const value={status:data.status,sources:data.sources,normalized:data.items.length,checkedAt:data.checkedAt,results,note:'Proximity candidates only; not verified road identity or current hazards.'};
 roadTestCache={time:Date.now(),value};return value;
 })().finally(()=>{roadTestPending=null;});
 res.json(await roadTestPending);
});

let riskRouteCache,riskRoutePending;
router.get('/road-risk-route-test',async(_req,res)=>{
 if(config.useMock)return res.json({status:'disabled_in_mock'});
 const key=process.env.KOROAD_RISK_API_KEY;
 if(!key)return res.json({status:'not_configured'});
 if(riskRouteCache&&Date.now()-riskRouteCache.time<600000)return res.json(riskRouteCache.value);
 if(!riskRoutePending)riskRoutePending=(async()=>{
 const results=[];let calls=0;const deadline=Date.now()+18000;
 for(const [from,to] of [['서울역','강남역']]){
 try{
 const [a,b]=await Promise.all([geocode(from),geocode(to)]);
 const routes=await getRoutes(a,b);
 for(const r of routes.slice(0,1)){
 const p=r.path;
 if(!Array.isArray(p)||p.length<2||!p.every(v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)&&v[0]>=124&&v[0]<=132&&v[1]>=33&&v[1]<=39)){results.push({from,to,status:'invalid_path'});continue;}
 const chunks=[];let chunk=[];
 const wkt=c=>'LineString('+c.map(v=>v.join(' ')).join(',')+')';
 for(const v of p){if(chunk.length>=2&&wkt([...chunk,v]).length>3800){chunks.push(chunk);chunk=[chunk.at(-1)];}chunk.push(v);}
 if(chunk.length>=2)chunks.push(chunk);
 const items=new Map(),errors=[];let completed=0;const start=Date.now();
 for(const [i,c] of chunks.entries()){
 let received=0,total=null;
 try{for(let page=1;page<=20;page++){
 if(calls>=6||Date.now()>=deadline)throw Error('test_call_budget');
 calls++;
 const u=new URL('https://apis.data.go.kr/B552061/roadDgdgrLink/getRestRoadDgdgrLink');
 u.search=new URLSearchParams({ServiceKey:key,searchLineString:wkt(c),vhctyCd:'01',type:'json',numOfRows:'100',pageNo:String(page)});
 const response=await fetch(u,{signal:AbortSignal.timeout(Math.max(1,Math.min(6000,deadline-Date.now()))),redirect:'error'});
 if(!response.ok)throw Error('http_'+response.status);
 const d=await response.json();
 if(String(d.resultCode)!=='00')throw Error('api_result_error');
 const n=Number(d.totalCount),raw=d.items?.item,rows=Array.isArray(raw)?raw:raw?[raw]:[];
 if(!Number.isSafeInteger(n)||n<0||(total!==null&&total!==n)||Number(d.pageNo)!==page)throw Error('pagination_error');
 total=n;received+=rows.length;
 for(const x of rows){if(typeof x.line_string!=='string')throw Error('invalid_geometry');items.set(x.line_string,x);}
 if(received===total){completed++;break;}
 if(!rows.length||received>total||page===20)throw Error('incomplete_page');
 }}catch(e){errors.push({chunk:i,error:e.message==='test_call_budget'?'test_call_budget':e.name==='TimeoutError'?'timeout':'request_or_data_error'});}
 }
 const rows=[...items.values()],grades={},values=[];
 for(const x of rows){const g=String(x.anals_grd??'unknown');grades[g]=(grades[g]||0)+1;if(x.anals_value!=null&&String(x.anals_value).trim()!==''&&Number.isFinite(Number(x.anals_value)))values.push(Number(x.anals_value));}
 results.push({from,to,distanceM:r.distanceM,vertexCount:p.length,chunks:chunks.length,completedChunks:completed,status:completed===chunks.length?'complete':'partial',uniqueSegments:rows.length,grades,valueRange:values.length?[Math.min(...values),Math.max(...values)]:null,elapsedMs:Date.now()-start,errors,sample:rows.slice(0,3)});
 }
 }catch{results.push({from,to,status:'route_unavailable'});}
 }
 const value={status:results.length&&results.every(r=>r.status==='complete')?'ok':'partial',calls,results,checkedAt:new Date().toISOString(),note:'Unweighted segment counts; not route coverage or validated safety scores.'};riskRouteCache={time:Date.now(),value};return value;
 })().finally(()=>{riskRoutePending=null;});
 res.json(await riskRoutePending);
});

export default router;
