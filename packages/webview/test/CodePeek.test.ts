import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import CodePeek from '../src/components/CodePeek.vue';

const props = { file: 'src/App.vue', line: 5, startLine: 3, text: 'a\nb\n<button>Go</button>\nd' };

describe('CodePeek', () => {
  it('code peek emits open and copy', async () => {
    const w = mount(CodePeek, { props });
    await w.get('[data-test=open]').trigger('click');
    expect(w.emitted('openInEditor')).toHaveLength(1);
    await w.get('[data-test=copy]').trigger('click');
    expect(w.emitted('copyPath')).toHaveLength(1);
  });

  it('shows file:line and highlights the target line', () => {
    const w = mount(CodePeek, { props });
    expect(w.text()).toContain('src/App.vue:5');
    const hl = w.get('[aria-current="true"]');
    expect(hl.text()).toContain('<button>Go</button>');
    expect(hl.text()).toContain('5');
  });

  it('closes with Esc and with the X', async () => {
    const w = mount(CodePeek, { props });
    await w.get('[role=dialog]').trigger('keydown', { key: 'Escape' });
    expect(w.emitted('close')).toHaveLength(1);
    const x = w.get('[data-test=close]');
    expect(x.attributes('aria-label')).toBeTruthy();
    await x.trigger('click');
    expect(w.emitted('close')).toHaveLength(2);
  });
});
