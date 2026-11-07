import { afterEach, beforeEach, expect, it } from 'vitest';
import { forceState } from '../src/force-state.js';

let el: HTMLElement;
beforeEach(() => {
  const style = document.createElement('style');
  style.textContent = '.x{color:blue}.x:hover{color:red}@media (min-width:1px){.x:focus, .y{background-color:green}}';
  document.head.append(style);
  document.body.innerHTML = '<div class="x">a</div>';
  el = document.querySelector('.x') as HTMLElement;
});
afterEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

it('makes the :hover rule apply to the marked element and clears it', () => {
  expect(getComputedStyle(el).color).toBe('rgb(0, 0, 255)');
  forceState(document, el, 'hover');
  expect(el.hasAttribute('data-cf-force-hover')).toBe(true);
  expect(getComputedStyle(el).color).toBe('rgb(255, 0, 0)');
  forceState(document, null, null);
  expect(el.hasAttribute('data-cf-force-hover')).toBe(false);
  expect(document.querySelector('style[data-cf-force]')).toBeNull();
  expect(getComputedStyle(el).color).toBe('rgb(0, 0, 255)');
});

it('keeps media wrappers and only the selectors that have the pseudo', () => {
  forceState(document, el, 'focus');
  const css = document.querySelector('style[data-cf-force]')!.textContent!;
  expect(css).toContain('@media');
  expect(css).toContain('[data-cf-force-focus]');
  expect(css).not.toContain('.y');
});

it('switching state replaces the previous mark', () => {
  forceState(document, el, 'hover');
  forceState(document, el, 'active');
  expect(el.hasAttribute('data-cf-force-hover')).toBe(false);
  expect(el.hasAttribute('data-cf-force-active')).toBe(true);
  expect(document.querySelectorAll('style[data-cf-force]')).toHaveLength(1);
});

const css = () => document.querySelector('style[data-cf-force]')!.textContent!;
const addSheet = (text: string) => {
  const s = document.createElement('style');
  s.textContent = text;
  document.head.append(s);
};

it(':is(.x:hover, .z) does not break the rules generated after it', () => {
  document.head.innerHTML = '';
  addSheet('.x{color:blue}:is(.x:hover, .z) .c{color:green}.x:hover{color:red}');
  forceState(document, el, 'hover');
  expect(css()).toContain(':is(.x[data-cf-force-hover], .z) .c');
  expect(getComputedStyle(el).color).toBe('rgb(255, 0, 0)');
});

it(':where(.a, .b):hover keeps the group intact', () => {
  document.head.innerHTML = '';
  addSheet(':where(.a, .b):hover{color:red}');
  forceState(document, el, 'hover');
  expect(css()).toContain(':where(.a, .b)[data-cf-force-hover]');
});

it('does not touch an escaped \:hover class name', () => {
  document.head.innerHTML = '';
  addSheet(String.raw`.hover\:red\:hover{color:red}`);
  forceState(document, el, 'hover');
  expect(css().trim()).toBe('');
});

it('descends into @layer blocks', () => {
  document.head.innerHTML = '';
  addSheet('@layer base { .x:hover{color:red} }');
  forceState(document, el, 'hover');
  expect(css()).toContain('[data-cf-force-hover]');
  expect(getComputedStyle(el).color).toBe('rgb(255, 0, 0)');
});

it('resolves nested &:hover against the parent selector', () => {
  document.head.innerHTML = '';
  addSheet('.x { color: blue; &:hover { color: red } }');
  forceState(document, el, 'hover');
  expect(css()).toContain('.x[data-cf-force-hover]');
  expect(getComputedStyle(el).color).toBe('rgb(255, 0, 0)');
});

it('re-emits @container rules as @container', () => {
  document.head.innerHTML = '';
  addSheet('@container (min-width: 1px) { .x:hover{color:red} }');
  forceState(document, el, 'hover');
  expect(css()).toContain('@container (min-width: 1px)');
  expect(css()).not.toContain('@supports');
});
