import { afterEach, describe, expect, test } from 'vitest';
import Vue, { defineComponent, h, nextTick, ref, watchEffect } from 'vue';
import { createVueRender } from './adapter.client';

describe('createVueRender cache suspension handling', () => {
  const originalErrorHandler = Vue.config.errorHandler;

  afterEach(() => {
    Vue.config.errorHandler = originalErrorHandler;
  });

  test('preserves hydration props and updates context.recovering across retry after setup suspension', async () => {
    let ready = false;
    let resolveLoading!: () => void;
    const pending = new Promise<void>((resolve) => {
      resolveLoading = () => {
        ready = true;
        resolve();
      };
    });

    const vueErrors: Array<{ err: unknown; info: string }> = [];
    Vue.config.errorHandler = (err, _vm, info) => {
      vueErrors.push({ err, info });
    };

    const SharedComponent = defineComponent({
      props: {
        title: { type: String, required: true },
      },
      setup() {
        if (!ready) {
          throw pending;
        }
        return {
          status: { text: 'ready' },
        };
      },
      render() {
        return h('h1', `${this.title}:${(this as any).status.text}`);
      },
    });

    const observedRecovering: boolean[] = [];
    const createdApps: Vue[] = [];
    const render = createVueRender({
      async onBeforeCreateApp(context) {
        observedRecovering.push(context.recovering);
        return {};
      },
      async onCreatedApp(app) {
        createdApps.push(app);
      },
      onPrefetchData() {
        return { title: 'Hydrated Title' };
      },
    });

    const container = document.createElement('div');
    container.innerHTML = '<h1 data-server-rendered="true">Hydrated Title</h1>';

    const lifecycle = await render(
      SharedComponent,
      {},
      { recovering: true, container }
    );

    let thrown: unknown;
    try {
      await lifecycle.mount();
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBe(pending);
    expect(vueErrors).toEqual([]);
    expect(createdApps).toHaveLength(1);
    expect((createdApps[0] as any)._isDestroyed).toBe(true);
    expect(container.innerHTML).toBe('');

    resolveLoading();
    await pending;

    await lifecycle.mount();

    expect(vueErrors).toEqual([]);
    expect(observedRecovering).toEqual([true, false]);
    expect(createdApps).toHaveLength(2);
    expect((createdApps[1] as any)._isDestroyed).toBe(false);
    expect(container.textContent).toBe('Hydrated Title:ready');

    // Ensure the shared component definition was not mutated by the discarded attempt.
    const secondContainer = document.createElement('div');
    const secondLifecycle = await render(
      SharedComponent,
      { title: 'Second Instance' },
      { recovering: false, container: secondContainer }
    );
    await secondLifecycle.mount();
    expect(secondContainer.textContent).toBe('Second Instance:ready');

    await lifecycle.unmount();
    await secondLifecycle.unmount();
  });

  test('disposes reactive effects from a suspended attempt when destroying the discarded app', async () => {
    let attempts = 0;
    const pending = Promise.resolve();
    const tick = ref(0);
    const effectRuns: number[] = [];

    const Component = defineComponent({
      setup() {
        const attempt = ++attempts;
        watchEffect(() => {
          effectRuns.push(attempt * 100 + tick.value);
        });
        if (attempt === 1) {
          throw pending;
        }
        return {};
      },
      render() {
        return h('div', 'ok');
      },
    });

    const container = document.createElement('div');
    const render = createVueRender();
    const lifecycle = await render(
      Component,
      {},
      { recovering: false, container }
    );

    await expect(lifecycle.mount()).rejects.toBe(pending);

    effectRuns.length = 0;
    tick.value += 1;
    await nextTick();

    // The discarded attempt's watcher must not fire after destruction.
    expect(effectRuns).toEqual([]);

    await lifecycle.mount();
    expect(container.textContent).toBe('ok');

    effectRuns.length = 0;
    tick.value += 1;
    await nextTick();
    expect(effectRuns).toEqual([202]);

    await lifecycle.unmount();
  });

  test('continues propagating non-loading errors thrown in setup', async () => {
    const vueErrors: unknown[] = [];
    Vue.config.errorHandler = (err) => {
      vueErrors.push(err);
    };

    const Component = defineComponent({
      setup() {
        throw new Error('ordinary setup error');
      },
      render() {
        return h('div', 'never');
      },
    });

    const container = document.createElement('div');
    const render = createVueRender();
    const lifecycle = await render(
      Component,
      {},
      { recovering: false, container }
    );

    await lifecycle.mount();

    expect(
      vueErrors.some(
        (err) => err instanceof Error && err.message === 'ordinary setup error'
      )
    ).toBe(true);

    await lifecycle.unmount();
  });
});
