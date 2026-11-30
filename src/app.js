import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DataFileError } from './store/jsonStore.js';
import transactionsRouter from './routes/transactions.js';
import categoriesRouter from './routes/categories.js';
import budgetsRouter from './routes/budgets.js';
import rulesRouter from './routes/rules.js';
import settingsRouter from './routes/settings.js';
import importRouter from './routes/import.js';
import dashboardRouter from './routes/dashboard.js';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function createApp({ store, autoExit }) {
  const app = express();
  app.disable('x-powered-by');
  // Only answer requests addressed to this machine, so a web page using DNS rebinding can't read the data.
  app.use((req, res, next) => {
    if (LOCAL_HOSTS.has(req.hostname)) return next();
    res.status(403).json({ error: 'This app only answers requests to localhost' });
  });
  app.use(express.json({ limit: '10mb' }));

  // The launcher checks health right before opening a window, so count it as a beat:
  // that gives the new window a full idle period to load and start beating itself.
  app.get('/api/health', (req, res) => {
    autoExit?.beat();
    res.json({ app: 'finance-dashboard' });
  });
  app.post('/api/heartbeat', (req, res) => {
    autoExit?.beat();
    res.status(204).end();
  });

  app.use('/api/transactions', transactionsRouter(store));
  app.use('/api/categories', categoriesRouter(store));
  app.use('/api/budgets', budgetsRouter(store));
  app.use('/api/rules', rulesRouter(store));
  app.use('/api/settings', settingsRouter(store));
  app.use('/api/import', importRouter(store));
  app.use('/api/dashboard', dashboardRouter(store));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  app.use('/vendor/chart.js', express.static(path.join(root, 'node_modules', 'chart.js', 'dist')));
  app.use(express.static(path.join(root, 'public')));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof DataFileError) {
      return res.status(500).json({
        error: `${err.message}. Fix the file by hand; the app will not write to it until it parses.`,
      });
    }
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body is not valid JSON' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large' });
    if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Unexpected error' });
  });

  return app;
}
