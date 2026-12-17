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
