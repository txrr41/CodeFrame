<script setup lang="ts">
import { computed } from 'vue';

defineOptions({ inheritAttrs: false });

const props = defineProps<{ modelValue: string; label: string; options: readonly string[] }>();
const emit = defineEmits<{ commit: [value: string] }>();

/** A computed value outside the list (e.g. `inline-table`) is still shown, not silently replaced. */
const all = computed(() => (props.modelValue && !props.options.includes(props.modelValue) ? [props.modelValue, ...props.options] : props.options));

function onChange(e: Event) {
  const v = (e.target as HTMLSelectElement).value;
  if (v !== props.modelValue) emit('commit', v);
}
</script>

<template>
  <select v-bind="$attrs" class="cf-field__input cf-field__select cf-mono" :aria-label="label" :title="label" :value="modelValue" @change="onChange">
    <option v-for="o in all" :key="o" :value="o">{{ o }}</option>
  </select>
</template>
