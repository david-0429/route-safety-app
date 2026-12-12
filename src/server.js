import express from 'express';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import routeRouter from './routes/route.js';
import { HttpError } from './lib/errors.js';

const app = express();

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
