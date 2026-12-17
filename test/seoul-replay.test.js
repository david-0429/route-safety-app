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
