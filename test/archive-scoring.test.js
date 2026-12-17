import test from 'node:test';
import assert from 'node:assert/strict';
import {segmentRouteScore} from '../src/services/segment-score.js';
import {replay,scoringData,historyForAnalysis} from '../src/services/seoul-replay.js';
import {summarizeRoutes} from '../src/services/ai-summary.js';

const path=[[126.803147,37.559462],[126.804044,37.558740]];
const route={path,distanceM:113,environment:{},trafficSegments:[{state:'free',distanceM:113,path}]};
const saved=replay(route);
const score=(data,api)=>segmentRouteScore(route,'light',null,api,data);

test('2025 geometry fills missing samples once and yields to API grades',()=>{
  const archive=scoringData(saved);
  const a=score(archive);
  assert.equal(a.archiveCoverage,100);
  assert.ok(a.segments[0].low>score(null).segments[0].low);
  assert.ok(a.safetyProfile[4]<100);
  const api={rows:[{line:'LINESTRING(126.803147 37.559462,126.804044 37.558740)',grade:'01'}]};
  assert.deepEqual(score(archive,api),score(null,api));
  assert.equal(score(archive,api).archiveCoverage,0);
  assert.equal(JSON.stringify(saved).includes('geometry'),false);
});
test('each historical factor changes only intersecting bins, repeated fragments count once',()=>{
  const base=score(null);
  for(const kind of ['work','accident','other']){
    const range={kind,start:0,end:99};
    const a=score({ranges:[range,range]});
    assert.deepEqual(a,score({ranges:[range]}));
    assert.ok(a.segments[0].low>base.segments[0].low);
    assert.ok(a.segments[0].high>base.segments[0].high);
    assert.deepEqual(a.segments[1],base.segments[1]);
    assert.equal(a.historicalSegments,1);
  }
});
test('Gemini receives only dated aggregate fields from archive',async t=>{
  const road=[[126.921,37.52],[126.940,37.52],[127.055,37.52]];
  const summary=replay({path:road,trafficSegments:[{roadName:'올림픽대로',path:road}],distanceM:12000});
  const finalAnalysis=historyForAnalysis({...summary,ari:saved.ari},score(scoringData(saved)));
  const prior=process.env.GEMINI_API_KEY;
  t.after(()=>{if(prior===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=prior;});
  process.env.GEMINI_API_KEY='test';
  let sent;
  t.mock.method(globalThis,'fetch',async(_,options)=>{
    sent=JSON.parse(JSON.parse(options.body).contents[0].parts[0].text)[0].finalAnalysis;
    const text=JSON.stringify({summaries:[{id:0,text:'과거 기록',title:'분석',insight:'과거 자료입니다.'}]});
    return {ok:true,json:async()=>({candidates:[{content:{parts:[{text}]}}]})};
  });
  assert.equal((await summarizeRoutes([{environment:{id:0,source:'live',finalAnalysis}}])).status,'ok');
  assert.equal(sent.archiveIndex.max,4.056);
  assert.deepEqual(sent.historicalEvents.map(x=>x.kind),['work','other','accident']);
  for(const e of sent.historicalEvents)assert.deepEqual(Object.keys(e),['kind','when']);
});
