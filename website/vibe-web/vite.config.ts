import { Readable } from 'node:stream';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import {
  resolveStreamAcrossProviders,
  searchTracksAcrossProviders,
} from './functions/_lib/providers';

function vibeLocalApiPlugin(): Plugin {
  return {
    name: 'vibe-local-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url || '';
        if (!rawUrl.startsWith('/api/')) return next();

        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type, Accept');
        res.setHeader(
          'Access-Control-Expose-Headers',
          'Content-Length, Content-Range, Accept-Ranges, Content-Type'
        );

        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.end();
          return;
        }

        const parsed = new URL(rawUrl, 'http://localhost');

        if (parsed.pathname === '/api/search') {
          const q = (parsed.searchParams.get('q') || '').trim();
          if (!q) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Missing q parameter' }));
            return;
          }
          const results = await searchTracksAcrossProviders(q);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(results));
          return;
        }

        if (parsed.pathname === '/api/stream') {
          const id = (parsed.searchParams.get('id') || parsed.searchParams.get('v') || '').trim();
          const q = (parsed.searchParams.get('q') || '').trim();
          const proxy =
            parsed.searchParams.get('proxy') === '1' ||
            parsed.searchParams.get('proxy') === 'true';

          if (!id && !q) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Missing id or q parameter' }));
            return;
          }

          const resolved = await resolveStreamAcrossProviders(id, q);
          if (!resolved) {
            res.statusCode = 502;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'No audio stream available' }));
            return;
          }

          if (proxy) {
            const headers: Record<string, string> = {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            };
            if (typeof req.headers.range === 'string') {
              headers.Range = req.headers.range;
            }
            const upstream = await fetch(resolved.url, {
              method: req.method === 'HEAD' ? 'HEAD' : 'GET',
              headers,
              redirect: 'follow',
            });
            res.statusCode = upstream.status;
            res.setHeader(
              'Content-Type',
              upstream.headers.get('content-type') || resolved.mimeType || 'audio/mp4'
            );
            res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
            const cl = upstream.headers.get('content-length');
            const cr = upstream.headers.get('content-range');
            if (cl) res.setHeader('Content-Length', cl);
            if (cr) res.setHeader('Content-Range', cr);

            if (req.method === 'HEAD' || !upstream.body) {
              res.end();
              return;
            }
            Readable.fromWeb(upstream.body as Parameters<typeof Readable.fromWeb>[0]).pipe(res);
            return;
          }

          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(resolved));
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), vibeLocalApiPlugin()],
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
