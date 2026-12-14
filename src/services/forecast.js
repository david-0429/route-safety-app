// Korea Meteorological Administration short-term forecast (forecast, not observed weather).
const TTL_MS=5*60*1000, cache=new Map(), pending=new Map();
export function gridFromCoordinates(lon,lat){
 if(!Number.isFinite(lon)||!Number.isFinite(lat)||lon<124||lon>132||lat<33||lat>39)return null;
 const RE=6371.00877,GRID=5,SLAT1=30*Math.PI/180,SLAT2=60*Math.PI/180,OLON=126*Math.PI/180,OLAT=38*Math.PI/180,XO=43,YO=136,DEGRAD=Math.PI/180;
 let sn=Math.tan(Math.PI*.25+SLAT2*.5)/Math.tan(Math.PI*.25+SLAT1*.5);
 sn=Math.log(Math.cos(SLAT1)/Math.cos(SLAT2))/Math.log(sn);
 const sf=Math.tan(Math.PI*.25+SLAT1*.5);
 const sf=Math.cos(SLAT1)*Math.pow(sf,sn)/sn;
 const ro=RE/GRID*sf/Math.pow(Math.tan(Math.PI*.25+OLAT*.5),sn);
 const ra=RE/GRID*sf/Math.pow(Math.tan(Math.PI*.25+lat*DEGRAD*.5),sn);
 let theta=lon*DEGRAD-OLON;
 if(theta>Math.PI)theta-=2*Math.PI;
 if(theta< -Math.PI)theta+=2*Math.PI;
 theta*=sn;
 return {nx:Math.floor(ra*Math.sin(theta)+XO+.5),ny:Math.floor(ro-ra*Math.cos(theta)+YO+.5)};
}
export function forecastBase(nowMs=Date.now()){
 // Wait 20 minutes after scheduled publication to avoid KMA data-not-yet-available responses.
 const d=new Date(nowMs+9*3600000-20*60000);
 let h=[2,5,8,11,14,17,20,23].filter(v=>v<=d.getUTCHours()).pop();
 if(h===undefined){d.setUTCDate(d.getUTCDate()-1);h=23;}
 return {date:d.toISOString().slice(0,10).replaceAll('-',''),time:String(h).padStart(2,'0')+'00'};
}
const finite=v=>{const n=Number(v);return v===undefined||v===null||String(v).trim()===''||!Number.isFinite(n)?null:n;};
const snow=v=>{if(v===undefined||v===null)return null;const s=String(v).trim();if(s==='적설없음')return 0;return /^\d+(?:\.\d+)?$/.test(s)?Number(s):null;};
const sky={1:'맑음',3:'구름많음',4:'흐림'};
const pty={0:'없음',1:'비',2:'비/눈',3:'눈',4:'소나기',5:'빗방울',6:'빗방울/눈날림',7:'눈날림'};
export function parseForecast(items,base,targetMs=Date.now()){
 if(!Array.isArray(items)||!items.length)return null;
 const byTime=new Map();
 for(const item of items){
  const date=String(item.fcstDate||''),time=String(item.fcstTime||'');
  if(!/^\d{8}$/.test(date)||!/^\d{4}$/.test(time))continue;
  const key=date+time;let row=byTime.get(key);
  if(!row){row={date,time,values:{}};byTime.set(key,row);}
  row.values[item.category]=item.fcstValue;
 }
 const rows=[...byTime.values()].sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
 if(!rows.length)return null;
 const target=new Date(targetMs+9*3600000).toISOString().slice(0,16).replace(/[-T:]/g,'').slice(0,12);
 const selected=rows.find(r=>r.date+r.time>=target)||rows[rows.length-1];
 const v=selected.values;
 return {temperatureC:finite(v.TMP),precipitationProbability:finite(v.POP),snowCm:snow(v.SNO),windMs:finite(v.WSD),humidity:finite(v.REH),sky:sky[v.SKY]||null,precipitationType:pty[v.PTY]||null,precipitationMm:finite(v.PCP),forecastAt:selected.date+'T'+selected.time.slice(0,2)+':'+selected.time.slice(2)+':00+09:00',issuedAt:base.date+'T'+base.time.slice(0,2)+':00:00+09:00',source:'기상청 단기예보',observation:false};
}
export async function getForecast(lon,lat,targetMs=Date.now()){
 const grid=gridFromCoordinates(Number(lon),Number(lat));
 if(!grid)return {status:'unavailable',weather:null};
 const apiKey=process.env.DATA_GO_KR_SERVICE_KEY;
 if(!apiKey)return {status:'not_configured',weather:null};
 const base=forecastBase(),key=[base.date,base.time,grid.nx,grid.ny].join(':');
 let data=cache.get(key);
 if(!data||data.expires<Date.now()){
  if(!pending.has(key))pending.set(key,(async()=>{
   const url=new URL('https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getVilageFcst');
   url.search=new URLSearchParams({serviceKey:apiKey,numOfRows:'1000',pageNo:'1',dataType:'JSON',base_date:base.date,base_time:base.time,nx:String(grid.nx),ny:String(grid.ny)});
   const r=await fetch(url,{signal:AbortSignal.timeout(12000),redirect:'error'});
   if(!r.ok)throw Error('KMA HTTP '+r.status);
   const response=await r.json();
   if(String(response.response?.header?.resultCode)!=='00')throw Error('KMA API status');
   const items=response.response?.body?.items?.item;
   if(!Array.isArray(items)||!items.length)throw Error('KMA empty');
   const value={items,expires:Date.now()+TTL_MS};
   if(cache.size>100)cache.delete(cache.keys().next().value);
   cache.set(key,value);
   return value;
  })().finally(()=>pending.delete(key)));
  try{data=await pending.get(key);}catch{return {status:'unavailable',weather:null};}
 }
 const weather=parseForecast(data.items,base,targetMs);
 return weather?{status:'ok',weather,grid}:{status:'unavailable',weather:null};
}
