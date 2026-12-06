'use strict';

const http = require('node:http');
const pages = require('./page-routes.json');

// Keep this map aligned with the canonical static handlers in app.yaml.
// App Engine serves those pages directly; this app handles only aliases and 404s.
const redirects = new Map();
for (const [canonical, file] of Object.entries(pages)) {
  const base = canonical === '/' ? '' : canonical;
  if (base) redirects.set(base + '/', canonical);
  redirects.set(base + '/index.htm', canonical);
  redirects.set(base + '/index.html', canonical);
  redirects.set('/' + file, canonical);
}
for (const suffix of ['', '/', '/index.htm', '/index.html']) {
  redirects.set('/wavenumber' + suffix, '/wavenumber-wavelength');
}

// Retain the legacy Spanish URL without creating a second indexable page.
for (const suffix of ['', '/', '/index.htm', '/index.html']) {
  redirects.set('/mah-wh/sp' + suffix, '/mah-wh/es');
}

const notFound = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>Page not found | Convert Formula</title>
  <style>
    body { margin: 0; font: 18px/1.6 Arial, sans-serif; color: #222; }
    header { padding: 20px; background: #009688; color: white; }
    header a { color: inherit; text-decoration: none; }
    main { max-width: 640px; margin: 48px auto; padding: 0 20px; }
    h1 { font-size: 32px; line-height: 1.2; }
    main a { color: #00796b; }
  </style>
</head>
<body>
  <header><a href="/">Convert-Formula.com</a></header>
  <main>
    <h1>Page not found</h1>
    <p>We couldn't find the page at this address.</p>
    <p><a href="/">Browse all calculators and conversions</a></p>
  </main>
</body>
</html>
`;

function handleRequest(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method not allowed');
    return;
  }

  // Match only explicit paths. Do not turn arbitrary suffixes into valid pages.
  const queryIndex = req.url.indexOf('?');
  const pathname = queryIndex < 0 ? req.url : req.url.slice(0, queryIndex);
  const query = queryIndex < 0 ? '' : req.url.slice(queryIndex);
  const canonical = redirects.get(pathname);
  if (canonical && canonical !== pathname) {
    // A relative Location keeps redirects on the current host (including previews).
    res.writeHead(301, { Location: canonical + query, 'Cache-Control': 'public, max-age=3600' });
    res.end();
    return;
  }

  res.writeHead(404, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(notFound),
    'Cache-Control': 'no-cache',
    'X-Robots-Tag': 'noindex',
  });
  res.end(req.method === 'HEAD' ? undefined : notFound);
}

if (require.main === module) {
  http.createServer(handleRequest).listen(process.env.PORT || 8080, '0.0.0.0');
}

module.exports = { handleRequest };
