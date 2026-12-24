#!/usr/bin/env node
import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || '127.0.0.1';

const UA_MOBILE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const ALLOWED_LINK_HOSTS = ['douyin.com', 'iesdouyin.com'];
const TOKEN_TTL_MS = 30 * 60 * 1000;
const MAX_BODY_BYTES = 16 * 1024;
const MAX_REDIRECT_HOPS = 6;

// 允许 GitHub Pages 站点和 file:// 页面跨域调用本机服务
const ALLOWED_ORIGINS = new Set([
  'https://rimagination.github.io',
  'http://localhost:8787',
  'http://127.0.0.1:8787',
]);

const ASSETS_DIR = path.join(__dirname, 'assets');
const STATIC_TYPES = {
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
};

class UserError extends Error {}
class UpstreamError extends Error {}

const tokens = new Map();

function isAllowedHost(hostname) {
  const h = hostname.toLowerCase();
  return ALLOWED_LINK_HOSTS.some((d) => h === d || h.endsWith('.' + d));
}

function extractFirstAllowedUrl(text) {
  const str = String(text);
  const withScheme = str.match(/https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]+/g) || [];
  const bare = withScheme.length ? [] : str.match(/v\.douyin\.com\/[A-Za-z0-9_-]+\/?/g) || [];
  for (const raw of [...withScheme, ...bare.map((b) => 'https://' + b)]) {
    const trimmed = raw.replace(/[.,;:!?'")\]}]+$/, '');
    try {
      const parsed = new URL(trimmed);
      if (isAllowedHost(parsed.hostname)) return parsed.href;
    } catch {
      // ignore malformed candidate
    }
  }
  return null;
}

function extractAwemeId(urlStr) {
  let u;
  try {
    u = new URL(urlStr);
  } catch {
    return null;
  }
  const patterns = [/\/video\/(\d{6,})/, /\/note\/(\d{6,})/, /\/gallery\/(\d{6,})/, /\/slides\/(\d{6,})/];
  for (const re of patterns) {
    const m = u.pathname.match(re);
    if (m) return m[1];
  }
  const modal = u.searchParams.get('modal_id');
  if (modal && /^\d{6,}$/.test(modal)) return modal;
  return null;
}

async function resolveShortLink(startUrl) {
  let current = startUrl;
  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop++) {
    let resp;
    try {
      resp = await fetch(current, {
        redirect: 'manual',
        headers: { 'user-agent': UA_MOBILE, accept: 'text/html,application/xhtml+xml,*/*' },
        signal: AbortSignal.timeout(15000),
      });
    } catch (e) {
      throw new UpstreamError('短链解析失败：' + e.message);
    }
    const loc = resp.headers.get('location');
    if (resp.status >= 300 && resp.status < 400 && loc) {
      let next;
      try {
        next = new URL(loc, current);
      } catch {
        throw new UpstreamError('短链跳转地址无法解析');
      }
      if (!isAllowedHost(next.hostname)) {
        throw new UserError('短链跳到了不受支持的域名：' + next.hostname);
      }
      current = next.href;
      if (extractAwemeId(current)) return current;
      continue;
    }
    return current;
  }
  return current;
}

async function fetchShareItem(awemeId) {
  const pages = [
    `https://www.iesdouyin.com/share/video/${awemeId}`,
    `https://www.iesdouyin.com/share/note/${awemeId}`,
  ];
  let lastErr = '获取分享页失败';
  for (const url of pages) {
    let resp;
    try {
      resp = await fetch(url, {
        redirect: 'follow',
        headers: {
          'user-agent': UA_MOBILE,
          accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
          'accept-language': 'zh-CN,zh;q=0.9',
        },
        signal: AbortSignal.timeout(20000),
      });
    } catch (e) {
      lastErr = '获取分享页失败：' + e.message;
      continue;
    }
    if (!resp.ok) {
      lastErr = `分享页返回 HTTP ${resp.status}`;
      continue;
    }
    const html = await resp.text();
    const m = html.match(/window\._ROUTER_DATA\s*=\s*([\s\S]*?)<\/script>/);
    if (!m) {
      lastErr = '分享页里没有找到作品数据';
      continue;
    }
    let data;
    try {
      data = JSON.parse(m[1].trim());
    } catch {
      lastErr = '分享页数据解析失败';
      continue;
    }
    let info = null;
    for (const v of Object.values(data.loaderData || {})) {
      if (v && v.videoInfoRes) {
        info = v.videoInfoRes;
        break;
      }
    }
    if (!info) {
      lastErr = '分享页里没有作品信息';
      continue;
    }
    if (info.filter_detail) {
      throw new UserError('作品不可见：' + (info.filter_detail.detail_msg || '可能已删除或受限'));
    }
    const item = (info.item_list || [])[0];
    if (!item) {
      const rejected = Array.isArray(info.filter_list) && info.filter_list[0];
      if (rejected) {
        throw new UserError(
          '作品不可见：' + (rejected.detail_msg || rejected.notice || rejected.filter_reason || '可能已删除或受限')
        );
      }
      lastErr = '分享页没有返回作品数据';
      continue;
    }
    return item;
  }
  throw new UpstreamError(lastErr);
}

function cleanMediaUrl(raw) {
  return raw.replace('playwm', 'play').replace(/^http:\/\//, 'https://');
}

function pickVideoUrl(item) {
  const video = item.video || {};
  const firstUrl = (addr) => (addr && Array.isArray(addr.url_list) && addr.url_list[0]) || null;
  const tiers = (Array.isArray(video.bit_rate) ? video.bit_rate : [])
    .filter((b) => b && firstUrl(b.play_addr))
    .sort((a, b) => (b.bit_rate || 0) - (a.bit_rate || 0));
  const best = tiers.find((b) => !b.is_h265) || tiers[0] || null;
  const raw = firstUrl(best && best.play_addr) || firstUrl(video.play_addr);
  return raw ? cleanMediaUrl(raw) : null;
}

function extractImages(item) {
  const images = Array.isArray(item.images) ? item.images : [];
  return images
    .map((img) => {
      if (!img) return null;
      const urls = Array.isArray(img.url_list) ? img.url_list : [];
      const raw = urls.find((u) => /^https?:\/\//.test(u));
      return raw ? raw.replace(/^http:\/\//, 'https://') : null;
    })
    .filter(Boolean);
}

function safeName(s, fallback) {
  const cleaned = String(s || '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .trim();
  return cleaned || fallback;
}

function extFromUrl(u, fallback) {
  try {
    const m = new URL(u).pathname.toLowerCase().match(/\.(jpe?g|png|webp|heic|gif)$/);
    if (m) return m[1] === 'jpeg' ? '.jpg' : '.' + m[1];
  } catch {
    // fall through
  }
  return fallback;
}

function registerToken(url, name, kind) {
  const token = randomBytes(12).toString('hex');
  tokens.set(token, { url, name, kind, expires: Date.now() + TOKEN_TTL_MS });
  return `/api/file?t=${token}`;
}

async function resolveShareText(text) {
  const url = extractFirstAllowedUrl(text);
  if (!url) {
    throw new UserError('文本里没有找到抖音链接（支持 v.douyin.com、www.douyin.com、iesdouyin.com）');
  }
  const finalUrl = extractAwemeId(url) ? url : await resolveShortLink(url);
  const awemeId = extractAwemeId(finalUrl);
  if (!awemeId) {
    let host = '';
    try {
      host = new URL(finalUrl).hostname.toLowerCase();
    } catch {
      // ignore
    }
    if (host === 'douyin.com' || host === 'www.douyin.com' || host === 'm.douyin.com') {
      throw new UserError(
        '短链没有指向作品页（跳到了抖音首页）：可能链接已失效，或短链字符不完整（注意区分 l / I / 1）。请从抖音「分享 → 复制链接」重新复制'
      );
    }
    throw new UserError('这个链接里没有作品 ID，目前只支持单个视频/图集作品链接');
  }
  const item = await fetchShareItem(awemeId);
  const title = (typeof item.desc === 'string' && item.desc.trim()) || `douyin_${awemeId}`;
  const baseName = safeName(title, `douyin_${awemeId}`);

  const media = [];
  const videoUrl = pickVideoUrl(item);
  if (videoUrl) {
    const name = baseName + '.mp4';
    media.push({ kind: 'video', name, url: registerToken(videoUrl, name, 'video') });
  }
  extractImages(item).forEach((imgUrl, i) => {
    const name = `${baseName}_${String(i + 1).padStart(2, '0')}${extFromUrl(imgUrl, '.jpg')}`;
    media.push({ kind: 'image', name, url: registerToken(imgUrl, name, 'image') });
  });
  if (!media.length) {
    throw new UserError('分享页里没有找到可下载的视频或图片');
  }

  const coverRaw =
    item.video?.cover?.url_list?.[0] || item.video?.origin_cover?.url_list?.[0] || null;
  const cover = coverRaw
    ? registerToken(
        coverRaw.replace(/^http:\/\//, 'https://'),
        `${baseName}_cover${extFromUrl(coverRaw, '.jpg')}`,
        'cover'
      )
    : null;

  return {
    aweme_id: awemeId,
    title,
    author: item.author?.nickname || '',
    duration_ms: item.video?.duration || 0,
    width: item.video?.width || 0,
    height: item.video?.height || 0,
    cover,
    media,
  };
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let failed = false;
    const chunks = [];
    req.on('data', (chunk) => {
      if (failed) return;
      size += chunk.length;
      if (size > limit) {
        failed = true;
        reject(new UserError('请求内容过大'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!failed) resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

function contentDisposition(name) {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

async function handleParse(req, res) {
  let payload;
  try {
    payload = JSON.parse(await readBody(req, MAX_BODY_BYTES));
  } catch (e) {
    if (e instanceof UserError) throw e;
    throw new UserError('请求格式不是合法的 JSON');
  }
  const text = typeof payload?.text === 'string' ? payload.text : '';
  if (!text.trim()) throw new UserError('请粘贴抖音分享文案或链接');
  const data = await resolveShareText(text);
  sendJson(res, 200, { ok: true, data });
}

async function handleFile(req, res, token) {
  const now = Date.now();
  for (const [k, v] of tokens) {
    if (v.expires < now) tokens.delete(k);
  }
  const entry = tokens.get(token);
  if (!entry) {
    sendJson(res, 404, { ok: false, error: '下载链接已过期，请重新解析' });
    return;
  }

  const controller = new AbortController();
  res.on('close', () => controller.abort());
  const headers = { 'user-agent': UA_MOBILE };
  if (req.headers.range) headers.range = req.headers.range;

  let upstream;
  try {
    upstream = await fetch(entry.url, { headers, redirect: 'follow', signal: controller.signal });
  } catch (e) {
    if (!res.headersSent) sendJson(res, 502, { ok: false, error: '获取上游流失败：' + e.message });
    return;
  }
  if (!upstream.ok || !upstream.body) {
    if (!res.headersSent) sendJson(res, 502, { ok: false, error: `上游返回 HTTP ${upstream.status}` });
    return;
  }

  const out = {
    'content-type': upstream.headers.get('content-type') || 'application/octet-stream',
    'accept-ranges': 'bytes',
    'content-disposition': contentDisposition(entry.name),
    'cache-control': 'no-store',
  };
  const len = upstream.headers.get('content-length');
  const range = upstream.headers.get('content-range');
  if (len) out['content-length'] = len;
  if (range) out['content-range'] = range;
  res.writeHead(upstream.status, out);

  if (req.method === 'HEAD') {
    res.end();
    upstream.body.cancel().catch(() => {});
    return;
  }
  try {
    await pipeline(Readable.fromWeb(upstream.body), res);
  } catch {
    // client aborted or upstream failed mid-stream
  }
}

async function serveHtml(res, name) {
  const html = await readFile(path.join(__dirname, name));
  res.writeHead(200, {
    'content-type': 'text/html; charset=utf-8',
    'content-length': html.length,
    'cache-control': 'no-store',
  });
  res.end(html);
}

async function serveAsset(res, rel) {
  let name;
  try {
    name = decodeURIComponent(rel);
  } catch {
    sendJson(res, 404, { ok: false, error: 'Not Found' });
    return;
  }
  const filePath = path.resolve(ASSETS_DIR, name);
  const type = STATIC_TYPES[path.extname(filePath).toLowerCase()];
  if (!type || !filePath.startsWith(ASSETS_DIR + path.sep)) {
    sendJson(res, 404, { ok: false, error: 'Not Found' });
    return;
  }
  try {
    const data = await readFile(filePath);
    res.writeHead(200, {
      'content-type': type,
      'content-length': data.length,
      'cache-control': 'public, max-age=3600',
    });
    res.end(data);
  } catch {
    sendJson(res, 404, { ok: false, error: 'Not Found' });
  }
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  if (origin && (ALLOWED_ORIGINS.has(origin) || origin === 'null')) {
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('access-control-allow-methods', 'GET, HEAD, POST, OPTIONS');
    res.setHeader('access-control-allow-headers', 'content-type');
    res.setHeader('vary', 'Origin');
    if (req.headers['access-control-request-private-network'] === 'true') {
      res.setHeader('access-control-allow-private-network', 'true');
    }
  }
  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    const u = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && (u.pathname === '/' || u.pathname === '/index.html')) {
      await serveHtml(res, 'index.html');
      return;
    }
    if (req.method === 'GET' && u.pathname === '/skill.html') {
      await serveHtml(res, 'skill.html');
      return;
    }
    if (req.method === 'GET' && u.pathname === '/api/ping') {
      sendJson(res, 200, { ok: true, name: 'dy-note-dl' });
      return;
    }
    if (req.method === 'GET' && u.pathname.startsWith('/assets/')) {
      await serveAsset(res, u.pathname.slice('/assets/'.length));
      return;
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && u.pathname === '/api/file') {
      await handleFile(req, res, u.searchParams.get('t') || '');
      return;
    }
    if (req.method === 'POST' && u.pathname === '/api/parse') {
      await handleParse(req, res);
      return;
    }
    if (u.pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    sendJson(res, 404, { ok: false, error: 'Not Found' });
  } catch (e) {
    const status = e instanceof UserError ? 400 : e instanceof UpstreamError ? 502 : 500;
    if (!res.headersSent) {
      sendJson(res, status, { ok: false, error: e.message || '服务器内部错误' });
    } else {
      res.destroy();
    }
    if (status === 500) console.error(e);
  }
});

server.listen(PORT, HOST, () => {
  const url = `http://localhost:${PORT}`;
  console.log(`DyNote 抖音下载已启动：${url}`);
  if (process.env.OPEN_BROWSER === '1') {
    const [cmd, args] =
      process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', url]]
        : process.platform === 'darwin'
          ? ['open', [url]]
          : ['xdg-open', [url]];
    try {
      spawn(cmd, args, { stdio: 'ignore', detached: true }).unref();
    } catch {
      // 打不开浏览器时手动访问网址即可
    }
  }
});
