<script setup lang="ts">
import { computed } from 'vue';
import { t } from '../../i18n';
import TextField from './fields/TextField.vue';
import PropertySection from './PropertySection.vue';

const props = defineProps<{
  /** Classes on the element in the page. */
  classes: string[];
  /** Tokens of the target template's class attribute: the only ones that can be removed. */
  removable?: string[];
  /** Static classes of the node's other template (the component's own, when the target is its use). */
  componentClasses?: string[];
  /** The element has a `:class` binding. */
  dynamic?: boolean;
  /** The node is a library component with no template of its own. */
  library?: boolean;
}>();

type Item = { name: string; source: 'template' | 'component' | 'library' | 'binding' | 'other' };

/** Where a class on the page comes from; only `template` ones are removable here. */
const items = computed<Item[]>(() =>
  props.classes.map((name) => {
    if (props.removable?.includes(name)) return { name, source: 'template' };
    if (props.componentClasses?.includes(name)) return { name, source: 'component' };
    if (props.library || /^v-/.test(name)) return { name, source: 'library' };
    if (props.dynamic) return { name, source: 'binding' };
    return { name, source: 'other' };
  }),
);

const HINT = { component: 'classes.fromComponent', library: 'classes.fromLibrary', binding: 'classes.fromBinding', other: 'classes.fromElsewhere' } as const;
const emit = defineEmits<{ add: [className: string]; remove: [className: string] }>();

/** "a b" adds two classes, one op each. */
function add(text: string) {
  for (const name of text.split(/\s+/).filter(Boolean)) emit('add', name);
}
</script>

<template>
  <PropertySection id="classes" :title="t('section.classes')">
    <ul v-if="items.length" class="cf-classes" :aria-label="t('section.classes')">
      <template v-for="c in items" :key="c.name">
        <li v-if="c.source === 'template'" class="cf-classes__item">
          <span class="cf-mono cf-classes__name">{{ c.name }}</span>
          <button
            type="button"
            class="cf-icon-btn cf-classes__remove"
            :data-test="`class-remove-${c.name}`"
            :aria-label="t('classes.remove', { name: c.name })"
            :title="t('classes.remove', { name: c.name })"
            @click="emit('remove', c.name)"
          >
            <svg class="cf-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </li>
        <li v-else class="cf-classes__item cf-classes__item--readonly" :data-test="`class-readonly-${c.name}`" :title="t(HINT[c.source])">
          <span class="cf-mono cf-classes__name">{{ c.name }}</span>
          <span class="cf-classes__source">{{ t(HINT[c.source]) }}</span>
        </li>
      </template>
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

.cf-classes__item--readonly {
  padding-right: 8px;
  border-style: dashed;
  background: transparent;
}

.cf-classes__source {
  margin-left: 6px;
  color: var(--cf-muted);
  font-size: 0.9em;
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
