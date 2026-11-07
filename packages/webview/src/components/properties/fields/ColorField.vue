<script setup lang="ts">
import { computed } from 'vue';
import { t } from '../../../i18n';
import { toHex } from './color';
import TextField from './TextField.vue';

defineOptions({ inheritAttrs: false });

const props = defineProps<{ modelValue: string; label: string }>();
const emit = defineEmits<{ commit: [value: string | null] }>();

const hex = computed(() => toHex(props.modelValue));

/** `change` fires once the picker closes, not while dragging. */
function onPick(e: Event) {
  const v = (e.target as HTMLInputElement).value;
  if (v !== hex.value) emit('commit', v);
}
</script>

<template>
  <div class="cf-color">
    <span class="cf-color__swatch" :class="{ 'cf-color__swatch--none': !hex }">
      <input
        class="cf-color__picker"
        type="color"
        :aria-label="t('color.pick', { label })"
        :title="t('color.pick', { label })"
        :value="hex ?? '#000000'"
        @change="onPick"
      />
    </span>
    <TextField v-bind="$attrs" :model-value="modelValue" :label="label" mono @commit="emit('commit', $event || null)" />
  </div>
</template>

<style scoped>
.cf-color {
  display: flex;
  gap: 4px;
  min-width: 0;
}

.cf-color__swatch {
  position: relative;
  flex: none;
  width: var(--cf-control-h);
  height: var(--cf-control-h);
  border: 1px solid var(--cf-input-border);
  border-radius: var(--cf-radius);
  overflow: hidden;
}

.cf-color__swatch:focus-within {
  outline: 2px solid var(--cf-focus);
  outline-offset: 1px;
}

/* No readable color (transparent or a keyword): a diagonal line, like design tools show "none". */
.cf-color__swatch--none::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(to top right, transparent calc(50% - 1px), var(--cf-error) 50%, transparent calc(50% + 1px));
  pointer-events: none;
}

.cf-color__picker {
  position: absolute;
  inset: -4px;
  width: calc(100% + 8px);
  height: calc(100% + 8px);
  padding: 0;
  border: 0;
  cursor: pointer;
}

.cf-color__picker:focus-visible {
  outline: none;
}
</style>
