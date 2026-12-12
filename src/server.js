import express from 'express';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import routeRouter from './routes/route.js';
import { HttpError } from './lib/errors.js';

import { getWeatherByCctv } from './services/weather.js';
import { diagnoseGyeonggi } from './services/gyeonggi.js';
const app = express();
let diagnosticCache;
let pending;
async function diagnose() {
  const key = process.env.ITS_API_KEY;
  const its = async () => {
    if (!key) return {status:'not_configured'};
    const start = Date.now();
    try {
      const url = new URL('/eventInfo', process.env.ITS_BASE_URL || 'https://openapi.its.go.kr:9443');
      url.search = new URLSearchParams({apiKey:key,type:'all',eventType:'all',getType:'json',minX:'126.95',maxX:'127.20',minY:'37.20',maxY:'37.45'});
      const r = await fetch(url,{signal:AbortSignal.timeout(15000),redirect:'error'});
      const data = await r.json().catch(()=>null);
      return {status:r.ok?'http_response':'http_error',httpStatus:r.status,json:!!data,elapsedMs:Date.now()-start};
     } catch (err) {
      const allowed = new Set(['UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_SOCKET','ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ECONNRESET','ETIMEDOUT','ENETUNREACH','EHOSTUNREACH','CERT_HAS_EXPIRED','UNABLE_TO_VERIFY_LEAF_SIGNATURE','DEPTH_ZERO_SELF_SIGNED_CERT','ERR_TLS_CERT_ALTNAME_INVALID']);
      const raw = err?.cause?.code;
      const code = allowed.has(raw) ? raw : err?.name === 'TimeoutError' ? 'REQUEST_TIMEOUT' : 'OTHER';
      return {status:'unavailable',code,elapsedMs:Date.now()-start};
    }
  };
  const [traffic,weather,gyeonggi] = await Promise.all([its(),getWeatherByCctv('0500C00001'),diagnoseGyeonggi()]);
  return {traffic,gyeonggi,weather:{status:weather.status,itemCount:weather.items.length},checkedAt:new Date().toISOString()};
}
app.get('/api/diagnostics', async (_req,res) => {
  if (config.useMock) return res.json({mock:true,status:'disabled_in_mock'});
  if (diagnosticCache && Date.now()-diagnosticCache.time<120000) return res.json(diagnosticCache.value);
  if (!pending) pending=diagnose().then(value=>{diagnosticCache={time:Date.now(),value};return value;}).finally(()=>{pending=null;});
  res.json(await pending);
});

app.get('/api/auth-config', (_req,res)=>{const url=process.env.SUPABASE_URL||'',key=process.env.SUPABASE_PUBLISHABLE_KEY||'';res.set('Cache-Control','no-store').json(/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)&&key.startsWith('sb_publishable_')?{url,key}:{url:null,key:null});});
app.get('/api/health', (_req, res) => res.json({ ok: true, mock: config.useMock }));
app.use('/api', routeRouter);
app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));

app.use((err, _req, res, _next) => {
  const status = err instanceof HttpError ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: err.message || '서버 오류' });
});

app.listen(config.port, () => {
  console.log(`서버 실행: http://localhost:${config.port} (${config.useMock ? '샘플 모드' : '실제 OSRM/Nominatim 모드'})`);
});
