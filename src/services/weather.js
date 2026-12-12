const BASE = 'https://apis.data.go.kr/1360000/RoadWthrInfoService';
const cache = new Map();
export function parseWeather(data, params = {}) {
  const code = String(data?.response?.header?.resultCode ?? '');
  if (code === '03') return {status:'no_data',items:[]};
  if (code !== '00') return {status:'api_error',items:[]};
  const raw = data?.response?.body?.items?.item;
  const rows = (Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? [raw] : []).filter(x => x && typeof x.weatherNm === 'string');
  return {status:rows.length?'ok':'no_data',items:rows.map(x=>({source:'KMA',weather:x.weatherNm,baseDate:x.baseDate??null,baseTime:x.baseTime??null,cctvId:x.cctvId??params.eqmtId??null,cctvName:x.cctvNm??null,stdLinkId:params.stdLinkId??null}))};
}
async function query(endpoint, params) {
  const key = process.env.DATA_GO_KR_SERVICE_KEY;
  if (!key) return {status:'not_configured',items:[]};
  const id = JSON.stringify([endpoint,params]);
  const hit = cache.get(id);
  if (hit && hit.expires > Date.now()) return hit.value;
  const url = new URL(BASE+'/'+endpoint);
  url.search = new URLSearchParams({ServiceKey:key,pageNo:'1',numOfRows:'10',dataType:'JSON',hhCode:'00',...params});
  try {
    const res = await fetch(url,{signal:AbortSignal.timeout(15000),redirect:'error'});
    if (!res.ok) return {status:'http_error',items:[]};
    const value = {...parseWeather(await res.json(),params),fetchedAt:new Date().toISOString()};
    if(cache.size>=256) cache.delete(cache.keys().next().value);
    cache.set(id,{value,expires:Date.now()+120000});
    return value;
  } catch { return {status:'unavailable',items:[]}; }
}
export const getWeatherByCctv = eqmtId => query('getCctvStnRoadWthr',{eqmtId});
export const getWeatherByLink = stdLinkId => query('getStdNodeLinkRoadWw',{stdLinkId});
