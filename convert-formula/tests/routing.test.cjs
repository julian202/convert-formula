'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { test, before, after } = require('node:test');
const root = path.resolve(__dirname, '../FilesToDeploy');
const pages = require(path.join(root, 'page-routes.json'));
const { handleRequest } = require(path.join(root, 'server.cjs'));
const yaml = fs.readFileSync(path.join(root, 'app.yaml'), 'utf8');

// Read the plain scalar handlers used by this app. This exercises their actual
// order and regexes locally; app.yaml is also validated with the gcloud parser.
const handlers = yaml.split(/^- url: /m).slice(1).map(block => {
  const [url, ...lines] = block.split(/\r?\n/);
  const handler = { url };
  for (const line of lines) {
    const field = line.match(/^  ([a-z_]+): (.*?)\s*$/);
    if (field) handler[field[1]] = field[2];
  }
  return handler;
});

function matchHandler(pathname) {
  return handlers.find(handler => handler.static_dir
    ? pathname.startsWith(handler.url + '/') || pathname === handler.url
    : new RegExp('^' + handler.url).test(pathname));
}

function staticFile(handler, pathname) {
  return path.join(root, handler.static_dir
    ? handler.static_dir + pathname.slice(handler.url.length)
    : handler.static_files);
}

let server;
let origin;
before(async () => {
  // Simulate App Engine's static routing in front of the real fallback handler.
  server = http.createServer((req, res) => {
    const pathname = req.url.split('?')[0];
    const handler = matchHandler(pathname);
    if (handler.script === 'auto') return handleRequest(req, res);
    const file = staticFile(handler, pathname);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { 'Content-Type': handler.mime_type || 'application/octet-stream' });
    res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
});

const request = (url, options = {}) => fetch(origin + url, { redirect: 'manual', ...options });

test('all 47 sitemap pages retain exact static handlers and matching canonicals', async () => {
  const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
  const sitemapPaths = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => new URL(match[1]).pathname);
  assert.equal(sitemapPaths.length, 47);
  assert.deepEqual(sitemapPaths.sort(), Object.keys(pages).sort());
  assert.equal(handlers.filter(handler => handler.static_files?.endsWith('.htm')).length, 47);
  for (const [canonical, file] of Object.entries(pages)) {
    const handler = matchHandler(canonical);
    assert.equal(handler.static_files, file, canonical);
    assert.ok(handler.url.endsWith('$'), canonical);
    const response = await request(canonical + '?utm_source=check');
    assert.equal(response.status, 200, canonical);
    const html = await response.text();
    const target = html.match(/<link\s+rel="canonical"\s+href="([^"]+)"/)[1];
    assert.equal(new URL(target).pathname, canonical);
  }
});

test('duplicate URLs permanently redirect directly to the correct page and language', async () => {
  let count = 0;
  for (const [canonical, file] of Object.entries(pages)) {
    const base = canonical === '/' ? '' : canonical;
    const aliases = new Set([base + '/index.htm', base + '/index.html', '/' + file]);
    if (base) aliases.add(base + '/');
    for (const alias of aliases) {
      assert.equal(matchHandler(alias).script, 'auto', alias);
      const response = await request(alias + '?utm_source=old%20link&value=10&value=20');
      assert.equal(response.status, 301, alias);
      assert.equal(response.headers.get('location'), canonical + '?utm_source=old%20link&value=10&value=20', alias);
      assert.equal(matchHandler(canonical).static_files, file, `Redirect must terminate at ${canonical}`);
      count++;
    }
  }
  assert.ok(count > 180);
});

test('the old wavenumber address redirects without breaking bookmarked query strings', async () => {
  for (const suffix of ['', '/', '/index.htm', '/index.html']) {
    const response = await request('/wavenumber' + suffix + '?unit=nm');
    assert.equal(response.status, 301);
    assert.equal(response.headers.get('location'), '/wavenumber-wavelength?unit=nm');
  }
});

test('unknown pages and arbitrary calculator suffixes return a genuine 404', async () => {
  const missing = [
    '/seo-audit-missing-page', '/kw-mA', '/index.htm.bak', '/app.yaml', '/server.cjs',
    '/package.json', '/page-routes.json', '/ads.txt-extra', '/robotsXtxt',
    '/stylesV3Xcss', '/static/ah-wh/index_test.htm', '/static/unknown/index.htm',
    '/wavenumber-nonsense', '/wavenumber/extra', '/health-insurance-plan-comparison/missing',
    '/ah-wh/pt', '/ah-wh/evil.example', '/ah-wh/%0d%0aLocation:evil',
  ];
  for (const canonical of Object.keys(pages).filter(url => url !== '/')) {
    missing.push(canonical + '-missing', canonical + '/missing', canonical + '/index.htm/extra');
  }
  for (const url of missing) {
    const response = await request(url);
    assert.equal(response.status, 404, url);
    assert.equal(response.headers.get('location'), null, url);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex', url);
    assert.match(await response.text(), /<h1>Page not found<\/h1>/, url);
  }
});

test('HEAD has the same redirect or 404 status with no response body', async () => {
  for (const [url, status] of [['/ah-wh/', 301], ['/missing-page', 404]]) {
    const response = await request(url, { method: 'HEAD' });
    assert.equal(response.status, status);
    assert.equal(await response.text(), '');
  }
});

test('fallback does not redirect unsupported methods or turn query values into destinations', async () => {
  const post = await request('/ah-wh/', { method: 'POST', body: 'value=10' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET, HEAD');
  const query = '?next=https://example.com&x=%0D%0ALocation%3Aevil';
  const response = await request('/ah-wh/' + query);
  assert.equal(response.status, 301);
  assert.equal(response.headers.get('location'), '/ah-wh' + query);
});

test('rendering assets, ads.txt, robots.txt and sitemap.xml remain available', async () => {
  const resources = [
    '/styles.css', '/stylesV3.css', '/favicon.ico',
    '/ads.txt', '/robots.txt', '/sitemap.xml',
    '/static/health-insurance-plan-comparison/styles.css',
    '/static/health-insurance-plan-comparison/calculator.js',
    '/static/wavenumber-wavelength/formula1.svg',
    '/static/wavenumber-wavelength/formula2.svg',
    '/gears/GearEnglish.png', '/gears/GearSpanish.png', '/a-v-w/boscSm.jpg',
  ];
  for (const url of resources) {
    const response = await request(url + '?v=1');
    assert.equal(response.status, 200, url);
    assert.ok((await response.arrayBuffer()).byteLength > 0, url);
  }
  assert.equal(matchHandler('/a-v-w/boscSm.jpg').mime_type, 'image/jpeg');
  const missing = await request('/static/nonexistent.css');
  assert.equal(missing.status, 404);
});

test('public pages link directly to existing pages and resources', () => {
  for (const [canonical, file] of Object.entries(pages)) {
    const html = fs.readFileSync(path.join(root, file), 'utf8');
    for (const match of html.matchAll(/<(?:a|link|script|img)\b[^>]*?\b(?:href|src)=["']([^"']+)["']/gi)) {
      const url = new URL(match[1].replaceAll('&amp;', '&'), 'https://convert-formula.com' + canonical);
      if (url.origin !== 'https://convert-formula.com') continue;
      const handler = matchHandler(url.pathname);
      assert.ok(handler && !handler.script, `${canonical} links to noncanonical or missing ${url.pathname}`);
      const resource = staticFile(handler, url.pathname);
      assert.ok(fs.existsSync(resource) && fs.statSync(resource).isFile(), `${canonical}: ${url.pathname}`);
    }
  }
  const sidebar = fs.readFileSync(path.join(root, 'static/a-ma/index.htm'), 'utf8');
  assert.doesNotMatch(sidebar, /kw-mA/);
  assert.match(sidebar, /href="https:\/\/convert-formula.com\/a-v-w"[^>]*>Watts, Amps and Volts<\/a>/);
});

test('all HTTPS upgrades are permanent and the runtime has a valid entrypoint', () => {
  for (const handler of handlers) {
    assert.equal(handler.secure, 'always', handler.url);
    assert.equal(handler.redirect_http_response_code, '301', handler.url);
  }
  assert.match(yaml, /^runtime: nodejs22/m);
  const pkg = require(path.join(root, 'package.json'));
  assert.equal(pkg.scripts.start, 'node server.cjs');
  assert.equal(pkg.engines.node, '22.x');
});
