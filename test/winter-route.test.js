import test from 'node:test';
import assert from 'node:assert/strict';
import {loadWinterSegments,matchWinterRoute} from '../src/services/winter-route.js';

test('loads published CSV segment inventories into memory',()=>{
 const d=loadWinterSegments();
 assert.equal(d.statuses.ice,'ok');assert.equal(d.statuses.snow,'ok');
 assert.equal(d.ice.length,3383);assert.equal(d.snow.length,2726);
});
test('matches real ice CSV line to a route crossing the source endpoints',()=>{
 const d=loadWinterSegments();
 const e=d.ice[0];
 const r=matchWinterRoute([e.a,e.b]);
 assert.equal(r.status,'ok');assert.ok(r.counts.ice>=1);
 const found=r.matches.find(x=>x.id===e.id);
 assert.ok(found);assert.equal(found.staticInventory,true);
 assert.equal(found.observation,false);assert.equal(found.mock,false);
 assert.ok(found.offM<=1);
 assert.equal(found.source,'행정안전부');
 assert.ok(found.km>=0);
});
test('matches snow CSV and does not claim current snowfall',()=>{
 const d=loadWinterSegments();const e=d.snow[0];
 const r=matchWinterRoute([e.a,e.b]);
 const found=r.matches.find(x=>x.id===e.id);
 assert.ok(found);assert.equal(found.kind,'snow');assert.equal(found.observation,false);
});
test('remote or invalid route produces no false positive',()=>{
 const r=matchWinterRoute([[126.97,37.55],[126.98,37.56]],{radiusM:0});
 assert.equal(r.status,'ok');assert.ok(Array.isArray(r.matches));
 const invalid=matchWinterRoute([[0,0],[0,1]]);
 assert.equal(invalid.status,'unavailable');
});
