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
import { t } from '../i18n';

defineProps<{
  selected: Rect | null;
  hover: Rect | null;
  scale: number;
  label: string;
  /** `inside`: the rect is the container (outline); else it is the insertion line. */
  dropIndicator?: { line: Rect; valid: boolean; inside?: boolean } | null;
}>();
</script>

<template>
  <div class="cf-overlay" aria-hidden="true">
    <div v-if="hover" data-test="overlay-hover" class="cf-overlay__box cf-overlay__box--hover" :style="overlayStyle(hover, scale)" />
    <div v-if="selected" data-test="overlay-selected" class="cf-overlay__box cf-overlay__box--selected" :class="{ 'is-top': selected.y * scale < 20 }" :style="overlayStyle(selected, scale)">
      <span v-if="label" class="cf-overlay__tag">{{ label }}</span>
    </div>
    <div
      v-if="dropIndicator"
      data-test="drop-indicator"
      class="cf-overlay__drop"
      :class="{ 'is-invalid': !dropIndicator.valid, 'is-inside': dropIndicator.inside }"
      :data-valid="dropIndicator.valid ? 'true' : 'false'"
      :style="overlayStyle(dropIndicator.line, scale)"
    >
      <span v-if="!dropIndicator.valid" class="cf-overlay__invalid">{{ t('drop.invalid') }}</span>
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

/* A line (2 px) between siblings, or an outline when dropping inside. */
.cf-overlay__drop {
  position: absolute;
  min-width: 2px;
  min-height: 2px;
  background: var(--cf-accent);
}

.cf-overlay__drop.is-inside {
  background: transparent;
  outline: 2px solid var(--cf-accent);
  outline-offset: -2px;
}

.cf-overlay__drop.is-invalid {
  background: transparent;
  outline: 2px dashed var(--cf-error);
  outline-offset: -1px;
}

.cf-overlay__invalid {
  position: absolute;
  top: 100%;
  left: 0;
  margin-top: 2px;
  padding: 1px 6px;
  border: 1px solid var(--cf-error);
  border-radius: 2px;
  background: var(--cf-widget);
  color: var(--cf-error);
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
