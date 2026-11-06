import { createApp } from 'vue';
import App from './App.vue';
import { setLocale } from './i18n';
import './theme.css';

// The extension sends `setLocale` (from vscode.env.language) right after `ready`; until then, follow the webview.
setLocale(navigator.language || 'en');

createApp(App).mount('#app');
