<script lang="ts">
import type { Rect } from '@codeframe/core';

/** Position of a runtime rect (iframe viewport pixels) on the scaled canvas. */
export function overlayStyle(r: Rect, scale: number): { left: string; top: string; width: string; height: string } {
  return {
    left: `${r.x * scale}px`,
    top: `${r.y * scale}px`,
    width: `${r.width * scale}px`,
    height: `${r.height * scale}px`,
  };
}
</script>

<script setup lang="ts">
defineProps<{ selected: Rect | null; hover: Rect | null; scale: number; label: string }>();
</script>

<template>
  <div class="cf-overlay" aria-hidden="true">
    <div v-if="hover" data-test="overlay-hover" class="cf-overlay__box cf-overlay__box--hover" :style="overlayStyle(hover, scale)" />
    <div v-if="selected" data-test="overlay-selected" class="cf-overlay__box cf-overlay__box--selected" :class="{ 'is-top': selected.y * scale < 20 }" :style="overlayStyle(selected, scale)">
      <span v-if="label" class="cf-overlay__tag">{{ label }}</span>
    </div>
  </div>
</template>

<style scoped>
.cf-overlay {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

.cf-overlay__box {
  position: absolute;
}

.cf-overlay__box--hover {
  outline: 1px dashed var(--cf-accent);
}

.cf-overlay__box--selected {
  outline: 2px solid var(--cf-accent);
}

.cf-overlay__tag {
  position: absolute;
  bottom: 100%;
  left: -2px;
  margin-bottom: 2px;
  padding: 1px 6px;
  border-radius: 2px;
  background: var(--cf-accent);
  color: var(--cf-on-accent);
  font-family: var(--cf-mono);
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
}

/* No room above the box: the tag goes inside it. */
.is-top > .cf-overlay__tag {
  top: 0;
  bottom: auto;
  left: 0;
  margin: 0;
}
</style>
