import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import express from 'express';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { runAdvancedQuery } from './server/advanced-proxy';
import { loadDatasource, saveDatasource } from './server/datasource';
import { listMetrics, metricDetails } from './server/metrics-catalog';
import { runQuery } from './server/query-proxy';
import { runRecipeQuery } from './server/recipe-proxy';

try {
  process.loadEnvFile();
} catch {
}

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();

const datasourceFile = process.env['DATASOURCE_FILE'] || 'data/datasource.json';
let datasource = loadDatasource(
  () => readFileSync(datasourceFile, 'utf8'),
  process.env['PROMETHEUS_URL'],
);
const writeDatasource = (json: string) => {
  mkdirSync(dirname(datasourceFile), { recursive: true });
  writeFileSync(datasourceFile, json);
};
const prometheusUrl = () => datasource;

app.get('/api/datasource', (_req, res) => {
  res.json({ url: datasource });
});

app.put('/api/datasource', express.json({ limit: '1kb' }), async (req, res) => {
  const { status, body } = await saveDatasource(req.body, fetch, writeDatasource);
  if ('url' in body) datasource = body.url;
  res.status(status).json(body);
});

app.post('/api/query', express.json({ limit: '10kb' }), async (req, res) => {
  const { status, body } = await runQuery(req.body, fetch, Date.now(), prometheusUrl());
  res.status(status).json(body);
});

app.get('/api/metrics', async (_req, res) => {
  const { status, body } = await listMetrics(fetch, prometheusUrl());
  res.status(status).json(body);
});

app.get('/api/metrics/:name/details', async (req, res) => {
  const { status, body } = await metricDetails(req.params.name, fetch, prometheusUrl());
  res.status(status).json(body);
});

app.post('/api/advanced-query', express.json({ limit: '10kb' }), async (req, res) => {
  const { status, body } = await runAdvancedQuery(req.body, fetch, Date.now(), prometheusUrl());
  res.status(status).json(body);
});

app.post('/api/recipe-query', express.json({ limit: '10kb' }), async (req, res) => {
  const { status, body } = await runRecipeQuery(req.body, fetch, Date.now(), prometheusUrl());
  res.status(status).json(body);
});

app.use(
  '/api',
  (err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) =>
    err ? res.status(400).json({ error: 'Invalid JSON body.' }) : next(),
);

app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

app.use((req, res, next) => {
  angularApp
    .handle(req)
    .then((response) => (response ? writeResponseToNodeResponse(response, res) : next()))
    .catch(next);
});

if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
