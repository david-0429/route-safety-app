const endpoint='https://apis.data.go.kr/B552061/roadDgdgrLink/getRestRoadDgdgrLink';
const cache=new Map(),pending=new Map();
let active=0;
const wkt=p=>'LineString('+p.map(v=>v.map(n=>n.toFixed(6)).join(' ')).join(',')+')';
async function chunk(p,key,deadline){
 const line=wkt(p);
 const hit=cache.get(line);if(hit&&hit.until>Date.now())return hit.rows;
 if(pending.has(line))return pending.get(line);
 if(active>=3||Date.now()>=deadline)throw Error('busy');
 active++;
 const task=(async()=>{const rows=[];let total=null;
 for(let page=1;page<=4;page++){
 const u=new URL(endpoint);u.search=new URLSearchParams({ServiceKey:key,searchLineString:line,vhctyCd:'01',type:'json',numOfRows:'100',pageNo:String(page)});
 const res=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(Math.max(1,Math.min(5000,deadline-Date.now())))});
 if(!res.ok)throw Error('http');
 const d=await res.json(),n=Number(d.totalCount),raw=d.items?.item,items=Array.isArray(raw)?raw:raw?[raw]:[];
 if(String(d.resultCode)!=='00'||!Number.isSafeInteger(n)||n<0||(total!==null&&total!==n)||Number(d.pageNo)!==page)throw Error('response');
 total=n;
 for(const x of items){if(typeof x.line_string!=='string'||x.anals_value==null||String(x.anals_value).trim()===''||!Number.isFinite(Number(x.anals_value)))throw Error('row');rows.push({line:x.line_string,value:Number(x.anals_value),grade:String(x.anals_grd??'')});}
 if(rows.length===total){if(cache.size>=256)cache.delete(cache.keys().next().value);cache.set(line,{until:Date.now()+300000,rows});return rows;}
 if(!items.length||rows.length>total||Date.now()>=deadline)throw Error('incomplete');
 }throw Error('page limit');})().finally(()=>{active--;pending.delete(line);});
 pending.set(line,task);return task;
}
export async function roadRiskForRoute(path){
 const key=process.env.KOROAD_RISK_API_KEY;
 if(!key)return {status:'not_configured'};
 if(!Array.isArray(path)||path.length<2||!path.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))return {status:'unavailable'};
 const chunks=[];for(let i=0;i<path.length-1;i+=29)chunks.push(path.slice(i,i+30));
 const deadline=Date.now()+25000,rows=new Map();let completed=0;
 for(const p of chunks.slice(0,6)){if(Date.now()>=deadline)break;try{for(const x of await chunk(p,key,deadline))rows.set(x.line,x);completed++;}catch{}}
 const values=[...rows.values()].map(x=>x.value);
 return {status:completed===chunks.length?'ok':completed?'partial':'unavailable',completed,totalChunks:chunks.length,count:values.length,min:values.length?Math.min(...values):null,max:values.length?Math.max(...values):null,vehicleCode:'01',rows:[...rows.values()]};
}
