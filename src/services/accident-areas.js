import { wktToGeoJSON } from '@terraformer/wkt';
import proj4 from 'proj4';
import { distanceM } from '../lib/geo.js';
import { routeDistricts, districtCoverage } from './truck-hotspots.js';

// https://www.data.go.kr/data/15058065/openapi.do
const ENDPOINT = 'https://apis.data.go.kr/B552061/accidentRiskArea/getRestAccidentRiskArea';
const YEAR = 2025;
const utmk = proj4('+proj=tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 +x_0=1000000 +y_0=2000000 +ellps=GRS80 +units=m +no_defs', 'EPSG:4326');
const count = x => /^\d{1,9}$/.test(String(x)) ? Number(x) : null;
const valid = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)
  && p[0] > 123 && p[0] < 133 && p[1] > 32 && p[1] < 40;
const same = (a,b) => a[0] === b[0] && a[1] === b[1];

export function parseArea(row, district) {
  try {
    const id = String(row.acc_risk_area_id ?? '').trim();
    const wkt = row.geom_wkt;
    if (!id || typeof wkt !== 'string' || wkt.length > 100000 || !/^\s*(MULTI)?POLYGON\s*\(/i.test(wkt)) return null;
    const g = wktToGeoJSON(wkt.trim());
    const raw = g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates];
    const polygons = raw.map(poly => poly.map(ring => ring.map(p => utmk.forward(p))));
    if (!polygons.length || polygons.some(poly => !poly.length || poly.some(ring =>
      ring.length < 4 || !ring.every(valid) || !same(ring[0],ring.at(-1))))) return null;
    const causes = [row.cause_anals_ty_nm].flat().filter(s => typeof s === 'string' && s.trim())
      .slice(0,5).map(s => s.trim().slice(0,40));
    return {id:district+'-'+id, polygons, causes, accidents:count(row.tot_acc_cnt),
      deaths:count(row.tot_dth_dnv_cnt), serious:count(row.tot_se_dnv_cnt)};
  } catch { return null; }
}

const cache = new Map(), pending = new Map();
async function readDistrict({siDo,guGun}, key, deadline) {
  const id = siDo + guGun;
  const areas = new Map();
  let total = null, received = 0;
  try {
    for (let page=1; page<=5 && Date.now()<deadline; page++) {
      const url = new URL(ENDPOINT);
      url.search = new URLSearchParams({ServiceKey:key, searchYearCd:String(YEAR), siDo,guGun,
        type:'json',numOfRows:'100',pageNo:String(page)});
      const response = await fetch(url,{redirect:'error',signal:AbortSignal.timeout(Math.max(1,Math.min(6000,deadline-Date.now())))});
      if (!response.ok) break;
      const json = await response.json();
      const root = json.response ?? json, body = root.body ?? root;
      const code = String(root.header?.resultCode ?? root.resultCode);
      if (code === '03' && page === 1) return {ok:true,items:[]};
      if (code !== '00') break;
      const n = count(body.totalCount);
      if (page > 1 && total !== n) break;
      total = n;
      const data = body.items?.item ?? body.items;
      const rows = Array.isArray(data) ? data : data?.geom_wkt ? [data] : [];
      received += rows.length;
      for (const row of rows) {
        const area = parseArea(row,id);
        if (area) areas.set(area.id,area);
      }
      if (total !== null && received === total && areas.size === total)
        return {ok:true,items:[...areas.values()]};
      if (!rows.length || total === null || received >= total) break;
    }
  } catch { /* Preserve validated pages if an upstream request fails. */ }
  return {ok:false,items:[...areas.values()]};
}

function districtData(d, key, deadline) {
  const id = d.siDo + d.guGun;
  const hit = cache.get(id);
  if (hit?.until > Date.now()) return hit.value;
  if (pending.has(id)) return pending.get(id);
  const task = readDistrict(d,key,deadline).then(value => {
    if (cache.size >= 80) cache.delete(cache.keys().next().value);
    cache.set(id,{value,until:Date.now()+(value.ok ? 86400000 : 60000)});
    return value;
  }).finally(()=>pending.delete(id));
  pending.set(id,task);
  return task;
}

// Split each route edge at boundary crossings, then test each open interval.
// Even/odd membership excludes polygon holes. Tangencies have zero length.
function within([x,y],rings) {
  let inside = false;
  for (const ring of rings) for (let j=1;j<ring.length;j++) {
    const [ax,ay]=ring[j-1], [bx,by]=ring[j];
    if ((ay>y)!==(by>y) && x < (bx-ax)*(y-ay)/(by-ay)+ax) inside=!inside;
  }
  return inside;
}

function crossings(edge, rings, spans) {
  const {a:[x,y],b:[u,v],start,length} = edge;
  const dx=u-x, dy=v-y, cuts=[0,1];
  for (const ring of rings) for (let j=1;j<ring.length;j++) {
    const [ax,ay]=ring[j-1], [bx,by]=ring[j], ex=bx-ax, ey=by-ay;
    const det=dx*ey-dy*ex;
    if (!det) continue;
    const t=((ax-x)*ey-(ay-y)*ex)/det, s=((ax-x)*dy-(ay-y)*dx)/det;
    if (t>0 && t<1 && s>=0 && s<=1) cuts.push(t);
  }
  cuts.sort((a,b)=>a-b);
  for (let i=1;i<cuts.length;i++) {
    const t=(cuts[i]+cuts[i-1])/2;
    if (cuts[i]>cuts[i-1] && within([x+t*dx,y+t*dy],rings))
      spans.push([start+cuts[i-1]*length,start+cuts[i]*length]);
  }
}

function merge(spans) {
  const result=[];
  for (const [a,b] of spans.sort((s,t)=>s[0]-t[0])) {
    const prev=result.at(-1);
    if (prev && a<=prev[1]+1e-6) prev[1]=Math.max(prev[1],b);
    else if (b-a>1e-6) result.push([a,b]);
  }
  return result;
}
const meters = spans => spans.reduce((sum,[a,b])=>sum+b-a,0);
const missing = () => ({year:YEAR,status:'unavailable',count:null,distanceM:null,areas:[],ranges:[]});

export function matchAreas(route, items, complete=true) {
  const {path,distanceM:dist}=route;
  if (!Array.isArray(path)||path.length<2||!path.every(valid)||!Number.isFinite(dist)||dist<=0) return missing();
  let total=0;
  const edges=[];
  for (let i=1;i<path.length;i++) {
    const a=path[i-1], b=path[i], length=distanceM(a,b);
    if (!length) continue;
    edges.push({a,b,start:total,length,left:Math.min(a[0],b[0]),right:Math.max(a[0],b[0]),
      bottom:Math.min(a[1],b[1]),top:Math.max(a[1],b[1])});
    total+=length;
  }
  if (!total) return missing();
  const areas=[], seen=new Set();
  for (const area of items) {
    if (seen.has(area.id)) continue;
    seen.add(area.id);
    const spans=[];
    for (const rings of area.polygons) {
      let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
      for (const [x,y] of rings[0]) {
        left=Math.min(left,x);right=Math.max(right,x);bottom=Math.min(bottom,y);top=Math.max(top,y);
      }
      for (const edge of edges) {
        if (edge.left>right||edge.right<left||edge.bottom>top||edge.top<bottom) continue;
        crossings(edge,rings,spans);
      }
    }
    // Use the same distance axis as Kakao, the segment graph and the score.
    const ranges=merge(spans.map(pair=>pair.map(m=>Math.min(dist,m/total*dist))));
    if (ranges.length) areas.push({...area,ranges,distanceM:meters(ranges)});
  }
  areas.sort((a,b)=>a.ranges[0][0]-b.ranges[0][0]);
  const ranges=merge(areas.flatMap(a=>a.ranges));
  return {year:YEAR,status:complete?'ok':'partial',count:complete||areas.length?areas.length:null,
    distanceM:complete||areas.length?meters(ranges):null,areas,ranges};
}

export function areaSummary(value) {
  const {year,status,count,distanceM,areas}=value;
  return {year,status,count,distanceM:distanceM==null?null:Math.round(distanceM),
    firstEntryM:areas.length?Math.round(areas[0].ranges[0][0]):null,
    sampledDistricts:true};
}

export async function getAccidentAreas(routes) {
  const key=process.env.DATA_GO_KR_SERVICE_KEY?.trim();
  const empty=()=>routes.map(missing);
  if (!key || !process.env.KAKAO_REST_API_KEY) return empty();
  try {
    const {unique,byRoute}=await routeDistricts(routes);
    if (!unique.length) return empty();
    const selected=unique.slice(0,18), results=[];
    const deadline=Date.now()+10000;
    let cursor=0;
    async function worker() {
      while (cursor<selected.length && Date.now()<deadline) {
        const index=cursor++;
        results[index]=await districtData(selected[index],key,deadline);
      }
    }
    await Promise.all(Array.from({length:Math.min(4,selected.length)},worker));
    if (!results.some(r=>r.ok || r.items.length)) return empty();
    const items=results.flatMap(r=>r.items);
    const ready=districtCoverage(byRoute,selected,results,r=>r?.ok);
    const populated=districtCoverage(byRoute,selected,results,r=>r?.ok && r.items.length>0);
    return routes.map((r,i)=>({
      ...matchAreas(r,items,ready[i]), hasDistrictData:populated[i]
    }));
  } catch { return empty(); }
}
