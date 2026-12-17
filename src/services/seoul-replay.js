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

function match(path){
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
      count++;
      min=Math.min(min,link[0]);max=Math.max(max,link[0]);
    }
  }
  return count ? {year:archive.year,count,min,max} : null;
}

export function replay(route) {
  const road=(route.trafficSegments||[]).filter(s=>s.roadName==='올림픽대로');
  const events=records.filter(e=>road.some(({path})=>path.some(([x,y],i)=>{
    if(!i || y<37.49 || y>37.56) return false;
    const prev=path[i-1][0];
    return (e.eastbound ? x>prev : x!==prev) &&
      Math.max(x,prev)>e.west && Math.min(x,prev)<e.east;
  }))).map(({west,east,eastbound,...info})=>info);
  return {events,ari:match(route.path)};
}
