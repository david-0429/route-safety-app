const endpoint='https://apis.data.go.kr/B552061/roadDgdgrLink/getRestRoadDgdgrLink';
const cache=new Map(),pending=new Map();
let active=0;
const wkt=p=>'LineString('+p.map(v=>v.map(n=>n.toFixed(6)).join(' ')).join(',')+')';
async function chunk(p,key,deadline){
 const line=wkt(p);
 const hit=cache.get(line);if(hit&&hit.until>Date.now())return {rows:hit.rows,complete:true};
 if(pending.has(line))return pending.get(line);
 while(active>=3&&Date.now()<deadline)await new Promise(r=>setTimeout(r,100));
 if(Date.now()>=deadline)throw Error('deadline');
 if(pending.has(line))return pending.get(line);
 active++;
 const task=(async()=>{const rows=[];let total=null;try{
 for(let page=1;page<=4;page++){
 const u=new URL(endpoint);u.search=new URLSearchParams({ServiceKey:key,searchLineString:line,vhctyCd:'01',type:'json',numOfRows:'100',pageNo:String(page)});
 const res=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(Math.max(1,Math.min(5000,deadline-Date.now())))});
 if(!res.ok)throw Error('http_'+res.status);
 const json=await res.json(),d=json.response?.body??json;const code=json.response?.header?.resultCode??d.resultCode,n=Number(d.totalCount),raw=d.items?.item,items=Array.isArray(raw)?raw:raw?[raw]:[];
 if(String(code)!=='00')throw Error('api_'+String(code).replace(/[^a-zA-Z0-9_-]/g,'').slice(0,16));
 if(!Number.isSafeInteger(n)||n<0||(total!==null&&total!==n)||(d.pageNo!=null&&Number(d.pageNo)!==page))throw Error('response');
 total=n;
 for(const x of items){if(typeof x.line_string!=='string'||x.anals_value==null||String(x.anals_value).trim()===''||!Number.isFinite(Number(x.anals_value)))throw Error('row');rows.push({line:x.line_string,value:Number(x.anals_value),grade:String(x.anals_grd??'')});}
 if(rows.length===total){if(cache.size>=256)cache.delete(cache.keys().next().value);cache.set(line,{until:Date.now()+300000,rows});return {rows,complete:true};}
 if(!items.length||rows.length>total||Date.now()>=deadline)throw Error('incomplete');
 }throw Error('page limit');}catch(e){return {rows,complete:false,error:e?.name==='TimeoutError'?'timeout':e.message||'request'};}})().finally(()=>{active--;pending.delete(line);});
 pending.set(line,task);return task;
}
export async function roadRiskForRoute(path){
 const key=process.env.KOROAD_RISK_API_KEY;
 if(!key)return {status:'not_configured'};
 if(!Array.isArray(path)||path.length<2||!path.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))return {status:'unavailable'};
 const clean=path.filter((p,i)=>i===0||p[0].toFixed(6)!==path[i-1][0].toFixed(6)||p[1].toFixed(6)!==path[i-1][1].toFixed(6));
 if(clean.length<2)return {status:'unavailable'};
 const chunks=[];for(let i=0;i<clean.length-1;i+=59)chunks.push(clean.slice(i,i+60));
 const deadline=Date.now()+45000,rows=new Map(),errors={};let completed=0,attempted=0;
 // Spread bounded requests across the entire route, not just its beginning.
 const limit=Math.min(12,chunks.length),indices=Array.from({length:limit},(_,i)=>limit===1?0:Math.round(i*(chunks.length-1)/(limit-1)));
 let cursor=0;const results=new Array(indices.length);
 await Promise.all(Array.from({length:Math.min(2,indices.length)},async()=>{while(cursor<indices.length&&Date.now()<deadline){const j=cursor++;attempted++;try{results[j]=await chunk(chunks[indices[j]],key,deadline);}catch(e){results[j]={rows:[],complete:false,error:e.message||'request'};}}}));
 for(const result of results){if(!result)continue;for(const x of result.rows)rows.set(x.line,x);if(result.complete)completed++;else errors[result.error]=(errors[result.error]||0)+1;}
 const values=[...rows.values()].map(x=>x.value);
 return {status:completed===chunks.length?'ok':completed||rows.size?'partial':'unavailable',completed,attempted,totalChunks:chunks.length,errors,count:values.length,min:values.length?Math.min(...values):null,max:values.length?Math.max(...values):null,vehicleCode:'01',rows:[...rows.values()]};
}
