import express from 'express';
import { mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
export async function createApp({ dataDir = process.env.DATA_DIR } = {}) {
  if (!dataDir || !path.isAbsolute(dataDir)) throw new Error('DATA_DIR must be an absolute path');
  const dir = path.resolve(dataDir);
  const relative = path.relative(root, dir);
  if (!relative || (!relative.startsWith('..'+path.sep) && relative !== '..' && !path.isAbsolute(relative))) throw new Error('DATA_DIR must be outside application directory');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await access(dir, 6);
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({limit:'1mb'}));
  app.get('/health', (_req,res)=>res.json({status:'ok',service:'json-cloud'}));
  app.get('/', (_req,res)=>res.json({name:'JSON Cloud',version:'0.1.0'}));
  app.use((_req,res)=>res.status(404).json({error:'NOT_FOUND'}));
  return app;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const app = await createApp();
  app.listen(Number(process.env.PORT || 3000), '0.0.0.0');
}
