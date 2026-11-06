import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';
import codeframe from '../../packages/vite-plugin/src/index.ts';

export default defineConfig({ plugins: [vue(), codeframe()] });
