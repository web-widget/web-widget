---
'@web-widget/vite-plugin': patch
---

Skip dev widget style environment setup in `importRenderPlugin`'s `configureServer` hook when `viteServer.config.mode === 'test'`.
