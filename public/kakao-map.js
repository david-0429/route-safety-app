(async()=>{
try{
const {key}=await fetch('/api/map-config').then(r=>r.json());if(!key)throw Error();
await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&appkey='+encodeURIComponent(key);s.onload=resolve;s.onerror=reject;document.head.append(s);});
await new Promise(resolve=>kakao.maps.load(resolve));
const K=kakao.maps, ll=p=>new K.LatLng(p[0],p[1]);
let native;
function wrapper(obj){return {obj,addTo(target){if(target.items)target.items.push(this);obj.setMap(native);return this;},on(event,fn){K.event.addListener(obj,event,fn);return this;},bindTooltip(node){return this;},bindPopup(node){K.event.addListener(obj,'click',()=>{const info=new K.InfoWindow({position:obj.getPosition(),content:node,removable:true});info.open(native);});return this;},setLatLng(p){obj.setPosition(ll(p));return this;}};}
window.L={
map(id){native=new K.Map(document.getElementById(id),{center:ll([37.4,127.1]),level:7});return {setView(p,z){native.setCenter(ll(p));native.setLevel(Math.max(1,19-z));return this;},getZoom(){return 19-native.getLevel();},invalidateSize(){native.relayout();},fitBounds(points,o={}){if(!points.length)return;const b=new K.LatLngBounds();points.forEach(p=>b.extend(ll(p)));const t=o.paddingTopLeft||o.padding||[30,30],d=o.paddingBottomRight||o.padding||[30,30];native.setBounds(b,t[1],d[0],d[1],t[0]);},on(event,fn){K.event.addListener(native,event,e=>fn({latlng:{lat:e.latLng.getLat(),lng:e.latLng.getLng()}}));}};},
layerGroup(){return {items:[],addTo(){return this;},clearLayers(){this.items.forEach(x=>x.obj.setMap(null));this.items=[];}};},
polyline(p,o){return wrapper(new K.Polyline({path:p.map(ll),strokeWeight:o.weight,strokeColor:o.color,strokeOpacity:o.opacity??1,strokeStyle:'solid'}));},
divIcon(o){return o;},
marker(p,o={}){const el=document.createElement('div');el.className=o.icon?.className||'';el.innerHTML=o.icon?.html||'●';if(o.title)el.title=o.title;const overlay=new K.CustomOverlay({position:ll(p),content:el,yAnchor:o.icon?.iconAnchor?.[1]===40?1:.5,clickable:!!o.title});const w=wrapper(overlay);w.bindPopup=node=>{el.addEventListener('click',()=>{const info=new K.InfoWindow({position:ll(p),content:node,removable:true});info.open(native);});return w;};return w;},
circleMarker(p,o){const el=document.createElement('div');el.style.cssText='width:16px;height:16px;border:3px solid white;border-radius:50%;background:#1677ff;box-shadow:0 1px 5px #555';return wrapper(new K.CustomOverlay({position:ll(p),content:el,yAnchor:.5}));},
latLngBounds(p){return p;},
control(){return {addTo(map){const el=this.onAdd(map);el.style.position='absolute';el.style.right='12px';el.style.bottom='35px';el.style.zIndex='10';document.getElementById('map').append(el);return this;}};},
DomUtil:{create(tag,cls){const el=document.createElement(tag);el.className=cls;return el;}},DomEvent:{disableClickPropagation(el){el.addEventListener('click',e=>e.stopPropagation());}}
};
const app=document.createElement('script');app.src='/app.js';document.head.append(app);
}catch{const msg=document.getElementById('msg');if(msg)msg.textContent='카카오 지도 초기화 실패. 새로고침하거나 키 설정을 확인해 주세요.';}
})();
