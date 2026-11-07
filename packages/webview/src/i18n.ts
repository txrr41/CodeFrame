import { readonly, ref } from 'vue';

export type Locale = 'en' | 'pt-BR';

const en = {
  brand: 'Codeframe',

  'topbar.label': 'Codeframe toolbar',
  'topbar.page': 'Page',
  'topbar.noPage': 'No page loaded',
  'mode.label': 'Mode',
  'mode.navigate': 'Navigate',
  'mode.edit': 'Edit',
  'mode.navigateHint': 'Navigate: the site works normally (E)',
  'mode.editHint': 'Edit: clicking selects an element (E)',

  'layers.title': 'Layers',
  'layers.tree': 'Layers of the page',
  'layers.empty': 'No layers yet. They appear when the app loads in the canvas.',

  'canvas.label': 'Canvas',
  'canvas.frameTitle': 'Your app',
  'canvas.waiting': 'Waiting for the project status.',

  'inspector.title': 'Inspector',
  'inspector.empty': 'Select an element in the canvas or in the layers.',
  'inspector.name': 'Name',
  'inspector.type': 'Type',
  'inspector.source': 'Source',
  'inspector.usedAt': 'Component used at',
  'inspector.fileLine': '{file}:{line}',
  'inspector.noSource': 'No source information for this element yet.',
  'kind.element': 'Element',
  'kind.component': 'Component',
  'flag.inFor': 'Inside a v-for: an edit here affects every item of the list.',
  'flag.inIf': 'Inside a v-if: it is not always visible.',
  'flag.inSlot': 'Inside a slot: the content comes from the parent component.',

  'code.view': 'View code',
  'code.loading': 'Loading code',
  'code.error': 'Could not load the code for this element. Save the file and try again.',
  'code.title': 'Code preview',
  'code.open': 'Open in editor',
  'code.copy': 'Copy path',
  'code.close': 'Close code preview',

  'status.bar': 'Project status',
  'status.details': 'Status details',
  'status.closeDetail': 'Close status details',
  'status.level.ok': 'OK',
  'status.level.warn': 'Warning',
  'status.level.error': 'Error',
  'status.level.off': 'Inactive',

  'action.runDev': 'Run the project',
  'action.installPlugin': 'Install the plugin',
  'action.applySessionFix': 'Review the session fix',
  'action.openSettings': 'Open settings',

  'stopped.title': 'The system is not running',
  'stopped.body': 'Run the project to see and edit the screens',
  'stopped.hint': 'The command is typed in the VS Code terminal, in plain sight. The process stays yours.',
  'stopped.blockedTitle': 'The canvas cannot show the app',

  'status.system': 'System',
  'status.app': 'App',
  'status.vite': 'Vite',
  'status.plugin': 'Plugin',
  'status.git': 'Git',
  'status.system.stopped': 'Not running. Start the dev server to see the app.',
  'status.system.appUnreachable': 'The dev server is running, but the app does not respond.',
  'status.system.frameBlocked': 'The app refuses to be shown in a frame (X-Frame-Options or CSP frame-ancestors).',
  'status.system.serverError': 'The app responds with a server error (5xx).',
  'status.system.ok': 'Running and responding.',
  'status.app.unreachable': 'The app does not respond at APP_URL.',
  'status.app.frameBlocked': 'The app refuses to be shown in a frame (X-Frame-Options or CSP frame-ancestors).',
  'status.app.serverError': 'The app responds with a server error (5xx).',
  'status.app.session': 'Pages behind login need a local session cookie fix in .env.',
  'status.app.sessionNeedsSecure': 'Pages behind login need a session cookie fix that only works on https (for example a "secure" site in Herd) or on localhost. Serve the app that way to use it.',
  'status.app.ok': 'Responding at APP_URL.',
  'status.vite.stopped': 'Vite is not running.',
  'status.vite.ok': 'Vite is running.',
  'status.plugin.missing': 'The Codeframe plugin is not installed in this project.',
  'status.plugin.unknown': 'Plugin state is unknown until the project runs.',
  'status.plugin.mismatch': 'The plugin version does not match the extension.',
  'status.plugin.ok': 'Installed and active.',
  'status.git.conflict': 'There are merge conflicts.',
  'status.git.none': 'Not a Git repository.',
  'status.git.clean': 'No local changes.',
  'status.git.dirty': 'There are uncommitted changes.',
};

export type MessageKey = keyof typeof en;

const ptBR: Record<MessageKey, string> = {
  brand: 'Codeframe',

  'topbar.label': 'Barra do Codeframe',
  'topbar.page': 'Página',
  'topbar.noPage': 'Nenhuma página carregada',
  'mode.label': 'Modo',
  'mode.navigate': 'Navegar',
  'mode.edit': 'Editar',
  'mode.navigateHint': 'Navegar: o site funciona normalmente (E)',
  'mode.editHint': 'Editar: o clique seleciona um elemento (E)',

  'layers.title': 'Camadas',
  'layers.tree': 'Camadas da página',
  'layers.empty': 'Nenhuma camada ainda. Elas aparecem quando o app carrega no canvas.',

  'canvas.label': 'Canvas',
  'canvas.frameTitle': 'Seu app',
  'canvas.waiting': 'Aguardando o status do projeto.',

  'inspector.title': 'Inspetor',
  'inspector.empty': 'Selecione um elemento no canvas ou nas camadas.',
  'inspector.name': 'Nome',
  'inspector.type': 'Tipo',
  'inspector.source': 'Origem',
  'inspector.usedAt': 'Componente usado em',
  'inspector.fileLine': '{file}:{line}',
  'inspector.noSource': 'Ainda sem informação de código para este elemento.',
  'kind.element': 'Elemento',
  'kind.component': 'Componente',
  'flag.inFor': 'Dentro de um v-for: editar aqui afeta todos os itens da lista.',
  'flag.inIf': 'Dentro de um v-if: nem sempre está visível.',
  'flag.inSlot': 'Dentro de um slot: o conteúdo vem do componente pai.',

  'code.view': 'Ver código',
  'code.loading': 'Carregando código',
  'code.error': 'Não deu para carregar o código deste elemento. Salve o arquivo e tente de novo.',
  'code.title': 'Prévia do código',
  'code.open': 'Abrir no editor',
  'code.copy': 'Copiar caminho',
  'code.close': 'Fechar a prévia do código',

  'status.bar': 'Status do projeto',
  'status.details': 'Detalhes do status',
  'status.closeDetail': 'Fechar os detalhes do status',
  'status.level.ok': 'OK',
  'status.level.warn': 'Atenção',
  'status.level.error': 'Erro',
  'status.level.off': 'Inativo',

  'action.runDev': 'Rodar o projeto',
  'action.installPlugin': 'Instalar o plugin',
  'action.applySessionFix': 'Revisar o ajuste de sessão',
  'action.openSettings': 'Abrir configurações',

  'stopped.title': 'O sistema não está rodando',
  'stopped.body': 'Rode o projeto para ver e editar as telas',
  'stopped.hint': 'O comando é digitado no terminal do VS Code, à vista. O processo continua sendo seu.',
  'stopped.blockedTitle': 'O canvas não consegue mostrar o app',

  'status.system': 'Sistema',
  'status.app': 'App',
  'status.vite': 'Vite',
  'status.plugin': 'Plugin',
  'status.git': 'Git',
  'status.system.stopped': 'Parado. Rode o servidor de desenvolvimento para ver o app.',
  'status.system.appUnreachable': 'O servidor está rodando, mas o app não responde.',
  'status.system.frameBlocked': 'O app não deixa ser exibido em frame (X-Frame-Options ou CSP frame-ancestors).',
  'status.system.serverError': 'O app responde com erro de servidor (5xx).',
  'status.system.ok': 'Rodando e respondendo.',
  'status.app.unreachable': 'O app não responde no APP_URL.',
  'status.app.frameBlocked': 'O app não deixa ser exibido em frame (X-Frame-Options ou CSP frame-ancestors).',
  'status.app.serverError': 'O app responde com erro de servidor (5xx).',
  'status.app.session': 'Páginas com login precisam de um ajuste local do cookie de sessão no .env.',
  'status.app.sessionNeedsSecure': 'Páginas com login precisam de um ajuste do cookie de sessão que só funciona em https (por exemplo um site "secure" no Herd) ou em localhost. Sirva o app assim para usar.',
  'status.app.ok': 'Respondendo no APP_URL.',
  'status.vite.stopped': 'O Vite está parado.',
  'status.vite.ok': 'O Vite está rodando.',
  'status.plugin.missing': 'O plugin do Codeframe não está instalado neste projeto.',
  'status.plugin.unknown': 'O estado do plugin só é conhecido com o projeto rodando.',
  'status.plugin.mismatch': 'A versão do plugin não combina com a da extensão.',
  'status.plugin.ok': 'Instalado e ativo.',
  'status.git.conflict': 'Há conflitos de merge.',
  'status.git.none': 'Não é um repositório Git.',
  'status.git.clean': 'Sem alterações locais.',
  'status.git.dirty': 'Há alterações sem commit.',
};

export const messages: Record<Locale, Record<string, string>> = { en, 'pt-BR': ptBR };

const current = ref<Locale>('en');

/** The active locale (reactive, read-only). */
export const locale = readonly(current);

/** Any `pt*` tag maps to pt-BR; everything else unknown falls back to en. */
export function normalizeLocale(l: string): Locale {
  return l.toLowerCase().startsWith('pt') ? 'pt-BR' : 'en';
}

export function setLocale(l: string): void {
  current.value = normalizeLocale(l);
  if (typeof document !== 'undefined') document.documentElement.lang = current.value;
}

/** Translates `key` in the active locale, falling back to en, then to the key itself. `{name}` is replaced by params. */
export function t(key: string, params?: Record<string, string | number>): string {
  const text = messages[current.value][key] ?? messages.en[key] ?? key;
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}
