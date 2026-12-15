import {routeDistricts,matchTruckHotspots} from './truck-hotspots.js';

// Official historical hotspot lists. Matching the published representative point to a
// searched polyline is approximate and does not represent every accident on that road.
const BASE='https://apis.data.go.kr/B552061/';
const TYPES={general:'frequentzoneLg/getRestFrequentzoneLg',freezing:'frequentzoneFreezing/getRestFrequentzoneFreezing'};
const DEFAULT_YEAR=2024;
const year=()=>{const n=Number(process.env.KOROAD_ACCIDENT_YEAR||DEFAULT_YEAR);return Number.isInteger(n)&&n>=2019&&n<=2100?n:DEFAULT_YEAR;};
const finite=n=>n==null||String(n).trim()===''||!Number.isFinite(Number(n))?null:Number(n);
const valid=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&x>=124&&x<=132&&y>=33&&y<=39;
const cache=new Map(),pending=new Map(),TTL=24*60*60*1000;
export function parseAccidentHistory(body,type,searchYear){
 const code=String(body?.resultCode??body?.response?.header?.resultCode??'');
 if(code==='03')return {status:'ok',items:[],total:0};
 if(code!=='00')return {status:'api_error',items:[],total:null,code:code||'invalid_response'};
 const raw=body?.items?.item??body?.response?.body?.items?.item??[];
 const rows=Array.isArray(raw)?raw:raw&&typeof raw==='object'?[raw]:[];
 const items=rows.flatMap(v=>{
  const x=finite(v.lo_crd),y=finite(v.la_crd);if(!valid(x,y))return [];
  const id=String(v.afos_fid??v.afos_id??v.spot_cd??[x,y].join(':'));
  const name=String(v.spot_nm||v.sido_sgg_nm||'위치 미확인').slice(0,100);
  return [{id:type+'-'+searchYear+'-'+id,kind:type, x,y,name,title:(type==='freezing'?'결빙':'일반')+' 과거 사고다발지역 · '+name,
   accidentCount:finite(v.occrrnc_cnt),casualties:finite(v.caslt_cnt),fatalities:finite(v.dth_dnv_cnt),
   seriousInjuries:finite(v.se_dnv_cnt),minorInjuries:finite(v.sl_dnv_cnt),year:searchYear,
   source:'한국도로교통공단',historicAccident:true,mock:false,observation:false,staticInventory:true}];
 });
 const total=finite(body?.totalCount??body?.response?.body?.totalCount);
 return {status:'ok',items,total};
}
export function matchAccidentHistory(path,items){return matchTruckHotspots(path,items,{radiusM:200,limit:40});}
async function districtData(type,siDo,guGun,searchYear){
 const id=[type,siDo,guGun,searchYear].join(':');
 const hit=cache.get(id);if(hit?.expires>Date.now())return hit.value;
 if(pending.has(id))return pending.get(id);
 const promise=(async()=>{
  const key=process.env.DATA_GO_KR_SERVICE_KEY;
  if(!key)return {status:'not_configured',items:[]};
  const all=[];let total=null;
  for(let page=1;page<=3;page++){
   const url=new URL(BASE+TYPES[type]);
   url.search=new URLSearchParams({ServiceKey:key,searchYearCd:String(searchYear),siDo,guGun,type:'json',pageNo:String(page),numOfRows:'100'});
   let response;try{response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(10000)});}catch{return {status:'unavailable',items:[]};}
   if(!response.ok)return {status:response.status===401||response.status===403?'auth_error':'unavailable',items:[]};
   let body;try{body=await response.json();}catch{return {status:'invalid_response',items:[]};}
   const parsed=parseAccidentHistory(body,type,searchYear);
   if(parsed.status!=='ok')return {status:parsed.status,items:[],code:parsed.code};
   all.push(...parsed.items);total=parsed.total;
   if(parsed.items.length<100||(total!==null&&all.length>=total))return {status:'ok',items:all};
  }
  return {status:'partial',items:all};
 })().then(value=>{if(value.status==='ok'){if(cache.size>=400)cache.delete(cache.keys().next().value);cache.set(id,{expires:Date.now()+TTL,value});}return value;})
 .finally(()=>pending.delete(id));
 pending.set(id,promise);return promise;
}
async function limitedMap(items,fn,max=6){
 const result=new Array(items.length);let cursor=0;
 await Promise.all(Array.from({length:Math.min(items.length,max)},async()=>{while(cursor<items.length){const i=cursor++;result[i]=await fn(items[i]);}}));
 return result;
}
export async function getAccidentHistoryForRoutes(routes){
 if(!routes?.length)return [];
 const empty=status=>routes.map(()=>({general:{status,count:null,displayCount:0},freezing:{status,count:null,displayCount:0}}));
 if(!process.env.DATA_GO_KR_SERVICE_KEY||!process.env.KAKAO_REST_API_KEY)return empty('not_configured');
 let districts;try{districts=await routeDistricts(routes);}catch{return empty('unavailable');}
 const selected=districts.unique.slice(0,18);
 if(!selected.length)return empty('unavailable');
 const searchYear=year();
 const data=await Promise.all(Object.keys(TYPES).map(async type=>{
  const found=await limitedMap(selected,d=>districtData(type,d.siDo,d.guGun,searchYear));
  const complete=districts.complete&&selected.length===districts.unique.length&&found.every(r=>r?.status==='ok');
  const unique=[...new Map(found.flatMap(r=>r?.items||[]).map(x=>[x.id,x])).values()];
  return [type,{complete,items:unique}];
 }));
 const groups=Object.fromEntries(data);
 return routes.map(r=>Object.fromEntries(Object.entries(groups).map(([type,info])=>{
  const m=matchAccidentHistory(r.path,info.items);
  return [type,{status:info.complete?'ok':'partial',year:searchYear,period:type==='freezing'?(searchYear-4)+'~'+searchYear:String(searchYear),
   count:info.complete?m.count:null,displayCount:m.matches.length,
   totalAccidents:info.complete?m.totalAccidents:null,truncated:m.truncated||!info.complete,
   radiusM:200,source:'한국도로교통공단',matchMethod:'representative_point_distance',
   // Keep individual historical locations out of the live-incident map layer.
   matches:m.matches.map(({id,name,x,y,km,offM,accidentCount,fatalities,seriousInjuries,year})=>({id,name,x,y,km,offM,accidentCount,fatalities,seriousInjuries,year}))}];
 })));
}
