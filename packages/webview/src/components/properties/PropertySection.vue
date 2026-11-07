<script lang="ts">
import { reactive } from 'vue';

/** Collapsed sections survive a new selection (module state, per webview). */
const collapsed = reactive(new Set<string>());
</script>

<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ id: string; title: string }>();

const open = computed(() => !collapsed.has(props.id));
const bodyId = computed(() => `cf-section-${props.id}`);

function toggle() {
  if (open.value) collapsed.add(props.id);
  else collapsed.delete(props.id);
}
</script>

<template>
  <section class="cf-section" :data-test="`section-${id}`">
    <h3 class="cf-section__heading">
      <button type="button" class="cf-section__toggle" :aria-expanded="open" :aria-controls="bodyId" @click="toggle">
        <svg class="cf-icon cf-section__chevron" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
        <span>{{ title }}</span>
      </button>
      <span class="cf-section__actions"><slot name="actions" /></span>
    </h3>
    <div v-show="open" :id="bodyId" class="cf-section__body">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.cf-section {
  border-top: 1px solid var(--cf-border);
}

.cf-section__heading {
  display: flex;
  align-items: center;
  height: 32px;
  margin: 0;
  padding: 0 8px 0 4px;
  font-size: 11px;
  font-weight: 600;
}

.cf-section__toggle {
  display: inline-flex;
  flex: 1;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 4px;
  border: 0;
  border-radius: var(--cf-radius);
  background: transparent;
  color: var(--cf-fg);
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}

.cf-section__toggle:hover {
  background: var(--cf-hover);
}

.cf-section__chevron {
  width: 12px;
  height: 12px;
  color: var(--cf-muted);
  transition: transform 0.12s ease;
}

.cf-section__toggle[aria-expanded='true'] .cf-section__chevron {
  transform: rotate(90deg);
}

.cf-section__actions {
  display: inline-flex;
  gap: 2px;
}

.cf-section__body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 0 12px 12px;
}
</style>
