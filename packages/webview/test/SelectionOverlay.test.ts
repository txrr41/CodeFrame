import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import SelectionOverlay, { overlayStyle } from '../src/components/SelectionOverlay.vue';

describe('SelectionOverlay', () => {
  it('overlay scales rects', () => {
    expect(overlayStyle({ x: 100, y: 50, width: 200, height: 40 }, 0.5)).toEqual({ left: '50px', top: '25px', width: '100px', height: '20px' });
  });

  it('draws the selected and hovered boxes only when they have rects', () => {
    const w = mount(SelectionOverlay, { props: { selected: { x: 0, y: 0, width: 10, height: 10 }, hover: null, scale: 1, label: 'button' } });
    expect(w.find('[data-test=overlay-selected]').exists()).toBe(true);
    expect(w.find('[data-test=overlay-hover]').exists()).toBe(false);
    expect(w.text()).toContain('button');
  });
});
