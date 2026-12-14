import {distanceM,nearestOnRoute} from '../lib/geo.js';
import {getWeatherByLink} from './weather.js';
import {latestObservation} from './road-weather.js';
import {existsSync} from 'node:fs';
let db;
async function database(){
 if(db)return db;
 const file=process.env.NODELINK_DB_PATH||'data/nodelink-capital.sqlite';
 if(!existsSync(file))return null;
 const {DatabaseSync}=await import('node:sqlite');
 db=new DatabaseSync(file,{readOnly:true});return db;
}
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
export async function analyzeRoads(routes){
 try{
 const d=await database();if(!d)return routes.map(()=>({status:'inventory_missing'}));
 const q=d.prepare('SELECT l.* FROM bounds b JOIN links l ON l.id=b.id WHERE b.minx<=? AND b.maxx>=? AND b.miny<=? AND b.maxy>=? LIMIT 200');
 return routes.map(r=>{const result=analyzePath(r.path,p=>q.all(p[0]+.0004,p[0]-.0004,p[1]+.0003,p[1]-.0003));if(result.status==='no_coverage'&&r.path?.every(p=>p[0]<126.1||p[0]>128.0||p[1]<36.85||p[1]>38.5))result.status='outside_coverage';return result;});
 }catch{return routes.map(()=>({status:'unavailable'}));}
}
export async function linkWeather(roads){
 const chosen=roads.map(r=>{const a=r.links||[];return a.length<=6?a:Array.from({length:6},(_,i)=>a[Math.round(i*(a.length-1)/5)]);});
 const ids=[...new Set(chosen.flat().map(x=>x.id))],results=new Map();
 for(let i=0;i<ids.length;i+=6)await Promise.all(ids.slice(i,i+6).map(async id=>{const v=await getWeatherByLink(id);results.set(id,latestObservation(v.items||[]));}));
 return chosen.map(a=>{const points=a.map(x=>({name:'경로 '+x.km.toFixed(1)+'km',km:x.km,...(results.get(x.id)||{weather:null,observedAt:null})}));const n=points.filter(p=>p.weather&&!p.stale).length;return {status:!a.length?'no_coverage':n===a.length?'ok':n?'partial':'unavailable',points};});
}
