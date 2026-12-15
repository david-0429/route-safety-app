
const specs=[['slope','DSSP-IF-10006','SAFETYDATA_SLOPE_API_KEY'],['curve','DSSP-IF-10007','SAFETYDATA_CURVE_API_KEY']];
const valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=124&&p[0]<=132&&p[1]>=33&&p[1]<=39;
function normalize(x,kind){
 const point=[Number(x.LOT),Number(x.LAT)];
 if(x.LOT==null||x.LAT==null||!valid(point)||!x.SFTY_DTIN_ID)return null;
 const w=String(x.SHOT_INFO_WLLKNTXT||'').trim();
 const type=w.match(/^(POINT|LINESTRING|LINE|POLYGON)\s*\(/i)?.[1]?.toUpperCase();
 const parse=s=>s.split(',').map(v=>v.trim().split(/\s+/).map(Number));
 let geometry={type:'Point',coordinates:point},fallback=true;
 const inner=w.replace(/^[A-Z]+\s*\(/i,'').replace(/\)$/,'');
 if(type==='POINT'){const p=parse(inner);if(p.length===1&&valid(p[0])){geometry={type:'Point',coordinates:p[0]};fallback=false;}}
 if(type==='LINE'||type==='LINESTRING'){const p=parse(inner.replace(/^\(/,'').replace(/\)$/,''));if(p.length>=2&&p.every(valid)){geometry={type:'LineString',coordinates:p};fallback=false;}}
 if(type==='POLYGON'){const rings=[...inner.matchAll(/\(([^()]+)\)/g)].map(m=>parse(m[1]));if(rings.length&&rings.every(r=>r.length>=4&&r.every(valid)&&r[0].every((v,i)=>v===r.at(-1)[i]))){geometry={type:'Polygon',coordinates:rings};fallback=false;}}
 return {id:String(x.SFTY_DTIN_ID),kind,point,geometry,fallback,description:String(x.DTL_CN||''),address:String(x.ROAD_NM_ADDR||x.LOTNO_ADDR||''),linkId:x.RLTN_LNK_ID||null,sourceDate:String(x.DTIN_CRTR_YMD||'')};
}
let cache,pending,lastFailure=0;
export async function loadRoadEnvironment(){
 if(cache&&Date.now()-cache.time<86400000)return cache.value;
 if(Date.now()-lastFailure<600000)return cache?{...cache.value,status:'stale'}:{status:'unavailable',items:[],sources:[]};
 if(!pending)pending=(async()=>{
 const sources=await Promise.all(specs.map(async ([kind,id,env])=>{
 const key=process.env[env];if(!key)return {kind,status:'not_configured',items:[]};
 let total=null,received=0;const items=new Map();
 try{for(let page=1;page<=50;page++){
 const u=new URL('https://www.safetydata.go.kr/V2/api/'+id);
 u.search=new URLSearchParams({serviceKey:key,pageNo:String(page),numOfRows:'100',returnType:'json'});
 const r=await fetch(u,{signal:AbortSignal.timeout(15000),redirect:'error'});
 if(!r.ok)throw Error();
 const d=await r.json(),n=Number(d.totalCount);
 if(String(d.header?.resultCode)!=='00'||!Array.isArray(d.body)||Number(d.pageNo)!==page||!Number.isSafeInteger(n)||n<0||(total!==null&&total!==n))throw Error();
 total=n;received+=d.body.length;
 for(const x of d.body){const v=normalize(x,kind);if(v)items.set(v.id,v);}
 if(received===total)return {kind,status:items.size===total?'complete':'partial',total,received,items:[...items.values()]};
 if(!d.body.length||received>total)throw Error();
 }}catch{}
 return {kind,status:'partial',total,received,items:[...items.values()]};
 }));
 const value={status:sources.every(s=>s.status==='complete')?'ok':'partial',items:sources.flatMap(s=>s.items),sources:sources.map(({items,...s})=>({...s,normalized:items.length})),checkedAt:new Date().toISOString()};
 if(value.status==='ok')cache={time:Date.now(),value};else{lastFailure=Date.now();if(cache)return {...cache.value,status:'stale'};}
 return value;
 })().finally(()=>{pending=null;});
 return pending;
}
const project=(p,lat)=>[p[0]*111320*Math.cos(lat*Math.PI/180),p[1]*110574];
const distance=(p,a,b)=>{const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p[0]-a[0]-t*dx,p[1]-a[1]-t*dy);};
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function segmentDistance(a,b,c,d){
 if(Math.max(a[0],b[0])>=Math.min(c[0],d[0])&&Math.max(c[0],d[0])>=Math.min(a[0],b[0])&&Math.max(a[1],b[1])>=Math.min(c[1],d[1])&&Math.max(c[1],d[1])>=Math.min(a[1],b[1])&&cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0)return 0;
 return Math.min(distance(a,c,d),distance(b,c,d),distance(c,a,b),distance(d,a,b));
}
function inside(p,ring){let yes=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])yes=!yes;}return yes;}
export function matchRoadEnvironment(path,items,radius=50){
 if(!Array.isArray(path)||path.length<2||!path.every(valid))return {status:'invalid_path',matches:[]};
 const lat=path[Math.floor(path.length/2)][1],p=path.map(x=>project(x,lat)),matches=[];
 const routeBounds=p.reduce((b,v)=>[Math.min(b[0],v[0]),Math.min(b[1],v[1]),Math.max(b[2],v[0]),Math.max(b[3],v[1])],[Infinity,Infinity,-Infinity,-Infinity]);
 const cumulative=[0];for(let i=1;i<p.length;i++)cumulative.push(cumulative[i-1]+Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]));
 for(const h of items){
 const g=h.geometry,lines=(g.type==='Point'?[[g.coordinates]]:g.type==='LineString'?[g.coordinates]:g.coordinates).map(r=>r.map(x=>project(x,lat)));
 const vertices=lines.flat(),bounds=vertices.reduce((b,v)=>[Math.min(b[0],v[0]),Math.min(b[1],v[1]),Math.max(b[2],v[0]),Math.max(b[3],v[1])],[Infinity,Infinity,-Infinity,-Infinity]);
 if(bounds[2]<routeBounds[0]-radius||bounds[0]>routeBounds[2]+radius||bounds[3]<routeBounds[1]-radius||bounds[1]>routeBounds[3]+radius)continue;
 let best=Infinity, along=0;
 for(let i=1;i<p.length;i++){
 const a=p[i-1],b=p[i];
 if(Math.max(a[0],b[0])+radius<bounds[0]||Math.min(a[0],b[0])-radius>bounds[2]||Math.max(a[1],b[1])+radius<bounds[1]||Math.min(a[1],b[1])-radius>bounds[3])continue;
 const update=(d,t)=>{if(d<best){best=d;along=cumulative[i-1]+t*(cumulative[i]-cumulative[i-1]);}};
 const fraction=v=>{const dx=b[0]-a[0],dy=b[1]-a[1];return Math.max(0,Math.min(1,((v[0]-a[0])*dx+(v[1]-a[1])*dy)/(dx*dx+dy*dy||1)));};
 if(g.type==='Polygon'){for(const [v,t] of [[a,0],[b,1]])if(inside(v,lines[0])&&!lines.slice(1).some(r=>inside(v,r)))update(0,t);}
 for(const line of lines){
 for(const v of line)update(distance(v,a,b),fraction(v));
 for(let j=1;j<line.length;j++){
 const c=line[j-1],d=line[j];update(distance(a,c,d),0);update(distance(b,c,d),1);
 if(segmentDistance(a,b,c,d)===0){
 const dx=b[0]-a[0],dy=b[1]-a[1],ex=d[0]-c[0],ey=d[1]-c[1],den=dx*ey-dy*ex;
 if(Math.abs(den)>1e-10)update(0,Math.max(0,Math.min(1,((c[0]-a[0])*ey-(c[1]-a[1])*ex)/den)));
 else update(0,Math.min(fraction(c),fraction(d)));
 }
 }
 }
 if(best===0)break;
 }
 if(best<=radius)matches.push({id:h.id,kind:h.kind,distanceM:Math.round(best),routeOffsetM:Math.round(along),proximity:best<=10?'high':best<=25?'medium':'low',geometryType:g.type,fallback:h.fallback,point:h.point,description:h.description,address:h.address,sourceDate:h.sourceDate,linkId:h.linkId});
 }
 return {status:'ok',radiusM:radius,counts:{slope:matches.filter(x=>x.kind==='slope').length,curve:matches.filter(x=>x.kind==='curve').length},groups:groupMatches(matches),matches:matches.sort((a,b)=>a.distanceM-b.distanceM)};
}

function groupMatches(matches){
 const groups=[];
 for(const m of [...matches].sort((a,b)=>a.routeOffsetM-b.routeOffsetM)){
 const g=groups.find(g=>m.linkId&&g.linkId===m.linkId&&g.members.every(x=>Math.abs(x.routeOffsetM-m.routeOffsetM)<=50&&Math.hypot(...project(x.point,m.point[1]).map((v,i)=>v-project(m.point,m.point[1])[i]))<=50));
 if(g)g.members.push(m);else groups.push({linkId:m.linkId,members:[m]});
 }
 return groups.map(g=>{const nearest=g.members.reduce((a,b)=>a.distanceM<=b.distanceM?a:b);return {linkId:g.linkId,routeOffsetM:nearest.routeOffsetM,offsetRangeM:[Math.min(...g.members.map(x=>x.routeOffsetM)),Math.max(...g.members.map(x=>x.routeOffsetM))],distanceM:nearest.distanceM,proximity:nearest.proximity,kinds:[...new Set(g.members.map(x=>x.kind))],recordCount:g.members.length,ids:g.members.map(x=>x.id),point:nearest.point};}).sort((a,b)=>a.routeOffsetM-b.routeOffsetM);
}
