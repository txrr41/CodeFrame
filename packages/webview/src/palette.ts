import type { InsertTag } from '@codeframe/core';
import type { MessageKey } from './i18n';

/** HTML elements of the palette, with the name shown and the default text of the new element. */
export const HTML_ITEMS: { tag: InsertTag; labelKey: MessageKey; textKey: MessageKey | null }[] = [
  { tag: 'div', labelKey: 'palette.item.div', textKey: null },
  { tag: 'section', labelKey: 'palette.item.section', textKey: null },
  { tag: 'h2', labelKey: 'palette.item.h2', textKey: 'palette.text.h2' },
  { tag: 'p', labelKey: 'palette.item.p', textKey: 'palette.text.p' },
  { tag: 'span', labelKey: 'palette.item.span', textKey: 'palette.text.p' },
  { tag: 'a', labelKey: 'palette.item.a', textKey: 'palette.text.a' },
  { tag: 'button', labelKey: 'palette.item.button', textKey: 'palette.text.button' },
];

/** Vuetify components (global: no file to import). */
export const VUETIFY_ITEMS = [
  'v-btn',
  'v-card',
  'v-card-title',
  'v-card-text',
  'v-container',
  'v-row',
  'v-col',
  'v-text-field',
  'v-chip',
  'v-alert',
  'v-sheet',
  'v-divider',
  'v-spacer',
];
