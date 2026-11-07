<script setup lang="ts">
import { useDraft } from './draft';

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    modelValue: string;
    label: string;
    placeholder?: string;
    mono?: boolean;
    /** Clears the field after each commit (fields that add items). */
    clearOnCommit?: boolean;
  }>(),
  { placeholder: '', mono: false, clearOnCommit: false },
);
const emit = defineEmits<{ commit: [value: string] }>();

const field = useDraft<string>(
  () => props.modelValue,
  (text) => text.trim(),
  (v) => {
    emit('commit', v);
    if (props.clearOnCommit) field.cancel();
  },
  (v) => v,
);

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter') {
    e.preventDefault();
    field.confirm();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    field.cancel();
  }
}
</script>

<template>
  <input
    v-bind="$attrs"
    class="cf-field__input cf-field__text"
    :class="{ 'cf-mono': mono }"
    type="text"
    spellcheck="false"
    autocomplete="off"
    :aria-label="label"
    :title="label"
    :placeholder="placeholder"
    :value="field.text.value"
    @input="field.input(($event.target as HTMLInputElement).value)"
    @keydown="onKeydown"
    @blur="field.confirm()"
  />
</template>
