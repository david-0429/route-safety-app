import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRoutes} from '../src/services/kakao.js';
import {replay} from '../src/services/seoul-replay.js';

function check(xs,name='올림픽대로') {
  const vertexes=xs.flatMap(x=>[x,37.52]);
  const [r]=parseRoutes({routes:[{result_code:0,summary:{distance:2000,duration:300},
    sections:[{roads:[{name,vertexes}]}]}]});
  return replay(r).events.map(e=>e.kind);
}
test('only show matching archived sections and directions',()=>{
  assert.deepEqual(check([126.919,126.927,126.937,127.04,127.05]),['work','other','accident']);
  assert.deepEqual(check([127.05,126.925]),['other']);
  assert.deepEqual(check([127.04,127.05],'강변북로'),[]);
  assert.deepEqual(check([126.96,126.97]),[]);
  assert.deepEqual(check([127.04,127.05]),['accident']);
});

test('2025 extract matches original road geometry, including zero and no coverage',()=>{
  const airport=[[126.803147,37.559462],[126.804044,37.558740]];
  const stadium=[[127.073426,37.513175],[127.073503,37.513418],[127.073629,37.513637],[127.073945,37.513961]];
  assert.deepEqual(replay({path:airport}).ari,{year:2025,count:2,min:0.3488,max:4.056});
  assert.deepEqual(replay({path:stadium}).ari,{year:2025,count:1,min:0,max:0});
  assert.equal(replay({path:[[129.05,35.15],[129.051,35.15]]}).ari,null);
  assert.equal(replay({path:[]}).ari,null);
});
test('adjacent tile visits never duplicate links',()=>{
  const path=[[126.969096,37.554622],[126.969094,37.554969]];
  assert.deepEqual(replay({path:[...path,...path]}).ari,{year:2025,count:2,min:0.1766,max:0.2266});
});
