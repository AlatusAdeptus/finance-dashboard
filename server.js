import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore, ensureDataFiles, DataFileError } from './src/store/jsonStore.js';
import { createApp } from './src/app.js';
import { createAutoExit } from './src/autoExit.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.resolve(process.env.DATA_DIR || path.join(here, 'data'));
const port = Number(process.env.PORT) || 3000;

try {
  await ensureDataFiles(dataDir);
  const store = createStore(dataDir);
  await store.checkAll();
  const autoExit = process.env.AUTO_EXIT === '1'
    ? createAutoExit({
      onExit: () => {
        console.log('No open windows for a while; stopping.');
        process.exit(0);
      },
    })
    : undefined;
  const app = createApp({ store, autoExit });
  app.listen(port, '127.0.0.1', (err) => {
    if (err) {
      console.error(`Cannot start: port ${port} is not available (${err.code ?? err.message}).`);
      process.exit(1);
    }
    console.log(`Finance dashboard running at http://127.0.0.1:${port}`);
    console.log(`Data folder: ${dataDir}`);
  });
} catch (err) {
  if (err instanceof DataFileError) {
    console.error(`Cannot start: ${err.message}`);
    console.error(`Fix or remove the file in ${dataDir} and try again.`);
    process.exit(1);
  }
  throw err;
}
