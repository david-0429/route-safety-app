import test from 'node:test';
import assert from 'node:assert/strict';
import {experimentalRouteScore} from '../src/services/route-score.js';

function example(truckCount){
 return {distanceM:10000,environment:{
  sources:{traffic:'kakao',weather:'kma_forecast',winter:'administrative_inventory',truck:'koroad_historical_hotspots'},
  traffic:{free:7000,slow:2000,heavy:1000,unknown:0},
  weather:{temperatureC:-2,precipitationProbability:30,windMs:3},
  winter:{counts:{ice:1,snow:0}},
  truck:{status:'ok',count:truckCount}
 }};
}
test('historical truck hotspot count affects the experimental score and fifth radar factor',()=>{
 const a=experimentalRouteScore(example(0)),b=experimentalRouteScore(example(4));
 assert.equal(a.status,'experimental');assert.equal(a.validated,false);
 assert.ok(a.score>b.score);assert.ok(b.points.truck>a.points.truck);
 assert.ok(a.score>=0&&b.score>=0&&a.score<=100&&b.score<=100);
});
test('missing truck or weather data cannot silently become a real safety score',()=>{
 const r=example(0);r.environment.truck.count=null;
 assert.equal(experimentalRouteScore(r),null);
 r.environment.truck.count=1;r.environment.sources.truck='unavailable';
 assert.equal(experimentalRouteScore(r),null);
 r.environment.sources.truck='koroad_historical_hotspots';r.environment.weather=null;
 assert.equal(experimentalRouteScore(r),null);
});

test('vehicle selection changes only accident history input',()=>{
 const r=example(4);r.environment.accidentHistory={general:{status:'ok',count:0}};
 const heavy=experimentalRouteScore(r,'heavy'),light=experimentalRouteScore(r,'light');
 assert.ok(light.score>heavy.score);assert.equal(light.accidentSource,'general');
 for(const key of ['traffic','forecast','winter'])assert.equal(light.points[key],heavy.points[key]);
 r.environment.sources.truck='unavailable';assert.ok(experimentalRouteScore(r,'light'));assert.equal(experimentalRouteScore(r,'heavy'),null);
 r.environment.accidentHistory.general.status='partial';assert.equal(experimentalRouteScore(r,'light'),null);
});
