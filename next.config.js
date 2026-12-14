export default {
  turbopack: { root: process.cwd() },
  // webslm is browser-only; keep it out of the server bundle.
  serverExternalPackages: ['webslm']
}
