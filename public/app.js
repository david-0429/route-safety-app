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

var active=new Set(Object.keys(kinds)), markers=new Map(), demo=true;
function visibleHazards(){return (data.routes[sel].hazards||[]).filter(h=>active.has(kinds[h.kind]?h.kind:'other'));}
function renderEvents(){
 var filters=$('filters');filters.replaceChildren();
 Object.entries({all:['전체'],...kinds}).forEach(([key,v])=>{
  var b=document.createElement('button');b.type='button';b.innerHTML=glyph(key);b.title=v[0];b.setAttribute("aria-label",v[0]);b.style.color=key==="all"?"#2465d7":v[1];b.setAttribute('aria-pressed',String(key==='all'?active.size===Object.keys(kinds).length:active.has(key)));
  b.onclick=()=>{if(key==='all'){active=new Set(active.size===Object.keys(kinds).length?[]:Object.keys(kinds));}else if(active.has(key))active.delete(key);else active.add(key);draw(false);renderEvents();};filters.append(b);
 });
 var box=$('events');box.replaceChildren();
 var hazards=visibleHazards();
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
      color: on ? "#2465d7" : "#8a97a6", weight: on ? 6 : 4, opacity: on ? 0.95 : 0.8, dashArray: on ? null : "8 8"
    }).addTo(layer);
    line.on("click", function () { sel = i; draw(); renderList(); });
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
  if(fit)map.fitBounds(L.latLngBounds(pts), { padding: [30, 30] });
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
  renderEvents(); renderTraffic();
  data.routes.forEach(function (r, i) {
    var b = document.createElement("button");
    b.className = "rt" + (i === sel ? " on" : ""); b.type = "button"; b.setAttribute("aria-pressed", String(i === sel));
    var t = document.createElement("b"); t.textContent = fmtTime(r.trafficDurationS??r.durationS);
    var s = document.createElement("small");
    var diff = i===0?(data.mock?"가상 교통 기준 최단 후보":"기본 경로"):"대체 경로 "+i;
    s.textContent = (r.distanceM / 1000).toFixed(1) + " km · " + diff + (data.mock?" · 가상 교통 반영":" · 정체 미반영");
    b.appendChild(t); b.appendChild(s);
    if(data.mock){const tags=document.createElement("div");tags.className="route-tags";const labels=[];if(i===data.recommendations?.fastestIndex)labels.push("최단 시간 후보");if(i===data.recommendations?.lowerRiskIndex)labels.push("낮은 위험 후보");if(Number.isFinite(r.safety?.score))labels.push("예시 "+r.safety.score+"점");labels.forEach(v=>{const tag=document.createElement("span");tag.textContent=v;tags.append(tag);});b.append(tags);}
    b.onclick = function () { sel = i; draw(); renderList(); };
    box.appendChild(b);
  });
}

async function search(record=false) {
  if ($("go").disabled) return;
  var a = $("a").value.trim(), b = $("b").value.trim();
  if (!a || !b) { say("출발지와 목적지를 모두 입력해 주세요.", true); return; }
  $("go").disabled = true; say("경로를 찾는 중이에요…");
  try {
    var res = await fetch("/api/route?from=" + encodeURIComponent(a) + "&to=" + encodeURIComponent(b)+"&demo="+(demo?"1":"0"));
    var j = await res.json();
    if (!res.ok) throw new Error(j.error || "오류가 발생했어요");
    if (!Array.isArray(j.routes) || !j.routes.length) throw new Error("검색된 경로가 없어요.");
    if(record===true)rememberRecent(a,b); hideRecent(); syncStars(); data = j; $("summaryText").textContent=j.from.name+" → "+j.to.name; $("searchSummary").hidden=false; document.querySelector(".wrap").classList.add("searched"); document.querySelector(".wrap").classList.remove("editing"); $("searchSummary").setAttribute("aria-expanded","false"); $("details").hidden=false; requestAnimationFrame(()=>{map.invalidateSize();if(data)draw();}); sel = 0; active=new Set(Object.keys(kinds)); draw(); renderList();
    var notes = (j.warnings || []).slice();
    if (j.mock) notes.unshift("데모 모드 · 실제 운전 판단 금지");
    say(notes.join(" ") || j.from.name + " → " + j.to.name);
  } catch (e) { say(e.message, true); }
  $("go").disabled = false;
}
$("mode").onclick=()=>{if($("go").disabled)return;demo=!demo;$("mode").textContent=demo?"데모 모드":"실제 모드";$("mode").setAttribute("aria-pressed",String(demo));layer.clearLayers();data=null;$("routes").textContent="경로를 다시 검색하는 중이에요.";$("events").textContent="";$("trafficSegments").textContent="";$("filters").replaceChildren();$("score").textContent="—";$("scoreNote").textContent="데이터 확인 중";if($("a").value.trim()&&$("b").value.trim())search();};
$("go").onclick = ()=>search(true);
$("sw").onclick = function () { var t = $("a").value; $("a").value = $("b").value; $("b").value = t; search(); };
[$("a"), $("b")].forEach(function (el) { el.addEventListener("keydown", function (e) { if (e.key === "Enter") {e.preventDefault();el.click();} }); });
const controls=L.control({position:'bottomright'});
let pick=null;
controls.onAdd=()=>{const el=L.DomUtil.create('div','map-fabs');L.DomEvent.disableClickPropagation(el);const add=(label,symbol,fn)=>{const b=document.createElement('button');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.innerHTML='<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+symbol+'</svg>';b.onclick=fn;el.append(b);};add('현재 위치를 출발지로 설정','<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',()=>{if(!navigator.geolocation){say('위치 기능을 사용할 수 없어요.',true);return;}navigator.geolocation.getCurrentPosition(p=>{if($('go').disabled)return;$('a').value=p.coords.longitude.toFixed(6)+','+p.coords.latitude.toFixed(6);search();},()=>say('위치 권한 또는 위치 정보를 확인해 주세요.',true),{timeout:10000,maximumAge:30000});});add('전체 경로 보기','<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5"/>',()=>{if(data){draw();}});return el;};controls.addTo(map);
map.on('click',e=>{if(!pick||$('go').disabled)return;$(pick).value=e.latlng.lng.toFixed(6)+','+e.latlng.lat.toFixed(6);pick=null;search();});
$("searchSummary").onclick=()=>{const w=document.querySelector(".wrap");const editing=w.classList.toggle("editing");$("searchSummary").setAttribute("aria-expanded",String(editing));requestAnimationFrame(()=>map.invalidateSize());};



const accountDialog=$("accountDialog"),favoriteDialog=$("favoriteDialog");
let client=null,user=null,cloud=[],ready=false,busy=false;
const favoriteKey="saferoute-local-favorites-v1";
function local(){try{const v=JSON.parse(localStorage.getItem(favoriteKey)||"[]");return Array.isArray(v)?v.filter(x=>typeof x==="string").slice(0,50):[];}catch{return [];}}
function values(){return user?cloud:local();}
function syncStars(){for(const [id,target] of [["favA","a"],["favB","b"]])$(id).setAttribute("aria-pressed",String(values().includes($(target).value.trim())));}
function note(t){$("accountNote").textContent=t;}
function favoriteButton(label,path,action){const b=document.createElement("button");b.type="button";b.className="favorite-icon";b.title=label;b.setAttribute("aria-label",label);b.innerHTML='<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+path+'</svg>';b.onclick=action;return b;}
function renderFavorites(){$("favoriteNote").textContent=user?"계정에 저장된 장소":"이 브라우저에 저장된 장소";const list=$("favoriteList");list.replaceChildren();for(const value of values()){const row=document.createElement("div");row.className="favorite-row";const name=document.createElement("button");name.type="button";name.className="favorite-name";name.textContent=value;name.onclick=()=>{if(placeDialog.open){favoriteDialog.close();choosePlace(value);}else{const target=window.confirm("출발지로 설정할까요? 취소하면 목적지로 설정합니다.")?"a":"b";$(target).value=value;favoriteDialog.close();document.querySelector(".wrap").classList.add("editing");$("searchSummary").setAttribute("aria-expanded","true");syncStars();map.invalidateSize();}};row.append(name,favoriteButton("편집",'<path d="m15 5 4 4M4 20l4-1L20 7l-4-4L4 15z"/>',()=>{const input=document.createElement("input");input.value=value;input.maxLength=300;input.setAttribute("aria-label","저장 장소 수정");const save=document.createElement("button");save.type="button";save.textContent="완료";save.onclick=()=>renameFavorite(value,input.value.trim());const cancel=document.createElement("button");cancel.type="button";cancel.textContent="취소";cancel.onclick=renderFavorites;row.replaceChildren(input,save,cancel);input.focus();input.select();input.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing)save.click();};}),favoriteButton("삭제",'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',()=>{if(confirm(value+"을(를) 삭제할까요?"))toggle(value);}));list.append(row);}if(!list.children.length)list.textContent="저장된 장소가 없어요.";syncStars();if(placeDialog.open)drawPlaceHistory();}
async function renameFavorite(old,next){if(busy||!next||next.length>300)return;if(old===next){renderFavorites();return;}if(values().includes(next)){$("favoriteNote").textContent="이미 저장된 장소입니다.";return;}busy=true;try{const updated=values().map(x=>x===old?next:x);if(user){const uid=user.id;const {data,error}=await client.from("favorites").update({place:next}).eq("user_id",uid).eq("place",old).select("place");if(error||!data?.length)throw Error("update failed");if(user?.id===uid)cloud=updated;}else localStorage.setItem(favoriteKey,JSON.stringify(updated));renderFavorites();}catch{$("favoriteNote").textContent="수정하지 못했어요. 계정 저장 권한을 확인해 주세요.";}finally{busy=false;}}
async function toggle(value){if(!value||value.length>300||busy)return;busy=true;try{const old=values(),exists=old.includes(value);if(!exists&&old.length>=50)throw Error("최대 50개까지 저장할 수 있어요.");if(user){const uid=user.id;const q=exists?client.from("favorites").delete().eq("user_id",uid).eq("place",value):client.from("favorites").insert({user_id:uid,place:value});const {error}=await q;if(error)throw error;if(user?.id===uid)cloud=exists?old.filter(x=>x!==value):[...old,value];}else localStorage.setItem(favoriteKey,JSON.stringify(exists?old.filter(x=>x!==value):[...old,value]));renderFavorites();}catch{say("즐겨찾기를 변경하지 못했어요.",true);if(favoriteDialog.open)$("favoriteNote").textContent="저장 장소를 변경하지 못했어요."; }finally{busy=false;}}
function openFavorites(){renderFavorites();if(!favoriteDialog.open)favoriteDialog.showModal();}
$("favorites").onclick=openFavorites;$("favoriteClose").onclick=()=>favoriteDialog.close();$("account").onclick=()=>accountDialog.showModal();$("accountClose").onclick=()=>accountDialog.close();
for(const [id,target] of [["favA","a"],["favB","b"]]){$(id).onclick=()=>toggle($(target).value.trim());$(target).addEventListener("input",syncStars);}
document.addEventListener("click",()=>syncStars());
async function sessionChanged(session){user=session?.user||null;cloud=[];$("account").classList.toggle("signed-in",!!user);$("account").setAttribute("aria-label",user?"로그인된 계정":"로그인");$("loginForm").hidden=!!user||!ready;$("logout").hidden=!user;note(user?user.email||"로그인됨":ready?"이메일로 로그인":"계정 연결 대기");renderFavorites();if(user){const uid=user.id;const {data,error}=await client.from("favorites").select("place").eq("user_id",uid).order("created_at").limit(50);if(user?.id!==uid)return;if(error)$("favoriteNote").textContent="저장 장소를 불러오지 못했어요.";else cloud=data.map(x=>x.place);renderFavorites();}}
$("loginForm").onsubmit=async e=>{e.preventDefault();if(!client)return;const b=$("emailSubmit");b.disabled=true;try{const {error}=await client.auth.signInWithOtp({email:$("email").value.trim(),options:{emailRedirectTo:location.origin+"/"}});if(error)throw error;note("이메일로 보낸 로그인 링크를 이 브라우저에서 열어 주세요.");}catch{note("로그인 링크를 보내지 못했어요. 이메일 주소와 인증 설정을 확인해 주세요.");}finally{b.disabled=false;}};
$("logout").onclick=async()=>{const {error}=await client.auth.signOut();if(error)note("로그아웃에 실패했어요.");};
(async()=>{try{const c=await fetch("/api/auth-config").then(r=>r.json());if(!c.url||!c.key||!window.supabase)return;client=window.supabase.createClient(c.url,c.key,{auth:{flowType:"pkce",detectSessionInUrl:true}});ready=true;client.auth.onAuthStateChange((_event,session)=>{setTimeout(()=>sessionChanged(session).catch(()=>note("계정 정보를 확인하지 못했어요.")),0);});}catch{note("계정 연결 대기");}})();syncStars();

const recentKey="saferoute-recent-v1";
function recentValues(){try{const a=JSON.parse(sessionStorage.getItem(recentKey)||"[]");return Array.isArray(a)?a.filter(x=>typeof x==="string").slice(0,8):[];}catch{return [];}}
function rememberRecent(a,b){try{sessionStorage.setItem(recentKey,JSON.stringify([...new Set([b,a,...recentValues()])].slice(0,8)));}catch{}}
function hideRecent(){for(const id of ["recentA","recentB"])$(id).hidden=true;}
function showRecent(target,id){hideRecent();const panel=$(id);panel.replaceChildren();const items=recentValues();if(!items.length)return;const head=document.createElement("div");head.className="recent-head";head.textContent="최근 검색";const clear=document.createElement("button");clear.type="button";clear.textContent="전체 삭제";clear.onclick=()=>{try{sessionStorage.removeItem(recentKey);}catch{}hideRecent();};head.append(clear);panel.append(head);for(const place of items){const b=document.createElement("button");b.type="button";b.className="recent-item";b.textContent=place;b.onclick=()=>{$(target).value=place;syncStars();hideRecent();};panel.append(b);}panel.hidden=false;}

const placeDialog=$("placeDialog");let placeTarget="a";
function closePlace(){placeDialog.close();}
function choosePlace(value){$(placeTarget).value=value.trim();syncStars();closePlace();}
function drawPlaceHistory(){const shortcuts=$("placeShortcuts");shortcuts.replaceChildren();const places=document.createElement("div");places.className="saved-places";shortcuts.append(places);for(const name of values()){const b=document.createElement("button");b.type="button";b.className="saved-place";const icon=document.createElement("span");icon.className="saved-place-icon";icon.textContent="★";const label=document.createElement("span");label.textContent=name;b.append(icon,label);b.onclick=()=>choosePlace(name);places.append(b);}const saved=document.createElement("button");saved.type="button";saved.className="saved-menu";saved.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z"/></svg><span>저장</span>';saved.onclick=()=>openFavorites();shortcuts.append(saved);const panel=$("placeHistory");panel.replaceChildren();const head=document.createElement("div");head.className="recent-head";head.textContent="최근 검색";const clear=document.createElement("button");clear.type="button";clear.textContent="전체 삭제";clear.onclick=()=>{try{sessionStorage.removeItem(recentKey);}catch{}drawPlaceHistory();};head.append(clear);panel.append(head);for(const name of recentValues()){const row=document.createElement("div");row.className="history-row";const b=document.createElement("button");b.type="button";b.className="recent-item";b.textContent=name;b.onclick=()=>choosePlace(name);const del=document.createElement("button");del.type="button";del.textContent="×";del.setAttribute("aria-label",name+" 삭제");del.onclick=()=>{try{sessionStorage.setItem(recentKey,JSON.stringify(recentValues().filter(x=>x!==name)));}catch{}drawPlaceHistory();};row.append(b,del);panel.append(row);}}
for(const target of ["a","b"]){$(target).readOnly=true;$(target).onclick=()=>{placeTarget=target;$("placeQuery").value=$(target).value;drawPlaceHistory();placeDialog.showModal();$("placeQuery").focus();};$(target).addEventListener("keydown",e=>{if(e.key===" "){e.preventDefault();$(target).click();}});}
$("placeBack").onclick=closePlace;$("placeClear").onclick=()=>{$("placeQuery").value="";$("placeQuery").focus();};$("placeDone").onclick=()=>choosePlace($("placeQuery").value);$("placeQuery").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();choosePlace(e.target.value);}});
