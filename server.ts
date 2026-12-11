import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const DATA_DIR = path.resolve(__dirname, 'data');
const DB_FILE_PATH = path.resolve(DATA_DIR, 'olcommz-books.sqlite');

if (!DB_FILE_PATH.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Database path escaped data directory');
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

async function startServer() {
  ensureDataDir();
  const app = express();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/db/sync', (_req, res) => {
    try {
      if (!fs.existsSync(DB_FILE_PATH)) {
        return res.status(204).end();
      }
      const stat = fs.statSync(DB_FILE_PATH);
      const buf = fs.readFileSync(DB_FILE_PATH);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('X-DB-Updated-At', String(Math.floor(stat.mtimeMs)));
      return res.status(200).send(buf);
    } catch (err) {
      console.error('Failed to read SQLite sync snapshot:', err);
      return res.status(500).json({ error: 'Failed to read synced database' });
    }
  });

  app.post(
    '/api/db/sync',
    express.raw({ type: 'application/octet-stream', limit: '25mb' }),
    (req, res) => {
      try {
        if (!Buffer.isBuffer(req.body) || req.body.length < 32) {
          return res.status(400).json({ error: 'Invalid SQLite binary payload' });
        }
        const magic = req.body.subarray(0, 16).toString('utf8');
        if (magic !== 'SQLite format 3\0') {
          return res.status(400).json({ error: 'Payload is not a valid SQLite 3 database' });
        }

        ensureDataDir();
        const tmpPath = path.resolve(DATA_DIR, `olcommz-books.tmp.${Date.now()}.sqlite`);
        if (!tmpPath.startsWith(DATA_DIR + path.sep)) {
          return res.status(400).json({ error: 'Invalid temp path' });
        }
        fs.writeFileSync(tmpPath, req.body);
        fs.renameSync(tmpPath, DB_FILE_PATH);
        const stat = fs.statSync(DB_FILE_PATH);
        return res.json({ ok: true, updatedAt: Math.floor(stat.mtimeMs) });
      } catch (err) {
        console.error('Failed to persist SQLite sync snapshot:', err);
        return res.status(500).json({ error: 'Failed to persist database snapshot' });
      }
    }
  );

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Olcommz Books server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup error:', err);
  process.exit(1);
});
