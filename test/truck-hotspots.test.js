import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTruckData,matchTruckHotspots,sampleRoutePoints} from '../src/services/truck-hotspots.js';

test('historical truck hotspots parse coordinates and reported accident totals',()=>{
 const data={resultCode:'00',totalCount:1,items:{item:[{afos_fid:123,lo_crd:127.01,la_crd:37.51,spot_nm:'테스트 교차로',occrrnc_cnt:6,dth_dnv_cnt:1,se_dnv_cnt:5}]}};
 const result=parseTruckData(data,2024);
 assert.equal(result.status,'ok');assert.equal(result.items.length,1);
 assert.equal(result.items[0].accidentCount,6);assert.equal(result.items[0].fatalities,1);
 assert.equal(result.items[0].historicAccident,true);
});
test('truck hotspots contribute only if near searched route',()=>{
 const route=[[127,37.5],[127.02,37.52]];
 const result=matchTruckHotspots(route,[{id:'a',x:127.01,y:37.51,accidentCount:4},{id:'b',x:129,y:35,accidentCount:5}]);
 assert.equal(result.count,1);assert.equal(result.totalAccidents,4);assert.ok(result.matches[0].km>=0);
});
test('route sampling includes endpoints',()=>{
 const path=[[127,37.5],[127.03,37.53]];
 const points=sampleRoutePoints(path);
 assert.deepEqual(points[0],path[0]);assert.deepEqual(points.at(-1),path.at(-1));
});
