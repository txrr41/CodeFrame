<script setup lang="ts">
/** "Same value on every side/corner" toggle. The icon changes shape too, so the state is not color-only. */
defineProps<{ label: string }>();
const locked = defineModel<boolean>({ required: true });
</script>

<template>
  <button type="button" class="cf-icon-btn cf-lock" :aria-pressed="locked" :aria-label="label" :title="label" @click="locked = !locked">
    <svg v-if="locked" class="cf-icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="11" width="14" height="9" rx="1.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
    <svg v-else class="cf-icon" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="5" y="11" width="14" height="9" rx="1.5" />
      <path d="M8 11V8a4 4 0 0 1 7.5-2" />
    </svg>
  </button>
</template>

<style scoped>
.cf-lock {
  /* Hit target of a full control (28 px), even in the dense box model. */
  width: var(--cf-control-h);
  height: var(--cf-control-h);
  color: var(--cf-muted);
}

.cf-lock .cf-icon {
  width: 14px;
  height: 14px;
}

.cf-lock[aria-pressed='true'] {
  color: var(--cf-accent);
  border-color: var(--cf-accent);
}
</style>
