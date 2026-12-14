import {readFileSync} from 'node:fs';
import {nearestOnRoute} from '../lib/geo.js';
import {getWeatherByCctv} from './weather.js';

// Official KMA station coordinates, supplied as a normalized CSV; never guess IDs.
export function parseStations(csv){
 const lines=csv.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
 if(lines.shift()!=='cctv_id,lon,lat,name')throw Error('station schema');
 const seen=new Set();
 return lines.flatMap(line=>{
  const [id,x,y,...name]=line.split(',');const lon=Number(x),lat=Number(y);
  if(!/^[A-Za-z0-9_-]{1,30}$/.test(id)||seen.has(id)||!x?.trim()||!y?.trim()||lon<124||lon>132||lat<33||lat>39||!Number.isFinite(lon)||!Number.isFinite(lat))return [];
  seen.add(id);return [{id,lon,lat,name:name.join(',').trim().slice(0,100)||id}];
 });
}
export function nearbyStations(path,stations){
 return stations.flatMap(s=>{const p=nearestOnRoute([s.lon,s.lat],path);return p&&p.offM<=200?[{...s,km:p.alongM/1000,offM:Math.round(p.offM)}]:[];}).sort((a,b)=>a.offM-b.offM).slice(0,8);
}
export function latestObservation(items,now=Date.now()){
 return items.flatMap(i=>{
  const d=String(i.baseDate),t=String(i.baseTime).padStart(4,'0');
  if(!/^\d{8}$/.test(d)||!/^\d{4}$/.test(t)||!i.weather?.trim())return [];
  const at=Date.parse(d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6,8)+'T'+t.slice(0,2)+':'+t.slice(2)+':00+09:00');
  return Number.isFinite(at)&&at<=now+60000?[{weather:i.weather,observedAt:new Date(at).toISOString(),stale:now-at>1800000}]:[];
 }).sort((a,b)=>b.observedAt.localeCompare(a.observedAt))[0]??null;
}
export async function roadWeatherForRoutes(routes){
 let stations;
 try{stations=parseStations(readFileSync(new URL('../../data/kma_cctv.csv',import.meta.url),'utf8'));}catch{return routes.map(()=>({status:'station_inventory_missing',points:[]}));}
 if(!stations.length)return routes.map(()=>({status:'station_inventory_missing',points:[]}));
 const selected=routes.map(r=>nearbyStations(r.path,stations));
 const unique=[...new Map(selected.flat().map(s=>[s.id,s])).values()];
 const observations=new Map();
 for(let i=0;i<unique.length;i+=4)await Promise.all(unique.slice(i,i+4).map(async s=>{const r=await getWeatherByCctv(s.id);observations.set(s.id,latestObservation(r.items||[]));}));
 return selected.map(list=>{
  const points=list.map(s=>({name:s.name,km:s.km,offM:s.offM,...(observations.get(s.id)||{weather:null,observedAt:null,stale:false})})).sort((a,b)=>a.km-b.km);
  const fresh=points.filter(p=>p.weather&&!p.stale).length;
  return {status:!list.length?'no_coverage':fresh===list.length?'ok':fresh?'partial':'unavailable',points};
 });
}
