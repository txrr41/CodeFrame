import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import NumberField from '../src/components/properties/fields/NumberField.vue';
import TextField from '../src/components/properties/fields/TextField.vue';
import { normalizeLength, stepLength } from '../src/components/properties/fields/length';

describe('normalizeLength', () => {
  it('adds the unit to bare numbers and keeps units and keywords', () => {
    expect(normalizeLength('16', 'px')).toBe('16px');
    expect(normalizeLength(' 16px ', 'px')).toBe('16px');
    expect(normalizeLength('1.5rem', 'px')).toBe('1.5rem');
    expect(normalizeLength('auto', 'px')).toBe('auto');
    expect(normalizeLength('-4', 'px')).toBe('-4px');
    expect(normalizeLength('50%', 'px')).toBe('50%');
    expect(normalizeLength('0.5', '')).toBe('0.5');
    expect(normalizeLength('calc(100% - 8px)', 'px')).toBe('calc(100% - 8px)');
  });

  it('empty removes, garbage is rejected', () => {
    expect(normalizeLength('', 'px')).toBeNull();
    expect(normalizeLength('abc', 'px')).toBeUndefined();
    expect(normalizeLength('16 px', 'px')).toBeUndefined();
  });

  it('steps numbers keeping the unit', () => {
    expect(stepLength('16px', 1, 'px')).toBe('17px');
    expect(stepLength('1.5rem', -1, 'px')).toBe('0.5rem');
    expect(stepLength('auto', 10, 'px')).toBe('10px');
    expect(stepLength('0.5', 0.1, '')).toBe('0.6');
    expect(stepLength('4px', -10, 'px', 0)).toBe('0px');
    expect(stepLength('auto', -1, 'px', 0)).toBe('0px');
  });
});

describe('NumberField', () => {
  it('converts 16 to 16px on Enter', async () => {
    const w = mount(NumberField, { props: { modelValue: '0px', label: 'Width' } });
    await w.get('input').setValue('16');
    expect(w.emitted('commit')).toBeUndefined();
    await w.get('input').trigger('keydown', { key: 'Enter' });
    expect(w.emitted('commit')).toEqual([['16px']]);
  });

  it('keeps 1.5rem and auto', async () => {
    const w = mount(NumberField, { props: { modelValue: '0px', label: 'Width' } });
    await w.get('input').setValue('1.5rem');
    await w.get('input').trigger('blur');
    await w.get('input').setValue('auto');
    await w.get('input').trigger('blur');
    expect(w.emitted('commit')).toEqual([['1.5rem'], ['auto']]);
  });

  it('arrows step by 1 and Shift by 10 without committing', async () => {
    const w = mount(NumberField, { props: { modelValue: '16px', label: 'Width' } });
    const input = w.get('input');
    await input.trigger('keydown', { key: 'ArrowUp' });
    expect((input.element as HTMLInputElement).value).toBe('17px');
    await input.trigger('keydown', { key: 'ArrowDown', shiftKey: true });
    expect((input.element as HTMLInputElement).value).toBe('7px');
    expect(w.emitted('commit')).toBeUndefined();
    await input.trigger('keydown', { key: 'Enter' });
    expect(w.emitted('commit')).toEqual([['7px']]);
  });

  it('arrows clamp at min (padding) but go negative without it (margin)', async () => {
    const padding = mount(NumberField, { props: { modelValue: '4px', label: 'Padding', min: 0 } });
    await padding.get('input').trigger('keydown', { key: 'ArrowDown', shiftKey: true });
    expect((padding.get('input').element as HTMLInputElement).value).toBe('0px');
    const margin = mount(NumberField, { props: { modelValue: '0px', label: 'Margin' } });
    await margin.get('input').trigger('keydown', { key: 'ArrowDown' });
    expect((margin.get('input').element as HTMLInputElement).value).toBe('-1px');
  });

  it('numeric mode accepts only plain numbers', async () => {
    const w = mount(NumberField, { props: { modelValue: '2', label: 'Count', unit: '', numeric: true } });
    for (const text of ['16px', 'auto', 'calc(1px)']) {
      await w.get('input').setValue(text);
      await w.get('input').trigger('keydown', { key: 'Enter' });
    }
    expect(w.emitted('commit')).toBeUndefined();
    await w.get('input').setValue('-3.5');
    await w.get('input').trigger('keydown', { key: 'Enter' });
    expect(w.emitted('commit')).toEqual([['-3.5']]);
  });

  it('does not commit an unchanged value, reverts garbage and Escape', async () => {
    const w = mount(NumberField, { props: { modelValue: '16px', label: 'Width' } });
    const input = w.get('input');
    await input.trigger('blur');
    await input.setValue('abc');
    await input.trigger('keydown', { key: 'Enter' });
    expect((input.element as HTMLInputElement).value).toBe('16px');
    await input.setValue('20');
    await input.trigger('keydown', { key: 'Escape' });
    expect((input.element as HTMLInputElement).value).toBe('16px');
    await input.trigger('blur');
    expect(w.emitted('commit')).toBeUndefined();
  });

  it('Enter then blur commits once', async () => {
    const w = mount(NumberField, { props: { modelValue: '0px', label: 'Width' } });
    await w.get('input').setValue('4');
    await w.get('input').trigger('keydown', { key: 'Enter' });
    await w.get('input').trigger('blur');
    expect(w.emitted('commit')).toEqual([['4px']]);
  });

  it('a new value while typing (re-inspect after an unrelated page change) keeps the draft', async () => {
    const w = mount(NumberField, { props: { modelValue: '0px', label: 'Width' } });
    await w.get('input').setValue('20');
    await w.setProps({ modelValue: '5px' });
    expect((w.get('input').element as HTMLInputElement).value).toBe('20');
    await w.get('input').trigger('keydown', { key: 'Enter' });
    expect(w.emitted('commit')).toEqual([['20px']]);
  });

  it('shows the new model value', async () => {
    const w = mount(NumberField, { props: { modelValue: '0px', label: 'Width' } });
    await w.get('input').setValue('4');
    await w.get('input').trigger('keydown', { key: 'Enter' });
    await w.setProps({ modelValue: '4px' });
    expect((w.get('input').element as HTMLInputElement).value).toBe('4px');
    expect(w.get('input').attributes('aria-label')).toBe('Width');
  });
});

describe('TextField', () => {
  it('commits on Enter only', async () => {
    const w = mount(TextField, { props: { modelValue: 'Inter', label: 'Font' } });
    await w.get('input').setValue('Geist');
    expect(w.emitted('commit')).toBeUndefined();
    await w.get('input').trigger('keydown', { key: 'Enter' });
    expect(w.emitted('commit')).toEqual([['Geist']]);
  });
});
