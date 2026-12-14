import test from 'node:test';
import assert from 'node:assert/strict';
import {parseAccidentHistory,matchAccidentHistory} from '../src/services/accident-history.js';
import {routeDistricts} from '../src/services/truck-hotspots.js';

test('general history retains official counts but identifies representative hotspots',()=>{
 const input={resultCode:'00',totalCount:1,items:{item:{afos_fid:99,lo_crd:127.01,la_crd:37.51,spot_nm:'시험 교차로',occrrnc_cnt:6,caslt_cnt:7,dth_dnv_cnt:1,se_dnv_cnt:2}}};
 const p=parseAccidentHistory(input,'general',2024);
 assert.equal(p.status,'ok');assert.equal(p.items.length,1);
 assert.equal(p.items[0].historicAccident,true);
 assert.equal(p.items[0].accidentCount,6);
 assert.equal(p.items[0].fatalities,1);
 const match=matchAccidentHistory([[127,37.5],[127.02,37.52]],p.items);
 assert.equal(match.count,1);assert.equal(match.totalAccidents,6);
 assert.ok(match.matches[0].offM<200);
});
test('freezing history supports official no-data without assuming an API failure',()=>{
 const p=parseAccidentHistory({resultCode:'03'},'freezing',2024);
 assert.equal(p.status,'ok');assert.equal(p.items.length,0);
});
test('invalid, missing, distant coordinates do not appear on searched route',()=>{
 const p=parseAccidentHistory({resultCode:'00',items:{item:[{lo_crd:'',la_crd:37.5},{lo_crd:127.01,la_crd:37.51},{lo_crd:130,la_crd:35}] }},'freezing',2024);
 assert.equal(p.items.length,2);
 const m=matchAccidentHistory([[127,37.5],[127.02,37.52]],p.items);
 assert.equal(m.count,1);
});
test('API errors are not presented as zero accidents',()=>{
 const p=parseAccidentHistory({resultCode:'10'},'general',2024);
 assert.equal(p.status,'api_error');
 assert.equal(p.total,null);
});

test('district lookup shares legal region codes without recursion',async()=>{
 const previousKey=process.env.KAKAO_REST_API_KEY,previousFetch=globalThis.fetch;
 try{
  process.env.KAKAO_REST_API_KEY='test-only-key';
  globalThis.fetch=async()=>({ok:true,json:async()=>({documents:[{region_type:'B',code:'1168010100'}]})});
  const result=await routeDistricts([{path:[[127.01,37.51],[127.02,37.52]]}]);
  assert.equal(result.complete,true);
  assert.equal(result.unique.length,1);
  assert.deepEqual([result.unique[0].siDo,result.unique[0].guGun],['11','680']);
 }finally{globalThis.fetch=previousFetch;if(previousKey===undefined)delete process.env.KAKAO_REST_API_KEY;else process.env.KAKAO_REST_API_KEY=previousKey;}
});
