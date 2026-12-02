import { defineClientRender } from '@web-widget/helpers';
import { cacheProviderIsLoading } from '@web-widget/helpers/cache';
import type { Component } from 'vue';
import Vue from 'vue';
import type { CreateVueRenderOptions } from './types';

export { asReactWidget, toReact } from './components';
export type {
  Vue2WidgetContainerProps,
  Vue2WidgetFactory,
  VueWidgetComponent,
  WidgetContainerOptions,
} from './components';
import { createWidgetAdapter } from './components';

export const widget = createWidgetAdapter();

type EnhancedComponent = Component & {
  __name?: string;
};

function sanitizeComponentName(name: string): string {
  return name.replace('@', '-');
}

function clearContainerContent(container: Element | Node) {
  if ('innerHTML' in container) {
    container.innerHTML = '';
  }
}

export const createVueRender = ({
  onBeforeCreateApp = async () => ({}),
  onCreatedApp = async () => {},
  onPrefetchData,
}: CreateVueRenderOptions = {}) => {
  return defineClientRender<EnhancedComponent>(
    async (component, data, { recovering, container }) => {
      data = data ?? {};

      if (!component) {
        throw new TypeError(`Missing component.`);
      }

      if (!container) {
        throw new Error(`Missing container.`);
      }

      if (component.__name) {
        component.__name = sanitizeComponentName(component.__name);
      }

      let app: Vue | null;
      // Hydration state is consumed once, but its props belong to every retry.
      let mergedProps: Record<string, any> = data as any;
      const context = {
        data,
        get recovering() {
          return recovering;
        },
        container,
      }; // This is to be compatible with createVueRender's on*** lifecycle

      return {
        async mount() {
          let ssrRoot: Element | Node = container;

          if (recovering) {
            const vue2ssrAttrSelector = `[data-server-rendered="true"]`;
            const root =
              container.querySelector(vue2ssrAttrSelector) ||
              container.firstElementChild;
            const state = container.querySelector(
              'script[as=state]'
            ) as HTMLScriptElement | null;
            const stateContent = state
              ? JSON.parse(state.textContent as string)
              : onPrefetchData
                ? await onPrefetchData(context, component, data)
                : undefined;

            if (!root) {
              throw new Error(
                `No element found for hydration: ${vue2ssrAttrSelector}`
              );
            }

            ssrRoot = root;
            mergedProps = stateContent
              ? Object.assign(stateContent, data)
              : data;

            state?.remove();
          }

          let loading: unknown;
          app = new Vue({
            render(h) {
              return h(component, {
                props: mergedProps,
              });
            },
            errorCaptured: (err, vm, info) => {
              if (cacheProviderIsLoading(err)) {
                loading = err;
                if (info === 'setup') {
                  // Vue handles the thrown Promise but still renders this instance.
                  // Its setup bindings do not exist; only this discarded attempt
                  // renders an empty node, without mutating the shared component.
                  vm.$options.render = () => null as any;
                }
                return false;
              } else {
                throw err;
              }
            },
            ...(await onBeforeCreateApp(context, component, mergedProps)),
          });

          await onCreatedApp(app, context, component, mergedProps);

          if (recovering) {
            app.$mount(ssrRoot as Element, recovering);
          } else {
            container.appendChild(app.$mount().$el);
          }

          if (loading) {
            app.$destroy();
            app = null;
            recovering = false;
            clearContainerContent(container);
            // NOTE: Let the framework wait for the data to be ready before remounting.
            throw loading;
          }
        },

        async unmount() {
          app?.$destroy();
          clearContainerContent(container);
          app = null;
        },
      };
    }
  );
};

/**@deprecated Please use `createVueRender` instead.*/
export const defineVueRender = createVueRender;

export const render = createVueRender();
