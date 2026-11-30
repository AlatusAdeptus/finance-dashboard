import express from 'express';
import { httpError } from '../httpError.js';

export default function settingsRouter(store) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    res.json(await store.read('settings'));
  });

  router.put('/', async (req, res) => {
    const symbol = typeof req.body?.currencySymbol === 'string' ? req.body.currencySymbol.trim() : '';
    if (symbol.length < 1 || symbol.length > 5) throw httpError(400, 'Currency symbol must be 1 to 5 characters');
    const settings = await store.update('settings', (s) => ({ ...s, currencySymbol: symbol }));
    res.json(settings);
  });

  router.delete('/mappings/:name', async (req, res) => {
    const { name } = req.params;
    await store.update('settings', (s) => {
      if (!Object.hasOwn(s.importMappings ?? {}, name)) throw httpError(404, 'Saved mapping not found');
      const { [name]: _removed, ...rest } = s.importMappings;
      return { ...s, importMappings: rest };
    });
    res.status(204).end();
  });

  return router;
}
