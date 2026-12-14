import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzePath} from '../src/services/nodelink.js';
test('distance-weighted road attributes and unmatched coverage',()=>{
 const path=[[127,37],[127.001,37]];
 const row={link:'1234567890',rank:'1',type:'101',lanes:3,speed:100,geom:JSON.stringify(path)};
 const result=analyzePath(path,()=>[row]);
 assert.equal(result.coverage,1);assert.ok(result.typeMeters['101']>0);assert.ok(Math.abs(result.averageLanes-3)<1e-8);assert.ok(Math.abs(result.averageSpeed-100)<1e-8);assert.equal(result.links.length,1);
 const missing=analyzePath(path,()=>[]);assert.equal(missing.coverage,0);assert.equal(missing.averageSpeed,null);
});
