# Codeframe · Fase 1 (Fundação) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Abrir o site real do usuário (Vue + Vite ou Laravel + Inertia + Vue) dentro de um painel do VS Code, selecionar qualquer elemento na tela ou na árvore de camadas, ver de qual `arquivo:linha` ele vem, ver o trecho do código sob demanda e acompanhar o estado de App, Vite, Plugin e Git numa barra de status.

**Architecture:** Um plugin do Vite (ativo só em `serve`) marca cada elemento dos templates `.vue` com `data-cf="<id>"`, injeta um cliente de runtime no app e anuncia o servidor em `.codeframe/runtime.json`. A extensão observa esse arquivo, busca o mapa `id → arquivo:linha:coluna` e abre uma webview (Vue 3) que mostra o app num iframe. O runtime dentro do iframe conversa com a webview por `postMessage`, protegido por um token gerado pelo plugin.

**Tech Stack:** TypeScript (strict), npm workspaces, Vitest, `@vue/compiler-sfc`, `magic-string`, Vite ≥ 6 (testes com Vite 8 + `@vitejs/plugin-vue` 6), Vue 3.5, VS Code Extension API (`engines.vscode ^1.95.0`), esbuild (bundle da extensão), `@vue/test-utils` + jsdom, `@vscode/test-electron`.

**Spec:** `docs/superpowers/specs/2026-11-05-codeframe-design.md` (seções 5, 6, 7.1, 8, 11.2, 12; fase 1 da seção 14).

## Global Constraints

- Repositório em `C:\estudos-hipe\codeframe`, licença MIT. Nada deste plano altera o repositório do Passe, exceto a verificação manual da Task 9, e só com a aprovação do usuário.
- npm workspaces (o `pnpm` da spec 5.2 foi trocado porque não está instalado; o resto da estrutura de pacotes se mantém).
- TypeScript `strict: true` em todos os pacotes. Node ≥ 20.
- O plugin do Vite só age em `apply: 'serve'`; o build de produção não pode mudar (spec 12.6).
- **Caminhos de arquivo nunca vão para o DOM.** Só ids curtos em `data-cf` (spec 6.5).
- **O Codeframe nunca sobe o dev server sozinho.** O único caminho é o botão que digita o script no terminal integrado, à vista do usuário (spec 6.1, 6.3).
- **Nenhum arquivo do usuário é escrito sem ação explícita.** O ajuste de sessão do `.env` só é gravado depois de diff + confirmação. Nunca tocar `.env.production` ou arquivos versionados (spec 6.2).
- Clicar num elemento **nunca** abre o código; só "Ver código" → prévia → "Abrir no editor" (spec 8).
- Itens da barra de status têm **ícone + texto + cor**, nunca só cor (spec 11.2, 11.3).
- A interface usa as variáveis `--vscode-*` e o acento `--cf-accent: #6D4DFF` (texto branco em cima). Contraste de texto ≥ 4.5:1.
- Todo texto visível passa por i18n com `en` e `pt-BR` desde já. O idioma vem de `vscode.env.language`.
- Caminhos no mapa são relativos à raiz do projeto, com `/`, mesmo no Windows.

## Review Focus

1. **Componente sem herança de atributos** (`inheritAttrs: false`, múltiplas raízes, `<Teleport>`): o `data-cf` do ponto de uso não aparece no DOM, mas a seleção ainda precisa achar o ponto de uso pela cadeia `__vueParentComponent` (Task 5, teste `resolves use-site id when attrs do not fall through`).
2. **`runtime.json` órfão depois de matar o processo** (`kill -9`, terminal fechado): a barra não pode ficar verde; o pid morto e o ping sem resposta viram "Vite parado" (Task 6, teste `stale runtime file reports vite stopped`).
3. **Caminhos no Windows** (barra invertida, letra de unidade em maiúscula ou minúscula): o mapa guarda `src/App.vue`, e "Abrir no editor" acha o arquivo (Task 2, teste `normalizes windows paths`; Task 6, teste `resolves file uri on windows root`).
4. **Clique em link ou botão de envio no modo Editar:** o app não pode navegar nem enviar formulário. No modo Navegar (padrão, usado para fazer login e andar pelo sistema), tudo funciona normalmente (Task 5, testes `edit mode swallows clicks` e `navigate mode passes clicks`).
5. **Templates incomuns** (`v-for` em `<template>`, `<slot>`, `<component :is>`, `<Teleport>`, raiz só com texto, `lang="pug"`): a instrumentação nunca pode quebrar a compilação (Task 2, teste `instrumented output still compiles`).

---

## Estrutura de arquivos

```
codeframe/
├── package.json                  # workspaces, scripts test/typecheck/build
├── tsconfig.base.json
├── vitest.workspace.ts
├── LICENSE  README.md  .gitignore
├── .github/workflows/ci.yml
├── packages/
│   ├── core/src/{ids.ts, runtime-info.ts, protocol.ts, index.ts}
│   ├── adapter-vue/src/{instrument.ts, index.ts}
│   ├── adapter-laravel-inertia/src/{detect.ts, session.ts, index.ts}
│   ├── vite-plugin/src/{index.ts, runtime-file.ts, middleware.ts}
│   ├── runtime/src/{index.ts, ids.ts, tree.ts, picker.ts, bridge.ts}
│   ├── extension/src/
│   │   ├── extension.ts               # activate: registra comandos
│   │   ├── panel.ts                   # WebviewPanel, CSP, ponte
│   │   ├── runtime-service.ts         # observa runtime.json, ping, pid
│   │   ├── source-index.ts            # mapa, resolve, snippet
│   │   ├── status.ts                  # computeStatus (puro)
│   │   ├── git-status.ts
│   │   └── actions.ts                 # abrir no editor, copiar, rodar dev, ajuste .env
│   └── webview/src/
│       ├── main.ts  App.vue  i18n.ts  bridge.ts  theme.css
│       └── components/{TopBar, LayersPanel, CanvasView, SelectionOverlay,
│                       InspectorPanel, CodePeek, StatusBar, SystemStopped}.vue
└── fixtures/vue-vite/            # projeto mínimo para testes do plugin
```

---

### Task 1: Monorepo e `@codeframe/core`

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `vitest.workspace.ts`, `.gitignore`, `LICENSE`, `README.md`
- Create: `packages/core/package.json`, `packages/core/tsconfig.json`, `packages/core/src/{ids.ts,runtime-info.ts,protocol.ts,index.ts}`
- Test: `packages/core/test/ids.test.ts`, `packages/core/test/runtime-info.test.ts`

**Interfaces:**
- Produces:
  - `cfId(relPath: string, offset: number): string`: FNV-1a 32 bits de `` `${relPath}:${offset}` `` em base36, com padding à esquerda até 7 caracteres.
  - `normalizeRelPath(root: string, file: string): string`: relativo à raiz, com `/`, sem `./`; comparação de unidade sem diferenciar maiúscula/minúscula no Windows.
  - `type SourceEntry = { id: string; file: string; line: number; column: number; tag: string; kind: 'element' | 'component'; inFor: boolean; inIf: boolean; inSlot: boolean }` (linha e coluna começam em 1).
  - `type RuntimeInfo = { viteUrl: string; appUrl: string; pid: number; pluginVersion: string; framework: 'vue-vite' | 'laravel-inertia'; token: string }`
  - `parseRuntimeInfo(json: unknown): RuntimeInfo | null`
  - `protocol.ts`: união discriminada `RuntimeToHost` (`cf:ready`, `cf:hover`, `cf:select`, `cf:rect`, `cf:tree`) e `HostToRuntime` (`cf:hello`, `cf:setMode`, `cf:selectByKey`, `cf:clearHover`); `type NodeRef = { key: string; ownId?: string; useIds: string[] }`; `type TreeNode = { key: string; ownId?: string; useIds: string[]; children: TreeNode[] }`; `type Rect = { x: number; y: number; width: number; height: number }`.
  - `type WebviewToExt` / `ExtToWebview` (`ready`, `state`, `map`, `snippet`, `openInEditor`, `copyPath`, `runDev`, `requestSnippet`, `applySessionFix`, `setLocale`).

- [ ] **Step 1: Criar o monorepo:** `git init`, `package.json` raiz com `"workspaces": ["packages/*"]` e os scripts `test` (`vitest run`), `typecheck` (`tsc -b`) e `build`; `tsconfig.base.json` strict; `.gitignore` com `node_modules`, `dist`, `.codeframe`, `*.vsix`; `LICENSE` MIT.
- [ ] **Step 2: Escrever os testes que falham**

```ts
// ids.test.ts
expect(cfId('src/App.vue', 120)).toBe(cfId('src/App.vue', 120));
expect(cfId('src/App.vue', 120)).not.toBe(cfId('src/App.vue', 121));
expect(cfId('src/App.vue', 0)).toMatch(/^[0-9a-z]{7}$/);
it('normalizes windows paths', () => {
  expect(normalizeRelPath('C:\\proj', 'c:\\proj\\src\\App.vue')).toBe('src/App.vue');
  expect(normalizeRelPath('/proj', '/proj/src/App.vue')).toBe('src/App.vue');
});
// runtime-info.test.ts
expect(parseRuntimeInfo({ viteUrl: 'http://localhost:5173/', appUrl: 'http://localhost:8000', pid: 10, pluginVersion: '0.1.0', framework: 'laravel-inertia', token: 'abc' })).not.toBeNull();
expect(parseRuntimeInfo({ viteUrl: 5173 })).toBeNull();
expect(parseRuntimeInfo({ ...valid, framework: 'react' })).toBeNull();
```

- [ ] **Step 3: Rodar `npm test -w @codeframe/core`.** Esperado: FALHA (módulos não existem).
- [ ] **Step 4: Implementar `ids.ts`, `runtime-info.ts` e `protocol.ts`** com as assinaturas acima (só tipos em `protocol.ts`).
- [ ] **Step 5: Rodar `npm test -w @codeframe/core && npm run typecheck`.** Esperado: PASSA.
- [ ] **Step 6: Commit:** `git commit -m "chore: monorepo and core types"`

---

### Task 2: Instrumentação de SFC (`@codeframe/adapter-vue`)

**Files:**
- Create: `packages/adapter-vue/src/instrument.ts`, `packages/adapter-vue/src/index.ts`
- Test: `packages/adapter-vue/test/instrument.test.ts`

**Interfaces:**
- Consumes: `cfId`, `normalizeRelPath`, `SourceEntry` (Task 1)
- Produces: `instrumentSfc(code: string, absFile: string, root: string): { code: string; entries: SourceEntry[] } | null`. Devolve `null` quando não há template, quando o template não é HTML (`lang` diferente de `html`) ou em erro de parse. Nunca lança erro.

Abordagem: `parse` do `@vue/compiler-sfc`, percorrer `descriptor.template.ast` (offsets absolutos no arquivo), inserir `` ` data-cf="${id}"` `` logo depois do nome da tag em cada nó `ELEMENT`, com `magic-string`. Pular as tags `template`, `slot`, `component` sem `:is` e os elementos que já têm `data-cf`. `kind` é `'component'` quando `tagType === COMPONENT`. `inFor`/`inIf` são verdadeiros quando o nó ou um ancestral tem `v-for` / `v-if|v-else-if|v-else|v-show`. `inSlot` é verdadeiro quando um ancestral é componente.

- [ ] **Step 1: Escrever os testes que falham**

```ts
const sfc = `<template>\n  <div class="a">\n    <BaseButton v-for="i in 3" :key="i">Oi</BaseButton>\n    <template v-if="x"><span>t</span></template>\n    <slot />\n  </div>\n</template>\n<script setup>const x = true</script>`;
const out = instrumentSfc(sfc, '/p/src/App.vue', '/p')!;
it('marks elements and components', () => {
  expect(out.entries.map(e => e.tag)).toEqual(['div', 'BaseButton', 'span']);
  expect(out.entries[1]).toMatchObject({ kind: 'component', line: 3, column: 5, inFor: true, file: 'src/App.vue' });
  expect(out.entries[2]).toMatchObject({ inIf: true, inSlot: false });
  expect(out.code).toContain(`<div data-cf="${out.entries[0].id}" class="a">`);
});
it('skips template and slot tags', () => expect(out.code).toMatch(/<template v-if="x">/));
it('is idempotent', () => expect(instrumentSfc(out.code, '/p/src/App.vue', '/p')!.code).toBe(out.code));
it('returns null for pug and script-only files', () => {
  expect(instrumentSfc('<template lang="pug">div</template>', '/p/a.vue', '/p')).toBeNull();
  expect(instrumentSfc('<script setup>1</script>', '/p/a.vue', '/p')).toBeNull();
});
it('instrumented output still compiles', () => {
  for (const tpl of ['<template v-for="i in 2" :key="i"><b/></template>', '<component :is="c"/>', '<Teleport to="body"><p/></Teleport>', 'só texto']) {
    const r = instrumentSfc(`<template>${tpl}</template>`, '/p/x.vue', '/p');
    const code = r ? r.code : `<template>${tpl}</template>`;
    const { descriptor } = parse(code);
    expect(compileTemplate({ source: descriptor.template!.content, filename: 'x.vue', id: 'x' }).errors).toEqual([]);
  }
});
```

- [ ] **Step 2: Rodar `npm test -w @codeframe/adapter-vue`.** Esperado: FALHA.
- [ ] **Step 3: Implementar `instrumentSfc`** conforme a abordagem acima.
- [ ] **Step 4: Rodar os testes.** Esperado: PASSA.
- [ ] **Step 5: Commit:** `git commit -m "feat(adapter-vue): instrument SFC templates with source ids"`

---

### Task 3: Adaptador Laravel + Inertia

**Files:**
- Create: `packages/adapter-laravel-inertia/src/{detect.ts,session.ts,index.ts}`
- Test: `packages/adapter-laravel-inertia/test/{detect,session}.test.ts`

**Interfaces:**
- Produces:
  - `isLaravelProject(root: string): boolean`: existe `artisan` e o `composer.json` exige `laravel/framework`.
  - `resolveAppUrl(env: Record<string, string | undefined>): string | null`: `APP_URL` sem barra final; `null` se vazio.
  - `checkSessionCookie(envText: string): { ok: boolean; sameSite: string | null; secure: boolean }`: `ok` só quando `SESSION_SAME_SITE=none` (sem diferenciar maiúscula) e `SESSION_SECURE_COOKIE=true`.
  - `proposeSessionFix(envText: string): string`: substitui ou acrescenta as duas chaves, preservando todas as outras linhas, comentários e o fim de linha (`\r\n` ou `\n`) do arquivo.

- [ ] **Step 1: Escrever os testes que falham**

```ts
expect(isLaravelProject(fixtureDir('laravel'))).toBe(true);   // artisan + composer.json com laravel/framework
expect(isLaravelProject(fixtureDir('vue-vite'))).toBe(false);
expect(resolveAppUrl({ APP_URL: 'http://localhost:8000/' })).toBe('http://localhost:8000');
expect(checkSessionCookie('SESSION_SAME_SITE=lax\n').ok).toBe(false);
const env = 'APP_NAME=Passe\r\n# sessão\r\nSESSION_SAME_SITE=lax\r\n';
const fixed = proposeSessionFix(env);
expect(fixed).toBe('APP_NAME=Passe\r\n# sessão\r\nSESSION_SAME_SITE=none\r\nSESSION_SECURE_COOKIE=true\r\n');
expect(checkSessionCookie(fixed).ok).toBe(true);
expect(proposeSessionFix(fixed)).toBe(fixed);
```

- [ ] **Step 2: Rodar os testes.** Esperado: FALHA.
- [ ] **Step 3: Implementar os quatro exports.** Os fixtures de pasta ficam em `test/fixtures/{laravel,vue-vite}`, com o mínimo de arquivos.
- [ ] **Step 4: Rodar os testes.** Esperado: PASSA.
- [ ] **Step 5: Commit:** `git commit -m "feat(adapter-laravel-inertia): detect project, app url and session cookie fix"`

---

### Task 4: `@codeframe/vite-plugin`

**Files:**
- Create: `packages/vite-plugin/src/{index.ts,runtime-file.ts,middleware.ts}`, `fixtures/vue-vite/{package.json,index.html,vite.config.ts,src/main.ts,src/App.vue,src/components/BaseButton.vue}`
- Test: `packages/vite-plugin/test/plugin.test.ts`

**Interfaces:**
- Consumes: `instrumentSfc` (Task 2), `isLaravelProject`, `resolveAppUrl` (Task 3), `RuntimeInfo`, `SourceEntry` (Task 1)
- Produces:
  - `export default function codeframe(): Plugin[]`: dois plugins, `codeframe:instrument` (`enforce: 'pre'`, `apply: 'serve'`, transforma `*.vue` sem query) e `codeframe:runtime` (`enforce: 'post'`, `apply: 'serve'`, prefixa `import 'virtual:codeframe/runtime';` no módulo principal de cada `.vue`).
  - Módulo virtual `virtual:codeframe/runtime`: `import { startRuntime } from '@codeframe/runtime'; startRuntime({ token, version })`.
  - `GET /__codeframe/ping` → `{ version }`; `GET /__codeframe/map` → `SourceEntry[]`, exige o cabeçalho `x-codeframe-token` (403 sem ele).
  - Arquivo `<root>/.codeframe/runtime.json` (`RuntimeInfo`) gravado no `listening` e apagado no `close` e no `exit` do processo; `<root>/.codeframe/.gitignore` com `*`.
  - O token tem 32 caracteres hex (`crypto.randomBytes(16)`) e é novo a cada início.
  - `appUrl`: `resolveAppUrl(loadEnv(mode, root, 'APP_'))` em projeto Laravel; senão, `server.resolvedUrls.local[0]`.

- [ ] **Step 1: Escrever os testes que falham** (com `createServer` do Vite no fixture e `server.listen(0)`)

```ts
it('writes runtime.json on listen', async () => {
  const info = parseRuntimeInfo(JSON.parse(await readFile(join(fixture, '.codeframe/runtime.json'), 'utf8')))!;
  expect(info).toMatchObject({ framework: 'vue-vite', pid: process.pid });
  expect(info.token).toMatch(/^[0-9a-f]{32}$/);
});
it('serves the map only with token', async () => {
  expect((await fetch(`${url}__codeframe/map`)).status).toBe(403);
  const entries = await (await fetch(`${url}__codeframe/map`, { headers: { 'x-codeframe-token': info.token } })).json();
  await server.transformRequest('/src/App.vue');
  expect(entries.some((e: SourceEntry) => e.file === 'src/App.vue')).toBe(true);
});
it('instruments vue and injects runtime', async () => {
  const r = await server.transformRequest('/src/App.vue');
  expect(r!.code).toContain('data-cf');
  expect(r!.code).toContain('virtual:codeframe/runtime');
});
it('removes runtime.json on close', async () => { await server.close(); expect(existsSync(runtimeFile)).toBe(false); });
it('does nothing in build', async () => {
  const out = await build({ root: fixture, logLevel: 'silent', build: { write: false } });
  expect(JSON.stringify(out)).not.toContain('data-cf');
});
```

- [ ] **Step 2: Rodar `npm test -w @codeframe/vite-plugin`.** Esperado: FALHA.
- [ ] **Step 3: Implementar o plugin.** O mapa fica em memória (`Map<id, SourceEntry>`) e é substituído por arquivo a cada transformação. `peerDependencies: { "vite": ">=6" }`.
- [ ] **Step 4: Rodar os testes.** Esperado: PASSA.
- [ ] **Step 5: Commit:** `git commit -m "feat(vite-plugin): instrument, announce server and serve source map"`

---

### Task 5: `@codeframe/runtime` (dentro do iframe)

**Files:**
- Create: `packages/runtime/src/{index.ts,ids.ts,tree.ts,picker.ts,bridge.ts}`
- Test: `packages/runtime/test/{ids,tree,picker,bridge}.test.ts` (ambiente jsdom)

**Interfaces:**
- Consumes: `NodeRef`, `TreeNode`, `Rect`, `RuntimeToHost`, `HostToRuntime` (Task 1)
- Produces:
  - `startRuntime(opts: { token: string; version: string }): void`: só age quando `window.parent !== window`; idempotente.
  - `readIds(el: Element): { ownId?: string; useIds: string[] }`: `ownId` vem de `el.__vnode?.props?.['data-cf']` (reserva: o atributo, quando o elemento não é raiz de componente). `useIds` sobe por `el.__vueParentComponent` enquanto `instance.subTree.el === el` e lê `instance.vnode.props?.['data-cf']`, do mais externo para o mais interno.
  - `keyOf(el: Element): string`: `` `${ownId ?? useIds[0]}#${n}` ``, em que `n` é a ordem do elemento entre os que têm o mesmo id, na ordem do documento.
  - `buildTree(root: Element): TreeNode[]`: só elementos com algum id; os filhos sem id são achatados no ancestral com id.
  - `type Mode = 'navigate' | 'edit'` (exportado de `@codeframe/core/protocol`).
  - `createBridge(win: Window, token: string): { getMode(): Mode; setMode(m: Mode): void; dispose(): void }`: aceita só mensagens com `event.source === win.parent`; até receber `cf:hello` com o token certo, ignora tudo. Responde `cf:ready` com `targetOrigin = event.origin` e usa essa origem em todos os envios seguintes.
  - Modos (decidido pelo usuário): **`'navigate'` (padrão, "Navegar")**, em que o site funciona normalmente e nada é interceptado, e **`'edit'` ("Editar")**, em que `pointermove` manda `cf:hover` e `click` (captura) manda `cf:select` com `preventDefault()` + `stopPropagation()`. `submit` também é bloqueado no `edit`.
  - Atualizações: `cf:rect` do selecionado e do hover em `scroll`/`resize` (um por quadro); `cf:tree` em `MutationObserver` com debounce de 150 ms.

- [ ] **Step 1: Escrever os testes que falham**

```ts
it('resolves use-site id when attrs do not fall through', () => {
  const el = document.createElement('div');
  Object.assign(el, { __vnode: { props: { 'data-cf': 'own0001' } },
    __vueParentComponent: { subTree: { el }, vnode: { props: { 'data-cf': 'use0001' } }, parent: null } });
  expect(readIds(el)).toEqual({ ownId: 'own0001', useIds: ['use0001'] });
});
it('keys repeated ids by order', () => { /* 3 <li data-cf="aaaaaaa"> */ expect(lis.map(keyOf)).toEqual(['aaaaaaa#0', 'aaaaaaa#1', 'aaaaaaa#2']); });
it('starts in navigate mode', () => { expect(bridge.getMode()).toBe('navigate'); });
it('ignores messages before a valid hello', () => { post({ type: 'cf:setMode', mode: 'edit' }); expect(bridge.getMode()).toBe('navigate'); });
it('rejects hello with wrong token', () => { post({ type: 'cf:hello', token: 'x' }); expect(parentPost).not.toHaveBeenCalled(); });
it('edit mode swallows clicks', () => { hello(); post({ type: 'cf:setMode', mode: 'edit' }); const ev = click(link); expect(ev.defaultPrevented).toBe(true); expect(parentPost).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'cf:select' }), 'vscode-webview://abc'); });
it('navigate mode passes clicks', () => { hello(); expect(click(link).defaultPrevented).toBe(false); });
it('blocks form submit in edit mode', () => { hello(); bridge.setMode('edit'); expect(submit(form).defaultPrevented).toBe(true); });
```

- [ ] **Step 2: Rodar `npm test -w @codeframe/runtime`.** Esperado: FALHA.
- [ ] **Step 3: Implementar os módulos** conforme as interfaces.
- [ ] **Step 4: Rodar os testes.** Esperado: PASSA.
- [ ] **Step 5: Commit:** `git commit -m "feat(runtime): picker, tree and secure bridge inside the app"`

---

### Task 6: Serviços da extensão (runtime, mapa, status)

**Files:**
- Create: `packages/extension/src/{runtime-service.ts,source-index.ts,status.ts,git-status.ts}`
- Test: `packages/extension/test/{runtime-service,source-index,status}.test.ts`

Toda a lógica testável fica sem importar `vscode`. As dependências de I/O entram por parâmetro.

**Interfaces:**
- Consumes: `RuntimeInfo`, `parseRuntimeInfo`, `SourceEntry` (Task 1), `checkSessionCookie` (Task 3)
- Produces:
  - `type ProbeResult = { runtime: RuntimeInfo | null; pidAlive: boolean; vitePing: { ok: boolean; version?: string }; app: { ok: boolean; status?: number; frameBlocked: boolean }; session?: { ok: boolean } }`
  - `probe(root: string, deps: { readFile; isPidAlive(pid: number): boolean; fetch }): Promise<ProbeResult>`. `frameBlocked` é verdadeiro com `X-Frame-Options` ou `frame-ancestors` no CSP da resposta. `session` só existe em projeto Laravel (lê `.env`).
  - `type StatusLevel = 'ok' | 'warn' | 'error' | 'off'`; `type StatusItem = { id: 'system' | 'app' | 'vite' | 'plugin' | 'git'; level: StatusLevel; labelKey: string; detailKey: string; action?: 'runDev' | 'installPlugin' | 'applySessionFix' | 'openSettings' }`
  - `computeStatus(p: ProbeResult, git: GitState, extVersion: string): StatusItem[]`: em `vue-vite`, um item `system` só; em `laravel-inertia`, `app` e `vite` separados. Plugin com major diferente do da extensão → `warn`. Sessão sem ajuste → `app` em `warn` com a ação `applySessionFix`. Sistema parado → ação `runDev`.
  - `type GitState = { kind: 'clean' | 'dirty' | 'conflict' | 'none' }`; `readGitState(root, exec)` (a partir de `git status --porcelain`; `UU`, `AA` e `DD` contam como conflito). `clean` e `dirty` → `ok`; `conflict` → `error`; `none` → `off`.
  - `class SourceIndex { constructor(fetchMap: () => Promise<SourceEntry[]>); refresh(): Promise<void>; get(id: string): SourceEntry | undefined; fileUri(root: string, e: SourceEntry): string }`
  - `readSnippet(text: string, line: number, context = 3): { startLine: number; lines: string[]; highlight: number }`

- [ ] **Step 1: Escrever os testes que falham**

```ts
it('stale runtime file reports vite stopped', async () => {
  const p = await probe(root, { readFile: async () => JSON.stringify(info), isPidAlive: () => false, fetch: rejecting });
  expect(computeStatus(p, { kind: 'clean' }, '0.1.0').find(i => i.id === 'system')).toMatchObject({ level: 'error', action: 'runDev' });
});
it('laravel splits app and vite', () => { expect(computeStatus(laravelOk, clean, '0.1.0').map(i => i.id)).toEqual(['app', 'vite', 'plugin', 'git']); });
it('session cookie needs fix', () => { expect(computeStatus({ ...laravelOk, session: { ok: false } }, clean, '0.1.0')[0]).toMatchObject({ id: 'app', level: 'warn', action: 'applySessionFix' }); });
it('plugin major mismatch warns', () => { expect(item(computeStatus(withPlugin('1.0.0'), clean, '0.1.0'), 'plugin').level).toBe('warn'); });
it('frame blocked is an error with detail', () => { expect(item(computeStatus(frameBlocked, clean, '0.1.0'), 'system').detailKey).toBe('status.system.frameBlocked'); });
it('git conflict', async () => { expect((await readGitState(root, async () => 'UU src/a.vue\n')).kind).toBe('conflict'); });
it('snippet highlights the line', () => { expect(readSnippet('a\nb\nc\nd\ne\nf\ng', 4, 2)).toEqual({ startLine: 2, lines: ['b', 'c', 'd', 'e', 'f'], highlight: 4 }); });
it('resolves file uri on windows root', () => { expect(index.fileUri('C:\\proj', entry)).toBe('file:///c%3A/proj/src/App.vue'); });
```

- [ ] **Step 2: Rodar `npm test -w codeframe`** (o nome do pacote da extensão é `codeframe`). Esperado: FALHA.
- [ ] **Step 3: Implementar os quatro módulos** conforme as interfaces. `fileUri` monta a URI no formato do `vscode.Uri.file(...).toString()`, sem importar `vscode`.
- [ ] **Step 4: Rodar os testes.** Esperado: PASSA.
- [ ] **Step 5: Commit:** `git commit -m "feat(extension): runtime probe, source index and status model"`

---

### Task 7: Webview (interface)

**Files:**
- Create: `packages/webview/{package.json,vite.config.ts,index.html}`, `packages/webview/src/{main.ts,App.vue,i18n.ts,bridge.ts,theme.css}`, `packages/webview/src/components/{TopBar,LayersPanel,CanvasView,SelectionOverlay,InspectorPanel,CodePeek,StatusBar,SystemStopped}.vue`
- Test: `packages/webview/test/{StatusBar,CodePeek,LayersPanel,SelectionOverlay,i18n}.test.ts`

**Interfaces:**
- Consumes: `ExtToWebview`, `WebviewToExt`, `RuntimeToHost`, `HostToRuntime`, `TreeNode`, `Rect`, `SourceEntry` (Task 1), `StatusItem` (Task 6)
- Produces:
  - `t(key: string, params?: Record<string, string | number>): string` e `setLocale(l: string)`: dicionários `en` e `pt-BR`. Um locale desconhecido cai em `en`. Uma chave ausente devolve a própria chave.
  - `useBridge()`: `{ post(msg: WebviewToExt); on(type, handler) }` sobre `acquireVsCodeApi()`.
  - Layout (spec 11.1): `TopBar` (marca "Codeframe", rota atual, alternância **Navegar / Editar** que manda `cf:setMode`; começa em Navegar; atalho `E` alterna; no modo Navegar a seleção, o overlay e o inspetor ficam ocultos), `LayersPanel` à esquerda, `CanvasView` no centro (iframe com `src = appUrl`, `cf:hello` no `load`, escala para caber na largura), `InspectorPanel` à direita, `StatusBar` no canto inferior esquerdo.
  - O `InspectorPanel` mostra nome (`tag`), tipo, `file:line`, as marcas `inFor`/`inIf`/`inSlot` como avisos em texto e o botão "Ver código". Ao selecionar, **não** pede o snippet.
  - `CodePeek`: emite `openInEditor` e `copyPath` e fecha com Esc e com o X.
  - `SystemStopped`: aparece no lugar do canvas quando `system`/`vite` está em `error`. Texto da spec 6.3 e botão que emite `runDev`.
  - Seleção pelo teclado: Esc seleciona o pai; setas ↑/↓ na árvore de camadas.

- [ ] **Step 1: Escrever os testes que falham**

```ts
it('status shows icon and text, not color only', () => {
  const w = mount(StatusBar, { props: { items: [{ id: 'vite', level: 'error', labelKey: 'status.vite', detailKey: 'status.vite.stopped' }] } });
  expect(w.find('[data-level="error"] svg').exists()).toBe(true);
  expect(w.text()).toContain(t('status.vite.stopped'));
});
it('selecting does not open code', async () => { await selectNode(w, 'aaaaaaa#0'); expect(posted).not.toContainEqual(expect.objectContaining({ type: 'requestSnippet' })); });
it('code peek emits open and copy', async () => { await w.get('[data-test=open]').trigger('click'); expect(w.emitted('openInEditor')).toHaveLength(1); });
it('overlay scales rects', () => { expect(overlayStyle({ x: 100, y: 50, width: 200, height: 40 }, 0.5)).toEqual({ left: '50px', top: '25px', width: '100px', height: '20px' }); });
it('pt-BR and fallback', () => { setLocale('pt-br'); expect(t('code.view')).toBe('Ver código'); setLocale('fr'); expect(t('code.view')).toBe('View code'); });
```

- [ ] **Step 2: Rodar `npm test -w @codeframe/webview`.** Esperado: FALHA.
- [ ] **Step 3: Implementar** a interface. Cores só por variáveis: `theme.css` define `--cf-accent: #6D4DFF` e usa `--vscode-editor-background`, `--vscode-sideBar-background`, `--vscode-foreground`, `--vscode-descriptionForeground`, `--vscode-focusBorder`, `--vscode-panel-border`. Foco visível em todo controle. Botão só com ícone leva `aria-label`.
- [ ] **Step 4: Rodar os testes e `npm run build -w @codeframe/webview`.** Esperado: PASSA, e gera `packages/webview/dist/index.html`.
- [ ] **Step 5: Commit:** `git commit -m "feat(webview): canvas shell, layers, inspector, code peek and status bar"`

---

### Task 8: Extensão de ponta a ponta

**Files:**
- Create: `packages/extension/{package.json,esbuild.mjs}`, `packages/extension/src/{extension.ts,panel.ts,actions.ts}`, `packages/extension/l10n/bundle.l10n.pt-br.json`
- Test: `packages/extension/test-e2e/activation.test.ts` (com `@vscode/test-electron`), `packages/extension/test/actions.test.ts`

**Interfaces:**
- Consumes: tudo das Tasks 1, 3, 6 e 7
- Produces:
  - Comando `codeframe.open` ("Codeframe: Open Canvas"), ativado também por `workspaceContains:**/vite.config.*`.
  - `panel.ts`: `WebviewPanel` em `ViewColumn.Active`, `retainContextWhenHidden: true`. CSP com `frame-src` só para `asExternalUri(appUrl)` e `asExternalUri(viteUrl)`, e scripts só por nonce. Repassa `state` (status + runtime) a cada mudança do `runtime.json` (`FileSystemWatcher`) e numa sonda a cada 5 s enquanto o painel está visível. Repassa o `map` depois de cada `cf:tree` (debounce de 300 ms).
  - `actions.ts`:
    - `pickDevCommand(root, read): { cmd: string } | null`: `composer dev` quando o `composer.json` tem `scripts.dev`; senão, `npm run dev` quando o `package.json` tem `scripts.dev`; senão, `null`.
    - `runDev`: cria (ou reaproveita) o terminal "Codeframe: dev" e chama `sendText(cmd)`, sem nada além disso.
    - `openInEditor(entry)`: `showTextDocument` em `ViewColumn.Beside`, com o cursor na linha e na coluna.
    - `copyPath(entry)`: copia `` `${file}:${line}` ``.
    - `applySessionFix`: abre `vscode.diff` entre o `.env` atual e a proposta (documento sem título), e depois um modal "Aplicar ajuste local de sessão?". Só grava se confirmar.
  - Item da barra de status do VS Code: o pior nível entre os `StatusItem`, com texto "Codeframe"; clique → `codeframe.open`.

- [ ] **Step 1: Escrever os testes que falham**

```ts
// actions.test.ts
expect(pickDevCommand(root, files({ 'composer.json': '{"scripts":{"dev":"x"}}', 'package.json': '{"scripts":{"dev":"vp dev"}}' }))).toEqual({ cmd: 'composer dev' });
expect(pickDevCommand(root, files({ 'package.json': '{"scripts":{"dev":"vite"}}' }))).toEqual({ cmd: 'npm run dev' });
expect(pickDevCommand(root, files({}))).toBeNull();
// activation.test.ts (test-electron, workspace = fixtures/vue-vite)
expect((await vscode.commands.getCommands(true))).toContain('codeframe.open');
await vscode.commands.executeCommand('codeframe.open');
expect(vscode.window.tabGroups.all.flatMap(g => g.tabs).some(t => t.label === 'Codeframe')).toBe(true);
```

- [ ] **Step 2: Rodar `npm test -w codeframe` e `npm run test:e2e -w codeframe`.** Esperado: FALHA.
- [ ] **Step 3: Implementar `extension.ts`, `panel.ts`, `actions.ts`** e o bundle com esbuild (`dist/extension.js`, com `vscode` como externo). O `dist` da webview é copiado para `packages/extension/media/`.
- [ ] **Step 4: Rodar os testes.** Esperado: PASSA.
- [ ] **Step 5: Commit:** `git commit -m "feat(extension): canvas panel, actions and status bar item"`

---

### Task 9: CI e verificação real

**Files:**
- Create: `.github/workflows/ci.yml`, `docs/dev-setup.md`
- Modify: `README.md`

- [ ] **Step 1: CI:** GitHub Actions em `ubuntu-latest`, `windows-latest` e `macos-latest`, com Node 20 e 24, rodando `npm ci`, `npm run typecheck`, `npm test` e `npm run build`; e2e só no Ubuntu (com `xvfb-run`).
- [ ] **Step 2: `docs/dev-setup.md`:** como rodar a extensão em modo de desenvolvimento (F5 com "Run Extension") e como ligar o plugin num projeto local por `npm install <caminho>/packages/vite-plugin`.
- [ ] **Step 3: Verificação manual no `fixtures/vue-vite`:** `npm run dev` no fixture → abrir o Codeframe → a barra mostra Sistema, Plugin e Git em verde; no modo Navegar os links funcionam; no modo Editar, clicar num botão seleciona sem navegar; Esc sobe para o pai; "Ver código" mostra o trecho certo; "Abrir no editor" abre na linha certa; parar o servidor mostra o estado parado com "Rodar npm run dev".
- [ ] **Step 4: Verificação manual no Passe. Pedir aprovação ao usuário antes**, porque adiciona o plugin no `vite.config.js` e no `package.json` do Passe só localmente, sem commit. Esperado: App e Vite separados; aviso de sessão com o diff do `.env`; depois de aplicar e fazer login no modo Navegar e trocar para Editar, a seleção de componentes Vuetify e do projeto aponta o `arquivo:linha` certo. Depois, desfazer as mudanças locais no Passe.
- [ ] **Step 5: Commit:** `git commit -m "ci: test matrix and dev setup docs"`

---

## Próximos planos (fases 2 a 6 da spec)

Cada fase ganha um plano próprio, escrito quando a anterior estiver pronta:
- **Fase 2, Edição:** motor de operações (spec 7.4), painel de propriedades (7.2), alcance instância × componente e largura × estado (7.2.1), estratégia de estilos (7.3), desfazer e refazer, os caminhos da 7.6, instalação automática do plugin (6.4) e a reserva sem plugin pelo gancho do Vue DevTools (seção 4).
- **Fase 3, Layout:** mover, excluir, inserir e envolver (7.5), paleta, larguras e o modo "Todas as larguras" (7.1).
- **Fase 4, Design system:** seção 10 e o `DraftService` com rascunho e prévia (9.5).
- **Fase 5, IA:** seção 9 inteira.
- **Fase 6, Produto:** tom visual final, i18n completa, documentação, site, publicação (seção 13) e o relatório "não consegui editar" (7.6).
