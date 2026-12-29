// Zero-dependency Node.js HTTP API + Static Web MVP server for CN LoL match history.
// Run: node server/api-server.mjs (defaults to http://127.0.0.1:3080)

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadLocalEnv } from './env.mjs';
import { LolDataService } from './service.mjs';
import { generatePlayerRoast } from './roast.mjs';

loadLocalEnv();

const WEB_ROOT = new URL('../web/', import.meta.url);

const STATIC_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.json': 'application/json; charset=utf-8',
};

const CODE_TO_STATUS = {
  INVALID_PARAM: 400,
  PRIVATE: 403,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  AUTH_EXPIRED: 503,
  CAPTCHA_REQUIRED: 503,
  UPSTREAM_INCOMPLETE: 502,
  UPSTREAM_ERROR: 502,
};

function createRateLimiter({ maxPerMinute = 30 } = {}) {
  const hits = new Map();
  return ip => {
    const now = Date.now();
    const cutoff = now - 60_000;
    const list = (hits.get(ip) || []).filter(t => t > cutoff);
    if (list.length >= maxPerMinute) {
      hits.set(ip, list);
      return false;
    }
    list.push(now);
    hits.set(ip, list);
    if (hits.size > 2000) {
      for (const [k, v] of hits) {
        if (!v.some(t => t > cutoff)) hits.delete(k);
      }
    }
    return true;
  };
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function tryServeStatic(res, pathname) {
  let rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  // Reject traversal or unexpected characters
  if (!/^[a-zA-Z0-9._/-]+$/.test(rel) || rel.includes('..')) return false;
  const ext = extname(rel).toLowerCase();
  const mime = STATIC_MIME[ext];
  if (!mime) return false;
  try {
    const data = await readFile(new URL(rel, WEB_ROOT));
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': ext === '.html' ? 'no-cache' : ext === '.woff2' ? 'public, max-age=86400, immutable' : 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(data);
    return true;
  } catch {
    return false;
  }
}

export function createApiServer({
  service = new LolDataService(),
  maxPerMinute = 30,
} = {}) {
  const allowIp = createRateLimiter({ maxPerMinute });

  return http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }

    if (req.method !== 'GET') {
      sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: '仅支持 GET 请求' });
      return;
    }

    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const path = url.pathname;

    // Serve web MVP static assets for non-API routes
    if (!path.startsWith('/api/')) {
      const served = await tryServeStatic(res, path);
      if (served) return;
      // Fallback to SPA entry if asking for a clean route without extension
      if (!path.includes('.')) {
        const fallback = await tryServeStatic(res, '/');
        if (fallback) return;
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    // Health and regions endpoints are lightweight metadata and bypass rate limit
    if (path === '/api/health') {
      sendJson(res, 200, {
        ok: true,
        ...service.getStatus(),
        llm: {
          enabled: Boolean(process.env.LLM_API_KEY || process.env.OPENAI_API_KEY),
          model: process.env.LLM_MODEL || process.env.OPENAI_MODEL || 'deepseek-chat',
        },
      });
      return;
    }
    if (path === '/api/regions') {
      sendJson(res, 200, { ok: true, regions: service.getRegions() });
      return;
    }

    const ip = req.socket.remoteAddress || 'unknown';
    if (!allowIp(ip)) {
      sendJson(res, 429, { ok: false, code: 'RATE_LIMITED', error: '请求过于频繁，请稍后再试' });
      return;
    }

    try {
      if (path === '/api/player') {
        const riotId = url.searchParams.get('id') || url.searchParams.get('riotId') || '';
        const region = url.searchParams.get('region') || url.searchParams.get('areaId') || 'NJ100';
        const count = Number(url.searchParams.get('count') || 20);
        const mode = url.searchParams.get('mode') || '';
        const refresh = ['1', 'true'].includes(url.searchParams.get('refresh'));
        const source = url.searchParams.get('source') || 'auto';

        const data = await service.getPlayer({ riotId, region, count, mode, refresh, source });
        sendJson(res, 200, { ok: true, ...data });
        return;
      }

      if (path === '/api/match') {
        const gameId = url.searchParams.get('gameId') || '';
        const openId = url.searchParams.get('openId') || '';
        const areaId = url.searchParams.get('areaId') || '';
        const region = url.searchParams.get('region') || 'NJ100';
        const riotId = url.searchParams.get('id') || url.searchParams.get('riotId') || '';
        const index = Number(url.searchParams.get('index') || 0);
        const source = url.searchParams.get('source') || 'auto';

        const data = await service.getMatchDetail({
          gameId,
          openId,
          areaId: areaId ? Number(areaId) : undefined,
          region,
          riotId,
          index,
          source,
        });
        sendJson(res, 200, { ok: true, ...data });
        return;
      }

      if (path === '/api/companions') {
        const riotId = url.searchParams.get('id') || url.searchParams.get('riotId') || '';
        const region = url.searchParams.get('region') || url.searchParams.get('areaId') || 'NJ100';
        const scan = Number(url.searchParams.get('scan') || 10);
        const rankedOnly = url.searchParams.get('rankedOnly') !== '0';
        const source = url.searchParams.get('source') || 'auto';

        const data = await service.scanCompanions({ riotId, region, scan, rankedOnly, source });
        sendJson(res, 200, { ok: true, ...data });
        return;
      }

      if (path === '/api/dna') {
        const riotId = url.searchParams.get('id') || url.searchParams.get('riotId') || '';
        const region = url.searchParams.get('region') || url.searchParams.get('areaId') || 'NJ100';
        const scan = Number(url.searchParams.get('scan') || 20);
        const rankedOnly = url.searchParams.get('rankedOnly') !== '0';
        const source = url.searchParams.get('source') || 'auto';

        const data = await service.getPlayerDna({ riotId, region, scan, rankedOnly, source });
        sendJson(res, 200, { ok: true, dna: data });
        return;
      }

      if (path === '/api/roast') {
        const riotId = url.searchParams.get('id') || url.searchParams.get('riotId') || '';
        const region = url.searchParams.get('region') || url.searchParams.get('areaId') || 'NJ100';
        const count = Number(url.searchParams.get('count') || 20);
        const style = url.searchParams.get('style') || 'tieba';
        const seed = Number(url.searchParams.get('seed') || 0);
        const source = url.searchParams.get('source') || 'auto';

        const playerData = await service.getPlayer({ riotId, region, count, source });
        const roast = await generatePlayerRoast(playerData, { style, seed });
        sendJson(res, 200, { ok: true, roast });
        return;
      }

      sendJson(res, 404, {
        ok: false,
        code: 'NOT_FOUND',
        error: '未知路径',
        endpoints: ['/api/health', '/api/regions', '/api/player', '/api/match', '/api/companions', '/api/dna', '/api/roast'],
      });
    } catch (err) {
      const code = err.code || 'INTERNAL_ERROR';
      const status = CODE_TO_STATUS[code] || 500;
      sendJson(res, status, { ok: false, code, error: err.message || '服务端错误' });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3080);
  const host = process.env.HOST || '127.0.0.1';
  const server = createApiServer();
  server.listen(port, host, () => {
    console.log(`LOL 战绩观测台已启动: http://${host}:${port}`);
    console.log('API: /api/health, /api/regions, /api/player, /api/match');
  });
}
