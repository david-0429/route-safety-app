import test from 'node:test';
import assert from 'node:assert/strict';
import {segmentRouteScore} from '../src/services/segment-score.js';

const path=[[126.803147,37.559462],[126.804044,37.558740]];
const hotspot={km:.05,offM:10,fatalities:1,seriousInjuries:0};
const complete=(matches=[])=>({status:'ok',matches,count:matches.length,truncated:false});
const partial=(matches=[])=>({status:'partial',matches,count:null,truncated:true});
const route={path,distanceM:113,environment:{},trafficSegments:[{state:'free',distanceM:113,path}]};
const get=(truck,general,vehicle='heavy')=>segmentRouteScore({...route,truck,accidentHistory:{general}},vehicle);

test('incomplete truck data uses retrieved general hotspots, not a missing radar axis',()=>{
 const s=get(partial(),complete([hotspot]));
 assert.equal(s.accidentSource,'general_fallback');
 assert.equal(s.observedProfile[0].coverage,100);
 assert.ok(Number.isFinite(s.safetyProfile[0])&&s.safetyProfile[0]<100);
 assert.deepEqual(s.segments,get(null,complete([hotspot])).segments);
 assert.deepEqual(s.segments,get(partial(),complete([hotspot]),'light').segments);
});
test('complete truck lookup stays preferred even when the confirmed count is zero',()=>{
 const s=get(complete(),complete([hotspot]));
 assert.equal(s.accidentSource,'truck');
 assert.equal(s.safetyProfile[0],100);
 assert.equal(get(complete(),complete([hotspot]),'light').accidentSource,'general');
});
test('known truck hotspots remain in the fallback calculation without double counting',()=>{
 const base=get(partial(),complete());
 const both=get(partial([hotspot]),complete([hotspot]));
 const truckOnly=get(partial([hotspot]),complete());
 assert.ok(truckOnly.safetyProfile[0]<base.safetyProfile[0]);
 assert.equal(both.safetyProfile[0],truckOnly.safetyProfile[0]);
 assert.deepEqual(both.segments,truckOnly.segments);
});
test('incomplete truck and general lookup still leaves accident axis unknown',()=>{
 for(const general of [null,partial(),{status:'ok'}]){
 const s=get(partial(),general);
 assert.equal(s.accidentSource,'truck');
 assert.equal(s.safetyProfile[0],null);
 assert.equal(s.observedProfile[0].coverage,0);
 }
});

const zone={accidents:18,serious:3,deaths:1,ranges:[[20,70]]};
const zones={status:'ok',count:1,hasDistrictData:true,areas:[zone],distanceM:50};
function withAreas(vehicle,areas,truck=partial(),general=partial()){
 return segmentRouteScore({...route,truck,accidentHistory:{general},accidentAreas:areas},vehicle);
}

test('area data rescues the axis for both vehicles and matches the regular area calculation',()=>{
 for(const v of ['light','heavy']){
   const a=withAreas(v,zones),normal=withAreas(v,zones,complete(),complete());
   assert.equal(a.accidentSource,'area_fallback');
   assert.ok(a.safetyProfile[0]>0 && a.safetyProfile[0]<100);
   assert.equal(a.observedProfile[0].coverage,100);
   assert.deepEqual(a.safetyProfile,normal.safetyProfile);
   assert.equal(a.score,normal.score);
   assert.equal(a.safetyProfile[0],withAreas(v,{...zones,areas:[zone,zone]}).safetyProfile[0]);
 }
});
test('partial general and truck matches are retained on area fallback, with vehicle priority',()=>{
 const a=withAreas('heavy',zones,partial([hotspot]));
 assert.ok(a.safetyProfile[0]<withAreas('heavy',zones).safetyProfile[0]);
 assert.equal(a.safetyProfile[0],withAreas('heavy',zones,partial([hotspot]),partial([hotspot])).safetyProfile[0]);
 assert.equal(a.safetyProfile[0],withAreas('light',zones,partial(),partial([hotspot])).safetyProfile[0]);
 assert.equal(withAreas('light',zones,partial([hotspot])).safetyProfile[0],withAreas('light',zones).safetyProfile[0]);
});
test('no data and a surveyed route with zero intersections remain distinct',()=>{
 const zero={...zones,areas:[],count:0,distanceM:0};
 assert.equal(withAreas('light',zero).safetyProfile[0],100);
 for(const a of [{...zero,hasDistrictData:false},{...zero,status:'partial'},null]){
   assert.equal(withAreas('light',a).safetyProfile[0],null);
 }
});
test('partial area evidence gets distance-weighted coverage and does not narrow the overall bounds',()=>{
 const a=withAreas('heavy',{...zones,status:'partial'});
 assert.equal(a.accidentSource,'partial_evidence');
 assert.equal(a.observedProfile[0].coverage,44.2);
 assert.equal(a.profile[0],null);
 assert.ok(a.safetyProfile[0]>0 && a.safetyProfile[0]<100);
 assert.equal(a.score,withAreas('heavy',null).score);
 assert.equal(withAreas('heavy',null,partial([hotspot])).observedProfile[0].coverage,88.5);
});
