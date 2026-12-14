import {readFileSync} from 'node:fs';
import {distanceM} from '../lib/geo.js';

// Public administrative *vulnerability inventory*. Endpoint lines approximate
// segments; this is neither current ice/snow observation nor a passability check.
const MAX_M=200, R=6371008.8, RAD=Math.PI/180;
const boundsValid=(x,y)=>Number.isFinite(x)&&Number.isFinite(y)&&x>=124&&x<=132&&y>=33&&y<=39;

function parseCsv(text){
 const rows=[];let row=[],field='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}
  else if(!quoted&&(c===','||c==='\n')){row.push(field.replace(/\r$/,''));field='';if(c==='\n'){rows.push(row);row=[];}}
  else field+=c;
 }
 if(field||row.length){row.push(field);rows.push(row);}return rows;
}
let store;
export function loadWinterSegments(){
 if(store)return store;
 const result={ice:[],snow:[],statuses:{ice:'unavailable',snow:'unavailable'}};
 for(const kind of ['ice','snow']){
  try{
   const rows=parseCsv(readFileSync(new URL('../../data/'+kind+'_clean.csv',import.meta.url),'utf8').replace(/^\uFEFF/,''));
   const header=rows.shift();
   if(header?.join(',')!=='start_lon,start_lat,end_lon,end_lat,name,type,road_type')throw Error('schema');
   rows.forEach((v,i)=>{
    if(v.length!==7||v.slice(0,4).some(x=>!x.trim()))return;
    const [x1,y1,x2,y2]=v.slice(0,4).map(Number);
    if(!boundsValid(x1,y1)||!boundsValid(x2,y2))return;
    result[kind].push({id:'winter-'+kind+'-'+i,kind,a:[x1,y1],b:[x2,y2],name:v[4].trim().slice(0,100),type:v[5].trim().slice(0,60),roadType:v[6].trim().slice(0,60),minX:Math.min(x1,x2),maxX:Math.max(x1,x2),minY:Math.min(y1,y2),maxY:Math.max(y1,y2)});
   });
   result.statuses[kind]='ok';
  }catch{result[kind]=[];}
 }
 if(Object.values(result.statuses).every(v=>v==='ok'))store=result;
 return result;
}
function projection(origin){
 const mx=R*RAD*Math.cos(origin[1]*RAD),my=R*RAD;
 return p=>[(p[0]-origin[0])*mx,(p[1]-origin[1])*my];
}
const clamp=t=>Math.max(0,Math.min(1,t));
function closest(a,b,c,d){
 // Two-segment closest points in local metres. Endpoint and crossings handled.
 const u=[b[0]-a[0],b[1]-a[1]],v=[d[0]-c[0],d[1]-c[1]],w=[a[0]-c[0],a[1]-c[1]];
 const A=u[0]*u[0]+u[1]*u[1],B=u[0]*v[0]+u[1]*v[1],C=v[0]*v[0]+v[1]*v[1],D=u[0]*w[0]+u[1]*w[1],E=v[0]*w[0]+v[1]*w[1];
 let s=0,t=0;
 if(A<1e-8&&C<1e-8){}else if(A<1e-8){t=clamp(E/C);}
 else if(C<1e-8){s=clamp(-D/A);}
 else{
  const denom=A*C-B*B;
  if(denom>1e-8)s=clamp((B*E-C*D)/denom);
  t=clamp((B*s+E)/C);
  s=clamp((B*t-D)/A);
  t=clamp((B*s+E)/C);
 }
 const p=[a[0]+s*u[0],a[1]+s*u[1]],q=[c[0]+t*v[0],c[1]+t*v[1]];
 return {distance:Math.hypot(p[0]-q[0],p[1]-q[1]),s,t};
}
export function matchWinterRoute(path,{radiusM=MAX_M,limit=100}={}){
 if(!Array.isArray(path)||path.length<2||path.some(p=>!Array.isArray(p)||!boundsValid(p[0],p[1])))return {status:'unavailable',matches:[],counts:{ice:null,snow:null},truncated:false};
 const inventory=loadWinterSegments();
 const rect=path.reduce((r,p)=>({minX:Math.min(r.minX,p[0]),maxX:Math.max(r.maxX,p[0]),minY:Math.min(r.minY,p[1]),maxY:Math.max(r.maxY,p[1])}),{minX:Infinity,maxX:-Infinity,minY:Infinity,maxY:-Infinity});
 const padLat=radiusM/110540,padLon=radiusM/(111320*Math.max(.3,Math.cos(((rect.minY+rect.maxY)/2)*RAD)));
 const candidates=[...inventory.ice,...inventory.snow].filter(q=>q.maxX>=rect.minX-padLon&&q.minX<=rect.maxX+padLon&&q.maxY>=rect.minY-padLat&&q.minY<=rect.maxY+padLat);
 const segments=[];let along=0;
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],length=distanceM(a,b);
  segments.push({a,b,along,length,minX:Math.min(a[0],b[0])-padLon,maxX:Math.max(a[0],b[0])+padLon,minY:Math.min(a[1],b[1])-padLat,maxY:Math.max(a[1],b[1])+padLat});
  along+=length;
 }
 const matches=[];for(const entry of candidates){
  let best=null;
  for(const route of segments){
   if(entry.maxX<route.minX||entry.minX>route.maxX||entry.maxY<route.minY||entry.minY>route.maxY)continue;
   const convert=projection([(entry.a[0]+entry.b[0]+route.a[0]+route.b[0])/4,(entry.a[1]+entry.b[1]+route.a[1]+route.b[1])/4]);
   const m=closest(convert(route.a),convert(route.b),convert(entry.a),convert(entry.b));
   if(m.distance>radiusM||best&&m.distance>=best.offM)continue;
   best={offM:m.distance,alongM:route.along+m.s*route.length,routePoint:[route.a[0]+m.s*(route.b[0]-route.a[0]),route.a[1]+m.s*(route.b[1]-route.a[1])],inventoryPoint:[entry.a[0]+m.t*(entry.b[0]-entry.a[0]),entry.a[1]+m.t*(entry.b[1]-entry.a[1])]};
  }
  if(!best)continue;
  const title=(entry.kind==='ice'?'결빙':'적설')+' 취약구간 · '+(entry.name||'이름 미확인');
  matches.push({id:entry.id,kind:entry.kind,category:'winter_vulnerability',title,detail:[entry.type,entry.roadType].filter(Boolean).join(' · ')+' · 행정자료의 시작·종료 좌표를 직선으로 연결한 근사 위치',x:best.routePoint[0],y:best.routePoint[1],source:'행정안전부',observedAt:null,observation:false,staticInventory:true,geometryApproximation:'straight_line_between_endpoints',sourcePoint:best.inventoryPoint,start:entry.a,end:entry.b,roadType:entry.roadType,vulnerabilityType:entry.type,km:best.alongM/1000,offM:Math.round(best.offM),mock:false});
 }
 matches.sort((a,b)=>a.km-b.km||a.id.localeCompare(b.id));
 const counts={ice:inventory.statuses.ice==='ok'?matches.filter(x=>x.kind==='ice').length:null,snow:inventory.statuses.snow==='ok'?matches.filter(x=>x.kind==='snow').length:null};
 return {status:Object.values(inventory.statuses).every(x=>x==='ok')?'ok':'partial',matches:matches.slice(0,limit),counts,truncated:matches.length>limit,radiusM,method:'straight_line_endpoint_proximity'};
}
