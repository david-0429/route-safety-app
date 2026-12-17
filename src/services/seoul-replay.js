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

const archive = JSON.parse(readFileSync(new URL('./seoul-ari.json',import.meta.url),'utf8'));
const point = p => Array.isArray(p) && p.length===2 && p.every(Number.isFinite)
  && p[0]>126.7 && p[0]<127.3 && p[1]>37.4 && p[1]<37.75;
const links = archive.links.filter(l=>Number.isFinite(l.value) && l.value>=0 &&
  Array.isArray(l.path) && l.path.length>=2 && l.path.every(point));

function near([x,y],path) {
  return path.some(([lon,lat],i)=>{
    if(!i) return false;
    const [a,b]=path[i-1];
    const dx=(lon-a)*88000, dy=(lat-b)*111000;
    const px=(x-a)*88000, py=(y-b)*111000;
    const t=Math.min(1,Math.max(0,(px*dx+py*dy)/(dx*dx+dy*dy||1)));
    return Math.hypot(px-t*dx,py-t*dy)<=25;
  });
}

export function replay(route) {
  const road=(route.trafficSegments||[]).filter(s=>s.roadName==='올림픽대로');
  const events=records.filter(e=>road.some(({path})=>path.some(([x,y],i)=>{
    if(!i || y<37.49 || y>37.56) return false;
    const prev=path[i-1][0];
    return (e.eastbound ? x>prev : x!==prev) &&
      Math.max(x,prev)>e.west && Math.min(x,prev)<e.east;
  }))).map(({west,east,eastbound,...info})=>info);
  const values=links.filter(l=>l.path.every(p=>near(p,route.path))).map(l=>l.value);
  const ari=values.length ? {year:archive.year,count:values.length,
    min:Math.min(...values),max:Math.max(...values)} : null;
  return {events,ari};
}
