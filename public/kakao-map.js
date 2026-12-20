(async()=>{
try{
const {key}=await fetch('/api/map-config').then(r=>r.json());if(!key)throw Error();
await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&appkey='+encodeURIComponent(key);s.onload=resolve;s.onerror=reject;document.head.append(s);});
await new Promise(resolve=>kakao.maps.load(resolve));
const K=kakao.maps, ll=p=>new K.LatLng(p[0],p[1]);
let native, compactPopup;
function wrapper(obj){return {obj,addTo(target){if(target.items)target.items.push(this);obj.setMap(native);return this;},on(event,fn){K.event.addListener(obj,event,fn);return this;},bindTooltip(node){return this;},bindPopup(node){K.event.addListener(obj,'click',()=>{const info=new K.InfoWindow({position:obj.getPosition(),content:node,removable:true});info.open(native);});return this;},setLatLng(p){obj.setPosition(ll(p));return this;}};}
window.L={
map(id){native=new K.Map(document.getElementById(id),{center:ll([37.4,127.1]),level:7});return {setView(p,z){native.setCenter(ll(p));native.setLevel(Math.max(1,19-z));return this;},getZoom(){return 19-native.getLevel();},project(p){return native.getProjection().pointFromCoords(ll(p));},closeHazardPopup(){if(compactPopup){compactPopup.setMap(null);compactPopup=null;}},invalidateSize(){native.relayout();},fitBounds(points,o={}){if(!points.length)return;const b=new K.LatLngBounds();points.forEach(p=>b.extend(ll(p)));const t=o.paddingTopLeft||o.padding||[30,30],d=o.paddingBottomRight||o.padding||[30,30];native.setBounds(b,t[1],d[0],d[1],t[0]);},on(event,fn){K.event.addListener(native,event,e=>fn(e?.latLng?{latlng:{lat:e.latLng.getLat(),lng:e.latLng.getLng()}}:{}));}};},
layerGroup(){return {items:[],addTo(){return this;},clearLayers(){this.items.forEach(x=>{if(x.dispose)x.dispose();x.obj.setMap(null);});this.items=[];}};},
polygon(rings){
 const paths=rings.map(r=>r.map(ll));
 return wrapper(new K.Polygon({path:paths.length===1?paths[0]:paths,zIndex:2,
   strokeWeight:1.5,strokeColor:'#ce3751',strokeOpacity:.8,fillColor:'#e53b58',fillOpacity:.18}));
},
polyline(p,o){return wrapper(new K.Polyline({path:Array.isArray(p[0]?.[0])?p.map(q=>q.map(ll)):p.map(ll),zIndex:o.zIndex??0,strokeWeight:o.weight,strokeColor:o.color,strokeOpacity:o.opacity??1,strokeStyle:'solid'}));},
routeArrows(p){
 const coords=p.map(ll),obj=new K.Polyline({path:[],strokeWeight:1.6,strokeColor:'#ffffff',strokeOpacity:.85,strokeStyle:'solid',zIndex:30});
 const w=wrapper(obj);let frame=0,lastLevel=null;
 function refresh(){frame=0;const level=native.getLevel();if(level===lastLevel)return;lastLevel=level;const proj=native.getProjection(),px=coords.map(c=>proj.pointFromCoords(c)),paths=[];let remain=12;
 const length=px.reduce((n,b,i)=>i?n+Math.hypot(b.x-px[i-1].x,b.y-px[i-1].y):0,0),spacing=Math.max(17,length/1000);
 for(let i=1;i<px.length;i++){const a=px[i-1],b=px[i],dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);if(d<.01)continue;const ux=dx/d,uy=dy/d;while(remain<=d){const x=a.x+ux*remain,y=a.y+uy*remain;const q=(u,v)=>proj.coordsFromPoint(new K.Point(x+ux*u-uy*v,y+uy*u+ux*v));paths.push([q(-2.5,-2.4),q(1.5,0),q(-2.5,2.4)]);remain+=spacing;}remain-=d;}
 obj.setPath(paths);
 }
 const schedule=()=>{if(!frame)frame=requestAnimationFrame(refresh);};const add=w.addTo;w.addTo=function(target){add.call(w,target);K.event.addListener(native,'idle',schedule);schedule();return w;};w.dispose=()=>{K.event.removeListener(native,'idle',schedule);if(frame)cancelAnimationFrame(frame);};return w;
},
divIcon(o){return o;},
marker(p,o={}){const el=document.createElement('div');el.className=o.icon?.className||'';el.innerHTML=o.icon?.html||'●';if(o.title)el.title=o.title;const overlay=new K.CustomOverlay({position:ll(p),content:el,yAnchor:o.icon?.iconAnchor?.[1]===40?1:.5,clickable:!!o.title});const w=wrapper(overlay);w.onClick=fn=>{el.addEventListener('click',fn);return w;};w.bindCompactPopup=node=>{el.addEventListener('click',()=>{if(compactPopup)compactPopup.setMap(null);compactPopup=new K.CustomOverlay({position:ll(p),content:node,yAnchor:1.25,zIndex:100,clickable:true});compactPopup.setMap(native);});return w;};w.bindPopup=node=>{el.addEventListener('click',()=>{const info=new K.InfoWindow({position:ll(p),content:node,removable:true});info.open(native);});return w;};return w;},
circleMarker(p,o){const el=document.createElement('div');el.style.cssText='width:16px;height:16px;border:3px solid white;border-radius:50%;background:#1677ff;box-shadow:0 1px 5px #555';return wrapper(new K.CustomOverlay({position:ll(p),content:el,yAnchor:.5}));},
latLngBounds(p){return p;},
control(){return {addTo(map){const el=this.onAdd(map);el.style.position='absolute';el.style.right='12px';el.style.bottom='35px';el.style.zIndex='10';document.getElementById('map').append(el);return this;}};},
DomUtil:{create(tag,cls){const el=document.createElement(tag);el.className=cls;return el;}},DomEvent:{disableClickPropagation(el){el.addEventListener('click',e=>e.stopPropagation());}}
};
const app=document.createElement('script');app.src='/app.js';document.head.append(app);
}catch{const msg=document.getElementById('msg');if(msg)msg.textContent='카카오 지도 초기화 실패. 새로고침하거나 키 설정을 확인해 주세요.';}
})();
