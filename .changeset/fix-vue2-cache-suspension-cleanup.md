---
'@web-widget/vue2': patch
---

Clean up the discarded Vue 2 root instance on cache suspension, suppress secondary render errors when `setup` throws a loading promise, preserve hydration props across retries, and expose live `context.recovering` state.
