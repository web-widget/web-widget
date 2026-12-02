import { describe, expect, test } from '@jest/globals';
import { hasRenderableExport } from './module-exports';

describe('hasRenderableExport', () => {
  test.each([
    'export default function Page() {}',
    'const Page = () => null; export default Page;',
    'const Page = () => null; export { Page as default };',
    "export { default } from './Page';",
    'export function fallback() {}',
    'const Fallback = () => null; export { Fallback as fallback };',
    "export { fallback } from './Fallback';",
  ])('accepts a default or fallback export: %s', async (code) => {
    await expect(hasRenderableExport(code, '/project/page.ts')).resolves.toBe(
      true
    );
  });

  test('rejects a route with non-renderable named exports only', async () => {
    await expect(
      hasRenderableExport(
        'export const handler = { GET() { return new Response(); } };',
        '/project/api@route.ts'
      )
    ).resolves.toBe(false);
  });
});
