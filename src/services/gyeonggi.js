const ENDPOINT = 'https://openapigits.gg.go.kr/api/rest/getIncidentInfo';

// Only extract the documented scalar diagnostic fields, not incident records.
export async function diagnoseGyeonggi() {
  const key = process.env.GYEONGGI_API_KEY;
  if (!key) return {status:'not_configured'};
  const start = Date.now();
  try {
    const url = new URL(ENDPOINT);
    url.searchParams.set('serviceKey',key);
    const response = await fetch(url,{signal:AbortSignal.timeout(15000),redirect:'error'});
    const elapsedMs = Date.now()-start;
    if (!response.ok) return {status:'http_error',httpStatus:response.status,elapsedMs};
    const xml = await response.text();
    const code = xml.match(/<headerCd>\s*(\d+)\s*<\/headerCd>/)?.[1];
    const count = xml.match(/<itemCount>\s*(\d+)\s*<\/itemCount>/)?.[1];
    const status = code==='0'?'ok':code==='4'?'no_data':code==='5'||code==='6'||code==='7'?'auth_error':code==='8'?'rate_limited':code?'api_error':'unexpected_response';
    return {status,httpStatus:response.status,apiCode:code??null,itemCount:count===undefined?null:Number(count),elapsedMs};
  } catch { return {status:'unavailable',elapsedMs:Date.now()-start}; }
}
