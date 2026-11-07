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
