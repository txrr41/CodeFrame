# Codeframe · Fase 2 (Edição) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** No modo Editar, selecionar um elemento do site real e mudar texto, props, classes, espaçamento, tamanho, layout, borda, raio, cores e tipografia por um painel de propriedades, com cada mudança gravada no `.vue` certo por um patch mínimo, desfazer e refazer, e uma explicação com alternativa sempre que a edição direta não for possível.

**Architecture:** Um pacote novo e puro, `@codeframe/edit-engine`, recebe o texto do arquivo, a `SourceEntry` e uma operação tipada (`EditOp`) e devolve o texto novo ou um motivo de recusa. O runtime passa a informar os valores atuais do elemento selecionado (estilos computados, classes, texto, props dos componentes) e permite editar texto direto na tela. A extensão aplica as operações com `WorkspaceEdit` + salvar (o Vite recarrega sozinho) e guarda o histórico para desfazer. A webview ganha o painel de propriedades e os avisos de "não dá direto, faça assim".

**Tech Stack:** o mesmo da Fase 1 (TypeScript strict, npm workspaces, Vitest, `@vue/compiler-sfc`, `magic-string`, Vue 3.5 na webview, VS Code API) + `magicast` (edição do `vite.config` na instalação automática do plugin).

**Spec:** `docs/superpowers/specs/2026-11-05-codeframe-design.md` (seções 6.4, 7.2, 7.2.1, 7.3, 7.4, 7.6; fase 2 da seção 14). Base de código: branch `fase-1-fundacao` (Fase 1 concluída, ainda não mesclada na `main`). A Fase 2 é feita na branch `fase-2-edicao`, criada a partir dela.

## Desvios da spec decididos neste plano (o usuário vê esta lista)

- **Sem a reserva "B" (seção 4).** O app roda num iframe de outra origem; sem o plugin não há script dentro dele, então não existe leitura só-leitura possível. Sem plugin: só o estado "Instalar o plugin" (com a instalação automática da Task 11).
- **"Só nesta largura" (7.2.1) vai para a Fase 3**, junto com as larguras de tela. Nesta fase existe só o alcance por estado: hover, focus e active.
- **Forçar `v-if` (7.6) e "Criar uma prop para mudar só este" (7.2.1) vão para a Fase 3.** Nesta fase, esses casos mostram a origem e as alternativas que existem ("Mudar todos os N usos", "Abrir no código").
- **"Pedir para a IA" (7.6) aparece na Fase 5.** Nenhum botão desabilitado é mostrado antes disso.
- **Tokens do design system no painel (7.2) vêm na Fase 4.** Nesta fase o painel mostra valores crus.
- **Props de componentes vêm do runtime** (as opções `props` da instância Vue, em dev), não do `web-types` do Vuetify. Isso cobre componentes do projeto e do Vuetify do mesmo jeito.

## Global Constraints

- Branch `fase-2-edicao` em `C:\estudos-hipe\codeframe`; commits terminam com uma linha em branco e `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- TypeScript `strict: true`; cada pacote com seu `vitest.config.ts` (a pasta `C:/estudos-hipe` tem um `vite.config.ts` alheio).
- **Patch mínimo:** nenhuma operação reformata o arquivo; só o trecho alterado muda. Indentação (tabs/espaços) e fim de linha (`\r\n`/`\n`) do arquivo são preservados.
- **Estilo inline só quando a estratégia é `inline`.** Por padrão nunca se grava `style="..."`.
- **Nenhum arquivo é escrito com alterações não salvas no editor** (a extensão recusa e avisa).
- **Nenhum arquivo fora da raiz do projeto é escrito** (`resolveInside` da Fase 1).
- Clicar num elemento nunca abre o código (continua valendo).
- Todo texto visível em `en` e `pt-BR`.
- Caminhos de arquivo nunca vão para o DOM do app do usuário.
- Mensagens de origem: a webview aceita mensagens da extensão pela origem da própria webview (`e.origin === window.location.origin`), como corrigido em `1736941`.

## Review Focus

1. **Arquivo com alterações não salvas no editor:** a edição pelo canvas é recusada com aviso, nunca grava por cima (Task 8, teste `refuses when the document is dirty`).
2. **Arquivo mudou entre o mapa e a edição** (HMR ainda não chegou, edição manual): o motor nunca altera um elemento diferente; a extensão atualiza o mapa uma vez e tenta de novo, senão avisa (Task 2, teste `rejects a stale entry`; Task 8, teste `refreshes the map once on stale`).
3. **Arquivos com CRLF e com tabs:** o resultado mantém os dois (Task 3, teste `keeps CRLF and tabs`; Task 4, teste `new style block uses the file eol`).
4. **Blocos de estilo variados** (`<style scoped lang="scss">`, `<style>` sem scoped, dois blocos, `<style module>`): a regra vai para o bloco `scoped` existente; sem ele, um novo `<style scoped>` é criado; `<style module>` e blocos não-scoped nunca são tocados (Task 4, teste `picks the scoped block`).
5. **Elemento dentro de `v-for`:** a edição altera a linha do template uma vez e o painel avisa antes que muda todos os itens (Task 10, teste `warns before editing a v-for item`).

---

## Estrutura de arquivos

```
packages/
├── core/src/edit.ts                 # EditOp, StyleProp, NodeInfo, InspectData, EditFailure (+ export no index)
├── core/src/protocol.ts             # novas mensagens (Task 1)
├── edit-engine/src/
│   ├── locate.ts                    # acha o nó pelo SourceEntry; describeNode
│   ├── ops.ts                       # setText, setProp, addClass, removeClass
│   ├── styles.ts                    # setStyle: utilitários, <style scoped>, inline
│   ├── context.ts                   # detectStyleContext (vuetify/tailwind/scoped, inline proibido)
│   └── index.ts                     # applyEdit(...)
├── runtime/src/{inspect.ts, force-state.ts, text-edit.ts}
├── extension/src/{edit-service.ts, history.ts, install-plugin.ts}
└── webview/src/
    ├── edit.ts                      # useEdit(): envia ops, recebe resultados, histórico
    └── components/properties/
        ├── PropertiesPanel.vue  ScopeBar.vue  EditNotice.vue
        ├── SpacingSection.vue  SizeSection.vue  LayoutSection.vue
        ├── AppearanceSection.vue  TypographySection.vue
        ├── ClassesSection.vue  StatesSection.vue  PropsSection.vue
        └── fields/{NumberField, ColorField, SelectField, TextField}.vue
```

---

### Task 1: Tipos de edição e protocolo

**Files:**
- Create: `packages/core/src/edit.ts`
- Modify: `packages/core/src/index.ts`, `packages/core/src/protocol.ts`
- Test: `packages/core/test/edit.test.ts`

**Interfaces:**
- Produces (em `@codeframe/core`):
  - `type StyleProp` = união literal de: `margin-top`, `margin-right`, `margin-bottom`, `margin-left`, `padding-top`, `padding-right`, `padding-bottom`, `padding-left`, `gap`, `row-gap`, `column-gap`, `width`, `height`, `min-width`, `max-width`, `min-height`, `max-height`, `display`, `flex-direction`, `flex-wrap`, `justify-content`, `align-items`, `grid-template-columns`, `grid-template-rows`, `background-color`, `color`, `opacity`, `border-top-left-radius`, `border-top-right-radius`, `border-bottom-right-radius`, `border-bottom-left-radius`, `border-top-width`, `border-right-width`, `border-bottom-width`, `border-left-width`, `border-style`, `border-color`, `font-family`, `font-size`, `font-weight`, `line-height`, `letter-spacing`, `text-align`.
  - `const STYLE_PROPS: readonly StyleProp[]` (a mesma lista, nesta ordem).
  - `type PseudoState = 'hover' | 'focus' | 'active'`.
  - `type EditOp =`
    `| { kind: 'setText'; id: string; text: string }`
    `| { kind: 'setProp'; id: string; name: string; value: string | number | boolean | null }`
    `| { kind: 'addClass' | 'removeClass'; id: string; className: string }`
    `| { kind: 'setStyle'; id: string; property: StyleProp; value: string | null; state: PseudoState | null }`
    (`id` é o id de uma `SourceEntry`; `value: null` remove.)
  - `type EditFailure = 'stale' | 'notFound' | 'dynamic' | 'unsupported' | 'dirty' | 'outsideRoot' | 'writeFailed'`.
  - `type NodeInfo = { tag: string; isComponent: boolean; text: { source: 'static' | 'interpolation' | 'mixed' | 'none'; value: string | null; expression: string | null }; attrs: { name: string; value: string | null; bound: boolean }[]; staticClasses: string[]; dynamicClass: boolean; dynamicStyle: boolean; inFor: boolean; inIf: boolean; inSlot: boolean }`.
  - `type PropInfo = { name: string; type: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'function' | 'any'; required: boolean; value: string | number | boolean | null }` (valores não primitivos viram `null`).
  - `type InspectData = { styles: Record<StyleProp, string>; classes: string[]; text: string | null; components: { id: string; name: string; props: PropInfo[] }[] }`.
  - `type HistoryState = { canUndo: boolean; canRedo: boolean; undoLabel: string | null; redoLabel: string | null }`.
  - Protocolo (acrescentar às uniões existentes):
    - `HostToRuntime`: `{ type: 'cf:inspect'; key: string }`, `{ type: 'cf:forceState'; key: string | null; state: PseudoState | null }`.
    - `RuntimeToHost`: `{ type: 'cf:inspected'; key: string; data: InspectData }`, `{ type: 'cf:textCommit'; key: string; text: string }`.
    - `WebviewToExt`: `{ type: 'edit'; requestId: number; op: EditOp }`, `{ type: 'describe'; id: string }`, `{ type: 'undo' }`, `{ type: 'redo' }`.
    - `ExtToWebview`: `{ type: 'editResult'; requestId: number; ok: true } | { type: 'editResult'; requestId: number; ok: false; reason: EditFailure; detail: string | null }`, `{ type: 'nodeInfo'; id: string; info: NodeInfo | null }`, `{ type: 'history'; state: HistoryState }`.

- [ ] **Step 1: Teste que falha** (`edit.test.ts`): `STYLE_PROPS` tem 43 itens sem repetição e contém `'padding-top'` e `'text-align'`; um objeto `EditOp` de cada `kind` compila (teste de tipo com `expectTypeOf`).
- [ ] **Step 2:** `npm test -w @codeframe/core` → FALHA.
- [ ] **Step 3:** criar `edit.ts`, exportar no `index.ts`, acrescentar as mensagens ao `protocol.ts`.
- [ ] **Step 4:** `npm test -w @codeframe/core && npm run typecheck` → PASSA (os outros pacotes continuam compilando: as uniões só cresceram).
- [ ] **Step 5:** `git commit -m "feat(core): edit operations, inspect data and edit messages"`

---

### Task 2: `@codeframe/edit-engine` — localizar e descrever

**Files:**
- Create: `packages/edit-engine/{package.json,tsconfig.json,vitest.config.ts}`, `packages/edit-engine/src/{locate.ts,index.ts}`; referência no `tsconfig.json` raiz
- Test: `packages/edit-engine/test/locate.test.ts`

**Interfaces:**
- Consumes: `SourceEntry`, `NodeInfo` (Task 1); os nomes `ELEMENT_ATTR`/`USE_ATTR_PREFIX` não são usados (o motor trabalha no fonte original, sem instrumentação).
- Produces:
  - `type Located = { node: ElementNode; source: string; eol: '\n' | '\r\n'; indent: string }` (`ElementNode` = nó de elemento do AST do `@vue/compiler-sfc`, tipado localmente como na Fase 1).
  - `locate(source: string, entry: SourceEntry): Located | { fail: 'stale' | 'notFound' }`: re-faz o parse; o nó é o elemento cuja tag começa exatamente em `entry.line`/`entry.column`. Se existe um elemento nessa posição com tag diferente de `entry.tag`, ou nenhum elemento ali → `stale`. Arquivo sem template → `notFound`.
  - `describeNode(source: string, entry: SourceEntry): NodeInfo | null` (null quando `locate` falha). `text.source`: `static` quando os filhos são só texto; `interpolation` quando são só um `{{ expr }}` (e `expression` = o texto de `expr`, sem espaços nas pontas); `mixed` com texto e interpolação; `none` sem filhos de texto. `attrs`: atributos estáticos (`bound: false`) e `v-bind`/`:x` (`bound: true`, `value` = expressão); `class`/`style` entram em `staticClasses`/`dynamicClass`/`dynamicStyle`, não em `attrs`. `inFor`/`inIf`/`inSlot` vêm da `entry`.
  - `indent` = espaços/tabs no começo da linha da tag; `eol` = o primeiro fim de linha do arquivo (`\n` se não houver).

- [ ] **Step 1: Testes que falham** (`locate.test.ts`)

```ts
const sfc = '<template>\n  <div class="a">\n    <h1>{{ title }}</h1>\n    <p>Oi <b>x</b></p>\n    <BaseButton :size="2" disabled>Ok</BaseButton>\n  </div>\n</template>\n';
const e = (line: number, column: number, tag: string) => ({ id: 'x', file: 'src/A.vue', line, column, tag, kind: 'element', inFor: false, inIf: false, inSlot: false }) as SourceEntry;
it('locates by line and column', () => expect((locate(sfc, e(3, 5, 'h1')) as Located).node.tag).toBe('h1'));
it('rejects a stale entry', () => expect(locate(sfc, e(3, 5, 'h2'))).toEqual({ fail: 'stale' }));
it('describes interpolation text', () => expect(describeNode(sfc, e(3, 5, 'h1'))!.text).toEqual({ source: 'interpolation', value: null, expression: 'title' }));
it('describes mixed text', () => expect(describeNode(sfc, e(4, 5, 'p'))!.text.source).toBe('mixed'));
it('describes attrs', () => expect(describeNode(sfc, e(5, 5, 'BaseButton'))!.attrs).toEqual([{ name: 'size', value: '2', bound: true }, { name: 'disabled', value: null, bound: false }]));
it('keeps CRLF info', () => expect((locate(sfc.replace(/\n/g, '\r\n'), e(3, 5, 'h1')) as Located).eol).toBe('\r\n'));
```

- [ ] **Step 2:** `npm test -w @codeframe/edit-engine` → FALHA.
- [ ] **Step 3:** implementar `locate.ts` (dependências: `@vue/compiler-sfc`, `@codeframe/core`).
- [ ] **Step 4:** testes → PASSA; `npm run typecheck` → PASSA.
- [ ] **Step 5:** `git commit -m "feat(edit-engine): locate and describe template nodes"`

---

### Task 3: Operações de texto, props e classes

**Files:**
- Create: `packages/edit-engine/src/ops.ts`; Modify: `packages/edit-engine/src/index.ts`
- Test: `packages/edit-engine/test/ops.test.ts`

**Interfaces:**
- Consumes: `locate`, `Located` (Task 2); `EditOp`, `EditFailure` (Task 1).
- Produces: `type EditResult = { ok: true; text: string } | { ok: false; reason: EditFailure; detail: string | null }`; `applyNodeOp(source: string, entry: SourceEntry, op: Exclude<EditOp, { kind: 'setStyle' }>): EditResult`.
  - `setText`: só com `text.source === 'static'` ou `'none'` (substitui/insere o conteúdo entre as tags; o texto é escapado: `<` → `&lt;`, `&` → `&amp;`, `{{` → `{{ '{{' }}`). Interpolação → `{ ok: false, reason: 'dynamic', detail: <expression> }`; `mixed` → `unsupported`. Elemento auto-fechado (`<p/>`) vira `<p>texto</p>`.
  - `setProp`: string → `name="valor"` (aspas escapadas como `&quot;`); número → `:name="3"`; `true` → atributo sem valor `name`; `false` → `:name="false"`; `null` → remove o atributo (estático ou ligado). Se o atributo existe ligado a uma expressão que não é um literal (número, `true`/`false`, string entre aspas), → `dynamic` com `detail` = a expressão. Atributo novo entra no fim da tag de abertura, antes de `>`/`/>`, separado por um espaço (ou, se os atributos existentes estão um por linha, numa linha nova com a mesma indentação deles).
  - `addClass`/`removeClass`: altera só o `class="..."` estático (cria se não existe; remove o atributo se ficar vazio). `:class` existente não impede (fica intacto). Nome de classe inválido (fora de `^-?[_a-zA-Z][_a-zA-Z0-9-]*$`) → `unsupported`.

- [ ] **Step 1: Testes que falham** (casos de arquivo antes → depois, comparando o texto inteiro):
  - `setText` estático em `<h1>Oi</h1>` → `<h1>Tchau</h1>`; com `{{ title }}` → `{ ok: false, reason: 'dynamic', detail: 'title' }`; texto `a < b` é escapado.
  - `setProp` string, número, `true`, `false`, `null` em `<BaseButton :size="2" disabled>`; `:to="route"` → `dynamic` / `'route'`.
  - `addClass` cria `class`; `removeClass` do último nome remove o atributo; `:class` preservado.
  - `keeps CRLF and tabs`: arquivo com `\r\n` e tabs → só o trecho muda (compare `result.text` com o esperado byte a byte).
  - Fora do elemento nada muda: `result.text.length - source.length` é exatamente o tamanho da mudança.
- [ ] **Step 2:** testes → FALHA.
- [ ] **Step 3:** implementar com `magic-string` sobre os offsets do AST.
- [ ] **Step 4:** testes → PASSA.
- [ ] **Step 5:** `git commit -m "feat(edit-engine): text, prop and class operations"`

---

### Task 4: Estilos — contexto e escrita

**Files:**
- Create: `packages/edit-engine/src/{context.ts,styles.ts}`; Modify: `index.ts`
- Test: `packages/edit-engine/test/{context,styles}.test.ts`

**Interfaces:**
- Consumes: `locate` (Task 2), `EditResult` (Task 3), `StyleProp`, `PseudoState` (Task 1).
- Produces:
  - `type StyleContext = { strategy: 'vuetify' | 'tailwind' | 'scoped' | 'inline'; bem: boolean }`.
  - `detectStyleContext(files: { packageJson: string | null; rules: string[]; config: string | null }, sampleTemplate: string | null): StyleContext`. Ordem: `config` (`codeframe.config.json`, chave `styleStrategy` com um dos 4 valores) vence; senão `vuetify` se a dependência `vuetify` existe; senão `tailwind` se `tailwindcss` existe; senão `scoped`. `inline` só por `config`. `bem` = o template de exemplo tem classe com `__`. (`rules` é aceito para registrar a proibição de inline em logs; como inline nunca é automático, nenhuma outra regra depende dele.)
  - `applyStyle(source: string, entry: SourceEntry, op: Extract<EditOp, { kind: 'setStyle' }>, ctx: StyleContext, fileBase: string): EditResult`.
- Regras de escrita:
  1. **Utilitários** (só sem `state` ou, em Tailwind, com `state`): margin/padding com valor em px múltiplo de 4.
     - Vuetify: `m|p` + lado (`t`,`b`,`l`,`r`, ou `a` quando a op é aplicada nos 4 lados — nesta fase cada op é um lado, então só `t/b/l/r`) + `-` + `n` (0–16, `n` = px/4) ou `-n<k>` para negativos. Ex.: `padding-top: 16px` → `pt-4`.
     - Tailwind: `pt-4` (escala `n` = px/4, qualquer inteiro ≥ 0; negativos `-mt-2`); com `state` → `hover:pt-4`.
     - A classe utilitária do mesmo lado/propriedade que já existir é substituída (`pt-2` → `pt-4`); `value: null` remove a utilitária.
     - Valor que não cabe na escala → cai para a regra 2.
  2. **`<style scoped>`:** o elemento ganha uma classe gerada (reaproveita uma gerada antes, prefixo do arquivo). Nome: com `bem` e classe estática na raiz do template → `<raiz>__<tag>`; senão `<fileBase em kebab>-<tag>`; se já usado por outro elemento, sufixo `-2`, `-3`… A regra vai no primeiro bloco `<style scoped>` (qualquer `lang`); sem ele, um bloco `<style scoped>` novo no fim do arquivo, com o `eol` do arquivo. Seletor `.<classe>` ou `.<classe>:<state>`; propriedade dentro da regra existente é substituída, senão acrescentada; `value: null` remove a declaração (e a regra, se ficar vazia). Nunca toca `<style module>` nem `<style>` sem `scoped`.
  3. **Inline:** só com `strategy: 'inline'`: altera `style="..."` estático.

- [ ] **Step 1: Testes que falham:**
  - `context`: config `{"styleStrategy":"inline"}` vence; `vuetify` > `tailwind` > `scoped`; `bem` detectado.
  - `styles`: Vuetify `padding-top 16px` → `class="pt-4"`; troca `pt-2`→`pt-4`; `13px` → classe gerada + regra no `<style scoped>`; Tailwind `hover` → `hover:pt-4`; scoped com `state: 'hover'` → `.x:hover { ... }`.
  - `picks the scoped block`: arquivo com `<style>` + `<style scoped lang="scss">` → regra entra no scoped; arquivo só com `<style module>` → bloco novo `<style scoped>` criado e o `module` intacto.
  - `new style block uses the file eol`: arquivo CRLF → bloco novo com `\r\n`.
  - `removes an empty rule` com `value: null`.
- [ ] **Step 2:** → FALHA. **Step 3:** implementar. **Step 4:** → PASSA.
- [ ] **Step 5:** `git commit -m "feat(edit-engine): style strategy and style writing"`

---

### Task 5: `applyEdit` e alcance instância × componente

**Files:**
- Modify: `packages/edit-engine/src/index.ts`
- Create: `packages/edit-engine/src/scope.ts`
- Test: `packages/edit-engine/test/scope.test.ts`

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces:
  - `applyEdit(source: string, entry: SourceEntry, op: EditOp, ctx: StyleContext, fileBase: string): EditResult` (despacha para `applyNodeOp`/`applyStyle`).
  - `type ScopeTarget = { scope: 'instance' | 'component'; id: string; file: string; usages: number }`.
  - `scopeTargets(node: { ownId?: string; useIds: string[] }, entries: Record<string, SourceEntry>): ScopeTarget[]`: regra da spec 7.2.1.
    - Com `useIds` (o elemento é raiz de componente): `instance` = `useIds[0]` (o uso mais externo, no arquivo da página) e `component` = `ownId` (o arquivo do componente), com `usages` = quantas entradas `kind: 'component'` do mapa têm a mesma `tag` do uso.
    - Sem `useIds`: um só alvo `component` = `ownId`, `usages` = 1 se o arquivo do elemento é uma página (nenhuma entrada de componente tem como tag o nome do arquivo), senão o número de usos daquele componente (`tag` = nome do arquivo sem `.vue`).
  - O primeiro alvo da lista é o padrão (`instance` quando existe).

- [ ] **Step 1: Testes que falham:** raiz de `BaseButton` usada 7 vezes → `[{instance, id: use}, {component, usages: 7}]`; elemento interno de `ProductCard` (3 usos) → `[{component, usages: 3}]`; elemento de página → `[{component, usages: 1}]`; `applyEdit` despacha `setStyle` para estilos e `setProp` para ops.
- [ ] **Step 2–4:** FALHA → implementar → PASSA.
- [ ] **Step 5:** `git commit -m "feat(edit-engine): applyEdit and instance/component scope"`

---

### Task 6: Runtime — inspecionar e forçar estado

**Files:**
- Create: `packages/runtime/src/{inspect.ts,force-state.ts}`; Modify: `packages/runtime/src/index.ts`, `bridge.ts`
- Test: `packages/runtime/test/{inspect,force-state}.test.ts` (jsdom; um teste com Vue real como em `vue-real.test.ts`)

**Interfaces:**
- Consumes: `InspectData`, `PropInfo`, `STYLE_PROPS`, `PseudoState`, mensagens da Task 1; `readIds`/chaves da Fase 1.
- Produces:
  - `inspect(el: Element): InspectData`: `styles` de `getComputedStyle` para cada `STYLE_PROPS`; `classes` = `classList` sem as que começam com `data-cf`; `text` = `textContent` quando todos os filhos são nós de texto, senão `null`; `components` = para cada id em `readIds(el).useIds`, a instância Vue correspondente na cadeia `__vueParentComponent` → `{ id, name: type.name ?? type.__name ?? 'Anonymous', props }`, com `props` das opções normalizadas (`instance.propsOptions[0]`) e valores de `instance.props` (só primitivos; o resto `null`). Sem internals do Vue → `components: []`.
  - Ao receber `cf:inspect { key }` (depois do hello): responde `cf:inspected { key, data }`; chave desconhecida → nada.
  - `forceState(doc, el | null, state | null)`: para `state`, copia as regras CSS de `document.styleSheets` cujo seletor tem `:<state>` para uma `<style data-cf-force>` com o seletor trocado por `[data-cf-force-<state>]` no lugar do pseudo, e marca `el` com esse atributo; `null` remove a marca e a folha. Folhas inacessíveis (CORS) são puladas.
  - `cf:forceState` aplica `forceState`; trocar de seleção ou de modo para `navigate` limpa.

- [ ] **Step 1: Testes que falham:** `inspect` devolve `padding-top` de um estilo definido; `text` null com filhos elemento; com Vue real, `components[0].name === 'Inner'` e `props` com `{ name: 'label', type: 'string', value: 'Oi' }`; `forceState` faz um `.x:hover{color:red}` valer com a marca (o `getComputedStyle(el).color` muda); `cf:inspect` antes do hello não responde.
- [ ] **Step 2–4:** FALHA → implementar → PASSA.
- [ ] **Step 5:** `git commit -m "feat(runtime): inspect selected element and force pseudo states"`

---

### Task 7: Runtime — editar texto na tela

**Files:**
- Create: `packages/runtime/src/text-edit.ts`; Modify: `picker.ts`, `index.ts`
- Test: `packages/runtime/test/text-edit.test.ts`

**Interfaces:**
- Consumes: picker e bridge da Fase 1; `cf:textCommit` (Task 1).
- Produces: no modo `edit`, duplo clique num elemento cujos filhos são só texto liga `contenteditable="plaintext-only"` nele, foca e seleciona tudo. `Enter` (sem Shift) ou perder o foco → envia `cf:textCommit { key, text }` (só se o texto mudou) e desliga a edição. `Esc` → restaura o texto original sem enviar. Enquanto edita, o picker não intercepta cliques nem teclas dentro do elemento; o encaminhamento de `E`/`Esc` da Fase 1 não dispara (o foco está num `contenteditable`).

- [ ] **Step 1: Testes que falham:** dblclick → `contenteditable` ligado; digitar + Enter → mensagem com o texto novo; Esc → texto restaurado e nada enviado; elemento com filho `<b>` → não entra em edição; no modo `navigate` nada acontece.
- [ ] **Step 2–4:** FALHA → implementar → PASSA.
- [ ] **Step 5:** `git commit -m "feat(runtime): inline text editing"`

---

### Task 8: Extensão — aplicar edições e histórico

**Files:**
- Create: `packages/extension/src/{edit-service.ts,history.ts}`; Modify: `panel.ts`, `helpers.ts` (`parseWebviewMessage` para `edit`/`describe`/`undo`/`redo`), `extension.ts`, `l10n/bundle.l10n.pt-br.json`
- Test: `packages/extension/test/{edit-service,history}.test.ts`

**Interfaces:**
- Consumes: `applyEdit`, `describeNode`, `detectStyleContext` (Tasks 2–5); `SourceIndex`, `resolveInside`, `fetchMap` (Fase 1).
- Produces:
  - `class History { push(e: { label: string; files: { path: string; before: string; after: string }[] }): void; undo(read): Promise<UndoResult>; redo(read): Promise<UndoResult>; state(): HistoryState }` — limite de 100 entradas; `undo` só reverte se o conteúdo atual de cada arquivo é igual ao `after` (senão `{ ok: false, reason: 'stale' }` e a entrada sai da pilha).
  - `class EditService` (sem `vscode`; I/O injetado: `readFile`, `writeFile` (aplica e salva), `isDirty(path)`, `refreshMap()`, `entries()`, `styleContext()`): `edit(op): Promise<EditResult>` — resolve a entrada pelo id; arquivo fora da raiz → `outsideRoot`; sujo no editor → `dirty`; `applyEdit`; em `stale`, chama `refreshMap()` uma vez e tenta de novo; grava e empilha no histórico com rótulo localizado (ex.: "Padding superior"). `describe(id): Promise<NodeInfo | null>`.
  - Em `panel.ts`: `edit` → `editResult` + `history`; `describe` → `nodeInfo`; `undo`/`redo` → aplica e manda `history`. O contexto de estilo é detectado uma vez por sessão do painel (lê `package.json`, `codeframe.config.json` e os arquivos de regras `CLAUDE.md`, `AGENTS.md`, `.cursorrules`, `.github/copilot-instructions.md` da raiz).
  - A escrita usa `WorkspaceEdit` (substitui o documento inteiro pelo texto novo) e `document.save()`, para o desfazer do editor também funcionar e o Vite perceber.

- [ ] **Step 1: Testes que falham** (`edit-service.test.ts`, com I/O falso):
  - `refuses when the document is dirty` → `{ ok: false, reason: 'dirty' }` e nada gravado.
  - `refreshes the map once on stale`: primeira entrada desatualizada, `refreshMap` devolve a certa → grava; se continuar `stale` → falha `stale` sem gravar.
  - `outsideRoot` para `file: '../x.vue'`.
  - `history`: editar, `undo` restaura o `before`; arquivo mudado por fora → `undo` falha com `stale`; `redo` reaplica.
  - `parseWebviewMessage` aceita `edit` com op válida e recusa op com `kind` desconhecido ou `property` fora de `STYLE_PROPS`.
- [ ] **Step 2–4:** FALHA → implementar → PASSA; `npm run test:e2e -w codeframe` → PASSA.
- [ ] **Step 5:** `git commit -m "feat(extension): apply edits through the engine with undo and redo"`

---

### Task 9: Webview — painel de propriedades

**Files:**
- Create: `packages/webview/src/edit.ts`, `packages/webview/src/components/properties/*` (lista da estrutura de arquivos)
- Modify: `App.vue` (o `InspectorPanel` vira a área de cabeçalho do `PropertiesPanel`), `CanvasView.vue` (repassa `cf:inspected` e `cf:textCommit`), `i18n.ts`
- Test: `packages/webview/test/properties.test.ts`, `packages/webview/test/fields.test.ts`

**Interfaces:**
- Consumes: mensagens e tipos da Task 1; `scopeTargets` (Task 5 — a webview importa só a função pura, sem dependências de Node: exporte `scope.ts` num subpath `@codeframe/edit-engine/scope` que não importa `@vue/compiler-sfc`).
- Produces:
  - `useEdit()`: `{ send(op): Promise<{ ok: boolean; reason?: EditFailure; detail?: string | null }>; history: Ref<HistoryState>; undo(); redo() }` (casa `editResult` pelo `requestId`).
  - Ao selecionar (modo Editar): manda `cf:inspect` ao runtime e `describe` à extensão; reinspeciona depois de cada `editResult` ok e de cada `cf:tree`.
  - Seções (spec 7.2) com os valores de `InspectData.styles`: **Espaçamento** (caixa de margin/padding com os 4 lados e cadeado "todos os lados" que manda 4 ops), **Tamanho** (largura, altura, mín./máx.), **Layout** (display, direção, gap, alinhamentos, wrap, colunas/linhas do grid), **Aparência** (fundo, opacidade, raio por canto com cadeado, borda: espessura por lado, estilo, cor), **Tipografia** (família, tamanho, peso, altura de linha, espaçamento, alinhamento), **Classes** (lista com remover e campo para adicionar), **Estados** (Nenhum/Hover/Focus/Active: manda `cf:forceState` e passa `state` nas ops de estilo), **Props** (uma por componente de `InspectData.components`, campo pelo `type`: texto, número, liga/desliga; `object`/`array`/`function` só leitura).
  - Campos confirmam em Enter ou ao sair do campo (nunca a cada tecla); `NumberField` aceita `16`, `16px`, `1.5rem`, `auto` e setas ↑/↓ (±1, Shift ±10).
  - Ctrl/Cmd+Z e Ctrl/Cmd+Shift+Z (fora de campos de texto) → `undo`/`redo`; botões na barra de topo com o rótulo da próxima ação no `title`.

- [ ] **Step 1: Testes que falham:** mudar o padding superior para 16 e apertar Enter manda `{ kind: 'setStyle', property: 'padding-top', value: '16px', state: null }`; cadeado manda 4 ops; com estado Hover a op leva `state: 'hover'` e `cf:forceState` foi enviado; prop booleana manda `setProp` com `true`; Ctrl+Z manda `undo`; digitar num campo não manda nada até Enter/blur; `NumberField` converte `16` → `16px` e mantém `1.5rem`.
- [ ] **Step 2–4:** FALHA → implementar → PASSA; `npm run build -w @codeframe/webview` → PASSA.
- [ ] **Step 5:** `git commit -m "feat(webview): properties panel"`

---

### Task 10: Webview — alcance e "nunca beco sem saída"

**Files:**
- Create: `ScopeBar.vue`, `EditNotice.vue` (em `components/properties/`); Modify: `PropertiesPanel.vue`, `App.vue` (ligação do `cf:textCommit`), `i18n.ts`
- Test: `packages/webview/test/scope-notice.test.ts`

**Interfaces:**
- Consumes: `scopeTargets` (Task 5), `NodeInfo` (Task 1), `useEdit` (Task 9).
- Produces:
  - `ScopeBar`: mostra o alcance atual ("Só esta instância" / "Componente BaseButton · 7 usos") e troca entre os alvos de `scopeTargets`; todas as ops usam o `id` do alvo escolhido. Ao mudar para um alvo com `usages > 1` pela primeira vez na sessão, confirma ("Isto muda os 7 usos de BaseButton").
  - `EditNotice` (spec 7.6), a partir de `NodeInfo` e do último `editResult` com falha:
    - `inFor` → aviso "Gerado por v-for: editar muda todos os itens" antes da primeira edição do elemento (teste `warns before editing a v-for item`).
    - `inIf` → "Aparece só quando uma condição é verdadeira" + "Abrir no código".
    - `dynamic` em texto com `expression` igual a uma prop de `InspectData.components[0]` → "Este texto vem da prop `title`" + "Editar na origem": manda `setProp` no id do uso (`useIds[0]`) com o novo texto. Outras expressões → "Vem de `<expressão>`" + "Abrir no código".
    - `dynamicClass`/`dynamicStyle` → "Este elemento tem classes/estilos dinâmicos; o Codeframe edita só a parte fixa".
    - Componente de biblioteca (nome do componente sem arquivo no mapa) → "Componente do Vuetify: edite pelas props ou por classe".
    - `dirty` → "Salve ou descarte as alterações em <arquivo> antes"; `stale` → "O arquivo mudou; selecione de novo"; `outsideRoot`/`writeFailed`/`unsupported` → mensagem e "Abrir no código".
  - Edição de texto na tela: `cf:textCommit` vira `setText` no `ownId`; falha `dynamic` mostra o aviso da prop (acima).

- [ ] **Step 1: Testes que falham:** `warns before editing a v-for item`; aviso da prop com "Editar na origem" mandando `setProp` no id do uso; confirmação ao trocar para "Componente · 7 usos"; `dirty` mostra o nome do arquivo; `cf:textCommit` manda `setText`.
- [ ] **Step 2–4:** FALHA → implementar → PASSA.
- [ ] **Step 5:** `git commit -m "feat(webview): edit scope and never-a-dead-end notices"`

---

### Task 11: Instalação automática do plugin (spec 6.4)

**Files:**
- Create: `packages/extension/src/install-plugin.ts`; Modify: `actions.ts` (`installPlugin` passa a usar isto), `package.json` (configuração `codeframe.pluginSource`, padrão `"@codeframe/vite-plugin"`), l10n
- Test: `packages/extension/test/install-plugin.test.ts`

**Interfaces:**
- Produces:
  - `proposeViteConfig(source: string): { ok: true; text: string } | { ok: false; reason: 'unsupported' | 'alreadyInstalled' }`: com `magicast`, acrescenta `import codeframe from '@codeframe/vite-plugin'` e `codeframe()` no fim de `plugins` de `defineConfig({ ... })` ou do objeto exportado. Qualquer outra forma (ex.: `lazyPlugins(() => [...])`, função, `plugins` vindo de variável) → `unsupported`. Já tem `codeframe()` → `alreadyInstalled`.
  - Ação `installPlugin`: (1) mostra o diff do `vite.config.*` com a proposta e um modal "Instalar o plugin do Codeframe?"; (2) se aceito, grava o config e digita no terminal "Codeframe: install" o comando do gerenciador detectado pelo lockfile (`npm install -D <pluginSource>`, `pnpm add -D`, `yarn add -D`, `bun add -d`); (3) `unsupported` → a mensagem manual da Fase 1 (com "Copiar").

- [ ] **Step 1: Testes que falham:** config `defineConfig({ plugins: [vue()] })` → `plugins: [vue(), codeframe()]` e o import no topo; objeto exportado sem `defineConfig` também; `lazyPlugins(() => [vue()])` (forma do Passe) → `unsupported`; já instalado → `alreadyInstalled`; detecção do comando pelo lockfile (4 casos).
- [ ] **Step 2–4:** FALHA → implementar → PASSA.
- [ ] **Step 5:** `git commit -m "feat(extension): automatic plugin install with diff and confirmation"`

---

### Task 12: Verificação de ponta a ponta e documentação

**Files:**
- Modify: `scripts/smoke-fixture.mjs`, `docs/dev-setup.md`, `README.md`, `fixtures/vue-vite/src/App.vue` (um elemento com texto fixo, um `v-for` e um componente com prop de texto, se ainda não existir)

- [ ] **Step 1:** no smoke, numa cópia temporária do fixture (fora do repo, como na Fase 1) com o servidor rodando: usar o `EditService` real (com I/O de arquivo real) para `setStyle padding-top 16px` num elemento do `App.vue`, `setText` num texto fixo e `addClass`; depois de cada uma, esperar o HMR, buscar o mapa de novo e o módulo transformado, e conferir: o arquivo mudou só no trecho esperado; o mapa continua apontando os elementos certos (mesmas tags nas novas linhas); `undo` restaura o arquivo original byte a byte.
- [ ] **Step 2:** `npm run smoke` → PASSA; `npm test`, `npm run typecheck`, `npm run build`, `npm run test:e2e -w codeframe` → PASSA.
- [ ] **Step 3:** `docs/dev-setup.md`: roteiro manual da Fase 2 (Editar → mudar padding no painel e ver na tela; editar texto com duplo clique; Ctrl+Z; elemento de `v-for` mostra o aviso; texto vindo de prop oferece "Editar na origem"; arquivo sujo recusa). README: o que a Fase 2 faz.
- [ ] **Step 4:** `git commit -m "test: phase 2 edit round trip in the smoke test, docs"`

---

## Próximos planos

- **Fase 3, Layout:** mover/excluir/inserir/envolver (7.5), larguras e "Todas as larguras" (7.1), "Só nesta largura" (7.2.1), forçar `v-if` (7.6), "Criar uma prop para mudar só este" (7.2.1), rota atual na barra de topo.
- **Fase 4, Design system;** **Fase 5, IA** (inclui "Pedir para a IA" nos avisos); **Fase 6, Produto.**
