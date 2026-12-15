// KOROAD road-risk observations. A failed/partial request never implies a safe road.
const cache=new Map();
const inflight=new Map();
const valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>124&&p[0]<132&&p[1]>33&&p[1]<39;
const stringify=pts=>'LineString('+pts.map(p=>p[0]+' '+p[1]).join(',')+')';
function chunks(path,maxLength=950,maxChunks=8){
 const result=[];let current=[];
 for(const p of path){
  if(current.length>=2&&stringify([...current,p]).length>maxLength){result.push(current);current=[current.at(-1)];}
  current.push(p);
 }
 if(current.length>=2)result.push(current);
 return {all:result.length,items:result.slice(0,maxChunks)};
}
export async function getRoadRiskForRoute(path,vehicle='01'){
 const key=process.env.KOROAD_RISK_API_KEY;
 if(!key)return {status:'not_configured',gradeCounts:null,segments:[],source:'koroad'};
 if(!Array.isArray(path)||path.length<2||!path.every(valid))return {status:'invalid_path',gradeCounts:null,segments:[],source:'koroad'};
 const parts=chunks(path),cacheKey=JSON.stringify([path,vehicle]);
 const cached=cache.get(cacheKey);
 if(cached&&cached.expires>Date.now())return cached.value;
 if(inflight.has(cacheKey))return inflight.get(cacheKey);
 const pending=(async()=>{
  const outcome=await Promise.all(parts.items.map(async (vertices)=>{
   try{
    const url=new URL('https://apis.data.go.kr/B552061/roadDgdgrLink/getRestRoadDgdgrLink');
    url.search=new URLSearchParams({ServiceKey:key,searchLineString:stringify(vertices),vhctyCd:vehicle,type:'json',numOfRows:'100',pageNo:'1'});
    const r=await fetch(url,{signal:AbortSignal.timeout(4500),redirect:'error'});
    if(!r.ok)return {ok:false,reason:'http_error'};
    const d=await r.json();
    if(String(d.resultCode)!=='00')return {ok:false,reason:'api_error'};
    const rows=Array.isArray(d.items?.item)?d.items.item:d.items?.item?[d.items.item]:[];
    return {ok:true,rows,total:Number(d.totalCount)||0};
   }catch(e){return {ok:false,reason:e.name==='TimeoutError'?'timeout':'unavailable'};}
  }));
  const segments=new Map(),grades={};
  let successful=0,hasMorePages=false;
  for(const x of outcome){if(!x.ok)continue;successful++;if(x.total>x.rows.length)hasMorePages=true;
   for(const item of x.rows){
    if(typeof item.line_string!=='string')continue;
    const grade=String(item.anals_grd??'').trim(),value=Number(item.anals_value);
    segments.set(item.line_string,{geometry:item.line_string,grade:grade||null,value:Number.isFinite(value)?value:null});
   }
  }
  const entries=[...segments.values()];
  for(const item of entries){const k=item.grade||'unknown';grades[k]=(grades[k]||0)+1;}
  const complete=successful===parts.all&&!hasMorePages;
  const value={status:successful===0?'unavailable':complete?'ok':'partial',source:'koroad',segments:entries.slice(0,300),gradeCounts:successful?grades:null,receivedSegments:successful?entries.length:null,completedChunks:successful,requestedChunks:parts.items.length,totalChunks:parts.all,truncated:parts.all>parts.items.length||hasMorePages,coverage:'partial_or_unverified',updatedAt:new Date().toISOString()};
  if(cache.size>=120)cache.delete(cache.keys().next().value);
  cache.set(cacheKey,{value,expires:Date.now()+(successful?300000:60000)});
  return value;
 })().finally(()=>inflight.delete(cacheKey));
 inflight.set(cacheKey,pending);return pending;
}
