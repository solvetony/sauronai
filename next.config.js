export default {
  turbopack: { root: process.cwd() },
  // webslm is browser-only; keep it out of the server bundle.
  serverExternalPackages: ['webslm'],
  // Local visual testing / LAN preview (Chrome reaches the app on 127.0.0.1).
  allowedDevOrigins: ['127.0.0.1', 'localhost', '172.20.0.4']
}
