import {nearestOnRoute, distanceM} from '../lib/geo.js';

// 한국도로교통공단 화물차 사고다발지역: 최근 3개년의 사망·중상 사고가
// 반경 100m에 4건 이상 모인 과거 이력. 현재 발생한 사고가 아니다.
const ENDPOINT='https://opendata.koroad.or.kr/data/rest/frequentzone/truck';
const REGION_ENDPOINT='https://dapi.kakao.com/v2/local/geo/coord2regioncode.json';
const MAX_YEAR=2024; // Source documents currently list through 2024; override with KOROAD_TRUCK_YEAR when updated.
const positiveYear=()=>{const n=Number(process.env.KOROAD_TRUCK_YEAR||MAX_YEAR);return Number.isInteger(n)&&n>=2019&&n<=2100?n:MAX_YEAR;};
const valid=p=>Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&p[0]>=124&&p[0]<=132&&p[1]>=33&&p[1]<=39;
const finite=n=>{const x=Number(n);return n==null||String(n).trim()===''||!Number.isFinite(x)?null:x;};
const cache=new Map(), pending=new Map();
const TTL=5*60*1000;
const yearFromId=id=>{const x=String(id||'').match(/^(20\d{2})/);return x?Number(x[1]):null;};
export function parseTruckData(body,year){
 const code=String(body?.resultCode??body?.response?.header?.resultCode??'');
 if(code==='03')return {status:'ok',items:[],total:0};
 if(code!=='00')return {status:'api_error',items:[],total:null,code:code||'invalid_response'};
 const root=body?.items?.item??body?.response?.body?.items?.item??[];
 const rows=Array.isArray(root)?root:root&&typeof root==='object'?[root]:[];
 const items=rows.flatMap(v=>{
  const x=finite(v.lo_crd),y=finite(v.la_crd);
  if(!valid([x,y]))return [];
  const accidentCount=finite(v.occrrnc_cnt),fatalities=finite(v.dth_dnv_cnt),seriousInjuries=finite(v.se_dnv_cnt);
  const id=String(v.afos_fid??v.afos_id??v.spot_cd??[x,y].join(':'));
  return [{id:'truck-'+year+'-'+id,x,y,kind:'truck',title:'화물차 사고다발지역 · '+String(v.spot_nm||v.sido_sgg_nm||'위치 미확인').slice(0,100),name:String(v.spot_nm||v.sido_sgg_nm||'위치 미확인').slice(0,100),accidentCount,fatalities,seriousInjuries,year,period:year-2+'~'+year,source:'한국도로교통공단',historicAccident:true,mock:false,observation:false,staticInventory:true}];
 });
 const total=finite(body?.totalCount??body?.response?.body?.totalCount);
 return {status:'ok',items,total};
}
export function sampleRoutePoints(path,spacingM=8000,maxPoints=15){
 if(!Array.isArray(path)||path.length<2||path.some(p=>!valid(p)))return [];
 const lengths=[],start=[0];let total=0;
 for(let i=1;i<path.length;i++){const d=distanceM(path[i-1],path[i]);lengths.push(d);total+=d;start.push(total);}
 const count=Math.min(maxPoints,Math.max(2,Math.ceil(total/spacingM)+1));
 const result=[];
 for(let i=0;i<count;i++){
  const target=i*total/(count-1);let j=1;
  while(j<start.length-1&&start[j]<target)j++;
  const fraction=lengths[j-1]?Math.min(1,Math.max(0,(target-start[j-1])/lengths[j-1])):0;
  const a=path[j-1],b=path[j];
  result.push([a[0]+fraction*(b[0]-a[0]),a[1]+fraction*(b[1]-a[1])]);
 }
 return result;
}
function cached(key,loader){
 const hit=cache.get(key);
 if(hit&&hit.expiry>Date.now())return Promise.resolve(hit.value);
 if(pending.has(key))return pending.get(key);
 const promise=loader().then(value=>{
  if(value.status==='ok'){if(cache.size>=250)cache.delete(cache.keys().next().value);cache.set(key,{expiry:Date.now()+(key.startsWith('region:')?24*60*60*1000:key.startsWith('truck:')?24*60*60*1000:TTL),value});}
  return value;
 }).catch(()=>({status:'unavailable'})).finally(()=>pending.delete(key));
 pending.set(key,promise);return promise;
}
function apiKey(){return process.env.KOROAD_TRUCK_API_KEY||process.env.KOROAD_AUTH_KEY||'';}
async function regionFor(p){
 const key=process.env.KAKAO_REST_API_KEY;
 if(!key)return {status:'not_configured'};
 const id='region:'+p.map(x=>x.toFixed(3)).join(':');
 return cached(id,async()=>{
  const u=new URL(REGION_ENDPOINT);
  u.search=new URLSearchParams({x:String(p[0]),y:String(p[1])});
  const response=await fetch(u,{headers:{Authorization:'KakaoAK '+key},redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok)return {status:'unavailable'};
  const body=await response.json();
  const code=body.documents?.find(x=>x.region_type==='B')?.code;
  if(!/^\d{10}$/.test(String(code||'')))return {status:'unavailable'};
  return {status:'ok',siDo:code.slice(0,2),guGun:code.slice(2,5)};
 });
}
async function districtHotspots(siDo,guGun,year){
 if(!apiKey())return {status:'not_configured'};
 return cached('truck:'+year+':'+siDo+':'+guGun,async()=>{
  let list=[],total=null;
  for(let page=1;page<=5;page++){
   const u=new URL(ENDPOINT);
   u.search=new URLSearchParams({authKey:apiKey(),searchYearCd:String(year),siDo,guGun,type:'json',numOfRows:'100',pageNo:String(page)});
   const r=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(12000)});
   if(!r.ok)return {status:r.status===401||r.status===403?'auth_error':'unavailable'};
   let raw;try{raw=await r.json();}catch{return {status:'invalid_response'};}
   const parsed=parseTruckData(raw,year);
   if(parsed.status!=='ok')return {status:parsed.status,code:parsed.code};
   list.push(...parsed.items);total=parsed.total;
   if(parsed.items.length<100||total!=null&&list.length>=total)return {status:'ok',items:list,year};
  }
  return {status:'partial',items:list,year};
 });
}
async function mapLimit(items,fn,max=4){
 const results=new Array(items.length);
 let cursor=0;
 await Promise.all(Array.from({length:Math.min(max,items.length)},async()=>{while(cursor<items.length){const index=cursor++;results[index]=await fn(items[index]);}}));
 return results;
}
export function matchTruckHotspots(path,items,{radiusM=200,limit=40}={}){
 const matched=[],seen=new Set();
 if(!Array.isArray(path)||path.length<2||path.some(x=>!valid(x)))return {matches:[],count:0,totalAccidents:null,truncated:false};
 for(const item of items){
  if(!valid([item.x,item.y])||seen.has(item.id))continue;
  seen.add(item.id);
  const near=nearestOnRoute([item.x,item.y],path);
  if(!near||near.offM>radiusM)continue;
  matched.push({...item,km:near.alongM/1000,offM:Math.round(near.offM)});
 }
 matched.sort((a,b)=>a.km-b.km||a.id.localeCompare(b.id));
 const counts=matched.map(x=>x.accidentCount);
 return {matches:matched.slice(0,limit),count:matched.length,totalAccidents:counts.every(Number.isFinite)?counts.reduce((a,b)=>a+b,0):null,truncated:matched.length>limit};
}
export async function routeDistricts(routes){
 const samples=routes.map(r=>sampleRoutePoints(r.path));
 const key=p=>p.map(x=>x.toFixed(3)).join(':');
 const deduped=[...new Map(samples.flat().map(p=>[key(p),p])).values()];
 const regions=await mapLimit(deduped,regionFor,4);
 const unique=[...new Map(regions.filter(x=>x?.status==='ok').map(x=>[x.siDo+x.guGun,x])).values()];
 const lookup=new Map(deduped.map((p,i)=>[key(p),regions[i]]));
 const byRoute=samples.map(points=>[...new Set(points.map(p=>{
   const region=lookup.get(key(p));
   return region?.status==='ok'?region.siDo+region.guGun:null;
 }))]);
 return {unique,byRoute,complete:regions.length>0&&regions.every(x=>x?.status==='ok')};
}

// Share the requests and nearby matches, but assess missing/capped districts
// only against the samples for the particular route.
export function districtCoverage(byRoute,selected,results,usable=x=>x?.status==='ok'){
 const available=new Set(selected.filter((_,i)=>usable(results[i])).map(d=>d.siDo+d.guGun));
 return byRoute.map(codes=>codes.length>0&&codes.every(code=>available.has(code)));
}
export async function getTruckHotspotsForRoutes(routes){
 if(!routes?.length)return [];
 if(!apiKey())return routes.map(()=>({status:'not_configured',matches:[],count:null,year:positiveYear()}));
 if(!process.env.KAKAO_REST_API_KEY)return routes.map(()=>({status:'not_configured',matches:[],count:null,year:positiveYear()}));
 const {unique,byRoute}=await routeDistricts(routes);
 if(!unique.length)return routes.map(()=>({status:'unavailable',matches:[],count:null,year:positiveYear()}));
 // Limit district requests even for unusually long routes.
 const selected=unique.slice(0,18);
 const year=positiveYear();
 const results=await mapLimit(selected,r=>districtHotspots(r.siDo,r.guGun,year),4);
 const ready=districtCoverage(byRoute,selected,results);
 const all=results.flatMap(x=>x?.items||[]);
 return routes.map((r,i)=>{
  const incomplete=!ready[i];
  const matched=matchTruckHotspots(r.path,all);
  return {status:incomplete?'partial':'ok',year,count:incomplete?null:matched.count,displayCount:matched.matches.length,totalAccidents:incomplete?null:matched.totalAccidents,matches:matched.matches,truncated:matched.truncated||incomplete};
 });
}
