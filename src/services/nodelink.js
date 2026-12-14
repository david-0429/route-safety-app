import {distanceM,nearestOnRoute} from '../lib/geo.js';
import {getWeatherByLink} from './weather.js';
import {latestObservation} from './road-weather.js';
export function analyzePath(path,lookup){
 const types={}, links=new Map();let total=0,matched=0,lanes=0,laneM=0,speed=0,speedM=0;
 for(let i=1;i<path.length;i++){
 const a=path[i-1],b=path[i],len=distanceM(a,b),n=Math.max(1,Math.ceil(len/50));
 for(let j=0;j<n;j++){
 const t=(j+.5)/n,p=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],w=len/n;total+=w;
 let best=null;
 for(const row of lookup(p)){
 const m=nearestOnRoute(p,JSON.parse(row.geom));if(!m||m.offM>25)continue;
 if(!best||m.offM<best.d)best={row,d:m.offM};
 }
 if(!best)continue;
 const r=best.row;matched+=w;types[r.type]=(types[r.type]||0)+w;
 if(r.lanes>0){lanes+=r.lanes*w;laneM+=w;}if(r.speed>0){speed+=r.speed*w;speedM+=w;}
 if(!links.has(r.link))links.set(r.link,{id:r.link,km:(total-w/2)/1000});
 }
 }
 return {status:matched?'ok':'no_coverage',coverage:total?matched/total:0,typeMeters:types,matchedM:matched,totalM:total,averageLanes:laneM?lanes/laneM:null,averageSpeed:speedM?speed/speedM:null,links:[...links.values()]};
}
const endpoint='https://portal.esrikr.com/arcgis/rest/services/Hosted/ITS_LINK/FeatureServer/0/query';
const step=.025;
function cells(path){
 const keys=new Set();
 for(let i=1;i<path.length;i++){
 const a=path[i-1],b=path[i],n=Math.max(1,Math.ceil(distanceM(a,b)/500));
 for(let j=0;j<=n;j++){const t=j/n;keys.add(Math.floor((a[0]+(b[0]-a[0])*t)/step)+','+Math.floor((a[1]+(b[1]-a[1])*t)/step));}
 }
 return [...keys];
}
async function fetchCell(key,signal){
 const [x,y]=key.split(',').map(Number),pad=.006;
 const rows=[];let complete=false;
 for(let page=0;page<4;page++){
 const u=new URL(endpoint);u.search=new URLSearchParams({f:'json',where:'1=1',geometry:[x*step-pad,y*step-pad,(x+1)*step+pad,(y+1)*step+pad].join(','),geometryType:'esriGeometryEnvelope',inSR:'4326',outSR:'4326',spatialRel:'esriSpatialRelIntersects',outFields:'objectid,link_id,road_rank,road_type,lanes,max_spd',returnGeometry:'true',orderByFields:'objectid',resultOffset:String(page*500),resultRecordCount:'500'});
 const r=await fetch(u,{signal,redirect:'error'});if(!r.ok)throw Error('road http');
 const d=await r.json();if(d.error||!Array.isArray(d.features))throw Error('road response');
 for(const f of d.features){const a=f.attributes||{};if(!a.link_id)continue;
 for(const p of f.geometry?.paths||[]){if(p.length<2||!p.every(q=>Number.isFinite(q[0])&&Number.isFinite(q[1])&&Math.abs(q[0])<=180&&Math.abs(q[1])<=90))continue;
 const xs=p.map(q=>q[0]),ys=p.map(q=>q[1]);rows.push({link:String(a.link_id),type:String(a.road_rank||'unknown'),lanes:Number(a.lanes),speed:Number(a.max_spd),geom:JSON.stringify(p),bounds:[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]});}}
 if(!d.exceededTransferLimit){complete=true;break;}
 }
 return {rows,complete};
}
export async function analyzeRoads(routes){
 const sets=routes.map(r=>cells(r.path||[])),all=[...new Set(sets.flat())],limit=48;
 const selected=all.length<=limit?all:Array.from({length:limit},(_,i)=>all[Math.round(i*(all.length-1)/(limit-1))]);
 const data=new Map(),signal=AbortSignal.timeout(18000);let cursor=0;
 await Promise.all(Array.from({length:4},async()=>{while(cursor<selected.length&&!signal.aborted){const k=selected[cursor++];try{data.set(k,await fetchCell(k,signal));}catch{}}}));
 return routes.map((r,i)=>{try{
 const result=analyzePath(r.path,p=>{const k=Math.floor(p[0]/step)+','+Math.floor(p[1]/step);return (data.get(k)?.rows||[]).filter(q=>p[0]>=q.bounds[0]-.0004&&p[0]<=q.bounds[2]+.0004&&p[1]>=q.bounds[1]-.0004&&p[1]<=q.bounds[3]+.0004);});
 const complete=sets[i].every(k=>data.get(k)?.complete);
 return {...result,status:result.matchedM?(complete?'ok':'partial'):complete?'no_coverage':'unavailable',source:'esri_its_link',queryComplete:complete};
 }catch{return {status:'unavailable',source:'esri_its_link'};}});
}
export async function linkWeather(roads){
 const chosen=roads.map(r=>{const a=r.links||[];return a.length<=6?a:Array.from({length:6},(_,i)=>a[Math.round(i*(a.length-1)/5)]);});
 const ids=[...new Set(chosen.flat().map(x=>x.id))],results=new Map();
 for(let i=0;i<ids.length;i+=6)await Promise.all(ids.slice(i,i+6).map(async id=>{try{const v=await getWeatherByLink(id);results.set(id,latestObservation(v.items||[]));}catch{}}));
 return chosen.map(a=>{const points=a.map(x=>({name:'경로 '+x.km.toFixed(1)+'km',km:x.km,...(results.get(x.id)||{weather:null,observedAt:null})}));const n=points.filter(p=>p.weather&&!p.stale).length;return {status:!a.length?'no_coverage':n===a.length?'ok':n?'partial':'unavailable',points};});
}
