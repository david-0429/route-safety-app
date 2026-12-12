var $ = function (id) { return document.getElementById(id); };
var map = L.map("map",{zoomControl:false}).setView([37.4, 127.1], 10);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "© OpenStreetMap contributors | 경로: OSRM"
}).addTo(map);
var layer = L.layerGroup().addTo(map), data = null, sel = 0;

function say(t, err) { $("msg").textContent = t; $("msg").className = err ? "err" : ""; }
function fmtTime(s) { var m = Math.round(s / 60); return m >= 60 ? Math.floor(m / 60) + "시간 " + (m % 60) + "분" : m + "분"; }

var kinds={accident:['사고','#dc4949'],work:['공사','#b45309'],ice:['결빙','#0786b5'],weather:['날씨','#7c3aed'],cctv:['CCTV','#475569'],other:['기타','#64748b']};
var iconPaths={"all":"<path d=\"m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5\"/>","accident":"<path d=\"M12 3 22 21H2ZM12 9v5m0 3v1\"/>","work":"<rect x=\"3\" y=\"6\" width=\"18\" height=\"9\" rx=\"1\"/><path d=\"m4 14 7-7m1 7 7-7M6 15v6m12-6v6\"/>","ice":"<path d=\"M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M8 4l4 4 4-4M8 20l4-4 4 4\"/>","weather":"<path d=\"M5 15a4 4 0 0 1 0-8 6 6 0 0 1 11-1 5 5 0 0 1 2 9ZM8 18l-2 3m7-3-2 3m7-3-2 3\"/>","cctv":"<rect x=\"2\" y=\"6\" width=\"13\" height=\"12\" rx=\"2\"/><path d=\"m15 10 7-4v12l-7-4\"/>","other":"<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v6m0 3v1\"/>"};
function glyph(kind){return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(iconPaths[kind]||iconPaths.other)+'</svg>';}
const detailDialog=document.getElementById('hazardDialog');
const detailBody=document.getElementById('hazardBody');
function detailRow(label,value){const row=document.createElement('div');row.className='detail-row';const a=document.createElement('span'),b=document.createElement('span');a.textContent=label;b.textContent=value;row.append(a,b);return row;}
function openHazard(h){
 document.getElementById('hazardTitle').textContent=h.title||'위험 정보';
 detailBody.replaceChildren();
 if(h.kind==='cctv'){
  const preview=document.createElement('div');preview.className='camera-preview';
  const inner=document.createElement('div');inner.innerHTML=glyph('cctv');
  const note=document.createElement('p');note.textContent=h.mock?'가상 CCTV · 영상 미연결':'영상 스트림 미연결';inner.append(note);preview.append(inner);detailBody.append(preview);
 }
 detailBody.append(detailRow('유형',(kinds[h.kind]||kinds.other)[0]),detailRow('출발 후',Number.isFinite(h.km)?h.km.toFixed(1)+' km':'미확인'),detailRow('경로와 거리',Number.isFinite(h.offM)?h.offM+' m':'미확인'),detailRow('데이터 출처',h.mock?'가상 데이터':h.source||'미확인'),detailRow('관측 시각',h.observedAt||'미확인'));
 const p=document.createElement('p');p.textContent=h.detail||'상세 정보 없음';detailBody.append(p);
 if(!detailDialog.open)detailDialog.showModal();
}
document.getElementById('closeHazard').onclick=()=>detailDialog.close();
detailDialog.addEventListener('click',e=>{if(e.target===detailDialog){const r=detailDialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)detailDialog.close();}});

var active=new Set(Object.keys(kinds)), markers=new Map(), demo=false;
function visibleHazards(){return (data.routes[sel].hazards||[]).filter(h=>active.has(kinds[h.kind]?h.kind:'other'));}
function renderEvents(){
 var filters=$('filters');filters.replaceChildren();
 Object.entries({all:['전체'],...Object.fromEntries(Object.entries(kinds).filter(([k])=>k!=="cctv"))}).forEach(([key,v])=>{
  var b=document.createElement('button');b.type='button';b.innerHTML=glyph(key);b.title=v[0];b.setAttribute("aria-label",v[0]);b.style.color=key==="all"?"#2465d7":v[1];b.setAttribute('aria-pressed',String(key==='all'?active.size===Object.keys(kinds).length:active.has(key)));
  b.onclick=()=>{if(key==='all'){active=new Set(active.size===Object.keys(kinds).length?[]:Object.keys(kinds));}else if(active.has(key))active.delete(key);else active.add(key);draw(false);renderEvents();};filters.append(b);
 });
 var box=$('events');box.replaceChildren();
 var hazards=visibleHazards().filter(h=>h.kind!=="cctv");
 if(!hazards.length){box.textContent=data.mock?'해당 유형의 가상 정보가 없어요.':'표시할 위험 정보가 없어요. 데이터 미수신은 안전을 의미하지 않아요.';return;}
 hazards.forEach(h=>{
  var b=document.createElement('button');b.className='event';b.style.setProperty('--event',(kinds[h.kind]||kinds.other)[1]);
  b.innerHTML=glyph(h.kind);var content=document.createElement("span");content.textContent=h.title;b.append(content);var small=document.createElement('small');small.textContent='출발 후 '+h.km.toFixed(1)+' km · '+h.detail;content.append(small);
  b.onclick=()=>{map.setView([h.y,h.x],Math.max(map.getZoom(),14));openHazard(h);};box.append(b);
 });
}
function draw(fit=true) {
  layer.clearLayers(); markers.clear();
  var order = data.routes.map(function (_, i) { return i; }).filter(function (i) { return i !== sel; }).concat(sel);
  order.forEach(function (i) {
    var on = i === sel;
    var line = L.polyline(data.routes[i].path.map(function (p) { return [p[1], p[0]]; }), {
      color: on ? "#2879ef" : "#8a97a6", weight: on ? 7 : 6, opacity: on ? 0.95 : 0.8, dashArray: null
    }).addTo(layer);
    line.on("click", function () { resetDriveAlerts(); sel = i; draw(); renderList(); });
  });
  (data.routes[sel].trafficSegments||[]).forEach(seg=>L.polyline(seg.path.map(p=>[p[1],p[0]]),{color:({free:"#16a34a",slow:"#eab308",heavy:"#dc2626"})[seg.state]||"#64748b",weight:6,interactive:false}).addTo(layer));
  [[data.from, "A"], [data.to, "B"]].forEach(function (e) {
    L.marker([e[0].y, e[0].x], { icon: L.divIcon({ className: "", iconSize: [26, 26], iconAnchor: [13, 13],
      html: '<div style="width:26px;height:26px;border-radius:50%;background:#16202b;color:#fff;font:700 13px/26px sans-serif;text-align:center;border:2px solid #fff">' + (e[1]==="A"?"●":"◆") + "</div>" }) })
      .bindTooltip(Object.assign(document.createElement("span"), {textContent:e[0].name})).addTo(layer);
  });
  var pts = data.routes[sel].path.map(function (p) { return [p[1], p[0]]; });
  visibleHazards().forEach(h=>{
   var color=(kinds[h.kind]||kinds.other)[1];
   var node=document.createElement('div');node.textContent=h.title+' · '+h.detail;const more=document.createElement('button');more.className='popup-detail';more.textContent='상세 보기';more.onclick=()=>openHazard(h);node.append(document.createElement('br'),more);
   var marker=L.marker([h.y,h.x],{icon:L.divIcon({className:'hazard-pin',html:'<span style="background:'+color+'">'+glyph(h.kind)+'</span>',iconSize:[36,42],iconAnchor:[18,40],popupAnchor:[0,-36]}),title:h.title,alt:h.title}).bindPopup(node).addTo(layer);
   markers.set(h.id,marker);
  });
  if(fit){const mobile=matchMedia("(max-width:760px)").matches;const top=mobile?Math.max(110,($("searchSummary").getBoundingClientRect().bottom||document.querySelector(".sidebar .bar").getBoundingClientRect().bottom)+20):30;const bottom=mobile?Math.min($("routeSheet").getBoundingClientRect().height,innerHeight*.45)+30:30;map.fitBounds(L.latLngBounds(pts),{paddingTopLeft:[30,top],paddingBottomRight:[30,bottom]});}
}

function renderTraffic(){
 const box=$('trafficSegments');box.replaceChildren();
 const segments=data.routes[sel].trafficSegments||[];
 if(!segments.length){box.textContent='구간별 교통정보 미수신';return;}
 const colors={free:'#16a34a',slow:'#eab308',heavy:'#dc2626'};
 const names={free:'원활',slow:'서행',heavy:'정체'};
 const strip=document.createElement('div');strip.className='traffic-strip';box.append(strip);
 segments.forEach(seg=>{
  const focus=()=>map.fitBounds(L.latLngBounds(seg.path.map(p=>[p[1],p[0]])),{padding:[40,40],maxZoom:16});
  const b=document.createElement('button');b.style.flex=String(seg.distanceM||1);b.style.background=colors[seg.state]||'#64748b';b.title=names[seg.state]||'미확인';b.setAttribute('aria-label',b.title+' 구간 보기');b.onclick=focus;strip.append(b);
  const row=document.createElement('div');row.className='segment';
  const label=document.createElement('span');label.textContent=(names[seg.state]||'미확인')+' · '+(seg.distanceM/1000).toFixed(1)+' km';
  const speed=document.createElement('button');speed.textContent=Math.round(seg.speedKmh)+' km/h';speed.onclick=focus;row.append(label,speed);box.append(row);
 });
 const note=document.createElement('small');note.textContent='가상 속도 및 정체 정보';box.append(note);
}
function renderList() {

  var box = $("routes"); box.textContent = "";
  var base = data.routes[0];
  var coverage = data.routes[sel].safety?.coverage || {};
  $("trafficState").textContent = coverage.traffic === "not_verified" ? "수신 미확인" : "경로 데이터 미확인";
  $("weatherState").textContent = "경로 매칭 대기";
  $("iceState").textContent = "미연동";
  if(data.mock){["trafficState","weatherState","iceState"].forEach(id=>$(id).textContent="가상 데이터");}
  var score=data.routes[sel].safety?.score;
  $("score").textContent=Number.isFinite(score)?score+" / 100":"—";
  $("scoreNote").textContent=data.mock?"가상 데이터 기반 예시 점수 · 실제 운전 판단 금지":"위험 데이터가 충분하지 않아 안전 여부를 판단할 수 없어요.";
  $("scoreNote").className=data.mock?"demo":"";
  renderEvents(); renderTraffic(); renderCategories(); renderAnalysis();
  data.routes.forEach(function (r, i) {
    var b = document.createElement("button");
    b.className = "rt" + (i === sel ? " on" : ""); b.type = "button"; b.setAttribute("aria-pressed", String(i === sel));
    var t = document.createElement("b"); t.textContent = fmtTime(r.trafficDurationS??r.durationS);
    var s = document.createElement("small");
    var diff = i===0?(data.mock?"가상 교통 기준 최단 후보":"기본 경로"):"대체 경로 "+i;
    s.textContent = (r.distanceM / 1000).toFixed(1) + " km · " + diff + (data.mock?" · 가상 교통 반영":" · 정체 미반영");
    b.appendChild(t); b.appendChild(s);
    if(data.mock){const tags=document.createElement("div");tags.className="route-tags";const labels=[];if(i===data.recommendations?.fastestIndex)labels.push("최단 시간 후보");if(i===data.recommendations?.lowerRiskIndex)labels.push("낮은 위험 후보");if(Number.isFinite(r.safety?.score))labels.push("예시 "+r.safety.score+"점");labels.forEach(v=>{const tag=document.createElement("span");tag.textContent=v;tags.append(tag);});b.append(tags);}
    b.onclick = function () { resetDriveAlerts(); sel = i; draw(); renderList(); };
    box.appendChild(b);
  });
}

async function search(record=false) {
  resetDriveAlerts();
  if ($("go").disabled) return;
  var a = $("a").value.trim(), b = $("b").value.trim();
  if (!a || !b) { say("출발지와 목적지를 모두 입력해 주세요.", true); return; }
  $("go").disabled = true; say("경로를 찾는 중이에요…");
  try {
    var res = await fetch("/api/route?from=" + encodeURIComponent(a) + "&to=" + encodeURIComponent(b)+"&demo="+(demo?"1":"0"));
    var j = await res.json();
    if (!res.ok) throw new Error(j.error || "오류가 발생했어요");
    if (!Array.isArray(j.routes) || !j.routes.length) throw new Error("검색된 경로가 없어요.");
    if(record===true)rememberRecent(a,b); placePanel.hidden=true; setSheet(false); data = j; $("summaryText").textContent=j.from.name+" → "+j.to.name; $("searchSummary").hidden=false; document.querySelector(".wrap").classList.add("searched"); document.querySelector(".wrap").classList.remove("editing"); $("searchSummary").setAttribute("aria-expanded","false"); $("details").hidden=false; requestAnimationFrame(()=>{map.invalidateSize();if(data)draw();}); sel = 0; active=new Set(Object.keys(kinds)); draw(); renderList();
    var notes = (j.warnings || []).slice();
    if (j.mock) notes.unshift("데모 모드 · 실제 운전 판단 금지");
    say(notes.join(" ") || j.from.name + " → " + j.to.name);
  } catch (e) { say(e.message, true); }
  $("go").disabled = false;
}
$("mode").onclick=()=>{if($("go").disabled)return;resetDriveAlerts();demo=!demo;$("mode").textContent=demo?"데모 모드":"실제 모드";$("mode").setAttribute("aria-pressed",String(demo));layer.clearLayers();data=null;renderCategories();$("routes").textContent="경로를 다시 검색하는 중이에요.";$("events").textContent="";$("trafficSegments").textContent="";$("filters").replaceChildren();$("score").textContent="—";$("scoreNote").textContent="데이터 확인 중";if($("a").value.trim()&&$("b").value.trim())search();};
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
function drawPlaceHistory(){const panel=$("placeHistory");panel.replaceChildren();const head=document.createElement("div");head.className="recent-head";head.textContent="최근 검색";const clear=document.createElement("button");clear.type="button";clear.textContent="전체 삭제";clear.onclick=()=>{try{sessionStorage.removeItem(recentKey);}catch{}drawPlaceHistory();};head.append(clear);panel.append(head);for(const name of recentValues()){const row=document.createElement("div");row.className="history-row";const b=document.createElement("button");b.type="button";b.className="recent-item";b.textContent=name;b.onclick=()=>choosePlace(name);const del=document.createElement("button");del.type="button";del.textContent="×";del.setAttribute("aria-label",name+" 삭제");del.onclick=()=>{try{sessionStorage.setItem(recentKey,JSON.stringify(recentValues().filter(x=>x!==name)));}catch{}drawPlaceHistory();};row.append(b,del);panel.append(row);}}
for(const target of ["a","b"]){const el=$(target);const expand=()=>{placeTarget=target;placePanel.hidden=false;drawPlaceHistory();requestAnimationFrame(()=>map.invalidateSize());};el.addEventListener("focus",expand);el.addEventListener("click",expand);el.addEventListener("keydown",e=>{if(e.key==="Escape"){closePlace();el.blur();}if(e.key==="Enter"&&!e.isComposing){e.preventDefault();closePlace();el.blur();if($("a").value.trim()&&$("b").value.trim())search(true);else $(target==="a"?"b":"a").focus();}});}
document.addEventListener("pointerdown",e=>{if(!e.target.closest(".bar"))closePlace();});

function desktopLayout(){placePanel.hidden=true;requestAnimationFrame(()=>map.invalidateSize());}desktop.addEventListener("change",desktopLayout);desktopLayout();$("resetRoute").onclick=()=>{if($("go").disabled)return;resetDriveAlerts();setSheet(false);data=null;renderCategories();layer.clearLayers();$("a").value="";$("b").value="";$("details").hidden=true;$("routes").textContent="출발지와 목적지를 입력하고 검색해 주세요.";document.querySelector(".wrap").classList.remove("searched","editing");$("searchSummary").hidden=true;say("");$("a").focus();};

$("mode").textContent="실제 모드";$("mode").setAttribute("aria-pressed","false");
const statusButton=$("sourceStatus");statusButton.onclick=async()=>{const d=$("sourceDialog"),body=$("sourceBody");body.textContent="데이터 연결 확인 중…";if(!d.open)d.showModal();statusButton.disabled=true;try{const res=await fetch("/api/diagnostics");if(!res.ok)throw Error();const s=await res.json();body.replaceChildren();const labels={ok:"응답 확인",no_data:"데이터 없음",auth_error:"인증 오류",unavailable:"연결 실패",not_configured:"설정 필요",http_response:"HTTP 응답 확인",http_error:"HTTP 오류",rate_limited:"요청 제한"};for(const [key,name] of [["traffic","국가교통정보센터"],["gyeonggi","경기도 교통정보"],["weather","기상청 도로날씨"]])body.append(detailRow(name,labels[s[key]?.status]||"미확인"));body.append(detailRow("결빙 취약구간","미연동"),detailRow("실시간 경로 탐색","미연동"));const p=document.createElement("p");p.textContent="API 응답 확인은 경로별 위험 정보 확보를 의미하지 않습니다.";body.append(p);if(s.checkedAt)body.append(detailRow("확인 시각",new Date(s.checkedAt).toLocaleString("ko-KR")));}catch{body.textContent="연결 상태를 확인하지 못했어요.";}finally{statusButton.disabled=false;}};$("sourceClose").onclick=()=>$("sourceDialog").close();


let watch=null,positionMarker=null,alerted=new Set(),generation=0,permissionDenied=false;
function resetDriveAlerts(){alerted.clear();if(window.speechSynthesis)window.speechSynthesis.cancel();}
function stopDrive(){generation++;if(watch!==null)navigator.geolocation.clearWatch(watch);watch=null;}
async function startDrive(){if(watch!==null||document.hidden||permissionDenied||!navigator.geolocation)return;const g=++generation;try{const {proximity}=await import("/drive-core.js");if(g!==generation||document.hidden)return;watch=navigator.geolocation.watchPosition(p=>{if(g!==generation)return;const point=[p.coords.longitude,p.coords.latitude];if(!positionMarker)positionMarker=L.circleMarker([point[1],point[0]],{radius:8,color:"white",weight:3,fillColor:"#1677ff",fillOpacity:1,interactive:false}).addTo(map);else positionMarker.setLatLng([point[1],point[0]]);if(!data||data.mock)return;const route=data.routes[sel];const result=proximity(point,route.path,route.hazards||[],p.coords.accuracy);for(const h of result.ahead){if(h.mock||alerted.has(h.id))continue;alerted.add(h.id);/* Audio remains opt-in; no unsolicited speech. */}},e=>{if(e.code===1){permissionDenied=true;stopDrive();}},{enableHighAccuracy:true,maximumAge:5000,timeout:15000});}catch{}}
window.addEventListener("pagehide",stopDrive);window.addEventListener("pageshow",startDrive);document.addEventListener("visibilitychange",()=>{if(document.hidden)stopDrive();else startDrive();});startDrive();
const sheet=$("routeSheet"),handle=$("sheetToggle");let drag=null,suppressClick=false;
let sheetLevel=1;
function sheetLimits(){const vh=window.visualViewport?.height||innerHeight;return [56,Math.max(100,Math.min(185,vh*.29)),Math.max(190,vh*.65)];}
function setSheet(value){sheetLevel=typeof value==="boolean"?(value?2:1):value;sheet.dataset.level=String(sheetLevel);sheet.classList.toggle("expanded",sheetLevel===2);sheet.style.removeProperty("--drag-height");handle.setAttribute("aria-expanded",String(sheetLevel!==0));handle.setAttribute("aria-label",sheetLevel===2?"경로 정보 접기":"경로 정보 펼치기");sheet.scrollTop=0;document.querySelector(".wrap").style.setProperty("--sheet-space",sheetLimits()[sheetLevel]+"px");}
handle.onclick=()=>{if(suppressClick){suppressClick=false;return;}setSheet(sheetLevel===2?0:sheetLevel+1);};
for(const target of [handle,$("sheetHeading")]){target.addEventListener("pointerdown",e=>{if(desktop.matches||e.button!==0)return;drag={id:e.pointerId,y:e.clientY,height:sheet.getBoundingClientRect().height,level:sheetLevel};target.setPointerCapture(e.pointerId);sheet.classList.add("dragging");});target.addEventListener("pointermove",e=>{if(!drag||drag.id!==e.pointerId)return;const limits=sheetLimits();sheet.style.setProperty("--drag-height",Math.max(limits[0],Math.min(limits[2],drag.height+drag.y-e.clientY))+"px");});const finish=e=>{if(!drag||drag.id!==e.pointerId)return;const delta=drag.y-e.clientY,limits=sheetLimits(),height=drag.height+delta;let level=drag.level;if(e.type!=="pointercancel"&&Math.abs(delta)>24){level=limits.reduce((best,v,i)=>Math.abs(v-height)<Math.abs(limits[best]-height)?i:best,0);if(level===drag.level)level=Math.max(0,Math.min(2,level+Math.sign(delta)));}drag=null;sheet.classList.remove("dragging");if(Math.abs(delta)>8){suppressClick=true;setTimeout(()=>suppressClick=false,350);}setSheet(level);};target.addEventListener("pointerup",finish);target.addEventListener("pointercancel",finish);}
window.addEventListener("resize",()=>{if(!drag)setSheet(sheetLevel);});setSheet(1);
let category="map";const categoryNames={traffic:"구간별 교통 상황",safety:"안전 브리핑",risk:"경로 위 위험 정보",cctv:"CCTV"};
function showCategory(key){category=key;$("categoryPage").hidden=key==="map";document.querySelectorAll("#bottomNav button").forEach(b=>b.setAttribute("aria-current",b.dataset.category===key?"page":"false"));$("categoryTitle").textContent=categoryNames[key]||"";renderCategories();if(key==="map")requestAnimationFrame(()=>map.invalidateSize());else $("categoryPage").scrollTop=0;}
function renderCategories(){const route=data?.routes?.[sel];$("categoryEmpty").hidden=!!route;$("categoryContext").textContent=route?data.from.name+" → "+data.to.name+(data.mock?" · 데모":""):"";for(const k of Object.keys(categoryNames))$("category"+k[0].toUpperCase()+k.slice(1)).hidden=!route||category!==k;const q=$("quickSummary");q.replaceChildren();const c=$("categoryCctv");c.replaceChildren();if(!route){$("sheetHeading").textContent="자동차 경로";return;} $("sheetHeading").textContent=fmtTime(route.trafficDurationS??route.durationS)+" · "+(route.distanceM/1000).toFixed(1)+" km";const hazards=route.hazards||[],cams=hazards.filter(h=>h.kind==="cctv"),risk=hazards.filter(h=>h.kind!=="cctv"),segments=route.trafficSegments||[],score=route.safety?.score;const values=[["traffic","교통 상황",segments.length?(data.mock?"가상 교통정보":"구간 정보 수신"):"미수신"],["safety","안전 브리핑",Number.isFinite(score)&&data.mock?"예시 "+score+"점":"산정 보류"],["risk","위험 정보",risk.length?risk.length+"건"+(data.mock?" (예시)":""):"확인된 정보 없음"],["cctv","CCTV",cams.length?cams.length+"개"+(data.mock?" (예시)":""):"미연동"]];for(const [key,label,value] of values){const b=document.createElement("button");b.type="button";const a=document.createElement("span"),v=document.createElement("strong");a.textContent=label;v.textContent=value;b.append(a,v);b.onclick=()=>showCategory(key);q.append(b);}const p=document.createElement("p");p.textContent=cams.length?"경로 주변 CCTV 목록 · 영상 연결 상태는 상세 화면에서 확인하세요.":"CCTV 데이터 미수신 · 실제 영상 연동 대기";c.append(p);for(const h of cams){const b=document.createElement("button");b.className="event";b.innerHTML=glyph("cctv");const t=document.createElement("span");t.textContent=h.title+" · "+(Number.isFinite(h.km)?h.km.toFixed(1)+" km":"거리 미확인");b.append(t);b.onclick=()=>openHazard(h);c.append(b);}}
document.querySelectorAll("#bottomNav button").forEach(b=>b.onclick=()=>showCategory(b.dataset.category));$("categoryBack").onclick=()=>showCategory("map");showCategory("map");

function renderAnalysis(){const r=data.routes[sel],hs=r.hazards||[],ss=r.trafficSegments||[],mock=data.mock;const km=n=>Number.isFinite(n)?(n/1000).toFixed(1)+" km":"미확인";function panel(id,title,rows){const root=$(id);let el=root.querySelector(".analysis-extra");if(!el){el=document.createElement("section");el.className="analysis-extra";root.prepend(el);}el.replaceChildren();const h=document.createElement("h3");h.textContent=title;el.append(h);for(const [k,v] of rows)el.append(detailRow(k,v));}
const covered=ss.reduce((s,x)=>s+(Number.isFinite(x.distanceM)?x.distanceM:0),0);const dist=state=>ss.length?km(ss.filter(x=>x.state===state).reduce((s,x)=>s+(x.distanceM||0),0)):"미수신";
panel("categoryTraffic","경로 교통 분석",[["전체 거리",km(r.distanceM)],["기본 예상 시간",fmtTime(r.durationS)],["교통 반영 시간",ss.length&&Number.isFinite(r.trafficDurationS)?fmtTime(r.trafficDurationS)+(mock?" (가상)":""):"미수신"],["추가 지연",ss.length&&Number.isFinite(r.trafficDurationS)?Math.round((r.trafficDurationS-r.durationS)/60)+"분 (기본 대비)":"미확인"],["원활",dist("free")],["서행",dist("slow")],["정체",dist("heavy")],["교통정보 적용 거리",ss.length?km(covered):"미수신"],["자료 유형",mock?"가상 데이터":"실시간 교통 미연동"]]);
panel("categorySafety","경로별 안전 비교",data.routes.map((x,i)=>["경로 "+(i+1)+(i===sel?" (선택)":""),fmtTime(x.trafficDurationS??x.durationS)+" · "+(mock&&Number.isFinite(x.safety?.score)?"예시 "+x.safety.score+"점":"점수 산정 보류")]).concat([["결빙 데이터","승인 대기"],["과거 사고 위험도","미연동"],["노면 상태","미확인"]]));
panel("categoryRisk","위험 유형별 현황",Object.entries(kinds).filter(([k])=>k!=="cctv").map(([k,v])=>[v[0],mock?hs.filter(x=>x.kind===k).length+"건 (가상)":hs.some(x=>x.kind===k)?hs.filter(x=>x.kind===k).length+"건 (수신분)":"미확인"]).concat([["정보 해석","미수신은 위험 없음이 아님"]]));
}
