import {distanceM} from '../lib/geo.js';
import {gunzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';

// Approximate longitude windows along the named road, not incident coordinates.
const records = [
  {kind:'work', west:126.922, east:126.930, eastbound:true,
   place:'여의교부터 하남 방면 약 1.1km', title:'노면표시 정비 부분통제 계획',
   when:'2026.09.21–10.18 · 09:30–17:00', source:'서울경찰청',
   url:'https://www.spatic.go.kr/spatic/assem/getInfoView.do?mgrSeq=2156'},
  {kind:'other', west:126.934, east:126.939, eastbound:false,
   place:'여의상류IC 양방향', title:'한강 수위 상승으로 진출입 통제 후 해제',
   when:'2024.07.23 · 09:50–11:00', source:'서울신문',
   url:'https://www.seoul.co.kr/news/society/2024/07/23/20240723500080'},
  {kind:'accident', west:127.036, east:127.053, eastbound:true,
   place:'성수대교 → 영동대교 하남 방면', title:'4차로 추돌사고',
   when:'2025.11.04 · 16:05경', source:'서울시 교통정보 인용 보도',
   url:'https://www.etoday.co.kr/news/view/2522065'}
];

// WGS84 microdegrees, first vertex absolute and subsequent pairs delta encoded.
// Local metric approximation for the Seoul extract only.
const archive = JSON.parse(readFileSync(new URL('./seoul-ari.json',import.meta.url),'utf8'));
const cells = new Map();
const key=(x,y)=>x*1000000+y;
const size=100, radius=25;
for (const link of JSON.parse(gunzipSync(readFileSync(new URL('./seoul-ari.json.gz',import.meta.url))))) {
  let x=0,y=0;
  for(let i=1;i<link.length;i+=2){
    x+=link[i]; y+=link[i+1];
    link[i]=(x-127000000)*0.0884;
    link[i+1]=(y-37500000)*0.111;
  }
  const k=key(Math.floor(link[1]/size),Math.floor(link[2]/size));
  if(!cells.has(k))cells.set(k,[]);
  cells.get(k).push(link);
}

// Empirical ranking of positive values within this extract, not an official grade.
const values=[];
for(const group of cells.values())for(const row of group)if(row[0]>0)values.push(row[0]);
values.sort((a,b)=>a-b);
const ranks=new Map([[0,0]]);
values.forEach((v,i)=>ranks.set(v,(i+1)/values.length));

// Geometry is local to the request. Never serialize it into the API or the AI input.
const scoring=new WeakMap();
export const scoringData=summary=>scoring.get(summary);
function match(path,rows){
  if(!path || path.length<2)return null;
  const route=new Map();
  for(let i=1;i<path.length;i++){
    const x=(path[i-1][0]-127)*88400,y=(path[i-1][1]-37.5)*111000;
    const dx=(path[i][0]-path[i-1][0])*88400,dy=(path[i][1]-path[i-1][1])*111000;
    const steps=Math.ceil(Math.hypot(dx,dy)/50);
    if(!Number.isFinite(steps)||steps<1||steps>20000)continue;
    const seg={x,y,dx,dy,length2:dx*dx+dy*dy};
    // Sample at most 50m apart and include a 25m margin for sampling error.
    for(let n=0;n<=steps;n++){
      const a=x+dx*n/steps,b=y+dy*n/steps;
      for(let u=Math.floor((a-50)/size);u<=Math.floor((a+50)/size);u++){
        for(let v=Math.floor((b-50)/size);v<=Math.floor((b+50)/size);v++){
          const k=key(u,v);
          if(!route.has(k))route.set(k,new Set());
          route.get(k).add(seg);
        }
      }
    }
  }
  function near(x,y){
    const segments=route.get(key(Math.floor(x/size),Math.floor(y/size)));
    if(!segments)return false;
    for(const s of segments){
      const a=x-s.x,b=y-s.y;
      const t=Math.max(0,Math.min(1,(a*s.dx+b*s.dy)/s.length2));
      if((a-t*s.dx)**2+(b-t*s.dy)**2<=radius**2)return true;
    }
    return false;
  }
  function follows(link){
    if(!near(link[1],link[2]))return false;
    for(let i=3;i<link.length;i+=2){
      const x=link[i-2],y=link[i-1],dx=link[i]-x,dy=link[i+1]-y;
      const steps=Math.ceil(Math.hypot(dx,dy)/20);
      for(let j=1;j<=steps;j++)if(!near(x+dx*j/steps,y+dy*j/steps))return false;
    }
    return true;
  }
  let count=0,min=Infinity,max=-Infinity;
  for(const k of route.keys()){
    for(const link of cells.get(k)||[]){
      if(!follows(link))continue;
      const geometry=[];
      for(let j=1;j<link.length;j+=2)geometry.push([127+link[j]/88400,37.5+link[j+1]/111000]);
      rows.push({geometry,risk:ranks.get(link[0])});
      count++;
      min=Math.min(min,link[0]);max=Math.max(max,link[0]);
    }
  }
  return count ? {year:archive.year,count,min,max} : null;
}

export function historyForAnalysis(summary,indicator){
  return {
    archiveIndex:summary.ari,
    archiveCoveragePct:indicator?.archiveCoverage??null,
    historicalEvents:summary.events.map(({kind,when})=>({kind,when})),
    historicalSegments:indicator?.historicalSegments??null
  };
}

export function replay(route) {
  const rows=[],events=[],ranges=[];
  const pieces=[];
  let total=0;
  for(const {path,roadName} of route.trafficSegments||[]){
    for(let i=1;i<path.length;i++){
      const [a,b]=[path[i-1],path[i]],length=distanceM(a,b);
      if(roadName==='올림픽대로'&&length>0&&b[1]>=37.49&&b[1]<=37.56)
        pieces.push({from:a[0],to:b[0],start:total,length});
      total+=length;
    }
  }
  for(const {west,east,eastbound,...info} of records){
    let found=false;
    for(const {from,to,start,length} of pieces){
      if(from===to||(eastbound&&to<from))continue;
      const a=(west-from)/(to-from),b=(east-from)/(to-from);
      const lo=Math.max(0,Math.min(a,b)),hi=Math.min(1,Math.max(a,b));
      if(lo>=hi)continue;
      found=true;
      const scale=(route.distanceM||total)/total;
      ranges.push({kind:info.kind,start:(start+lo*length)*scale,end:(start+hi*length)*scale});
    }
    if(found)events.push(info);
  }
  const summary={events,ari:match(route.path,rows)};
  scoring.set(summary,{rows,ranges});
  return summary;
}
