import express from 'express';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import routeRouter from './routes/route.js';
import { HttpError } from './lib/errors.js';

import { getWeatherByCctv } from './services/weather.js';
import { diagnoseGyeonggi } from './services/gyeonggi.js';
const app = express();
let diagnosticCache;
let pending;

async function diagnoseAdditional(){
 const kakao=process.env.KAKAO_REST_API_KEY, weatherKey=process.env.DATA_GO_KR_SERVICE_KEY;
 async function probe(url,options,parse){
  try{const r=await fetch(url,{...options,signal:AbortSignal.timeout(12000),redirect:'error'});
   if(!r.ok)return {status:[401,403].includes(r.status)?'auth_error':r.status===429?'rate_limited':'http_error',httpStatus:r.status};
   return {httpStatus:r.status,...parse(await r.json())};
  }catch{return {status:'unavailable'};}
 }
 const headers={Authorization:'KakaoAK '+kakao};
 const now=new Date(Date.now()+9*3600000-20*60000);
 let hour=[2,5,8,11,14,17,20,23].filter(h=>h<=now.getUTCHours()).pop();
 if(hour===undefined){now.setUTCDate(now.getUTCDate()-1);hour=23;}
 const baseDate=now.toISOString().slice(0,10).replaceAll('-','');
 const forecast=new URL('https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst');
 forecast.search=new URLSearchParams({serviceKey:weatherKey||'',pageNo:'1',numOfRows:'1000',dataType:'JSON',base_date:baseDate,base_time:String(hour).padStart(2,'0')+'00',nx:'60',ny:'127'});
 const [kakaoLocal,kakaoDirections,forecastWeather]=await Promise.all([
 kakao?probe('https://dapi.kakao.com/v2/local/search/keyword.json?query='+encodeURIComponent('서울역'),{headers},d=>({status:d.documents?.some(x=>Number.isFinite(Number(x.x))&&Number.isFinite(Number(x.y)))?'ok':'no_data',itemCount:d.documents?.length??0})): {status:'not_configured'},
 kakao?probe('https://apis-navi.kakaomobility.com/v1/directions?origin=126.9707,37.5547&destination=127.0276,37.4979&alternatives=true',{headers},d=>{const routes=(d.routes||[]).filter(x=>x.result_code===0&&x.summary?.distance>0&&x.summary?.duration>0);return {status:routes.length?'ok':'api_error',resultCode:d.routes?.[0]?.result_code??null,routeCount:routes.length,routes:routes.map(x=>{const roads=(x.sections||[]).flatMap(s=>s.roads||[]);return {distanceM:x.summary.distance,durationS:x.summary.duration,roadCount:roads.length,geometryCount:roads.filter(r=>Array.isArray(r.vertexes)&&r.vertexes.length>=4).length,speedCount:roads.filter(r=>Number.isFinite(r.traffic_speed)).length,trafficStateCount:roads.filter(r=>Number.isFinite(r.traffic_state)).length,trafficStates:[...new Set(roads.map(r=>r.traffic_state).filter(Number.isFinite))]};})};}): {status:'not_configured'},
 weatherKey?probe(forecast,{},d=>{const code=String(d.response?.header?.resultCode??'');const items=d.response?.body?.items?.item;const categories=Array.isArray(items)?[...new Set(items.map(x=>x.category))]:[];const required=['TMP','POP','SNO','WSD','REH','SKY'];return {status:code==='00'&&required.every(x=>categories.includes(x))?'ok':code==='00'?'partial':'api_error',apiCode:code,itemCount:Array.isArray(items)?items.length:0,categories,missing:required.filter(x=>!categories.includes(x)),baseDate,baseTime:String(hour).padStart(2,'0')+'00'};}):{status:'not_configured'}
 ]);
 return {kakaoLocal,kakaoDirections,forecastWeather,kakaoMap:{status:process.env.KAKAO_JS_KEY?'key_configured_browser_test_required':'not_configured'}};
}

async function diagnose() {
  const key = process.env.ITS_API_KEY;
  const its = async () => {
    if (!key) return {status:'not_configured'};
    const start = Date.now();
    try {
      const url = new URL('/eventInfo', process.env.ITS_BASE_URL || 'https://openapi.its.go.kr:9443');
      url.search = new URLSearchParams({apiKey:key,type:'all',eventType:'all',getType:'json',minX:'126.95',maxX:'127.20',minY:'37.20',maxY:'37.45'});
      const r = await fetch(url,{signal:AbortSignal.timeout(15000),redirect:'error'});
      const data = await r.json().catch(()=>null);
      return {status:r.ok?'http_response':'http_error',httpStatus:r.status,json:!!data,elapsedMs:Date.now()-start};
     } catch (err) {
      const allowed = new Set(['UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_SOCKET','ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENETUNREACH','EHOSTUNREACH','CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE','DEPTH_ZERO_SELF_SIGNED_CERT','ERR_TLS_CERT_ALTNAME_INVALID']);
      const raw = err?.cause?.code;
      const code = allowed.has(raw) ? raw : err?.name === 'TimeoutError' ? 'REQUEST_TIMEOUT' : 'OTHER';
      return {status:'unavailable',code,elapsedMs:Date.now()-start};
    }
  };
  const [traffic,weather,gyeonggi,additional] = await Promise.all([its(),getWeatherByCctv('0500C00001'),diagnoseGyeonggi(),diagnoseAdditional()]);
  return {...additional,traffic,gyeonggi,weather:{status:weather.status,itemCount:weather.items.length},checkedAt:new Date().toISOString()};
}
app.get('/api/diagnostics', async (_req,res) => {
  if (config.useMock) return res.json({mock:true,status:'disabled_in_mock'});
  if (diagnosticCache && Date.now()-diagnosticCache.time<120000) return res.json(diagnosticCache.value);
  if (!pending) pending=diagnose().then(value=>{diagnosticCache={time:Date.now(),value};return value;}).finally(()=>{pending=null;});
  res.json(await pending);
});

app.get('/kakao-map-test',(_req,res)=>{
 const key=process.env.KAKAO_JS_KEY||'';
 if(!/^[a-fA-F0-9]{32}$/.test(key))return res.status(503).send('JavaScript key missing or invalid format');
 res.set('Cache-Control','no-store').type('html').send('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kakao map test</title><h1>카카오맵 SDK 테스트</h1><p id="status">SDK 로딩 중</p><div id="map" style="height:65vh;width:100%"></div><script>function failed(){document.getElementById("status").textContent="SDK 로딩 실패: 키 및 도메인 설정 확인";}function ready(){try{kakao.maps.load(function(){try{const p=new kakao.maps.LatLng(37.5547,126.9707);const m=new kakao.maps.Map(document.getElementById("map"),{center:p,level:4});new kakao.maps.Marker({map:m,position:p});new kakao.maps.Polyline({map:m,path:[p,new kakao.maps.LatLng(37.557,126.974)],strokeWeight:5,strokeColor:"#2879ef"});document.getElementById("status").textContent="SDK 초기화 성공 — 지도 타일, 마커, 파란 선이 보이는지 확인하세요.";}catch(e){failed();}});}catch(e){failed();}}setTimeout(function(){if(document.getElementById("status").textContent==="SDK 로딩 중")failed();},15000);</script><script src="https://dapi.kakao.com/v2/maps/sdk.js?appkey='+key+'&amp;autoload=false" onload="ready()" onerror="failed()"></script></html>');
});

let alternativeCache, alternativePending;
app.get('/api/kakao-route-test',async(_req,res)=>{
 const key=process.env.KAKAO_REST_API_KEY;
 if(!key)return res.json({status:'not_configured'});
 if(alternativeCache&&Date.now()-alternativeCache.time<300000)return res.json(alternativeCache.value);
 if(!alternativePending)alternativePending=(async()=>{
 const pairs=[['서울역 → 강남역','126.9707,37.5547','127.0276,37.4979'],['수원역 → 판교역','127.0000,37.2658','127.1112,37.3947'],['김포시청 → 일산역','126.7156,37.6153','126.7700,37.6821']];
 const results=[];
 for(const [name,origin,destination] of pairs){
 const options=[];
 for(const priority of ['RECOMMEND','TIME','DISTANCE']){
 try{
 const url=new URL('https://apis-navi.kakaomobility.com/v1/directions');
 url.search=new URLSearchParams({origin,destination,priority,alternatives:'true'});
 const r=await fetch(url,{headers:{Authorization:'KakaoAK '+key},signal:AbortSignal.timeout(8000),redirect:'error'});
 if(!r.ok){options.push({priority,httpStatus:r.status});continue;}
 const d=await r.json();
 const routes=(d.routes||[]).filter(x=>x.result_code===0&&x.summary?.distance>0&&x.summary?.duration>0).map(x=>{
 const roads=(x.sections||[]).flatMap(s=>s.roads||[]);
 const vertices=roads.flatMap(r=>r.vertexes||[]);
 return {distanceM:x.summary.distance,durationS:x.summary.duration,roadCount:roads.length,geometryCount:roads.filter(r=>r.vertexes?.length>=4).length,speedCount:roads.filter(r=>Number.isFinite(r.traffic_speed)).length,trafficStateCount:roads.filter(r=>Number.isFinite(r.traffic_state)).length,signature:JSON.stringify(vertices)};
 });
 options.push({priority,httpStatus:r.status,resultCode:d.routes?.[0]?.result_code??null,routes});
 }catch{options.push({priority,status:'unavailable'});}
 }
 const unique=new Set(options.flatMap(o=>(o.routes||[]).filter(r=>r.signature!=='[]').map(r=>r.signature)));
 results.push({name,uniqueGeometryCount:unique.size,options:options.map(o=>({...o,routes:o.routes?.map(({signature,...r})=>r)}))});
 }
 const value={results,checkedAt:new Date().toISOString()};alternativeCache={time:Date.now(),value};return value;
 })().finally(()=>{alternativePending=null;});
 res.json(await alternativePending);
});



let accidentProbeCache,accidentProbePending;
app.get('/api/accident-test',async(_req,res)=>{
 const key=process.env.DATA_GO_KR_SERVICE_KEY;
 if(!key)return res.json({status:'not_configured'});
 if(accidentProbeCache&&Date.now()-accidentProbeCache.time<120000)return res.json(accidentProbeCache.value);
 if(!accidentProbePending)accidentProbePending=(async()=>{
 const specs=[['general','B552061/frequentzoneLg/getRestFrequentzoneLg',{searchYearCd:'2024',siDo:'11',guGun:'200',type:'json'}],...([['2023','11','740'],['2024','51','130'],['2024','41','610'],['2024','11','740']].map(([searchYearCd,siDo,guGun])=>['freezing-'+searchYearCd+'-'+siDo+'-'+guGun,'B552061/frequentzoneFreezing/getRestFrequentzoneFreezing',{searchYearCd,siDo,guGun,type:'json'}])),['road','1613000/ROAD_TYPE/T_OD_ROAD_TYPE_SEG_INFO',{}]];
 const results=await Promise.all(specs.map(async ([name,path,params])=>{
 const start=Date.now();
 try{
 const u=new URL('https://apis.data.go.kr/'+path);u.search=new URLSearchParams({[name==='road'?'serviceKey':'ServiceKey']:key,pageNo:'1',numOfRows:'10',...params});
 const r=await fetch(u,{signal:AbortSignal.timeout(15000),redirect:'error'});const body=await r.text();let d;try{d=JSON.parse(body);}catch{}
 const root=d?.response||d||{},b=root.body||root;
 const raw=b.items?.item??b.items??b.data;const rows=Array.isArray(raw)?raw:raw&&typeof raw==='object'?[raw]:[];
 const code=String(root.header?.resultCode??root.resultCode??body.match(/<(?:returnReasonCode|resultCode)>\s*(\d+)\s*</)?.[1]??'');
 return {name,httpStatus:r.status,apiCode:/^\d{1,8}$/.test(code)?code:null,status:!r.ok?'http_error':['00','0000','0'].includes(code)?rows.length?'ok':'no_data':code==='03'?'no_data':'unverified_response',itemCount:rows.length,fields:Object.keys(rows[0]||{}).filter(k=>/^[a-zA-Z0-9_]{1,80}$/.test(k)),coordinateCount:rows.filter(x=>x.lo_crd!=null&&x.la_crd!=null).length,polygonCount:rows.filter(x=>x.geom_json).length,elapsedMs:Date.now()-start};
 }catch(e){return {name,status:'unavailable',code:String(e?.cause?.code||e?.name||'OTHER').replace(/[^a-zA-Z0-9_]/g,'').slice(0,80),elapsedMs:Date.now()-start};}
 }));
 const value={results,year:2024,roadParametersVerified:false,checkedAt:new Date().toISOString()};accidentProbeCache={time:Date.now(),value};return value;
 })().finally(()=>{accidentProbePending=null;});
 res.json(await accidentProbePending);
});


let roadEnvironmentCache, roadEnvironmentPending;
app.get('/api/road-environment-test', async (_req,res) => {
  if(config.useMock) return res.json({status:'disabled_in_mock'});
  if(roadEnvironmentCache && Date.now()-roadEnvironmentCache.time<600000) return res.json(roadEnvironmentCache.value);
  if(!roadEnvironmentPending) roadEnvironmentPending=(async()=>{
    const specs=[['slope','DSSP-IF-10006','SAFETYDATA_SLOPE_API_KEY'],['curve','DSSP-IF-10007','SAFETYDATA_CURVE_API_KEY']];
    const results=await Promise.all(specs.map(async ([name,id,env])=>{
      const key=process.env[env];
      if(!key) return {name,id,status:'not_configured'};
      const start=Date.now();
      try {
        const url=new URL('https://www.safetydata.go.kr/V2/api/'+id);
        url.search=new URLSearchParams({serviceKey:key,pageNo:'1',numOfRows:'5',returnType:'json'});
        const r=await fetch(url,{signal:AbortSignal.timeout(15000),redirect:'error'});
        const body=await r.text();
        let data; try {data=JSON.parse(body);} catch {}
        // Never expose credentials, including if the upstream echoes them.
        const redact=s=>String(s).split(key).join('[redacted]').split(encodeURIComponent(key)).join('[redacted]').slice(0,12000);
        const root=data?.response??data;
        const payload=root?.body??root;
        const raw=payload?.items?.item??payload?.items??payload?.data??payload?.list??(Array.isArray(payload)?payload:null);
        const rows=Array.isArray(raw)?raw:raw&&typeof raw==='object'?[raw]:[];
        return {name,id,status:!r.ok?'http_error':rows.length?'rows_detected':'response_received_unverified',httpStatus:r.status,contentType:r.headers.get('content-type'),elapsedMs:Date.now()-start,topLevelFields:Object.keys(data??{}).slice(0,40),itemCount:rows.length,fields:Object.keys(rows[0]??{}),sample: redact(JSON.stringify(data??body))};
      } catch(e) {
        return {name,id,status:'unavailable',error:e?.name==='TimeoutError'?'timeout':'request_failed',elapsedMs:Date.now()-start};
      }
    }));
    const value={results,checkedAt:new Date().toISOString(),note:'HTTP response and detected rows do not establish API-level success.'};
    roadEnvironmentCache={time:Date.now(),value};return value;
  })().finally(()=>{roadEnvironmentPending=null;});
  res.json(await roadEnvironmentPending);
});


let roadAuditCache, roadAuditPending;
app.get('/api/road-environment-audit',async (_req,res)=>{
 if(config.useMock)return res.json({status:'disabled_in_mock'});
 if(roadAuditCache&&Date.now()-roadAuditCache.time<86400000)return res.json(roadAuditCache.value);
 if(!roadAuditPending)roadAuditPending=(async()=>{
 const specs=[['slope','DSSP-IF-10006','SAFETYDATA_SLOPE_API_KEY'],['curve','DSSP-IF-10007','SAFETYDATA_CURVE_API_KEY']];
 const datasets=await Promise.all(specs.map(async ([name,id,env])=>{
 const key=process.env[env], rows=[];let total=null,pages=0, status='partial';
 if(!key)return {name,status:'not_configured',rows,total,pages};
 try{
 for(let page=1;page<=50;page++){
 const u=new URL('https://www.safetydata.go.kr/V2/api/'+id);
 u.search=new URLSearchParams({serviceKey:key,pageNo:String(page),numOfRows:'100',returnType:'json'});
 const r=await fetch(u,{signal:AbortSignal.timeout(15000),redirect:'error'});
 if(!r.ok){status='http_error';break;}
 const d=await r.json();
 if(String(d.header?.resultCode)!=='00'||!Array.isArray(d.body)){status='api_error';break;}
 const n=Number(d.totalCount);
 if(!Number.isSafeInteger(n)||n<0|| (total!==null&&total!==n)){status='inconsistent_total';break;}
 total=n;
 if(Number(d.pageNo)!==page){status='unexpected_page';break;}
 pages++;
 if(!d.body.length&&rows.length<total){status='empty_page';break;}
 rows.push(...d.body);
 if(rows.length>=total){status=rows.length===total?'complete':'inconsistent_count';break;}
 }
 }catch{status='request_failed';}
 return {name,status,rows,total,pages};
 }));
 const summarize=({name,status,rows,total,pages})=>{
 const regions={},geometry={},years={},ids=new Set();let duplicateIds=0,missingIds=0,validCoordinates=0,missingLinks=0,invalidDates=0,validGeometry=0;
 for(const x of rows){
 const id=x.SFTY_DTIN_ID;if(!id)missingIds++;else if(ids.has(id))duplicateIds++;else ids.add(id);
 const lon=Number(x.LOT),lat=Number(x.LAT);
 if(x.LOT!=null&&x.LAT!=null&&lon>=124&&lon<=132&&lat>=33&&lat<=39)validCoordinates++;
 if(!x.RLTN_LNK_ID)missingLinks++;
 const region=String(x.ROAD_NM_ADDR||x.LOTNO_ADDR||'unknown').trim().split(/\s+/)[0];
 const safeRegion=/^[가-힣]{2,12}$/.test(region)?region:'unknown';regions[safeRegion]=(regions[safeRegion]||0)+1;
 const w=String(x.SHOT_INFO_WLLKNTXT||'').trim(),kind=w.match(/^(POINT|LINESTRING|LINE|POLYGON|MULTILINESTRING|MULTIPOLYGON)\s*\(/i)?.[1]?.toUpperCase()||'unknown';
 geometry[kind]=(geometry[kind]||0)+1;
 const pairs=[...w.matchAll(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g)];
 if(kind!=='unknown'&&pairs.length>=(kind==='POINT'?1:2)&&pairs.every(m=>Number(m[1])>=124&&Number(m[1])<=132&&Number(m[2])>=33&&Number(m[2])<=39))validGeometry++;
 const raw=String(x.DTIN_CRTR_YMD??'').trim();let year=null;
 if(/^\d{8}$/.test(raw)&&Number(raw.slice(0,4))>=1900&&Number(raw.slice(0,4))<=2100)year=raw.slice(0,4);
 else if(/^\d{5}(\.\d+)?$/.test(raw)&&Number(raw)>=20000&&Number(raw)<=80000)year=String(new Date(Date.UTC(1899,11,30)+Number(raw)*86400000).getUTCFullYear());
 if(year)years[year]=(years[year]||0)+1;else invalidDates++;
 }
 return {name,status,total,received:rows.length,pages,uniqueIds:ids.size,duplicateIds,missingIds,validCoordinates,missingLinks,geometry,validGeometry,regions,years,invalidDates};
 };
 const a=new Set(datasets[0].rows.map(x=>x.SFTY_DTIN_ID).filter(Boolean));
 const b=new Set(datasets[1].rows.map(x=>x.SFTY_DTIN_ID).filter(Boolean));
 const value={results:datasets.map(summarize),sharedIds:[...a].filter(x=>b.has(x)).length,checkedAt:new Date().toISOString(),notes:['Coordinate check uses approximate Korea bounding box; geometry check is preliminary, not full WKT validation.','Numeric dates interpreted as Excel serial dates; confirm source specification.','Shared IDs do not detect all overlapping road segments.']};
 roadAuditCache={time:Date.now(),value};return value;
 })().finally(()=>{roadAuditPending=null;});
 res.json(await roadAuditPending);
});

// Fixed sample only. Share one attempt per process, including failures, to conserve quota.
let riskAreaAttempt;
async function probeRiskArea(key) {
  const start = Date.now();
  const url = new URL('https://apis.data.go.kr/B552061/accidentRiskArea/getRestAccidentRiskArea');
  url.search = new URLSearchParams({
    ServiceKey: key, searchYearCd: '2025', siDo: '11', guGun: '680',
    type: 'json', numOfRows: '1', pageNo: '1'
  });
  const result = { year: 2025, district: '11680', checkedAt: new Date(start).toISOString() };
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'error' });
    result.httpStatus = response.status;
    const raw = await response.text();
    let data;
    try { data = JSON.parse(raw); } catch { /* Gateway errors can be XML or plain text. */ }
    const root = data?.response ?? data;
    const body = root?.body ?? root;
    const code = String(root?.header?.resultCode ?? root?.resultCode ??
      raw.match(/<(?:returnReasonCode|resultCode)>\s*(\d+)\s*</i)?.[1] ?? '').trim();
    result.apiCode = /^\d{1,5}$/.test(code) ? code : null;
    // Only return known status values and numeric summaries, never the URL or raw response.
    if ([401,403].includes(response.status) || ['20','30','31','32','33'].includes(code) ||
        /SERVICE_(?:KEY|ACCESS)_DENIED|SERVICE_KEY_IS_NOT_REGISTERED|unauthorized|forbidden/i.test(raw)) {
      result.status = 'auth_error';
      result.reason = /SERVICE_ACCESS_DENIED|SERVICE_KEY_IS_NOT_REGISTERED_FOR_SERVICE|활용신청/i.test(raw) ? 'service_permission'
        : /SERVICE_KEY_IS_NOT_REGISTERED/i.test(raw) ? 'key_not_registered'
        : /UNREGISTERED_IP/i.test(raw) ? 'ip_not_registered' : 'unspecified';
    } else if (response.status === 429 || code === '22') {
      result.status = 'rate_limited';
    } else if (!response.ok) {
      result.status = 'http_error';
    } else if (code === '03') {
      result.status = 'no_data';
    } else if (!data || code !== '00') {
      result.status = data || result.apiCode ? 'api_error' : 'unexpected_response';
    } else {
      const count = n => /^\d{1,9}$/.test(String(n)) ? Number(n) : null;
      const items = body?.items?.item ?? body?.items;
      const rows = Array.isArray(items) ? items : items?.tot_acc_cnt != null ? [items] : [];
      const first = rows[0];
      result.totalCount = count(body?.totalCount);
      result.itemCount = rows.length;
      result.accidents = count(first?.tot_acc_cnt);
      result.deaths = count(first?.tot_dth_dnv_cnt);
      result.seriousInjuries = count(first?.tot_se_dnv_cnt);
      const x = Number(first?.cntpnt_utmk_x_crd), y = Number(first?.cntpnt_utmk_y_crd);
      result.hasCenter = x > 900000 && x < 1050000 && y > 1850000 && y < 2020000;
      result.hasPolygon = /^\s*(MULTI)?POLYGON\s*\(\s*\(.*\)\s*\)\s*$/is.test(first?.geom_wkt ?? '');
      result.hasAreaId = first?.acc_risk_area_id != null && String(first.acc_risk_area_id).trim() !== '';
      result.hasCauses = Boolean(first?.cause_anals_ty_nm?.length);
      result.polygonPairs = result.hasPolygon
        ? (first.geom_wkt.match(/-?\d+(?:\.\d+)?\s+-?\d+(?:\.\d+)?/g) || []).length : 0;
      result.status = rows.length === 0 && result.totalCount === 0 ? 'no_data'
        : rows.length === 1 && result.accidents !== null && result.hasCenter && result.hasPolygon && result.polygonPairs >= 4 ? 'ok' : 'partial';
    }
  } catch (error) {
    result.status = error?.name === 'TimeoutError' ? 'timeout' : 'request_failed';
  }
  return { ...result, elapsedMs: Date.now() - start };
}

app.get('/api/accident-risk-area-test', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  if (config.useMock) return res.json({status:'disabled_in_mock'});
  const key = (process.env.DATA_GO_KR_SERVICE_KEY || '').trim();
  if (!key) return res.json({status:'not_configured'});
  riskAreaAttempt ??= probeRiskArea(key);
  return res.json(await riskAreaAttempt);
});

let roadRiskTestCache, roadRiskTestPending;
app.get('/api/road-risk-test', async (_req,res)=>{
 const key=process.env.KOROAD_RISK_API_KEY;
 if(!key)return res.json({status:'not_configured'});
 if(roadRiskTestCache&&Date.now()-roadRiskTestCache.time<300000)return res.json(roadRiskTestCache.value);
 if(!roadRiskTestPending)roadRiskTestPending=(async()=>{
 const start=Date.now();
 const url=new URL('https://apis.data.go.kr/B552061/roadDgdgrLink/getRestRoadDgdgrLink');
 url.search=new URLSearchParams({ServiceKey:key,searchLineString:'LineString(126.9877427718531 37.571846624073224,126.9878281347612 37.572345363517954)',vhctyCd:'01',type:'json',numOfRows:'10',pageNo:'1'});
 let value;
 try{
 const r=await fetch(url,{signal:AbortSignal.timeout(20000),redirect:'error'});
 const raw=await r.text();
 let parsed;try{parsed=JSON.parse(raw);}catch{}
 const header=parsed?.response?.header??parsed?.header;
 const resultCode=header?.resultCode??parsed?.resultCode??raw.match(/<(?:resultCode|returnReasonCode)>([^<]+)</)?.[1]??null;
 const redact=s=>s.split(key).join('[REDACTED]').split(encodeURIComponent(key)).join('[REDACTED]').replace(/(servicekey\s*[=:]\s*)[^&\s<"]+/gi,'$1[REDACTED]');
 value={status:r.ok&&String(resultCode)==='00'?'ok':'unverified_or_error',httpStatus:r.status,resultCode,contentType:r.headers.get('content-type'),responsePreview:redact(raw).slice(0,12000)};
 }catch(e){value={status:'unavailable',errorType:e.name};}
 value.elapsedMs=Date.now()-start;value.checkedAt=new Date().toISOString();
 roadRiskTestCache={time:Date.now(),value};return value;
 })().finally(()=>{roadRiskTestPending=null;});
 res.json(await roadRiskTestPending);
});

app.get('/api/map-config',(_req,res)=>res.set('Cache-Control','no-store').json({key:process.env.KAKAO_JS_KEY||null}));
app.get('/api/auth-config', (_req,res)=>{const url=process.env.SUPABASE_URL||'',key=process.env.SUPABASE_PUBLISHABLE_KEY||'';res.set('Cache-Control','no-store').json(/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)&&key.startsWith('sb_publishable_')?{url,key}:{url:null,key:null});});
app.get('/api/health', (_req, res) => res.json({ ok: true, mock: config.useMock }));
app.use('/api', routeRouter);
app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));

app.use((err, _req, res, _next) => {
  const status = err instanceof HttpError ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: err.message || '서버 오류' });
});

app.listen(config.port, () => {
  console.log(`서버 실행: http://localhost:${config.port} (${config.useMock ? '샘플 모드' : '실제 카카오 모드'})`);
});
