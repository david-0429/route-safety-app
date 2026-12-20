var $ = function (id) { return document.getElementById(id); };
var map = L.map("map",{zoomControl:false}).setView([37.4, 127.1], 10);

var layer = L.layerGroup().addTo(map), data = null, sel = 0;

const routeColors=["#2879ef","#8763ce","#b7791f","#087e83"];
function routeColor(i){return routeColors[i%routeColors.length];}
function safetyColor(v){return Number.isFinite(v)?"hsl("+Math.round(Math.max(0,Math.min(100,v))*1.25)+" 72% 38%)":"#94a3b8";}
function routeBadge(i){const b=document.createElement("span");b.textContent=String.fromCharCode(65+i);b.style.cssText="display:inline-flex;align-items:center;justify-content:center;width:23px;height:23px;border-radius:7px;background:"+routeColor(i)+";color:white;font-size:13px;font-weight:800;margin-right:6px;vertical-align:middle";return b;}
function say(t, err) { $("msg").textContent = t; $("msg").className = err ? "err" : ""; }
function fmtTime(s) { var m = Math.round(s / 60); return m >= 60 ? Math.floor(m / 60) + "시간 " + (m % 60) + "분" : m + "분"; }

var kinds={riskArea:['사고위험지역','#ce3751'],historyGeneral:['일반 사고다발지역','#dc4949'],historyTruck:['화물차 사고다발지역','#a33b24'],historyFreezing:['결빙 사고다발지역','#1464a5'],slope:['급경사','#d97706'],curve:['급커브','#7c3aed'],compound:['급경사·급커브','#b45309'],accident:['사고','#dc4949'],work:['공사','#b45309'],ice:['결빙 취약','#0786b5'],snow:['적설 취약','#7c3aed'],weather:['날씨','#7c3aed'],cctv:['CCTV','#475569'],other:['기타','#64748b']};
var iconPaths={"slope":"<path d=\"M3 19h18V7L3 19Z\"/>","curve":"<path d=\"M5 22V13a6 6 0 0 1 6-6h8M15 3l4 4-4 4M11 22v-8a1 1 0 0 1 1-1h7\"/>","compound":"<path d=\"M2 21 22 8v13H2M5 12V7a4 4 0 0 1 4-4h7m-3-2 3 2-3 3\"/>","snow":"<path d=\"M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M8 4l4 4 4-4M8 20l4-4 4 4\"/>","all":"<path d=\"m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5\"/>","accident":"<path d=\"M12 3 22 21H2ZM12 9v5m0 3v1\"/>","work":"<rect x=\"3\" y=\"6\" width=\"18\" height=\"9\" rx=\"1\"/><path d=\"m4 14 7-7m1 7 7-7M6 15v6m12-6v6\"/>","ice":"<path d=\"M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M8 4l4 4 4-4M8 20l4-4 4 4\"/>","weather":"<path d=\"M5 15a4 4 0 0 1 0-8 6 6 0 0 1 11-1 5 5 0 0 1 2 9ZM8 18l-2 3m7-3-2 3m7-3-2 3\"/>","cctv":"<rect x=\"2\" y=\"6\" width=\"13\" height=\"12\" rx=\"2\"/><path d=\"m15 10 7-4v12l-7-4\"/>","other":"<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v6m0 3v1\"/>"};
iconPaths.trafficTime='<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2M5 4l2 2M19 4l-2 2"/>';
iconPaths.riskArea='<path d="M4 7 14 3l7 7-3 10H7L3 15Z M12 8v5m0 3v.1"/>';
iconPaths.historyGeneral=iconPaths.accident;
iconPaths.historyTruck='<path d="M2 5h12v12H2zM14 9h4l4 4v4h-8M5 17a2 2 0 1 0 4 0M16 17a2 2 0 1 0 4 0"/>';
iconPaths.historyFreezing='<path d="M12 2 23 21H1zM12 8v9M8 10l8 5M8 15l8-5"/>';
function glyph(kind){return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(iconPaths[kind]||iconPaths.other)+'</svg>';}
const detailDialog=document.getElementById('hazardDialog');
const detailBody=document.getElementById('hazardBody');
function detailRow(label,value){const row=document.createElement('div');row.className='detail-row';const a=document.createElement('span'),b=document.createElement('span');a.textContent=label;b.textContent=value;row.append(a,b);return row;}
function areaDistance(m){
 if(!Number.isFinite(m))return "미확인";
 if(m>0&&m<1)return "1 m 미만";
 return m>=1000?(m/1000).toFixed(2)+" km":Math.round(m)+" m";
}
function openArea(area,index,year){
 $("hazardTitle").textContent="사고위험지역 "+(index+1);
 const fmt=(n,unit)=>Number.isFinite(n)?n+unit:"미확인";
 detailBody.replaceChildren(detailRow("첫 진입","출발 후 "+areaDistance(area.ranges[0][0])),
   detailRow("통과 거리",areaDistance(area.distanceM)),
   detailRow(year+"년 지역 내 사고",fmt(area.accidents,"건")),
   detailRow("사망자",fmt(area.deaths,"명")),detailRow("중상자",fmt(area.serious,"명")));
 if(area.causes.length)detailBody.append(detailRow("사고 유형",area.causes.join(" · ")));
 if(!detailDialog.open)detailDialog.showModal();
}
function openHazard(h){
 document.getElementById('hazardTitle').textContent=h.title||'위험 정보';
 detailBody.replaceChildren();
 if(h.historical){detailBody.append(detailRow('위치',h.roadName||'위치명 미확인'),detailRow('자료 성격','과거 사고다발지역 · 현재 사고 아님'),detailRow('경로와 거리',Number.isFinite(h.offM)?h.offM+' m':'미확인'));if(!detailDialog.open)detailDialog.showModal();return;}
 if(h.roadEnvironment){detailBody.append(detailRow('출처','경찰청 교통안전정보'),detailRow('출발 후',h.km.toFixed(1)+' km'),detailRow('경로와 거리',h.offM+' m'),detailRow('자료 성격','과거 등록 취약구간 · 현재 위험 및 도로 일치 미확인'));if(!detailDialog.open)detailDialog.showModal();return;}
 if(h.staticInventory){detailBody.append(detailRow('위치',h.title.split(' · ').slice(1).join(' · ')||'이름 미확인'));if(!detailDialog.open)detailDialog.showModal();return;}
 if(h.kind==='cctv'){
  const preview=document.createElement('div');preview.className='camera-preview';
  const inner=document.createElement('div');inner.innerHTML=glyph('cctv');
  const note=document.createElement('p');note.textContent=h.mock?'가상 CCTV · 영상 미연결':'영상 스트림 미연결';inner.append(note);preview.append(inner);detailBody.append(preview);
 }
 detailBody.append(detailRow('유형',(kinds[h.kind]||kinds.other)[0]),detailRow('출발 후',Number.isFinite(h.km)?h.km.toFixed(1)+' km':'미확인'),detailRow('경로와 거리',Number.isFinite(h.offM)?h.offM+' m':'미확인'),detailRow('데이터 출처',h.mock?'가상 데이터':h.source||'미확인'),detailRow(h.staticInventory?'자료 성격':'관측 시각',h.staticInventory?'정적 취약구간 자료 · 실시간 관측 아님':h.observedAt||'미확인'));
 const p=document.createElement('p');p.textContent=h.detail||'상세 정보 없음';detailBody.append(p);if(h.staticInventory)detailBody.append(detailRow('위치 산정','행정자료의 양 끝 좌표 직선 근사 · 경로 주변 참고 정보'));
 if(!detailDialog.open)detailDialog.showModal();
}
document.getElementById('closeHazard').onclick=()=>detailDialog.close();
detailDialog.addEventListener('click',e=>{if(e.target===detailDialog){const r=detailDialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)detailDialog.close();}});

var active=new Set(Object.keys(kinds)), markers=new Map(), demo=false;
function historicalMarkers(route){
 if(data.mock)return [];
 const groups=[['historyGeneral',route.accidentHistory?.general],['historyTruck',route.truck],['historyFreezing',route.accidentHistory?.freezing]];
 return groups.flatMap(([kind,group])=>(['ok','partial'].includes(group?.status)&&Array.isArray(group.matches)?group.matches:[]).filter(m=>Number.isFinite(m.x)&&Number.isFinite(m.y)&&Number.isFinite(m.km)).map(m=>({id:kind+'-'+m.id,kind,x:m.x,y:m.y,km:m.km,offM:m.offM,roadName:m.name||'',title:kinds[kind][0]+(m.name?' · '+m.name:''),detail:'과거 사고 이력 · 현재 사고 아님 · 경로 근접 후보',source:'한국도로교통공단',historical:true})));
}
function visibleHazards(){return [...(data.routes[sel].hazards||[]),...historicalMarkers(data.routes[sel]),...(data.roadEnvironment?.routes?.[sel]?.hazards||[])].filter(h=>active.has(kinds[h.kind]?h.kind:'other'));}
function renderEvents(){
 var filters=$('filters');filters.replaceChildren();
 Object.entries({all:['전체'],...Object.fromEntries(Object.entries(kinds).filter(([k])=>k!=="cctv"))}).forEach(([key,v])=>{
  var b=document.createElement('button');b.type='button';b.innerHTML=glyph(key);b.title=v[0];b.setAttribute("aria-label",v[0]);b.style.color=key==="all"?"#2465d7":v[1];b.setAttribute('aria-pressed',String(key==='all'?active.size===Object.keys(kinds).length:active.has(key)));
  b.onclick=()=>{if(key==='all'){active=new Set(active.size===Object.keys(kinds).length?[]:Object.keys(kinds));}else if(active.has(key))active.delete(key);else active.add(key);draw(false);renderEvents();};filters.append(b);
 });
 var box=$('events');box.replaceChildren();
 var hazards=visibleHazards().filter(h=>h.kind!=="cctv");
 if(!hazards.length){box.textContent=data.analysisStatus==='loading'?'위험 정보 분석 중…':data.mock?'해당 유형의 가상 정보가 없어요.':'표시할 위험 정보가 없어요. 데이터 미수신은 안전을 의미하지 않아요.';return;}
 hazards.forEach(h=>{
  var b=document.createElement('button');b.className='event';b.style.setProperty('--event',(kinds[h.kind]||kinds.other)[1]);
  b.innerHTML=glyph(h.kind);var content=document.createElement("span");content.textContent=h.title;b.append(content);var small=document.createElement('small');small.textContent='출발 후 '+h.km.toFixed(1)+' km'+(h.staticInventory?'':' · '+h.detail);content.append(small);
  b.onclick=()=>{map.setView([h.y,h.x],Math.max(map.getZoom(),14));openHazard(h);};box.append(b);
 });
}
const hazardLayer=L.layerGroup().addTo(map);
function drawHazardMarkers(){
 if(!data)return;
 map.closeHazardPopup();hazardLayer.clearLayers();markers.clear();
 const zones=data.routes[sel].accidentAreas;
 if(zones && active.has('riskArea') && L.polygon){
   zones.areas.forEach((a,i)=>{
     for(const polygon of a.polygons){
       L.polygon(polygon.map(ring=>ring.map(([x,y])=>[y,x]))).addTo(hazardLayer)
         .on('click',()=>openArea(a,i,zones.year));
     }
   });
 }
 const groups=[];
 const zoom=map.getZoom(),radius=zoom<=12?52:zoom<=14?36:zoom<=16?24:20;
 for(const h of visibleHazards()){
  if(!Number.isFinite(h.x)||!Number.isFinite(h.y))continue;
  const p=map.project([h.y,h.x]);
  const g=groups.find(g=>Math.hypot(g.p.x-p.x,g.p.y-p.y)<radius);
  if(g)g.items.push(h);else groups.push({p,items:[h]});
 }
 for(const g of groups){
  const h=g.items[0],multiple=g.items.length>1,overview=false,color=multiple||overview?'#475569':(kinds[h.kind]||kinds.other)[1];
  const html='<span style="display:flex;align-items:center;justify-content:center;width:19px;height:19px;border-radius:50%;background:'+color+';color:white;border:1px solid white;box-sizing:border-box;font:700 10px sans-serif;box-shadow:0 1px 2px #0002">'+(multiple||overview?g.items.length:glyph(h.kind).replace('width="22" height="22"','width="13" height="13"'))+'</span>';
  const marker=L.marker([h.y,h.x],{icon:L.divIcon({className:'winter-dot',html,iconSize:[19,19],iconAnchor:[9,9]}),title:multiple?'위험 정보 '+g.items.length+'곳':h.title}).addTo(hazardLayer);
  const popup=document.createElement('div');popup.className='compact-hazard-popup';
  const name=document.createElement('strong'),road=document.createElement('span');
  name.textContent=multiple?'위험 정보 '+g.items.length+'곳':(kinds[h.kind]?.[0]||h.title);
  const location=String(h.roadName||h.title.split(' · ').slice(1).join(' · ')||'').trim();
  road.textContent=multiple?'확대하여 확인':location&&!/NDMS|테스트|시험|출처|행정안전부|경찰청|한국도로교통공단/i.test(location)?location:'위치명 미확인';
  popup.append(name,road);popup.onclick=()=>map.closeHazardPopup();
  if(multiple)marker.onClick(()=>map.setView([h.y,h.x],Math.min(18,map.getZoom()+2)));
  else marker.bindCompactPopup(popup);
  if(multiple&&map.getZoom()>=18)marker.bindCompactPopup(popup);
  for(const item of g.items)markers.set(item.id,marker);
 }
}
let hazardZoom=null;map.on('idle',()=>{const z=map.getZoom();if(data&&z!==hazardZoom){hazardZoom=z;drawHazardMarkers();}});
map.on('click',()=>map.closeHazardPopup());
function draw(fit=true) {
  layer.clearLayers(); markers.clear();
  var order = data.routes.map(function (_, i) { return i; }).filter(function (i) { return i !== sel; }).concat(sel);
  const trafficColors={free:"#00b653",slow:"#ff9e00",heavy:"#e83b35",unknown:"#7e8995"};
  const points=p=>p.filter((v,j,a)=>j===0||v[0]!==a[j-1][0]||v[1]!==a[j-1][1]).map(v=>[v[1],v[0]]);
  const choose=i=>{if(sel===i)return;resetDriveAlerts();sel=i;draw(false);renderList();};
  order.forEach(i=>{
    const r=data.routes[i],selected=i===sel;
    const routePoints=points(r.path);
    if(!selected)L.polyline(routePoints,{color:"#ffffff",weight:10,opacity:.85,zIndex:0}).addTo(layer);
    const line=L.polyline(routePoints,{color:selected?"#7e8995":"#78838e",weight:8,opacity:1,zIndex:selected?10:1}).addTo(layer);
    line.on("click",()=>choose(i));
    if(selected){
      const runs=[];
      for(const seg of r.trafficSegments||[]){
        if(!seg.path||seg.path.length<2)continue;
        const color=trafficColors[seg.state]||trafficColors.unknown;
        const last=runs[runs.length-1],p=seg.path;
        if(last&&last.color===color&&last.path.at(-1)[0]===p[0][0]&&last.path.at(-1)[1]===p[0][1])last.path.push(...p.slice(1));
        else runs.push({color,path:p.slice()});
      }
      const groups=new Map();for(const run of runs){if(!groups.has(run.color))groups.set(run.color,[]);groups.get(run.color).push(points(run.path));}for(const [color,paths] of groups)L.polyline(paths,{color,weight:8,opacity:1,zIndex:20}).addTo(layer);L.routeArrows(points(r.path)).addTo(layer);
    }
  });

  [[data.from, "A"], [data.to, "B"]].forEach(function (e) {
    L.marker([e[0].y, e[0].x], { icon: L.divIcon({ className: "", iconSize: [26, 26], iconAnchor: [13, 13],
      html: '<div style="width:26px;height:26px;border-radius:50%;background:#16202b;color:#fff;font:700 13px/26px sans-serif;text-align:center;border:2px solid #fff">' + (e[1]==="A"?"●":"◆") + "</div>" }) })
      .bindTooltip(Object.assign(document.createElement("span"), {textContent:e[0].name})).addTo(layer);
  });
  var pts = data.routes[sel].path.map(function (p) { return [p[1], p[0]]; });
  drawHazardMarkers();
  if(fit){const mobile=matchMedia("(max-width:760px)").matches;const top=mobile?Math.max(110,($("searchSummary").getBoundingClientRect().bottom||document.querySelector(".sidebar .bar").getBoundingClientRect().bottom)+20):30;const bottom=mobile?Math.min($("routeSheet").getBoundingClientRect().height,innerHeight*.45)+30:30;map.fitBounds(L.latLngBounds(pts),{paddingTopLeft:[30,top],paddingBottomRight:[30,bottom]});}
}

function renderTraffic(){
 const box=$('trafficSegments');box.replaceChildren();
 const segments=data.routes[sel].trafficSegments||[];
 if(!segments.length){box.textContent=data.analysisStatus==='loading'?'교통정보 분석 중…':'구간별 교통정보 미수신';return;}
 const colors={free:'#16a34a',slow:'#eab308',heavy:'#dc2626'};
 const names={free:'원활',slow:'서행',heavy:'정체'};
 const strip=document.createElement('div');strip.className='traffic-strip';box.append(strip);
 segments.forEach(seg=>{
  const focus=()=>map.fitBounds(L.latLngBounds(seg.path.map(p=>[p[1],p[0]])),{padding:[40,40],maxZoom:16});
  const b=document.createElement('button');b.style.flex=String(seg.distanceM||1);b.style.background=colors[seg.state]||'#64748b';b.title=names[seg.state]||'미확인';b.setAttribute('aria-label',b.title+' 구간 보기');b.onclick=focus;strip.append(b);
  const row=document.createElement('div');row.className='segment';
  const label=document.createElement('span');label.textContent=(names[seg.state]||'미확인')+' · '+(seg.distanceM/1000).toFixed(1)+' km';
  const speed=document.createElement('button');speed.textContent=Number.isFinite(seg.speedKmh)?Math.round(seg.speedKmh)+' km/h':'속도 미확인';speed.onclick=focus;row.append(label,speed);box.append(row);
 });
 const note=document.createElement('small');note.textContent=data.mock?'가상 속도 및 정체 정보':'수신된 교통정보';box.append(note);
}
function renderList() {

  var box = $("routes"); box.textContent = "";
  var base = data.routes[0];
  var coverage = data.routes[sel].safety?.coverage || {};
  $("trafficState").textContent = coverage.traffic === "kakao" ? "카카오 교통정보" : "수신 미확인";
  $("weatherState").textContent = "경로 매칭 대기";
  $("iceState").textContent = "미연동";
  if(data.mock){["weatherState","iceState"].forEach(id=>$(id).textContent="가상 데이터");$("trafficState").textContent="가상 데이터";}else{$("weatherState").textContent=data.routes[sel].environment?.sources?.weather==="kma_forecast"?"기상청 예보":data.analysisStatus==="loading"?"예보 조회 중…":"예보 미수신";const w=data.routes[sel].winter;$("iceState").textContent=w?.status==="ok"?"결빙 "+w.counts.ice+" · 적설 "+w.counts.snow+" (취약구간)":data.analysisStatus==="loading"?"취약구간 분석 중…":w?"자료 일부 미수신":"자료 미수신";}
  var score=data.routes[sel].safety?.score;
  $("score").textContent=Number.isFinite(score)?score+" / 100":"—";
  $("scoreNote").textContent=data.mock?"예시 점수":data.routes[sel].safety?.indicator?"안전지표 하한 · 미확보 데이터 포함":data.analysisStatus==="loading"?"안전지표 계산 중…":"참고 점수 산정 보류";
  $("scoreNote").className=data.mock?"demo":"";
  renderEvents(); renderTraffic(); renderCategories(); renderAnalysis();
  data.routes.forEach(function (r, i) {
    var b = document.createElement("button");
    b.className = "rt" + (i === sel ? " on" : ""); b.type = "button"; b.setAttribute("aria-pressed", String(i === sel));
    var t = document.createElement("b"); t.textContent = fmtTime(r.trafficDurationS??r.durationS);t.prepend(routeBadge(i));b.style.borderLeft="4px solid "+routeColor(i);
    var s = document.createElement("small");
    var diff = i===0?(data.mock?"가상 교통 기준 최단 후보":"기본 경로"):"대체 경로 "+i;
    s.textContent = (r.distanceM / 1000).toFixed(1) + " km · " + diff + (data.mock?" · 가상 교통 반영":" · 실제 교통 반영");
    b.appendChild(t); b.appendChild(s);
    if(data.mock||data.temporaryRisk){const tags=document.createElement("div");tags.className="route-tags";const labels=[];if(i===data.recommendations?.fastestIndex)labels.push("최단 시간 후보");if(i===data.recommendations?.lowerRiskIndex)labels.push("낮은 위험 후보");if(Number.isFinite(r.safety?.score))labels.push((data.mock?"예시 ":"시범 ")+r.safety.score+"점");labels.forEach(v=>{const tag=document.createElement("span");tag.textContent=v;tags.append(tag);});b.append(tags);}
    b.onclick = function () { resetDriveAlerts(); sel = i; draw(); renderList(); };
    box.appendChild(b);
  });
}

function aiInsightCard(message,compact,title){const el=document.createElement("div");el.style.cssText="width:100%;box-sizing:border-box;text-align:left;background:#f0faf9;border:1px solid #d5e9e6;border-left:3px solid #398d85;border-radius:10px;padding:"+(compact?"8px":"14px")+";margin:6px 0;color:#344d4b";const head=document.createElement("div");head.textContent="✦ AI 분석";head.style.cssText="font-size:11px;font-weight:800;letter-spacing:.04em;color:#176b63;margin-bottom:8px";el.append(head);if(!compact&&title){const h=document.createElement("strong");h.textContent=title;h.style.cssText="display:block;font-size:16px;color:#234c47;margin-bottom:8px;line-height:1.45";el.append(h);}const body=document.createElement("div");body.style.cssText="font-size:"+(compact?"12px":"14px")+";line-height:1.7;overflow-wrap:anywhere";let value=String(message??"");if(compact&&data?.ai?.status==="ok"&&!/\*\*[^*\n]+\*\*/.test(value)){value=value.replace(/(?:[0-9]+(?:\.[0-9]+)?\s*(?:%|분|초|km|킬로미터)|정체 구간|소요시간|서행 구간|이동 시간|정체 비중)/,m=>"**"+m+"**");}const quoted=compact&&data?.ai?.status==="ok";if(quoted)body.append(document.createTextNode("“"));for(const part of value.split(/(\*\*[^*\n]+\*\*)/g)){if(part.startsWith("**")&&part.endsWith("**")&&part.length>4){const strong=document.createElement("strong");strong.textContent=part.slice(2,-2);strong.style.cssText="font-weight:750;color:#176b63";body.append(strong);}else body.append(document.createTextNode(part));}if(quoted)body.append(document.createTextNode("”"));el.append(body);return el;}
function aiLine(i){const status=data?.ai?.status;if(!status&&data?.analysisStatus==="loading")return "AI 분석 준비 중…";if(status==="ok")return data.ai.summaries[i]||"AI 총평 없음";return ({loading:"AI 분석 중…",not_configured:"AI API 키 미등록",auth_error:"AI API 인증 실패",limited:"AI 호출 한도 도달 · 잠시 후 다시 검색",model_error:"AI 모델 설정 확인 필요",request_error:"AI 요청 설정 확인 필요",unavailable:"AI 분석 일시적으로 이용 불가 · 수신된 경로 정보는 아래에서 확인 가능"})[status]||"AI 총평 미제공";}
async function loadAi(j){if(!j.aiId)return;j.ai={status:"loading"};try{const r=await fetch("/api/ai-summary/"+encodeURIComponent(j.aiId));j.ai=await r.json();}catch{j.ai={status:"unavailable"};}if(data===j)renderAnalysis();}
async function loadRoadRiskInfo(j){
 const deadline=Date.now()+60000;
 try{while(data===j&&Date.now()<deadline){
 const res=await fetch('/api/road-risk/'+encodeURIComponent(j.analysisId),{cache:'no-store',signal:AbortSignal.timeout(8000)});
 if(!res.ok)break;const result=await res.json();if(data!==j)return;
 if(result.status==='ready'&&Array.isArray(result.routes)&&result.routes.length===j.routes.length){j.roadRisk=result;refreshRoadEnvironmentTiles();renderCategories();return;}
 if(result.status!=='pending')break;await new Promise(r=>setTimeout(r,2500));
 }}catch{}
 if(data===j){j.roadRisk={status:'unavailable'};refreshRoadEnvironmentTiles();}
}
function savedRisk(){
 const a=data?.replay?.[sel]?.ari;
 const api=data?.roadRisk?.routes?.[sel]??data?.routes?.[sel]?.environment?.finalAnalysis?.roadRisk;
 return Number.isFinite(api?.min)&&Number.isFinite(api?.max)?null:a;
}
function riskRange(a){return a.min===a.max?String(a.min):a.min+" ~ "+a.max;}
function roadRiskTile(tile){
 const a=savedRisk();
 if(a)return tile("도로위험지수 · "+a.year,riskRange(a),"#b45309","other");
 const el=tile('도로위험지수','분석 중...','#b45309','other');el.querySelector('.visual-value').dataset.roadRisk='1';return el;}
async function loadRoadEnvironmentInfo(j){
 const deadline=Date.now()+120000;
 try{
  while(data===j&&Date.now()<deadline){
   const response=await fetch('/api/road-environment/'+encodeURIComponent(j.analysisId),{cache:'no-store',signal:AbortSignal.timeout(8000)});
   if(!response.ok)throw Error();
   const result=await response.json();
   if(data!==j)return;
   if(result.status==='ready'&&Array.isArray(result.routes)&&result.routes.length===j.routes.length){j.roadEnvironment=result;draw(false);renderEvents();refreshRoadEnvironmentTiles();renderCategories();return;}
   if(result.status!=='pending')break;
   await new Promise(resolve=>setTimeout(resolve,2500));
  }
 }catch{}
 if(data===j){j.roadEnvironment={status:'unavailable'};refreshRoadEnvironmentTiles();}
}
function refreshRoadEnvironmentTiles(){
 for(const el of document.querySelectorAll('[data-road-risk]')){const v=data?.roadRisk?.routes?.[sel];el.textContent=v?.status==='not_configured'?'API 설정 필요':v?.status==='ok'||v?.status==='partial'?(v.status==='partial'?'일부 · ':'')+(v.max==null?'반환 구간 없음':v.min===v.max?String(v.max):v.min+' ~ '+v.max):v?.status==='unavailable'||data?.roadRisk?.status==='unavailable'?'미수신':data?.mock?'미제공':'분석 중...';}

 for(const el of document.querySelectorAll('[data-road-environment-kind]')){
  const v=data?.roadEnvironment?.routes?.[sel]?.[el.dataset.roadEnvironmentKind];
  el.textContent=v?.status==='ok'?v.count+'곳':v?.status==='partial'?'일부 조회 · '+v.count+'곳 이상':v?.status==='stale'?'이전 자료 · '+v.count+'곳':data?.roadEnvironment?.status==='unavailable'||v?.status==='unavailable'?'미수신':data?.mock?'미제공':'분석 중';
 }
}
async function loadRouteAnalysis(j){
 try{
  const response=await fetch('/api/route-analysis/'+encodeURIComponent(j.analysisId),{cache:'no-store'});
  if(!response.ok)throw Error('analysis unavailable');
  const full=await response.json();
  if(data!==j)return;
  if(!Array.isArray(full.routes)||full.routes.length!==j.routes.length)throw Error('invalid analysis');
  Object.assign(j,full,{analysisStatus:'complete'});
  j.ai={status:'loading'};
  draw(false);renderList();
  say('');
  if(j.aiId)loadAi(j);
 }catch{
  if(data!==j)return;
  j.analysisStatus='unavailable';
  say('경로 조회 완료 · 위험 정보 분석을 받지 못했습니다.',true);
  renderList();
 }
}
async function search(record=false) {
  resetDriveAlerts();
  if ($("go").disabled) return;
  var a = $("a").value.trim(), b = $("b").value.trim();
  if (!a || !b) { say("출발지와 목적지를 모두 입력해 주세요.", true); return; }
  $("go").disabled = true; say("경로를 찾는 중이에요…");
  try {
    var res = await fetch("/api/route?from=" + encodeURIComponent(a) + "&to=" + encodeURIComponent(b)+"&demo="+(demo?"1":"0")+"&progressive=1&vehicleClass="+encodeURIComponent($("vehicleClass").value));
    var j = await res.json();
    if (!res.ok) throw new Error(j.error || "오류가 발생했어요");
    if (!Array.isArray(j.routes) || !j.routes.length) throw new Error("검색된 경로가 없어요.");
    if(record===true)rememberRecent(a,b); placePanel.hidden=true; setSheet(false); data = j; if(j.aiId){j.ai={status:"loading"};loadAi(j);} $("summaryText").textContent=j.from.name+" → "+j.to.name; $("searchSummary").hidden=false; document.querySelector(".wrap").classList.add("searched"); document.querySelector(".wrap").classList.remove("editing"); $("searchSummary").setAttribute("aria-expanded","false"); $("details").hidden=false; requestAnimationFrame(()=>{map.invalidateSize();if(data)draw();}); sel = 0; active=new Set(Object.keys(kinds)); draw(); renderList();
    var notes = (j.warnings || []).slice();
    if (j.mock) notes.unshift("데모 모드 · 실제 운전 판단 금지");
    say("");
    if(j.analysisId){loadRouteAnalysis(j);loadRoadEnvironmentInfo(j);if(!j.mock)loadRoadRiskInfo(j);}
  } catch (e) { say(String(e.message).replace(/카카오\s*경로를 찾을 수 없어요\.?/g,'경로를 찾을 수 없어요.'), true); }
  $("go").disabled = false;
}
$("mode").style.display="none";
const vehicleSelect=$("vehicleClass");const syncVehicleIcon=()=>{const heavy=vehicleSelect.value==="heavy";$("vehicleCarIcon").style.display=heavy?"none":"";$("vehicleTruckIcon").style.display=heavy?"":"none";vehicleSelect.style.width=heavy?"126px":"76px";vehicleSelect.style.maxWidth=heavy?"126px":"76px";};vehicleSelect.addEventListener("change",syncVehicleIcon);syncVehicleIcon();
$("go").onclick = ()=>search(true);
$("sw").onclick = function () { if($("go").disabled)return; var t = $("a").value; $("a").value = $("b").value; $("b").value = t; if(data)search(true); };

const controls=L.control({position:'bottomright'});
let pick=null;
controls.onAdd=()=>{const el=L.DomUtil.create('div','map-fabs');L.DomEvent.disableClickPropagation(el);const add=(label,symbol,fn)=>{const b=document.createElement('button');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.innerHTML='<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+symbol+'</svg>';b.onclick=fn;el.append(b);};add('현재 위치를 출발지로 설정','<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',()=>{if(!navigator.geolocation){say('위치 기능을 사용할 수 없어요.',true);return;}navigator.geolocation.getCurrentPosition(p=>{if($('go').disabled)return;$('a').value=p.coords.longitude.toFixed(6)+','+p.coords.latitude.toFixed(6);search();},()=>say('위치 권한 또는 위치 정보를 확인해 주세요.',true),{timeout:10000,maximumAge:30000});});add('전체 경로 보기','<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',()=>{if(data){draw();}});return el;};controls.addTo(map);
map.on('click',e=>{if(!pick||$('go').disabled)return;$(pick).value=e.latlng.lng.toFixed(6)+','+e.latlng.lat.toFixed(6);pick=null;search();});
$("searchSummary").onclick=()=>{const w=document.querySelector(".wrap");const editing=w.classList.toggle("editing");if(!editing)closePlace();$("searchSummary").setAttribute("aria-expanded",String(editing));requestAnimationFrame(()=>map.invalidateSize());};



const accountDialog=$("accountDialog");
let client=null,user=null,ready=false;
function note(t){$("accountNote").textContent=t;}
$("account").onclick=()=>accountDialog.showModal();
$("accountClose").onclick=()=>accountDialog.close();
async function sessionChanged(session){user=session?.user||null;$("account").classList.toggle("signed-in",!!user);$("account").setAttribute("aria-label",user?"로그인된 계정":"로그인");$("loginForm").hidden=!!user||!ready;$("logout").hidden=!user;note(user?user.email||"로그인됨":ready?"이메일로 로그인":"계정 연결 대기");}
$("loginForm").onsubmit=async e=>{e.preventDefault();if(!client)return;const b=$("emailSubmit");b.disabled=true;try{const {error}=await client.auth.signInWithOtp({email:$("email").value.trim(),options:{emailRedirectTo:location.origin+"/"}});if(error)throw error;note("이메일로 보낸 로그인 링크를 이 브라우저에서 열어 주세요.");}catch{note("로그인 링크를 보내지 못했어요. 이메일 주소와 인증 설정을 확인해 주세요.");}finally{b.disabled=false;}};
$("logout").onclick=async()=>{const {error}=await client.auth.signOut();if(error)note("로그아웃에 실패했어요.");};
(async()=>{try{const c=await fetch("/api/auth-config").then(r=>r.json());if(!c.url||!c.key||!window.supabase)return;client=window.supabase.createClient(c.url,c.key,{auth:{flowType:"pkce",detectSessionInUrl:true}});ready=true;client.auth.onAuthStateChange((_event,session)=>{setTimeout(()=>sessionChanged(session).catch(()=>note("계정 정보를 확인하지 못했어요.")),0);});}catch{note("계정 연결 대기");}})();

const recentKey="saferoute-recent-v1";
function recentValues(){try{const a=JSON.parse(sessionStorage.getItem(recentKey)||"[]");return Array.isArray(a)?a.filter(x=>typeof x==="string").slice(0,8):[];}catch{return [];}}
function rememberRecent(a,b){try{sessionStorage.setItem(recentKey,JSON.stringify([...new Set([b,a,...recentValues()])].slice(0,8)));}catch{}}
function hideRecent(){closePlace();}
const desktop=matchMedia("(min-width:761px)");const placePanel=$("placePanel");let placeTarget="a";
function closePlace(){placePanel.hidden=true;requestAnimationFrame(()=>map.invalidateSize());}
function choosePlace(value){$(placeTarget).value=value.trim();closePlace();}
function drawPlaceHistory(){const panel=$("placeHistory");panel.replaceChildren();const head=document.createElement("div");head.className="recent-head";head.textContent="최근 검색";const clear=document.createElement("button");clear.type="button";clear.textContent="전체 삭제";clear.onclick=()=>{try{sessionStorage.removeItem(recentKey);}catch{}drawPlaceHistory();};head.append(clear);panel.append(head);for(const name of recentValues()){const row=document.createElement("div");row.className="history-row";const b=document.createElement("button");b.type="button";b.className="recent-item";b.textContent=name;b.classList.add("recent-clock");b.onclick=()=>choosePlace(name);const del=document.createElement("button");del.type="button";del.textContent="×";del.setAttribute("aria-label",name+" 삭제");del.onclick=()=>{try{sessionStorage.setItem(recentKey,JSON.stringify(recentValues().filter(x=>x!==name)));}catch{}drawPlaceHistory();};row.append(b,del);panel.append(row);}}
for(const target of ["a","b"]){const el=$(target);const expand=()=>{placeTarget=target;placePanel.hidden=false;drawPlaceHistory();requestAnimationFrame(()=>map.invalidateSize());};el.addEventListener("focus",expand);el.addEventListener("click",expand);el.addEventListener("keydown",e=>{if(e.key==="Escape"){closePlace();el.blur();}if(e.key==="Enter"&&!e.isComposing){e.preventDefault();closePlace();el.blur();if($("a").value.trim()&&$("b").value.trim())search(true);else $(target==="a"?"b":"a").focus();}});}
document.addEventListener("pointerdown",e=>{if(!e.target.closest(".bar"))closePlace();});

function desktopLayout(){placePanel.hidden=true;requestAnimationFrame(()=>map.invalidateSize());}desktop.addEventListener("change",desktopLayout);desktopLayout();

$("mode").textContent="일반 데모 ⇄";$("mode").setAttribute("aria-label","군 데모로 전환");$("mode").removeAttribute("aria-pressed");
const statusButton=$("sourceStatus");statusButton.onclick=async()=>{const d=$("sourceDialog"),body=$("sourceBody");body.textContent="데이터 연결 확인 중…";if(!d.open)d.showModal();statusButton.disabled=true;try{const res=await fetch("/api/diagnostics");if(!res.ok)throw Error();const s=await res.json();body.replaceChildren();const labels={ok:"응답 확인",no_data:"데이터 없음",auth_error:"인증 오류",unavailable:"연결 실패",not_configured:"설정 필요",http_response:"HTTP 응답 확인",http_error:"HTTP 오류",rate_limited:"요청 제한"};for(const [key,name] of [["traffic","국가교통정보센터"],["gyeonggi","경기도 교통정보"],["weather","기상청 도로날씨"]])body.append(detailRow(name,labels[s[key]?.status]||"미확인"));const winter=await fetch("/api/winter-inventory").then(r=>r.ok?r.json():null).catch(()=>null);for(const [k,label] of [["ice","결빙 취약구간"],["snow","적설 취약구간"]])body.append(detailRow(label,winter?.[k]?.status==="ok"?winter[k].count.toLocaleString("ko-KR")+"개 확보 (경로별 근접 매칭 지원)":"미확인"));body.append(detailRow("실시간 경로 탐색",s.kakaoDirections?.status==="ok"?"응답 확인":"미확인"));const p=document.createElement("p");p.textContent="API 응답 확인은 경로별 위험 정보 확보를 의미하지 않습니다.";body.append(p);if(s.checkedAt)body.append(detailRow("확인 시각",new Date(s.checkedAt).toLocaleString("ko-KR")));}catch{body.textContent="연결 상태를 확인하지 못했어요.";}finally{statusButton.disabled=false;}};$("sourceClose").onclick=()=>$("sourceDialog").close();


let watch=null,positionMarker=null,alerted=new Set(),generation=0,permissionDenied=false;
function resetDriveAlerts(){alerted.clear();if(window.speechSynthesis)window.speechSynthesis.cancel();}
function stopDrive(){generation++;if(watch!==null)navigator.geolocation.clearWatch(watch);watch=null;}
async function startDrive(){if(watch!==null||document.hidden||permissionDenied||!navigator.geolocation)return;const g=++generation;try{const {proximity}=await import("/drive-core.js");if(g!==generation||document.hidden)return;watch=navigator.geolocation.watchPosition(p=>{if(g!==generation)return;const point=[p.coords.longitude,p.coords.latitude];if(!positionMarker)positionMarker=L.circleMarker([point[1],point[0]],{radius:8,color:"white",weight:3,fillColor:"#1677ff",fillOpacity:1,interactive:false}).addTo(map);else positionMarker.setLatLng([point[1],point[0]]);if(!data||data.mock)return;const route=data.routes[sel];const result=proximity(point,route.path,route.hazards||[],p.coords.accuracy);for(const h of result.ahead){if(h.mock||h.staticInventory||alerted.has(h.id))continue;alerted.add(h.id);/* Audio remains opt-in; no unsolicited speech. */}},e=>{if(e.code===1){permissionDenied=true;stopDrive();}},{enableHighAccuracy:true,maximumAge:5000,timeout:15000});}catch{}}
window.addEventListener("pagehide",stopDrive);window.addEventListener("pageshow",startDrive);document.addEventListener("visibilitychange",()=>{if(document.hidden)stopDrive();else startDrive();});startDrive();
const sheet=$("routeSheet"),handle=$("sheetToggle");let drag=null,suppressClick=false;
let sheetLevel=1;
function sheetLimits(){const vh=window.visualViewport?.height||innerHeight;return [56,Math.max(100,Math.min(185,vh*.29)),Math.max(190,vh*.65)];}
function setSheet(value){sheetLevel=typeof value==="boolean"?(value?2:1):value;sheet.dataset.level=String(sheetLevel);sheet.classList.toggle("expanded",sheetLevel===2);sheet.style.removeProperty("--drag-height");handle.setAttribute("aria-expanded",String(sheetLevel!==0));handle.setAttribute("aria-label",sheetLevel===2?"경로 정보 접기":"경로 정보 펼치기");sheet.scrollTop=0;document.querySelector(".wrap").style.setProperty("--sheet-space",sheetLimits()[sheetLevel]+"px");}
handle.onclick=()=>{if(suppressClick){suppressClick=false;return;}setSheet(sheetLevel===2?0:sheetLevel+1);};
for(const target of [handle,$("sheetHeading")]){target.addEventListener("pointerdown",e=>{if(desktop.matches||e.button!==0)return;drag={id:e.pointerId,y:e.clientY,height:sheet.getBoundingClientRect().height,level:sheetLevel};target.setPointerCapture(e.pointerId);sheet.classList.add("dragging");});target.addEventListener("pointermove",e=>{if(!drag||drag.id!==e.pointerId)return;const limits=sheetLimits();sheet.style.setProperty("--drag-height",Math.max(limits[0],Math.min(limits[2],drag.height+drag.y-e.clientY))+"px");});const finish=e=>{if(!drag||drag.id!==e.pointerId)return;const delta=drag.y-e.clientY,limits=sheetLimits(),height=drag.height+delta;let level=drag.level;if(e.type!=="pointercancel"&&Math.abs(delta)>24){level=limits.reduce((best,v,i)=>Math.abs(v-height)<Math.abs(limits[best]-height)?i:best,0);if(level===drag.level)level=Math.max(0,Math.min(2,level+Math.sign(delta)));}drag=null;sheet.classList.remove("dragging");if(Math.abs(delta)>8){suppressClick=true;setTimeout(()=>suppressClick=false,350);}setSheet(level);};target.addEventListener("pointerup",finish);target.addEventListener("pointercancel",finish);}
window.addEventListener("resize",()=>{if(!drag)setSheet(sheetLevel);});setSheet(1);
let category="map";const categoryNames={traffic:"구간별 교통 상황",safety:"경로 비교",risk:"위험 정보"};
function showCategory(key){category=key;$("categoryPage").hidden=key==="map";document.querySelectorAll("#bottomNav button").forEach(b=>b.setAttribute("aria-current",b.dataset.category===key?"page":"false"));$("categoryTitle").textContent=categoryNames[key]||"";renderCategories();if(key==="map")requestAnimationFrame(()=>map.invalidateSize());else $("categoryPage").scrollTop=0;}
function renderCategories(){const route=data?.routes?.[sel];$("categoryEmpty").hidden=!!route;$("categoryContext").textContent=route?data.from.name+" → "+data.to.name+(data.mock?" · 데모":data.temporaryRisk?" · 일부 예시":""):"";for(const k of Object.keys(categoryNames))$("category"+k[0].toUpperCase()+k.slice(1)).hidden=!route||category!==k;const q=$("quickSummary");q.replaceChildren();if(!route){$("sheetHeading").textContent="자동차 경로";return;} $("sheetHeading").textContent=fmtTime(route.trafficDurationS??route.durationS)+" · "+(route.distanceM/1000).toFixed(1)+" km";const score=route.safety?.score;const e=route.environment,loading=data.analysisStatus==="loading",pending=loading?"분석 중…":"미확보",count=g=>g?.status==="ok"&&Number.isFinite(g.count)?g.count+"곳":g?.status==="partial"&&Number.isFinite(g.displayCount??g.count)?(g.displayCount??g.count)+"곳 이상":pending;
const re=data.roadEnvironment?.routes?.[sel]??e?.finalAnalysis?.roadStructure,rr=data.roadRisk?.routes?.[sel]??e?.finalAnalysis?.roadRisk;
const heavy=e?.vehicleClass==="heavy",history=heavy?route.truck:route.accidentHistory?.general;
const winter=route.winter?.counts,weather=e?.weather,traffic=e?.traffic;
const values=[["safety","종합 안전지표",Number.isFinite(score)?(data.mock?"예시 ":"")+score+"점":loading?"계산 중…":"산정 보류"],["traffic","교통 반영 시간",fmtTime(route.trafficDurationS??route.durationS)],["risk",heavy?"화물차 사고 이력":"일반 사고 이력",data.mock?String(e?.road?.history?.[heavy?"truck":"general"]??0)+"곳 (예시)":count(history)],["risk","결빙 · 적설 취약구간",Number.isFinite(winter?.ice)&&Number.isFinite(winter?.snow)?winter.ice+" · "+winter.snow+"곳":pending],["risk","급경사 · 급커브",count(re?.slope)===pending&&count(re?.curve)===pending?pending:count(re?.slope)+" · "+count(re?.curve)],["risk","기온 · 강수 확률",Number.isFinite(weather?.temperatureC)&&Number.isFinite(weather?.precipitationProbability)?weather.temperatureC+"°C · "+weather.precipitationProbability+"%":pending],["risk",savedRisk()?"도로위험지수 · "+savedRisk().year:"도로위험지수",savedRisk()?riskRange(savedRisk()):Number.isFinite(rr?.min)&&Number.isFinite(rr?.max)?(rr.status==="partial"?"일부 ":"")+rr.min+" ~ "+rr.max:rr?.status==="not_configured"?"API 설정 필요":rr?.status==="ok"?"반환 구간 없음":pending]];for(const [key,label,value] of values){const b=document.createElement("button");b.type="button";const a=document.createElement("span"),v=document.createElement("strong");a.textContent=label;v.textContent=value;b.append(a,v);b.onclick=()=>showCategory(key);q.append(b);}}
document.querySelector("#bottomNav").style.gridTemplateColumns="repeat(4,minmax(0,1fr))";const compareButton=document.querySelector("#bottomNav [data-category=safety]");compareButton.querySelector("span").textContent="경로 비교";document.querySelector("#bottomNav").append(compareButton);document.querySelectorAll("#bottomNav button").forEach(b=>b.onclick=()=>showCategory(b.dataset.category));$("categoryBack").onclick=()=>showCategory("map");showCategory("map");


function renderAnalysis(){
 const r=data.routes[sel],hs=r.hazards||[],ss=r.trafficSegments||[],mock=data.mock||data.temporaryRisk,env=r.environment||{},weather=env.weather,road=env.road;
 const node=(tag,cls,t)=>{const e=document.createElement(tag);e.className=cls;if(t!==undefined)e.textContent=t;return e;};
 const km=n=>Number.isFinite(n)?(n/1000).toFixed(1)+" km":"—";
 const panel=(id,title)=>{const root=$(id);let el=root.querySelector(".analysis-extra");if(!el){el=node("section","analysis-extra");root.prepend(el);}el.replaceChildren(node("h3","",title));return el;};
 const tile=(label,value,color="#64748b",kind="other")=>{if(data.analysisStatus==="loading"&&/^(미수신|예보 미수신|미확인|—|자료 미수신)$/.test(String(value)))value="분석 중…";const e=node("div","visual-tile");e.style.setProperty("--tone",color);const i=node("span","visual-icon");i.innerHTML=glyph(kind);e.append(i,node("span","visual-label",label),node("strong","visual-value",value));return e;};
 const grid=(p,items)=>{const g=node("div","visual-grid");g.append(...items);p.append(g);};
 const areaTiles=(z)=>{
   const prefix=z?.status==="partial"?"확인 ":"";
   const known=Number.isFinite(z?.count);
   const missing=data.analysisStatus==="loading"?"분석 중…":z?.status==="partial"?"일부 미확인":"미수신";
   return [tile("사고위험지역",known?prefix+z.count+"곳":missing,"#ce3751","riskArea"),
     tile("위험지역 통과 거리",known?prefix+areaDistance(z.distanceM):missing,"#ce3751","riskArea")];
 };
 const time=ss.length&&Number.isFinite(r.trafficDurationS)?r.trafficDurationS:null;
 const traffic=panel("categoryTraffic","교통 흐름");
 const picker=node("div","traffic-picker");data.routes.forEach((x,i)=>{const btn=node("button","");btn.type="button";btn.setAttribute("aria-pressed",String(i===sel));btn.append(routeBadge(i),node("span","",fmtTime(x.trafficDurationS??x.durationS)));btn.onclick=()=>{sel=i;draw();renderList();};picker.append(btn);});traffic.append(picker);
 const colors={free:"#16a36a",slow:"#e9a323",heavy:"#e34d59",unknown:"#929ba8"},names={free:"원활",slow:"서행",heavy:"정체",unknown:"미확인"};
 const valid=ss.filter(x=>Number.isFinite(x.distanceM)&&x.distanceM>0),covered=valid.reduce((sum,x)=>sum+x.distanceM,0),total=Math.max(covered,r.distanceM||0);
 const amounts={free:0,slow:0,heavy:0,unknown:Math.max(0,total-covered)};
 let speedDistance=0,speedHours=0,trafficOffset=0;const jams=[];
 for(const seg of valid){const state=Object.hasOwn(colors,seg.state)?seg.state:"unknown";amounts[state]+=seg.distanceM;if(state!=="unknown"&&Number.isFinite(seg.speedKmh)&&seg.speedKmh>0){speedDistance+=seg.distanceM;speedHours+=seg.distanceM/seg.speedKmh;}if(state==="heavy"){const prev=jams.at(-1);if(prev&&prev.end===trafficOffset){prev.end+=seg.distanceM;prev.parts.push(seg);}else jams.push({start:trafficOffset,end:trafficOffset+seg.distanceM,parts:[seg]});}trafficOffset+=seg.distanceM;}
 const pct=k=>total?Math.round(amounts[k]/total*100):null;
 const known=amounts.free+amounts.slow+amounts.heavy;
 const hero=node("div","traffic-hero");const main=node("div","");main.append(node("small","","교통 반영 예상시간"),node("strong","",Number.isFinite(r.trafficDurationS)?fmtTime(r.trafficDurationS):"미수신"),node("small","",km(r.distanceM)));hero.append(main);const side=node("div","");side.append(node("small","","정체 구간"),node("strong","",known?pct("heavy")+"%":"—"),node("small","",known?km(amounts.heavy):"교통정보 미확보"));hero.append(side);traffic.append(hero);
 const stamp=data.trafficFetchedAt?new Date(data.trafficFetchedAt):null;traffic.append(node("p","visual-note",data.mock?"가상 교통정보": "카카오 교통정보 · "+(stamp&&!Number.isNaN(stamp.getTime())?stamp.toLocaleTimeString("ko-KR",{hour:"2-digit",minute:"2-digit",timeZone:"Asia/Seoul"})+" 조회":"검색 시점 기준")));
 const bar=node("div","visual-bar");bar.setAttribute("role","img");bar.setAttribute("aria-label",Object.keys(colors).map(k=>names[k]+" "+(pct(k)??0)+"%").join(", "));for(const k of Object.keys(colors)){if(!amounts[k])continue;const b=node("span","");b.style.flex=String(amounts[k]);b.style.background=colors[k];bar.append(b);}traffic.append(bar);
 const legend=node("div","visual-legend");for(const k of Object.keys(colors)){const e=node("div","");const dot=node("i","");dot.style.background=colors[k];e.append(dot,node("span","",names[k]),node("b","",total?pct(k)+"%":"—"));legend.append(e);}traffic.append(legend);
 if(speedHours>0)traffic.append(node("p","visual-note","속도 확인 구간 평균 "+Math.round(speedDistance/speedHours)+" km/h"));
 const list=$("trafficSegments");list.replaceChildren(node("h3","","경로상 교통 흐름"));const strip=node("div","traffic-flow-strip");strip.setAttribute("role","img");strip.setAttribute("aria-label","출발부터 도착까지 거리순 교통 상태");for(const seg of valid){const part=node("span","");part.style.flex=String(seg.distanceM);part.style.background=colors[seg.state]||colors.unknown;part.title=(names[seg.state]||"미확인")+" · "+km(seg.distanceM);strip.append(part);}if(total>covered){const part=node("span","");part.style.flex=String(total-covered);part.style.background=colors.unknown;strip.append(part);}list.append(strip);const ends=node("div","traffic-ends");ends.append(node("span","","출발"),node("span","","도착"));list.append(ends);
 list.append(node("h3","","주요 정체 구간"));if(!jams.length)list.append(node("p","visual-note",known?"확인된 정체 구간 없음":"교통정보 미확보"));for(const jam of jams.sort((a,b)=>(b.end-b.start)-(a.end-a.start)).slice(0,3)){const btn=node("button","traffic-jam");btn.type="button";const label=node("span","","출발 후 "+km(jam.start)+" ~ "+km(jam.end));btn.append(label,node("strong","",km(jam.end-jam.start)),node("small","","지도 보기 ›"));btn.onclick=()=>{const pts=jam.parts.flatMap(p=>p.path||[]).map(p=>[p[1],p[0]]);showCategory("map");if(pts.length)requestAnimationFrame(()=>map.fitBounds(L.latLngBounds(pts),{padding:[40,40],maxZoom:16}));};list.append(btn);}
 const safety=panel("categorySafety","종합 안전지표");
 if(data.analysisStatus==="loading")safety.append(node("p","visual-note","위험 정보 분석 중…"));
 const routeLabel=i=>"경로 "+String.fromCharCode(65+i);
 const palette=routeColors;

 const examples=data.routes.map((x,i)=>({name:String.fromCharCode(65+i),score:x.environment?.score??null,time:fmtTime(x.trafficDurationS??x.durationS),dist:(x.distanceM/1000).toFixed(1),color:palette[i%palette.length],v:x.safety?.indicator?.safetyProfile??(data.mock?x.environment?.profile?.map(v=>Number.isFinite(v)?100-v:null):null)??null,coverage:x.safety?.indicator?.observedProfile?.map(p=>p.coverage)??null,accidentSource:x.safety?.indicator?.accidentSource??null,summary:aiLine(i)}));
 const axes=data.mock?["사고 안전성","기상 양호도","교통 원활도","결빙 안전성","화물차 안전성"]:["사고 안전성","도로 안정성","기상 양호도","교통 원활도","구간 안전성"],icons=data.mock?["accident","weather","all","ice","accident"]:["accident","slope","weather","all","other"];
 {
 
 const cards=node("div","visual-grid comparison-cards");cards.style.cssText="grid-template-columns:repeat("+Math.min(3,examples.length)+",minmax(0,1fr));gap:7px";
 for(const x of examples){const c=node("div","visual-tile");c.style.cssText="display:flex;flex-direction:column;align-items:center;text-align:center;gap:7px;padding:12px 4px;border:1px solid #e2e8f0;background:white;min-width:0";const g=node("div","visual-ring");g.style.cssText="width: min(100%,110px);height:auto;aspect-ratio:1;--progress:"+(x.score??0)+"%;--tone:"+safetyColor(x.score);const scoreText=node("strong","",String(x.score??"—"));scoreText.style.color=safetyColor(x.score);g.append(scoreText);const title=node("strong","","경로 "+x.name);title.style.color=x.color;title.textContent="";title.append(routeBadge(examples.indexOf(x)));c.append(title,g,node("strong","visual-value",x.time),node("small","",x.dist+" km"),aiInsightCard(x.summary,true));cards.append(c);}safety.append(cards);
 safety.append(node("p","visual-note",data.mock?"예시 점수":data.routes.some(x=>x.safety?.indicator)?"100점 만점 · 안전지표 하한 · 사고 확률 아님" :data.analysisStatus==="loading"?"안전지표 계산 중…":"일부 데이터 미수신 · 점수 보류"),node("h3","","경로별 안전도"));
 const ns="http://www.w3.org/2000/svg";
 const frame=node("section","route-radar"),tabs=node("div",""),chart=node("div","");
 frame.style.cssText="max-width:470px;margin:10px auto 16px;padding:9px;border:1px solid #dde6f0;border-radius:19px;background:linear-gradient(165deg,#fff,#f6f9ff);box-shadow:0 4px 16px #203d6808";
 tabs.style.cssText="display:flex;gap:4px;background:#edf2f9;padding:4px;border-radius:13px";
 tabs.setAttribute("aria-label","비교할 경로");
 const drawRadar=key=>{
   chart.replaceChildren();
   const shown=examples.filter(x=>key==="all"||key===x.name);
   const svg=document.createElementNS(ns,"svg");
   svg.setAttribute("viewBox","0 0 360 282");
   svg.style.cssText="display:block;width:100%;font-family:inherit;font-variant-numeric:tabular-nums";
   svg.setAttribute("role","img");
   svg.setAttribute("aria-label","경로별 안전도 비교. "+shown.map(x=>x.name+" "+axes.map((label,i)=>label+" "+(x.v?.[i]??"미확인")).join(", ")).join(". "));
   const shape=(tag,attrs,text)=>{
     const e=document.createElementNS(ns,tag);
     for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);
     if(text!==undefined)e.textContent=text;
     svg.append(e);return e;
   };
   const point=(i,v)=>[180+Math.sin(i*2*Math.PI/5)*v,146-Math.cos(i*2*Math.PI/5)*v];
   const polygon=(points,attrs)=>shape("polygon",{points:points.map(p=>p.join(",")).join(" "),"stroke-linejoin":"round",...attrs});
   const line=(a,b,attrs)=>shape("line",{x1:a[0],y1:a[1],x2:b[0],y2:b[1],...attrs});
   for(let v=100;v>0;v-=20){
     polygon(axes.map((_,i)=>point(i,v)),{fill:v%40?"#edf3fb":"#f8fbff",stroke:v===100?"#bbcce1":"#d5e1ef"});
   }
   axes.forEach((_,i)=>line([180,146],point(i,100),{stroke:"#c5d4e6","stroke-dasharray":"3 3"}));
   const dots=[];
   for(const x of shown){
     const pts=axes.map((_,i)=>Number.isFinite(x.v?.[i])?point(i,Math.min(100,Math.max(0,x.v[i]))):null);
     const idx=examples.indexOf(x);
     const stroke={stroke:x.color,"stroke-width":shown.length>1?2.6:3,"stroke-linecap":"round","stroke-dasharray":shown.length===1?"none":["none","7 4","2 4"][idx]||"none"};
     if(pts.every(Boolean))polygon(pts,{fill:x.color,"fill-opacity":shown.length>1?.09:.17,...stroke});
     else pts.forEach((p,i)=>{const q=pts[(i+1)%5];if(p&&q)line(p,q,stroke);});
     pts.forEach(p=>{if(p)dots.push({cx:p[0],cy:p[1],r:4,fill:x.color,stroke:"#fff","stroke-width":1.6});});
   }
   dots.forEach(d=>shape("circle",d));
   const positions=[[180,16],[318,104],[257,249],[103,249],[42,104]];
   const ink=["#155db9","#6940ab","#955508"];
   let missing=false;
   axes.forEach((label,i)=>{
     const [x,y]=positions[i];
     const attr={"text-anchor":"middle","font-weight":700};
     shape("text",{...attr,x,y,fill:"#243951","font-size":14},label);
     shown.forEach((r,j)=>{
       const value=r.v?.[i],single=shown.length===1;
       if(!Number.isFinite(value))missing=true;
       shape("text",{...attr,x:x+(j-(shown.length-1)/2)*27,y:y+19,fill:ink[examples.indexOf(r)]||r.color,"font-size":single?16:13},
         Number.isFinite(value)?(single?value.toFixed(1):Math.round(value)):"—");
     });
   });
   chart.append(svg);
   const spans=axes.map((label,i)=>{
     const comparable=i!==0||!shown.some(x=>x.accidentSource==="partial_evidence");
     const vals=comparable?shown.map(x=>x.v?.[i]).filter(Number.isFinite):[];
     return {label,diff:vals.length>=2?Math.max(...vals)-Math.min(...vals):0};
   }).sort((a,b)=>b.diff-a.diff);
   if(spans[0].diff>=0.1){
     const best=spans[0];
     const tag=node("div","","가장 큰 차이  ·  "+best.label+"  "+best.diff.toFixed(1)+"점");
     tag.style.cssText="padding:9px 4px;text-align:center;background:#e6efff;color:#174c9f;font-size:13px;font-weight:700;border-radius:11px";
     chart.append(tag);
   }
   const note=node("div","",data.analysisStatus==="loading"?"분석 중...":"바깥쪽일수록 높은 점수"+(missing?"  ·  — 미확인":"")+(shown.length>1?"  ·  항목별 점수는 반올림":""));
   note.style.cssText="font-size:12px;text-align:center;color:#536981;margin:9px 0 3px";
   chart.append(note);
   if(shown.some(x=>data.routes[examples.indexOf(x)]?.accidentAreas?.count>0))
     chart.append(node("div","visual-note","사고위험지역 통과 구간 반영 · 분홍색 띠"));
   const areaBased=shown.filter(x=>x.accidentSource==="area_fallback");
   if(areaBased.length){
     const names=areaBased.length===shown.length?"":areaBased.map(x=>x.name).join("·")+" 경로 ";
     chart.append(node("div","visual-note",names+"사고 안전성 · 사고위험지역 통과 거리와 사고 이력으로 보완"));
   }
   for(const x of shown.filter(x=>x.accidentSource==="partial_evidence")){
     const pct=x.coverage[0];
     chart.append(node("div","visual-note",x.name+" 경로 사고 안전성 · 확인 구간 "+(pct<0.1?"0.1% 미만":pct+"%")+" 기준"));
   }
   if(data.analysisStatus!=="loading"&&!data.mock){
     const missing=shown.filter(x=>!Number.isFinite(x.v?.[0]));
     if(missing.length)chart.append(node("div","visual-note",missing.map(x=>x.name).join("·")+" 경로 · 사고 이력과 위험지역 자료 부족"));
   }
   const fallback=shown.filter(x=>x.accidentSource==="general_fallback");
   if(fallback.length){
     const label=fallback.length===shown.length?"사고 안전성":fallback.map(x=>x.name).join("·")+" 경로 사고 안전성";
     const sourceNote=node("div","visual-note",label+" · 일반 사고 이력 보완");
     sourceNote.title="화물차 사고다발지역 조회가 완료되지 않아 일반 사고 이력으로 보완하고 확인된 화물차 사고 이력도 반영했습니다.";
     sourceNote.style.cssText="font-size:12px;text-align:center;color:#536981;margin:3px 0";
     chart.append(sourceNote);
   }
 };
 for(const [index,key] of ["all",...examples.map(x=>x.name)].entries()){
   const b=node("button","",key==="all"?"전체":"경로 "+key);
   b.type="button";
   b.style.cssText="display:flex;justify-content:center;align-items:center;gap:4px;flex:1;min-width:0;min-height:41px;border:0;border-radius:10px;padding:0;font-size:13px;font-weight:700;white-space:nowrap";
   if(index){
     const dot=node("span","");
     dot.style.cssText="width:8px;height:8px;border-radius:50%;background:"+examples[index-1].color;
     b.prepend(dot);
   }
   b.onclick=()=>{
     for(const x of tabs.children){
       const on=x===b;
       x.setAttribute("aria-pressed",String(on));
       x.style.background=on?"white":"transparent";
       x.style.boxShadow=on?"0 2px 6px #1a3d691c":"none";
       x.style.color=on?"#142e51":"#48607a";
     }
     data.radarKey=key;
     drawRadar(key);
   };
   tabs.append(b);
 }
 frame.append(tabs,chart);safety.append(frame);
 tabs.children[examples.findIndex(x=>x.name===data.radarKey)+1].click();
 safety.append(node("h3","","경로별 구간 위험도"),node("p","visual-note","100m 단위 · 확인된 위험도 하한"));
 const keyRow=node("div","segment-risk-key");for(const [label,color] of [["낮음","#16a34a"],["주의","#d97706"],["높음","#dc2626"]]){const k=node("span","",label);k.style.color=color;keyRow.append(k);}safety.append(keyRow);
 for(const [i,r] of data.routes.entries()){
 const model=r.safety?.indicator,seg=model?.segments;
 const card=node("div","segment-risk-card"),head=node("div","segment-risk-head");head.append(routeBadge(i),node("strong","",fmtTime(r.trafficDurationS??r.durationS)+" · "+(r.distanceM/1000).toFixed(1)+" km"));card.append(head);
 if(!seg?.length){card.append(node("p","visual-note",data.analysisStatus==="loading"?"분석 중…":"구간 데이터 미확보"));safety.append(card);continue;}
 const svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 340 148");svg.setAttribute("width","100%");svg.setAttribute("role","img");svg.setAttribute("aria-label","거리별 위험도 하한");
 const add=(tag,attrs)=>{const el=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);svg.append(el);return el;};
 const xx=m=>30+296*m/r.distanceM,yy=v=>120-v;
 for(const v of [0,25,50,75,100]){add("line",{x1:30,x2:326,y1:yy(v),y2:yy(v),stroke:"#e2e8f0"});add("text",{x:24,y:yy(v)+3,"text-anchor":"end","font-size":9,fill:"#64748b"}).textContent=v;}
 const zone=r.accidentAreas;
 if(zone){
   const text=zone.count==null?(zone.status==="partial"?"일부 미확인":"미수신"):
     (zone.status==="partial"?"일부 ":"")+zone.count+"곳 · "+areaDistance(zone.distanceM);
   card.append(node("p","area-strip-label","사고위험지역 통과  "+text));
   for(const [from,to] of zone.ranges){
     add("rect",{x:xx(from),y:20,width:Math.max(1,xx(to)-xx(from)),height:100,fill:"#e53b58","fill-opacity":.13});
     add("rect",{x:xx(from),y:15,width:Math.max(1,xx(to)-xx(from)),height:3,rx:1,fill:"#ce3751"});
   }
 }
 const color=v=>v>=60?"#dc2626":v>=30?"#d97706":"#16a34a";
 let prev=null;for(const q of seg){const x=xx(q.startM),y=yy(q.low);if(prev)add("line",{x1:x,x2:x,y1:yy(prev.low),y2:y,stroke:color(Math.max(prev.low,q.low)),"stroke-width":2.5});add("line",{x1:x,x2:xx(q.endM),y1:y,y2:y,stroke:color(q.low),"stroke-width":2.5,"stroke-linecap":"round"});prev=q;}
 for(const f of [0,.25,.5,.75,1])add("text",{x:xx(r.distanceM*f),y:139,"text-anchor":f===0?"start":f===1?"end":"middle","font-size":9,fill:"#64748b"}).textContent=r.distanceM<1000?Math.round(r.distanceM*f)+" m":(r.distanceM*f/1000).toFixed(1)+" km";
 card.append(svg);safety.append(card);
 }
  }
 const risk=panel("categoryRisk","주행 위험 분석");if(data.analysisStatus==="loading")risk.append(node("p","visual-note","기상·사고·취약구간 분석 중…"));const observed=hs.filter(h=>h.kind!=="cctv"),staticCount=observed.filter(h=>h.staticInventory).length;const countLabel=v=>Number.isFinite(v)?v+"곳":data.analysisStatus==="loading"?"분석 중…":"미수신";
 const histLabel=v=>v?.status==="ok"?countLabel(v.count):v?.status==="partial"?"일부 조회 · "+(v.displayCount??0)+"곳 이상":"미수신";
 grid(risk,[...(data.mock?[]:areaTiles(r.accidentAreas)),tile("일반 사고다발지역",histLabel(r.accidentHistory?.general),"#e34d59","accident"),tile("화물차 사고다발지역",r.truck?.status==="ok"?countLabel(r.truck.count):r.truck?.status==="partial"?"일부 조회 · "+(r.truck.displayCount??0)+"곳 이상":r.truck?.status==="not_configured"?"API 설정 필요":"미수신","#e34d59","accident"),tile("결빙 사고다발지역",histLabel(r.accidentHistory?.freezing),"#149bc2","ice"),tile("결빙 취약구간",countLabel(r.winter?.counts?.ice),"#0786b5","ice"),tile("적설 취약구간",countLabel(r.winter?.counts?.snow),"#7c3aed","snow"),...['slope','curve'].map(kind=>{const el=tile(kinds[kind][0],'분석 중',kinds[kind][1],kind);el.querySelector('.visual-value').dataset.roadEnvironmentKind=kind;return el;}),roadRiskTile(tile),tile("기온",Number.isFinite(weather?.temperatureC)?weather.temperatureC+"°C":"미수신","#149bc2","weather"),tile("강수 확률",Number.isFinite(weather?.precipitationProbability)?weather.precipitationProbability+"%":"미수신","#149bc2","weather"),tile("교통 반영 시간",time!==null?fmtTime(time):"미수신","#2879ef","trafficTime")]);refreshRoadEnvironmentTiles();
 const tabs=node("div","visual-grid demo-tabs"),detail=node("div","");tabs.style.cssText="grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin:12px 0";const all=Array.from(risk.children).slice(1);
 const groups={all:"AI",traffic:"교통",road:"도로",weather:"기상",event:"위험"};
 for(const [key,label] of Object.entries(groups)){const b=node("button","visual-tile",label);b.type="button";const symbol=node("span","");symbol.innerHTML=key==="all"?'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5zM19 2v4m-2-2h4"/></svg>':key==="traffic"?'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 11l2-5h10l2 5M5 11h14a2 2 0 0 1 2 2v5H3v-5a2 2 0 0 1 2-2zM5 18v2m14-2v2M7 14h1m8 0h1"/></svg>':glyph(({road:"other",weather:"weather",event:"accident"})[key]);symbol.style.cssText="display:block;margin:0 auto 4px;width:20px;height:20px";b.prepend(symbol);b.onclick=()=>{data.riskTab=key;for(const x of tabs.children){x.setAttribute("aria-pressed",String(x===b));x.style.background=x===b?"#2879ef":"#eef3f9";x.style.color=x===b?"white":"#334155";}for(const x of all)x.hidden=key!=="all";detail.replaceChildren();flow.hidden=key!=="traffic";if(key==="all"||key==="traffic")return;
 if(key==="road"){
 if(!data.mock){
   const z=r.accidentAreas;
   detail.append(node("h3","","경로가 지나는 사고위험지역"));
   grid(detail,areaTiles(z));
   if(z){
     const note=node("p","visual-note",(z.status==="partial"?"일부 지역 미수신 · ":"")+"표본 시군구 기준 · 중복 거리 제외");
     const link=node("a","","한국도로교통공단 TAAS · "+z.year+"년 ↗");
     link.href="https://www.data.go.kr/data/15058065/openapi.do";link.target="_blank";link.rel="noopener noreferrer";
     note.append(document.createElement("br"),link);detail.append(note);
     if(z.areas.length){
       const list=node("details","area-list");
       list.append(node("summary","","통과 구간 및 사고 이력 보기"));
       z.areas.forEach((area,i)=>{
         const b=node("button","");b.type="button";
         b.append(node("strong","","출발 후 "+areaDistance(area.ranges[0][0])),
           node("span","",areaDistance(area.distanceM)+" 통과  ›"));
         b.onclick=()=>openArea(area,i,z.year);list.append(b);
       });
       detail.append(list);
     }
   }
 }
 const ari=data.replay?.[sel]?.ari;
 if(ari){
   detail.append(node("h3","","과거 교통사고 도로위험도지수"),
     node("strong","",riskRange(ari)),
     node("p","visual-note","한국도로교통공단 "+ari.year+"년 변환 지수 · 경로 약 25m 이내 도로 구간 "+ari.count+"개 · 평행 도로와 반대편 차로가 포함될 수 있습니다. API 등급이 없는 구간은 이 자료로 보완합니다."));
 }
 const hist=r.accidentHistory;const label=(x,fallback)=>data.mock?fallback+"개 (예시)":x?.status==="ok"?x.count+"곳 · "+String(x.period??x.year).replace(/20(\d{2})/g,"$1")+"년":x?.status==="partial"?"일부 조회 · "+x.displayCount+"곳 이상":"미수신";detail.append(node("h3","","사고 이력"));grid(detail,[tile("일반 사고다발지역",label(hist?.general,road?.history?.general??0),"#e34d59","accident"),tile("화물차 사고다발지역",data.mock?String(road?.history?.truck??0)+"개 (예시)":r.truck?.status==="not_configured"?"API 설정 필요":label(r.truck,0),"#e34d59","accident"),tile("결빙 사고다발지역",label(hist?.freezing,road?.history?.ice??0),"#149bc2","ice")]);if(!data.mock){detail.append(node("h3","","도로 구조 및 위험지수"));const tiles=[['slope','급경사 구간'],['curve','급커브 구간']].map(([kind,name])=>{const el=tile(name,'분석 중',kinds[kind][1],kind);el.querySelector('.visual-value').dataset.roadEnvironmentKind=kind;return el;});if(!savedRisk())tiles.push(roadRiskTile(tile));grid(detail,tiles);detail.append(node('p','visual-note','표시 범위는 해당 자료의 구간별 최솟값~최댓값입니다. 사고 확률이나 안전도 점수는 아닙니다.'));refreshRoadEnvironmentTiles();detail.append(node("p","visual-note","경찰청 과거 등록 도로환경 · 경로 50m 이내 근접 후보를 그룹화한 수치이며 실제 도로 일치 및 현재 위험 여부는 미확인입니다."));}if(!data.mock)detail.append(node("p","visual-note","과거 사고다발지역의 대표 좌표와 경로 200m 이내 근사 매칭 · 전체 사고 건수나 현재 발생한 사고가 아닙니다. 일부 지역은 상위 지점만 제공됩니다."));}
 if(key==="weather"){
 const observed=env.sources?.weather==="kma_forecast";
 const hue=observed?"#149bc2":"#929ba8";
 const fmt=(v,u="")=>v!==undefined&&v!==null&&v!==""?String(v)+u:"미수신";
 grid(detail,[["기온",weather?.temperatureC,"°C"],["강수 확률",weather?.precipitationProbability,"%"],["적설",weather?.snowCm,"cm"],["풍속",weather?.windMs,"m/s"],["습도",weather?.humidity,"%"],["하늘 상태",weather?.sky,""],["강수 형태",weather?.precipitationType,""]].map(([n,v,u])=>tile(n,fmt(v,u),hue,"weather")));
 if(observed){
  const timeText=v=>v?new Date(v).toLocaleString("ko-KR",{timeZone:"Asia/Seoul",month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"}):"미확인";
  detail.append(node("p","visual-note","단기예보 · "+timeText(weather.forecastAt)));
  if(Array.isArray(weather.points)){
   const p=node("div","visual-grid");
   for(const pt of weather.points){const w=pt.weather;const b=tile(pt.position,pt.status==="ok"?fmt(w?.temperatureC,"°C")+" · 강수 "+fmt(w?.precipitationProbability,"%"):"예보 미수신",pt.status==="ok"?hue:"#929ba8","weather");p.append(b);}
   detail.append(node("h3","","경로 위치별 예보"),p);
  }
 }else detail.append(node("p","visual-note",data.mock?"기상 수치는 시연용 가상 데이터입니다.":data.analysisStatus==="loading"?"예보 조회 중…":"예보 미수신"));

}
 if(key==="event"){
 const items=data.replay?.[sel]?.events;
 if(items?.length){
   detail.append(node("h3","","올림픽대로 · 과거 기록"),
     node("p","visual-note","서로 다른 날짜의 주변 사례입니다. 도로명과 구간을 근사 비교하며 일치 구간의 지표에만 소폭 반영합니다. 현재 발생 정보가 아닙니다."));
   for(const item of items){
     const card=node("article","");
     card.style.cssText="border:1px solid #dbe4ef;border-radius:14px;padding:12px;margin:8px 0;background:white;line-height:1.55;font-size:14px;color:#24364d";
     const label=node("strong","",kinds[item.kind][0]+" · "+item.title);
     label.style.color=kinds[item.kind][1];
     const source=node("a","",item.source+" ↗");
     source.href=item.url;source.target="_blank";source.rel="noopener noreferrer";
     source.style.cssText="color:#265da6;font-size:12px";
     card.append(label,node("div","",item.place),node("div","visual-note",item.when+" KST"),source);
     detail.append(card);
   }
 }
 detail.append(node("h3","","실시간 돌발정보"));grid(detail,["accident","work","other"].filter(k=>kinds[k]).map(k=>tile(kinds[k][0],env.events?.[k]!=null?env.events[k]+"건 (예시)":"미확인",kinds[k][1],k)));if(!data.mock&&r.winter){detail.append(node("h3","","기상 취약구간"));grid(detail,[tile("결빙 취약구간",r.winter.counts?.ice!=null?r.winter.counts.ice+"곳":"미수신","#0786b5","ice"),tile("적설 취약구간",r.winter.counts?.snow!=null?r.winter.counts.snow+"곳":"미수신","#7c3aed","snow")]);}}
 };b.setAttribute("aria-pressed",String(key==="all"));b.style.cssText="min-height:58px;padding:8px 2px;font-weight:700;border:0;border-radius:10px;text-align:center;display:block;background:"+(key==="all"?"#2879ef;color:white":"#eef3f9;color:#334155");tabs.append(b);}
 risk.insertBefore(tabs,risk.children[1]||null);risk.append(detail);
 const flow=node("section","analysis-extra");flow.append(node("h3","","교통 흐름 분석"),node("p","visual-note",data.mock?"검색 경로의 가상 교통 데이터":"수신된 교통 데이터"));
 grid(flow,[tile("예상 소요 시간",fmtTime(time??r.durationS),"#2879ef"),tile("추가 지연",!data.mock||time===null?"기준시간 미확보":Math.round((time-r.durationS)/60)+"분","#b45309"),tile("전체 거리",km(r.distanceM),"#2879ef","all"),tile("평균 속도",time>0?(r.distanceM/time*3.6).toFixed(1)+" km/h":"미수신","#16a36a")]);
 flow.append(node("h3","","경로별 교통 흐름"));const ordered=node("div","visual-bar");for(const z of valid){const b=node("span","");b.style.flex=String(z.distanceM);b.style.background=colors[z.state]||colors.unknown;ordered.append(b);}if(total>covered){const b=node("span","");b.style.flex=String(total-covered);b.style.background=colors.unknown;ordered.append(b);}flow.append(ordered,node("p","visual-note","출발 0 km → 도착 "+km(r.distanceM)));
 const donut=node("div","visual-ring traffic-donut");let offset=0;const stops=[];for(const k of Object.keys(colors)){const p=total?amounts[k]/total*100:0;if(p>0){stops.push(colors[k]+" "+offset+"% "+(offset+p)+"%");offset+=p;}}donut.style.cssText="width:88px;height:88px;flex:0 0 88px;background:"+(stops.length?"conic-gradient("+stops.join(",")+")":"#e2e8f0");donut.append(node("strong","",km(r.distanceM)));const pair=node("div","visual-hero");pair.append(donut,legend.cloneNode(true));flow.append(pair);risk.append(flow);flow.hidden=true;
 const routePicker=node("div","visual-grid route-picker");routePicker.style.cssText="grid-template-columns:repeat(auto-fit,minmax(85px,1fr));gap:8px;margin:12px 0";
 data.routes.forEach((x,i)=>{const b=node("button","");b.type="button";b.style.cssText="border:1px solid "+(i===sel?"#2879ef":"#dbe3ed")+";background:"+(i===sel?"#edf4ff":"white")+";color:#334155;border-radius:10px;min-height:60px;padding:8px";b.setAttribute("aria-pressed",String(i===sel));const label=node("strong","","경로 "+String.fromCharCode(65+i));label.style.display="block";label.textContent="";label.append(routeBadge(i));b.style.borderColor=i===sel?routeColor(i):"#dbe3ed";b.append(label,node("small","",fmtTime(x.trafficDurationS??x.durationS)+" · "+km(x.distanceM)));b.onclick=()=>{sel=i;draw();renderList();};routePicker.append(b);});risk.insertBefore(routePicker,tabs);{const ai=aiInsightCard(data.ai?.insights?.[sel]||aiLine(sel),false,data.ai?.titles?.[sel]);risk.insertBefore(ai,tabs.nextSibling);all.push(ai);}
 if(data.riskTab && data.riskTab!=="all")tabs.children[Object.keys(groups).indexOf(data.riskTab)]?.click();

}

