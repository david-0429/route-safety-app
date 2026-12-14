import https from 'node:https';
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


function vworldHttp11(url){
 return new Promise((resolve,reject)=>{
 const req=https.get(url,{ALPNProtocols:['http/1.1'],agent:false,headers:{Accept:'application/json'}},r=>{
 let body='',bytes=0;
 r.setEncoding('utf8');
 r.on('data',chunk=>{bytes+=Buffer.byteLength(chunk);if(bytes>2000000){req.destroy(Object.assign(new Error('response too large'),{code:'RESPONSE_TOO_LARGE'}));return;}body+=chunk;});
 r.on('error',reject);
 r.on('end',()=>resolve({status:r.statusCode,ok:r.statusCode>=200&&r.statusCode<300,headers:{get:k=>r.headers[k]},json:async()=>JSON.parse(body)}));
 });
 const timer=setTimeout(()=>req.destroy(Object.assign(new Error('timeout'),{code:'REQUEST_TIMEOUT'})),15000);
 req.on('close',()=>clearTimeout(timer));req.on('error',reject);
 });
}
let vwCache,vwPending;
app.get('/api/vworld-test',async(_req,res)=>{
 const key=process.env.VWORLD_API_KEY;
 if(!key)return res.json({status:'not_configured'});
 if(vwCache&&Date.now()-vwCache.time<120000)return res.json(vwCache.value);
 if(!vwPending)vwPending=(async()=>{
 const tests=[['link',{attrFilter:'link_id:=:2090055300'}],['box',{geomFilter:'BOX(126.97,37.55,126.98,37.56)'}],['line',{geomFilter:'LINESTRING(126.97 37.55,126.98 37.56)',buffer:'50'}]];
 const results=await Promise.all(tests.map(async ([name,extra])=>{
 const start=Date.now();
 try{
 const url=new URL('https://api.vworld.kr/req/data');
 url.search=new URLSearchParams({service:'data',version:'2.0',request:'GetFeature',data:'LT_L_MOCTLINK',key,format:'json',size:'3',page:'1',crs:'EPSG:4326',geometry:'true',attribute:'true',...(process.env.VWORLD_DOMAIN?{domain:process.env.VWORLD_DOMAIN}:{}),...extra});
 const r=await vworldHttp11(url);
 if(r.status>=300&&r.status<400){let targetHost=null;try{targetHost=new URL(r.headers.get('location'),url).hostname;}catch{}return {name,status:'redirect',httpStatus:r.status,targetHost,elapsedMs:Date.now()-start};}
 const d=await r.json().catch(()=>null),v=d?.response;
 const rows=Array.isArray(v?.result?.featureCollection?.features)?v.result.featureCollection.features:[];
 const code=String(v?.error?.code||'');
 return {name,httpStatus:r.status,status:!r.ok?'http_error':v?.status==='OK'&&rows.length?'ok':v?.status==='NOT_FOUND'?'no_data':v?.status==='ERROR'?'api_error':'unexpected_response',apiCode:['INVALID_KEY','INCORRECT_KEY','UNAVAILABLE_KEY','OVER_REQUEST_LIMIT','PARAM_REQUIRED','INVALID_TYPE','INVALID_RANGE','SYSTEM_ERROR','UNKNOWN_ERROR'].includes(code)?code:null,itemCount:rows.length,fields:['link_id','road_name','max_spd','rd_rank_h','rd_type_h'].filter(k=>rows.some(x=>Object.hasOwn(x.properties||{},k))),geometryTypes:[...new Set(rows.map(x=>x.geometry?.type).filter(x=>['LineString','MultiLineString'].includes(x)))],elapsedMs:Date.now()-start};
  }catch(e){const safe=v=>typeof v==='string'&&/^[A-Za-z0-9_]{1,80}$/.test(v)?v:null;return {name,status:'unavailable',errorName:safe(e?.name),code:safe(e?.cause?.code)||safe(e?.code)||'OTHER',causeName:safe(e?.cause?.name),redirectDetected:e?.cause?.message==='unexpected redirect',nestedCodes:(Array.isArray(e?.cause?.errors)?e.cause.errors:[]).map(x=>safe(x.code)).filter(Boolean).slice(0,8),elapsedMs:Date.now()-start};}
 }));
 const value={protocol:'HTTP/1.1',results,checkedAt:new Date().toISOString()};vwCache={time:Date.now(),value};return value;
 })().finally(()=>{vwPending=null;});
 res.json(await vwPending);
});


let esriCache,esriPending;
app.get('/api/esri-test',async(_req,res)=>{
 if(esriCache&&Date.now()-esriCache.time<120000)return res.json(esriCache.value);
 if(!esriPending)esriPending=(async()=>{
 async function probe(url,params){
 const start=Date.now();
 try{
 const u=new URL(url);u.search=new URLSearchParams({f:'json',...params});
 const r=await fetch(u,{signal:AbortSignal.timeout(12000),redirect:'manual'});
 const d=await r.json().catch(()=>null);
 return {info:{httpStatus:r.status,status:!r.ok?'http_error':d?.error?'api_error':d?'ok':'non_json',apiCode:Number.isInteger(d?.error?.code)?d.error.code:null,elapsedMs:Date.now()-start},d};
 }catch(e){return {info:{status:'unavailable',code:String(e?.cause?.code||e?.name||'OTHER').replace(/[^a-zA-Z0-9_]/g,'').slice(0,80),elapsedMs:Date.now()-start},d:null};}
 }
 const results=await Promise.all(['ITS_LINK','ITS_LINK_Data'].map(async name=>{
 const base='https://portal.esrikr.com/arcgis/rest/services/Hosted/'+name+'/FeatureServer';
 const root=await probe(base,{});const layers=Array.isArray(root.d?.layers)?root.d.layers.filter(l=>Number.isInteger(l.id)):[];const id=layers[0]?.id??0;
 const meta=await probe(base+'/'+id,{});
 const fields=Array.isArray(meta.d?.fields)?meta.d.fields.map(x=>({name:x.name,type:x.type})): [];
 const q=await probe(base+'/'+id+'/query',{where:'1=1',geometry:'126.97,37.55,126.98,37.56',geometryType:'esriGeometryEnvelope',inSR:'4326',outSR:'4326',spatialRel:'esriSpatialRelIntersects',outFields:'*',returnGeometry:'true',resultRecordCount:'3'});
 const rows=Array.isArray(q.d?.features)?q.d.features:[];
 return {name,root:root.info,layer:meta.info,layerId:id,fields,query:{...q.info,itemCount:rows.length,geometryCount:rows.filter(x=>Array.isArray(x.geometry?.paths)&&x.geometry.paths.length).length,attributeNames:Object.keys(rows[0]?.attributes||{}),exceededTransferLimit:q.d?.exceededTransferLimit??null}};
 }));
 const value={results,checkedAt:new Date().toISOString()};esriCache={time:Date.now(),value};return value;
 })().finally(()=>{esriPending=null;});
 res.json(await esriPending);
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
