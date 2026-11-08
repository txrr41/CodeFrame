<script setup lang="ts">
import { t } from '../../i18n';
import TextField from './fields/TextField.vue';
import PropertySection from './PropertySection.vue';

defineProps<{ classes: string[] }>();
const emit = defineEmits<{ add: [className: string]; remove: [className: string] }>();

/** "a b" adds two classes, one op each. */
function add(text: string) {
  for (const name of text.split(/\s+/).filter(Boolean)) emit('add', name);
}
</script>

<template>
  <PropertySection id="classes" :title="t('section.classes')">
    <ul v-if="classes.length" class="cf-classes" :aria-label="t('section.classes')">
      <li v-for="c in classes" :key="c" class="cf-classes__item">
        <span class="cf-mono cf-classes__name">{{ c }}</span>
        <button
          type="button"
          class="cf-icon-btn cf-classes__remove"
          :data-test="`class-remove-${c}`"
          :aria-label="t('classes.remove', { name: c })"
          :title="t('classes.remove', { name: c })"
          @click="emit('remove', c)"
        >
          <svg class="cf-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </li>
    </ul>
    <p v-else class="cf-muted-note">{{ t('classes.empty') }}</p>
    <TextField data-test="class-add" mono clear-on-commit model-value="" :label="t('classes.add')" :placeholder="t('classes.addHint')" @commit="add" />
  </PropertySection>
</template>

<style scoped>
.cf-classes {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cf-classes__item {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding-left: 8px;
  border: 1px solid var(--cf-input-border);
  border-radius: var(--cf-radius);
  background: var(--cf-input-bg);
}

.cf-classes__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cf-classes__remove {
  width: var(--cf-control-h);
  height: var(--cf-control-h);
}

.cf-classes__remove .cf-icon {
  width: 12px;
  height: 12px;
}
</style>
