// I6: the component instance that owns an element's template, with real Vue 3 and templates instrumented
// by the real adapter (Passe's PageHeader renders `{{ title }}` in an <h1> that is not its root).
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, defineComponent, type App, type Component } from 'vue';
import { parse } from '@vue/compiler-sfc';
import { instrumentSfc } from '../../adapter-vue/src/index.js';
import { inspect } from '../src/inspect.js';

function sfc(file: string, template: string, extra: Record<string, unknown> = {}, components: Record<string, Component> = {}) {
  const r = instrumentSfc(`<template>${template}</template>`, `/p/src/${file}`, '/p')!;
  const content = parse(r.code).descriptor.template!.content;
  const idOf = (tag: string) => r.entries.find((e) => e.tag === tag)!.id;
  return { component: defineComponent({ name: file.replace('.vue', ''), components, template: content, ...extra }), idOf };
}

let app: App | undefined;
afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.innerHTML = '';
});

function mount(root: Component) {
  const host = document.createElement('div');
  document.body.append(host);
  app = createApp(root);
  app.config.warnHandler = () => {};
  app.mount(host);
  return host;
}

describe('inspect().owner', () => {
  const header = sfc(
    'PageHeader.vue',
    '<header class="page-header"><div class="page-header__text"><h1 class="page-header__title">{{ title }}</h1></div></header>',
    { props: { title: { type: String, required: true } } },
  );
  const page = sfc('Orders.vue', '<main><PageHeader title="Pedidos" /></main>', {}, { PageHeader: header.component });

  it('a non-root <h1> reports PageHeader and the id of its use in the page', () => {
    const host = mount(page.component);
    const data = inspect(host.querySelector('h1')!);
    expect(data.components).toEqual([]);
    expect(data.owner).toEqual({
      id: page.idOf('PageHeader'),
      name: 'PageHeader',
      props: [{ name: 'title', type: 'string', required: true, value: 'Pedidos' }],
    });
  });

  it('a nested root (Outer > Inner) is owned by Inner, through its own use site in Outer', () => {
    const inner = sfc('Inner.vue', '<div class="inner">{{ label }}</div>', { props: { label: String } });
    const outer = sfc('Outer.vue', '<Inner label="x" />', {}, { Inner: inner.component });
    const top = sfc('Top.vue', '<section><Outer /></section>', {}, { Outer: outer.component });
    const host = mount(top.component);
    const owner = inspect(host.querySelector('.inner')!).owner;
    expect(owner).toMatchObject({ id: outer.idOf('Inner'), name: 'Inner' });
  });

  it('an element of the root component (no use site) has no owner', () => {
    const host = mount(page.component);
    expect(inspect(host.querySelector('main')!).owner).toBeNull();
  });

  it('without Vue internals (production build) there is no owner', () => {
    document.body.innerHTML = '<h1>x</h1>';
    expect(inspect(document.querySelector('h1')!).owner).toBeNull();
  });
});
