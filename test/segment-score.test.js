import test from 'node:test';
import assert from 'node:assert/strict';
import {segmentRouteScore} from '../src/services/segment-score.js';
const route=()=>({distanceM:250,durationS:60,trafficSegments:[{distanceM:250,durationS:60,state:'free'}],accidentHistory:{general:{status:'ok',matches:[]}},truck:{status:'ok',matches:[{km:.1,offM:0}]},winter:{status:'ok'},hazards:[],environment:{weather:{points:Array.from({length:3},()=>({status:'ok',weather:{temperatureC:10,precipitationProbability:0,windMs:0}}))}}});
const road={slope:{status:'ok'},curve:{status:'ok'},hazards:[]};
test('segment lengths and missing external index',()=>{const r=segmentRouteScore(route(),'light',road);assert.deepEqual(r.segments.map(x=>x.endM-x.startM),[100,100,50]);assert.equal(r.profile[4],null);assert.ok(r.score<r.upperScore);assert.ok(r.score>=0&&r.upperScore<=100);});
test('vehicle class changes accident axis only',()=>{const a=segmentRouteScore(route(),'light',road),b=segmentRouteScore(route(),'heavy',road);assert.deepEqual(a.profile.slice(1),b.profile.slice(1));assert.ok(b.profile[0]>a.profile[0]);assert.ok(b.score<=a.score);});
test('partial history remains unknown',()=>{const r=route();r.accidentHistory.general.status='partial';const a=segmentRouteScore(r,'light',road);assert.equal(a.profile[0],null);assert.ok(a.segments.every(x=>x.high>x.low));});

test('partial traffic uses only observed distance for radar',()=>{const r=route();r.trafficSegments=[{distanceM:100,state:'heavy'},{distanceM:150,state:'unknown'}];const a=segmentRouteScore(r,'light',road);assert.equal(a.profile[3],null);assert.deepEqual(a.observedProfile[3],{value:100,coverage:40});assert.deepEqual(a.observedProfile[4],{value:null,coverage:0});});
test('partial road structure uses known component weights',()=>{const a=segmentRouteScore(route(),'light',{slope:{status:'ok'},hazards:[]});assert.deepEqual(a.observedProfile[1],{value:0,coverage:70});});
