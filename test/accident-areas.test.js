import test from 'node:test';
import assert from 'node:assert/strict';
import {parseArea,matchAreas,areaSummary,getAccidentAreas} from '../src/services/accident-areas.js';
import {segmentRouteScore,areaExposure} from '../src/services/segment-score.js';

const row={acc_risk_area_id:12345,tot_acc_cnt:"30",tot_dth_dnv_cnt:"0",tot_se_dnv_cnt:2,
  cause_anals_ty_nm:['기타'],geom_wkt:'POLYGON ((964809 1943189,964909 1943189,964909 1943289,964809 1943289,964809 1943189))'};
const approx=(a,b)=>assert.ok(Math.abs(a-b)<.001,a+' != '+b);
const route={path:[[127,37],[127.01,37]],distanceM:1000};
function rect(a,b){return [[a,36.99],[b,36.99],[b,37.01],[a,37.01],[a,36.99]];}
const area=(id,a,b)=>({id,accidents:10,deaths:1,serious:2,polygons:[[rect(a,b)]]});
test('UTM-K coordinates project into Gangnam and malformed boundaries stay unknown',()=>{
 const a=parseArea(row,'11680');
 const [x,y]=a.polygons[0][0][0];
 approx(x,127.101935);approx(y,37.487275);
 assert.equal(a.deaths,0);assert.equal(a.accidents,30);
 assert.equal(parseArea({...row,geom_wkt:'POINT(1 2)'},'11680'),null);
 assert.equal(parseArea({...row,geom_wkt:'POLYGON ((1 1,2 2,3 3,1 1))'},'11680'),null);
 assert.equal(parseArea({...row,geom_wkt:row.geom_wkt.replace('POLYGON (','MULTIPOLYGON ((')+')'},'11680').polygons.length,1);
});
test('route edges crossing multiple zones, duplicates, off-route areas, overlaps and re-entry',()=>{
 const a=area('a',127.001,127.005), b=area('b',127.003,127.006);
 const z=matchAreas(route,[a,b,a,area('c',127.02,127.03)]);
 assert.equal(z.count,2);approx(z.distanceM,500);approx(z.areas[0].distanceM,400);
 assert.equal(z.ranges.length,1);approx(z.ranges[0][0],100);
 const repeated=matchAreas({path:[...route.path,route.path[1],route.path[0]],distanceM:2000},[a]);
 assert.equal(repeated.count,1);approx(repeated.distanceM,800);assert.equal(repeated.ranges.length,2);
 assert.equal(JSON.stringify(areaSummary(z)).includes('polygons'),false);
});
test('holes, tangency, zero matches, partial matches and missing geometry',()=>{
 const a=area('a',127.001,127.009);
 a.polygons[0].push(rect(127.004,127.006));
 approx(matchAreas(route,[a]).distanceM,600);
 assert.equal(matchAreas(route,[area('b',127.01,127.02)]).count,0);
 assert.equal(matchAreas(route,[],false).count,null);
 assert.equal(matchAreas({...route,path:[]},[]).distanceM,null);
 assert.equal(matchAreas(route,[a],false).status,'partial');
});
test('same exposure counted once per metre and once in accident factor, axis and segment reflect exposure',()=>{
 const zone={...area('a',127,127.001),ranges:[[10,120]]};
 const another={...zone,id:'b',ranges:[[40,120]]};
 const bins=areaExposure([zone,another],120);
 approx(bins.get(0).meters,90);approx(bins.get(1).meters,20);
 const score=areas=>segmentRouteScore({...route,environment:{},accidentAreas:{areas},
   truck:{status:'ok',matches:[]},trafficSegments:[{distanceM:1000,state:'free'}]},
   'heavy',null,null,{rows:[{geometry:route.path,risk:0}]});
 const base=score([]),one=score([zone]),two=score([zone,another]);
 assert.deepEqual(one,two);
 assert.ok(one.score<base.score);assert.ok(one.segments[0].low>base.segments[0].low);
 assert.ok(one.safetyProfile[0]<base.safetyProfile[0]);assert.ok(one.safetyProfile[4]<base.safetyProfile[4]);
 assert.deepEqual(one.segments[2],base.segments[2]);
});
test('shared district, paged response, cached reuse, independent outage',async t=>{
 const env={...process.env};
 t.after(()=>{process.env=env;});
 process.env.KAKAO_REST_API_KEY='fixture';process.env.DATA_GO_KR_SERVICE_KEY='fixture';
 let calls=0;
 t.mock.method(globalThis,'fetch',async url=>{
   if(url.hostname==='dapi.kakao.com')return Response.json({documents:[{region_type:'B',code:Number(url.searchParams.get('x'))>128?'2611000000':'1168000000'}]});
   assert.equal(url.pathname,'/B552061/accidentRiskArea/getRestAccidentRiskArea');
   calls++;
   if(url.searchParams.get('siDo')==='26')return new Response('',{status:403});
   const page=url.searchParams.get('pageNo');
   return Response.json({resultCode:'00',totalCount:2,items:{item:{...row,acc_risk_area_id:page}}});
 });
 const r={distanceM:230,path:[[127.101,37.4876],[127.104,37.4876]]};
 const [first,second]=await Promise.all([getAccidentAreas([r,r]),getAccidentAreas([r])]);
 assert.equal(first[0].count,2);assert.equal(first[1].count,2);assert.equal(second[0].count,2);
 await getAccidentAreas([r]);assert.equal(calls,2);
 const [bad]=await getAccidentAreas([{distanceM:100,path:[[129,35],[129.001,35]]}]);
 assert.equal(bad.status,'unavailable');assert.equal(bad.count,null);
});
