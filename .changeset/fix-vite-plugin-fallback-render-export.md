---
'@web-widget/vite-plugin': patch
---

Treat `fallback` exports as renderable in `exportRenderPlugin` and `@web-widget:export-meta`, and only run `deriveExports` when a `default` export is present.
