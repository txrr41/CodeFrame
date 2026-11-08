<script setup lang="ts">
import { useAttrs } from 'vue';
import { useDraft } from './draft';
import { normalizeLength, normalizeNumber, stepLength } from './length';

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    modelValue: string;
    /** Accessible name; also shown as the visible label unless `compact`. */
    label: string;
    /** Unit added to a bare number: `px` for lengths, `''` for opacity or line height. */
    unit?: string;
    /** Arrow step; Shift multiplies it by 10. */
    step?: number;
    /** Short visible label (W, H…) instead of the full one. */
    short?: string;
    disabled?: boolean;
    /** Lowest value the arrows reach (padding, border widths: 0). Typed values are not clamped. */
    min?: number;
    /** Plain numbers only (number props): no units, keywords or functions. */
    numeric?: boolean;
  }>(),
  { unit: 'px', step: 1, short: '', disabled: false, min: -Infinity, numeric: false },
);
const emit = defineEmits<{ commit: [value: string | null] }>();

/** `class` lays out the field (grid areas); every other attribute (data-test…) belongs to the input. */
const attrs = useAttrs();
/** A function, not a computed: `useAttrs()` is not reactive, the template re-reads it on each render. */
function inputAttrs() {
  const { class: _class, ...rest } = attrs;
  return rest;
}

const field = useDraft<string | null>(
  () => props.modelValue,
  (text) => (props.numeric ? normalizeNumber(text) : normalizeLength(text, props.unit)),
  (v) => emit('commit', v),
  (v) => v ?? '',
);

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault();
    field.confirm();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    field.cancel();
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    const delta = (e.key === 'ArrowUp' ? 1 : -1) * props.step * (e.shiftKey ? 10 : 1);
    field.input(stepLength(field.text.value, delta, props.unit, props.min));
  }
}
</script>

<template>
  <label class="cf-field" :class="[attrs.class, { 'cf-field--short': !!short }]">
    <span v-if="short" class="cf-field__short" aria-hidden="true">{{ short }}</span>
    <input
      v-bind="inputAttrs()"
      class="cf-field__input cf-mono"
      type="text"
      inputmode="decimal"
      spellcheck="false"
      autocomplete="off"
      :aria-label="label"
      :title="label"
      :disabled="disabled"
      :value="field.text.value"
      @input="field.input(($event.target as HTMLInputElement).value)"
      @keydown="onKeydown"
      @blur="field.confirm()"
    />
  </label>
</template>
