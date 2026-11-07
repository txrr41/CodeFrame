// Mounts REAL Vue 3 (dev build, runtime template compiler) with templates instrumented by the real
// adapter, so the id model is checked against Vue's actual attribute fall-through, not a mock.
import { afterEach, describe, expect, it } from 'vitest';
import { createApp, defineComponent, type App, type Component } from 'vue';
import { parse } from '@vue/compiler-sfc';
import { instrumentSfc } from '../../adapter-vue/src/index.js';
import type { SourceEntry } from '@codeframe/core';
import { readIds } from '../src/ids.js';
import { buildTree } from '../src/tree.js';

function sfc(file: string, template: string, components: Record<string, Component> = {}) {
  const r = instrumentSfc(`<template>${template}</template>`, `/p/src/${file}`, '/p')!;
  const content = parse(r.code).descriptor.template!.content;
  const byTag = (tag: string) => r.entries.filter((e) => e.tag === tag);
  return { component: defineComponent({ name: file.replace('.vue', ''), components, template: content }), entries: r.entries, byTag };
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

describe('ids with real Vue (Page > Outer > Inner > div)', () => {
  const inner = sfc('Inner.vue', '<div class="inner"><span>x</span></div>');
  const outer = sfc('Outer.vue', '<Inner />', { Inner: inner.component });
  const page = sfc('Page.vue', '<section><Outer /></section>', { Outer: outer.component });
  const id = (e: SourceEntry[] | undefined) => e![0]!.id;

  const ownDiv = id(inner.byTag('div'));
  const useInner = id(outer.byTag('Inner'));
  const useOuter = id(page.byTag('Outer'));

  it('the root element keeps its own id and lists every use site, outermost first', () => {
    const host = mount(page.component);
    const div = host.querySelector('.inner')!;
    expect(readIds(div)).toEqual({ ownId: ownDiv, useIds: [useOuter, useInner] });
  });

  it('elements that are not component roots have no use ids', () => {
    const host = mount(page.component);
    expect(readIds(host.querySelector('span')!)).toEqual({ ownId: id(inner.byTag('span')), useIds: [] });
    expect(readIds(host.querySelector('section')!)).toEqual({ ownId: id(page.byTag('section')), useIds: [] });
  });

  it('gives the same answer without Vue dev internals (production build)', () => {
    const host = mount(page.component);
    const div = host.querySelector('.inner')!;
    const clone = div.cloneNode(false) as Element; // attributes only, no __vnode / __vueParentComponent
    expect(readIds(clone)).toEqual({ ownId: ownDiv, useIds: [useOuter, useInner] });
  });

  it('the tree has one node per element, with distinct use ids', () => {
    mount(page.component);
    const tree = buildTree(document.body);
    expect(tree).toHaveLength(1);
    const divNode = tree[0]!.children[0]!;
    expect(divNode).toMatchObject({ ownId: ownDiv, useIds: [useOuter, useInner] });
    expect(new Set(divNode.useIds).size).toBe(divNode.useIds.length);
  });
});
