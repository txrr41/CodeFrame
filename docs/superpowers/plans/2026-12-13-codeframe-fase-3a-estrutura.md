# Codeframe · Fase 3A (Estrutura) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** No modo Editar, mudar a estrutura da página pelo canvas, pela árvore de camadas e pelo painel: mover (arrastar ou Alt+↑/↓), duplicar, excluir, inserir da paleta (elementos HTML, componentes do projeto e do Vuetify), envolver em flex ou grid e desagrupar, e posicionar um filho de grid por coluna e linha. Cada ação é gravada no `.vue` certo como patch mínimo e pode ser desfeita.

**Architecture:** O motor de edição (`@codeframe/edit-engine`) ganha operações estruturais puras: recortam e colam trechos do template, reindentados, e cuidam do `import` no `<script setup>`. Elas devolvem também a posição do elemento que deve ficar selecionado depois, e a extensão a transforma no id do mapa (`cfId(arquivo, offset)`), que é determinístico. O runtime calcula onde um arraste soltaria (antes, depois ou dentro de qual elemento) e manda o retângulo do indicador. A webview desenha o indicador, valida o alvo (mesmo arquivo), manda a operação e seleciona o resultado quando a árvore nova chega.

**Tech Stack:** o mesmo das Fases 1 e 2 (TypeScript strict, npm workspaces, Vitest, `@vue/compiler-sfc`, `magic-string`, Vue 3.5 na webview, VS Code API). Nenhuma dependência nova.

**Spec:** `docs/superpowers/specs/2026-11-05-codeframe-design.md` (seções 7.4, 7.5, 7.2 "grid", 11.1 "painel esquerdo"; fase 3 da seção 14). Base: `main` em `26e4982` (Fases 1 e 2 concluídas). Trabalho na branch `fase-3a-estrutura`. Plano anterior: `docs/superpowers/plans/2026-11-07-codeframe-fase-2-edicao.md` (mesmo estilo e as interfaces que esta fase estende).

## Desvios da spec decididos neste plano (o usuário vê esta lista)

- **A Fase 3 foi dividida em três planos.** 3A (este): estrutura. 3B: larguras de tela, "Todas as larguras" lado a lado, "Só nesta largura", posição livre em "Avançado" e rota atual na barra de topo. 3C: forçar `v-if` e "Criar uma prop para mudar só este".
- **Guias de encaixe = o indicador de soltura** que se prende ao encaixe mais próximo (antes, depois ou dentro). Guias de alinhamento e distância vêm com a posição livre (3B).
- **Seleção única.** Mover, envolver e excluir agem num elemento por vez. A seleção múltipla fica para depois.
- **Excluir nunca apaga arquivos.** Quando o último uso de um componente sai do arquivo, o Codeframe oferece só "Remover o import". Apagar o arquivo do componente não é oferecido.
- **Mover só dentro do mesmo arquivo.** Levar um elemento da página para dentro do template de um componente (ou o contrário) é recusado com explicação.
- **Paleta HTML:** `div`, `section`, `h2`, `p`, `span`, `a`, `button`. `img` e campos de formulário precisam de um seletor de arquivo e de props próprias e ficam para depois.
- **Ações estruturais agem sempre na instância.** Num nó que é a raiz de um componente, mover, duplicar ou excluir altera o ponto de uso (o `<BaseButton>` da página), nunca a raiz dentro de `BaseButton.vue`.

## Global Constraints

- Branch `fase-3a-estrutura` em `C:\estudos-hipe\codeframe`; commits terminam com uma linha em branco e `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- TypeScript `strict: true`; cada pacote com seu `vitest.config.ts` (a pasta `C:/estudos-hipe` tem um `vite.config.ts` alheio).
- **Patch mínimo:** só o trecho afetado muda. Indentação (tabs/espaços) e fim de linha (`\r\n`/`\n`) do arquivo são preservados; um trecho movido é reindentado para o nível do destino.
- **Nenhuma operação deixa um elemento entre partes de uma cadeia `v-if` / `v-else-if` / `v-else`** (recusa `unsupported` com detalhe `ifChain`).
- **Estilo inline só quando a estratégia é `inline`** (continua valendo para envolver em flex/grid).
- **Nenhum arquivo é escrito com alterações não salvas no editor; nenhum fora da raiz** (regras da Fase 2, via `EditService`).
- Todo texto visível em `en` e `pt-BR`. Tudo operável por teclado (spec 11.3): cada ação de arrastar tem um caminho por botão ou atalho.
- Caminhos de arquivo nunca vão para o DOM do app do usuário.
- Mensagens de origem: a webview aceita mensagens da extensão pela origem da própria webview; o canvas aceita do runtime só o `contentWindow` do iframe com a origem do app (como hoje).

## Review Focus

1. **Mover um elemento para dentro dele mesmo ou de um descendente:** recusa `unsupported`/`self`, arquivo intacto (Task 3, teste `refuses moving into itself`).
2. **Cadeias `v-if`/`v-else`:** excluir, mover, duplicar ou envolver a parte `v-if` com um `v-else` em seguida, ou inserir entre as duas, é recusado (Task 2, teste `keeps v-if chains whole`; Task 3, teste `insert never splits a v-if chain`).
3. **Trecho de várias linhas movido entre níveis, em arquivo CRLF com tabs:** reindentado com tabs e CRLF, nada fora do trecho muda (Task 3, teste `reindents with tabs and CRLF`).
4. **Excluir o último uso de um componente:** o `import` só sai quando a pessoa aceita "Remover o import", e só aquela linha sai (Task 2, testes `reports an unused import` e `removes only that import`).
5. **Soltar num alvo de outro arquivo** (dentro do template de um componente, ou conteúdo de slot vindo de outro arquivo): o indicador aparece como inválido e nada é gravado (Task 7, teste `rejects a placement in another file`; Task 5, teste `crossFile`).

---

## Estrutura de arquivos

```
packages/
├── core/src/edit.ts                  # novas EditOp, Placement, InsertNode, DropSlot; grid-column/grid-row; InspectData.parent
├── core/src/protocol.ts              # cf:dragOver, cf:drop, cf:dropProbe, cf:dropSlot, palette, editResult com selectId
├── edit-engine/src/
│   ├── source-text.ts                # elementRange, indentUnit, reindent, ifChain
│   ├── imports.ts                    # addImport, removeImport, usesComponent, relativeSpecifier
│   ├── structure.ts                  # delete, duplicate, move, insert, wrap, unwrap, removeImport
│   └── styles.ts                     # + utilitários de layout (display, flex-direction)
├── extension/src/{edit-service.ts, helpers.ts, panel.ts, palette.ts}
├── runtime/src/{drop.ts, drag.ts, inspect.ts, keys.ts, bridge.ts, index.ts}
└── webview/src/
    ├── structure.ts                  # funções puras: ids estruturais, placements, rowDropPosition
    ├── drag.ts                       # useDragController: arraste da paleta e das camadas
    └── components/
        ├── PalettePanel.vue  LeftPanel.vue (abas Camadas | Componentes)
        └── properties/StructureSection.vue
```

---

### Task 1: Tipos e protocolo da estrutura

**Files:**
- Modify: `packages/core/src/edit.ts`, `packages/core/src/protocol.ts`, `packages/extension/src/edit-service.ts` (`editLabel`, `styleLabel` exaustivos), `packages/extension/l10n/bundle.l10n.pt-br.json`
- Test: `packages/core/test/edit.test.ts`, `packages/extension/test/edit-service.test.ts` (rótulos)

**Interfaces:**
- Produces (em `@codeframe/core`):
  - `STYLE_PROPS` ganha `'grid-column'` e `'grid-row'` logo depois de `'grid-template-rows'` (45 itens).
  - `type Placement = 'before' | 'after' | 'inside'`.
  - `const INSERT_TAGS = ['div', 'section', 'h2', 'p', 'span', 'a', 'button'] as const; type InsertTag = (typeof INSERT_TAGS)[number]`.
  - `type InsertNode = { type: 'element'; tag: InsertTag; text: string | null } | { type: 'component'; name: string; file: string | null }` (`file`: caminho relativo à raiz do `.vue` do componente, como em `SourceEntry.file`; `null` para componente global de biblioteca, ex. `v-btn`).
  - `type WrapLayout = 'flex-row' | 'flex-column' | 'grid'`.
  - `EditOp` ganha:
    `| { kind: 'delete' | 'duplicate' | 'unwrap'; id: string }`
    `| { kind: 'move'; id: string; refId: string; position: Placement }`
    `| { kind: 'insert'; id: string; position: Placement; node: InsertNode }` (`id` = elemento de referência)
    `| { kind: 'wrap'; id: string; layout: WrapLayout }`
    `| { kind: 'removeImport'; id: string; name: string }` (`id` = qualquer elemento do arquivo; só o arquivo importa).
  - `const STRUCTURE_KINDS = ['delete', 'duplicate', 'unwrap', 'move', 'insert', 'wrap', 'removeImport'] as const; type StructureOp = Extract<EditOp, { kind: (typeof STRUCTURE_KINDS)[number] }>`.
  - `InspectData.parent: { display: string } | null` (display computado do pai do elemento).
  - `type DropSlot = { refKey: string; position: Placement; line: Rect }` (`line`: retângulo do indicador em pixels do viewport do app).
  - Protocolo:
    - `RuntimeToHost`: `{ type: 'cf:dragOver'; key: string; slot: DropSlot | null }`, `{ type: 'cf:drop'; key: string; slot: DropSlot }`, `{ type: 'cf:dropSlot'; probe: number; slot: DropSlot | null }`; `cf:key` passa a aceitar também `'delete' | 'duplicate' | 'moveUp' | 'moveDown'`.
    - `HostToRuntime`: `{ type: 'cf:dropProbe'; probe: number; x: number; y: number; dragKey: string | null }`.
    - `ExtToWebview`: o `editResult` ok ganha `selectId?: string` e `unusedImport?: string`; novo `{ type: 'palette'; components: { name: string; file: string }[]; library: 'vuetify' | null }`.
  - `editLabel(op, l10n, tag = '')` cobre os novos kinds: `Delete {0}`, `Duplicate {0}`, `Move {0}`, `Insert {0}` (tag inserida ou nome do componente), `Wrap in flex` / `Wrap in grid`, `Unwrap {0}`, `Remove import {0}`; `styleLabel` ganha `Grid column` / `Grid row`. Todos traduzidos no `bundle.l10n.pt-br.json` (`Excluir {0}`, `Duplicar {0}`, `Mover {0}`, `Inserir {0}`, `Envolver em flex`, `Envolver em grid`, `Desagrupar {0}`, `Remover import {0}`, `Coluna no grid`, `Linha no grid`).

- [ ] **Step 1: Testes que falham:** `STYLE_PROPS` tem 45 itens sem repetição e contém `'grid-column'`; um `EditOp` de cada kind novo compila (`expectTypeOf`); `editLabel({ kind: 'delete', id: 'x' }, l10n, 'h1')` → `'Delete h1'`; `editLabel({ kind: 'wrap', id: 'x', layout: 'grid' }, l10n)` → `'Wrap in grid'`.
- [ ] **Step 2:** `npm test -w @codeframe/core && npm test -w codeframe` → FALHA.
- [ ] **Step 3:** implementar os tipos, as mensagens e os rótulos. Onde hoje se constrói um `InspectData` em testes ou no runtime, acrescentar `parent: null` até a Task 6 preencher.
- [ ] **Step 4:** `npm test && npm run typecheck` → PASSA.
- [ ] **Step 5:** `git commit -m "feat(core): structure operations, drop slots and palette messages"`

---

### Task 2: Motor — excluir, duplicar e remover import

**Files:**
- Create: `packages/edit-engine/src/{source-text.ts,imports.ts,structure.ts}`; Modify: `packages/edit-engine/src/index.ts`, `ops.ts` (`EditResult`)
- Test: `packages/edit-engine/test/{source-text,structure-delete}.test.ts`

**Interfaces:**
- Consumes: `locate`, `Located`, `AstNode` (Fase 2); `StructureOp` (Task 1).
- Produces:
  - `EditResult` ok passa a ser `{ ok: true; text: string; select?: number; unusedImport?: string }` (`select`: offset, no texto novo, do `<` do elemento que deve ficar selecionado).
  - `source-text.ts`:
    - `elementRange(loc: Located): { start: number; end: number; full: { start: number; end: number } | null }`: `start`/`end` do elemento; `full` = da linha inteira (do começo da linha até depois do fim de linha seguinte) quando só há espaços antes e depois do elemento nas suas linhas, senão `null`.
    - `indentUnit(source: string): string`: `'\t'` se alguma linha do template começa com tab; senão o menor recuo maior que zero entre as linhas do template; padrão `'  '`.
    - `reindent(text: string, from: string, to: string): string`: troca o prefixo `from` por `to` em cada linha depois da primeira (a primeira recebe o recuo de quem cola).
    - `ifChainProblem(loc: Located): boolean`: o nó tem `v-else`/`v-else-if`, ou tem `v-if`/`v-else-if` e o próximo irmão elemento (pulando texto em branco e comentários) tem `v-else`/`v-else-if`.
  - `imports.ts`:
    - `usesComponent(templateAst: AstNode, name: string): boolean` (compara `PascalCase` e `kebab-case`).
    - `removeImport(source: string, name: string): string | null`: remove a linha `import <name> from '...'` do `<script setup>` (com o fim de linha dela); `null` se não existe.
    - `addImport(source, name, specifier)` e `relativeSpecifier(fromFile, toFile)` são da Task 3 (mesmo arquivo).
  - `applyStructureOp(source: string, entry: SourceEntry, op: StructureOp, ref: SourceEntry | null, ctx: StyleContext, fileBase: string): EditResult`. Nesta task: `delete`, `duplicate`, `removeImport`; os outros kinds devolvem `unsupported` até as Tasks 3 e 4.
    - `delete`: remove `full` (ou só o elemento, se `full` é `null`). `select` = offset do pai, se o pai é um elemento; sem pai elemento, sem `select`. Se o nó apagado é um componente e `usesComponent` fica falso no texto novo e há `import` dele, `unusedImport` = o nome do import.
    - `duplicate`: insere, depois do elemento, `eol + recuo + cópia` (ou `' ' + cópia` se `full` é `null`); `select` = offset da cópia.
    - `removeImport`: `removeImport(source, op.name)`; `null` → `notFound`. Não chama `locate`.
    - `ifChainProblem` → `{ ok: false, reason: 'unsupported', detail: 'ifChain' }` em `delete` e `duplicate`.
  - `applyEdit(source, entry, op, ctx, fileBase, ref: SourceEntry | null = null)`: kinds de `STRUCTURE_KINDS` vão para `applyStructureOp`.

- [ ] **Step 1: Testes que falham** (texto inteiro antes → depois):
  - `deletes a whole line`: `<main>\n  <h1>Oi</h1>\n  <p>x</p>\n</main>` sem o `<h1>` → `<main>\n  <p>x</p>\n</main>`; `select` aponta para `<main>`.
  - `deletes inline`: `<p>a <b>x</b> c</p>` sem o `<b>` → `<p>a  c</p>`.
  - `duplicates below with the same indent` e `select` = offset da cópia.
  - `keeps v-if chains whole`: `<p v-if="a">1</p>\n<p v-else>2</p>`: excluir ou duplicar qualquer um dos dois → `ifChain`; um `v-if` sozinho pode ser excluído.
  - `reports an unused import`: excluir o único `<PageHeader title="x" />` → `unusedImport: 'PageHeader'` e o `import` continua no texto; com dois usos, sem `unusedImport`.
  - `removes only that import`: `removeImport` de `PageHeader` tira só aquela linha; nome ausente → `notFound`.
  - `source-text`: `indentUnit` com tabs → `'\t'`, com 4 espaços → `'    '`; `reindent('<a>\n    <b/>\n  </a>', '  ', '\t')` → `'<a>\n\t  <b/>\n\t</a>'`.
  - `keeps CRLF` ao excluir uma linha de arquivo `\r\n`.
- [ ] **Step 2:** `npm test -w @codeframe/edit-engine` → FALHA.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** testes → PASSA; `npm run typecheck` → PASSA.
- [ ] **Step 5:** `git commit -m "feat(edit-engine): delete, duplicate and remove import"`

---

### Task 3: Motor — mover e inserir

**Files:**
- Modify: `packages/edit-engine/src/{structure.ts,imports.ts}`
- Test: `packages/edit-engine/test/structure-move-insert.test.ts`

**Interfaces:**
- Consumes: Task 2.
- Produces (no `applyStructureOp`):
  - Regras do alvo (`ref` para `move`; o próprio `entry` para `insert`): `inside` exige um elemento HTML não vazio (tag fora de `area, base, br, col, embed, hr, img, input, link, meta, source, track, wbr`) que não seja componente (`tagType` de componente) → senão `unsupported`/`container`. `before`/`after` ao lado de uma parte de cadeia `v-if` que a separaria (`after` de um nó seguido por `v-else`/`v-else-if`, ou `before` de um nó com `v-else`/`v-else-if`) → `ifChain`.
  - Onde entra: `before` → no começo da linha do ref (se `full`) com o recuo do ref, seguido de `eol`; `after` → depois do fim da linha do ref, mesmo recuo; `inside` → antes do `</tag>` de fechamento, numa linha nova com recuo = recuo do ref + `indentUnit`; elemento auto-fechado (`<div/>`) vira `<div>` … `</div>`. Sem `full` (tudo na mesma linha), o trecho entra colado com um espaço.
  - `move`: `ref === null` → `notFound`; `ref.file !== entry.file` → `unsupported`/`crossFile`; ref igual ao nó ou dentro dele → `unsupported`/`self`; `ifChainProblem` no nó → `ifChain`. Recorta `full` (ou o elemento), reindenta do recuo antigo para o novo e cola no destino. `select` = offset do nó no lugar novo.
  - `insert`: o trecho é `<tag>text</tag>` (texto escapado como no `setText`; `a` ganha `href="#"`, `button` ganha `type="button"`; `text: null` → `<tag></tag>`) ou `<Name />` para componente (nome como veio; `v-btn` fica `<v-btn />`). `select` = offset do trecho novo.
  - Componente com `file` não nulo: `addImport(source, name, relativeSpecifier(entry.file, node.file))`:
    - `relativeSpecifier('src/App.vue', 'src/components/BaseButton.vue')` → `'./components/BaseButton.vue'`; `('src/pages/A.vue', 'src/components/B.vue')` → `'../components/B.vue'`.
    - Já existe `import <name> from` com o mesmo caminho → nada muda; com outro caminho → `unsupported`/`nameTaken`.
    - Entra depois do último `import` do `<script setup>`, ou na primeira linha do conteúdo dele.
    - Arquivo só com `<script>` sem `setup` → `unsupported`/`noScriptSetup`. Sem nenhum `<script>` → cria `<script setup>` + `eol` + import + `eol` + `</script>` + `eol` + `eol` antes do `<template>`.

- [ ] **Step 1: Testes que falham:**
  - `moves after a sibling` e `moves before a sibling` em `<main>` com `<h1>`, `<p>`, `<ul>`; `select` correto nos dois.
  - `moves inside a container`: o `<p>` para dentro de `<section>` com filhos → última linha antes de `</section>`, um nível a mais de recuo; para dentro de `<div/>` auto-fechado → `<div>\n    <p>x</p>\n  </div>`.
  - `reindents with tabs and CRLF`: um `<ul>` de três linhas, num arquivo CRLF com tabs, movido um nível para dentro → linhas com um tab a mais e CRLF; `result.text.length - source.length` = tabs acrescentados.
  - `refuses moving into itself`: `<section>` para dentro do seu filho → `self`; arquivo intacto.
  - `crossFile` quando `ref.file` difere; `container` para dentro de `<img>` e de `<BaseButton>`.
  - `insert never splits a v-if chain`: `after` do `v-if` seguido de `v-else` → `ifChain`.
  - `inserts an element`: `p` com texto `Texto` dentro de `<main>`; `a` com `href="#"`; `a < b` escapado.
  - `inserts a component and its import`: `BaseButton` com `file: 'src/components/BaseButton.vue'` em `src/App.vue` sem esse import → `<BaseButton />` + a linha de import depois do último import; com o import já presente → só o `<BaseButton />`; `nameTaken`; `noScriptSetup`; arquivo sem script → bloco novo antes do template.
  - `inserts a library component without import`: `{ type: 'component', name: 'v-btn', file: null }` → `<v-btn />` e nenhum import.
- [ ] **Step 2–4:** FALHA → implementar → PASSA.
- [ ] **Step 5:** `git commit -m "feat(edit-engine): move and insert with reindent and imports"`

---

### Task 4: Motor — envolver, desagrupar e utilitários de layout

**Files:**
- Modify: `packages/edit-engine/src/{structure.ts,styles.ts}`
- Test: `packages/edit-engine/test/{structure-wrap,styles-layout}.test.ts`

**Interfaces:**
- Consumes: Tasks 2–3; `applyStyle` (Fase 2).
- Produces:
  - `styles.ts`, utilitários de layout (regra 1 da Fase 2, só sem `state` ou, em Tailwind, com `state`), substituindo um utilitário de display/direção que já exista no `class`:
    - `display`: Vuetify `flex` → `d-flex`, `inline-flex` → `d-inline-flex`, `block` → `d-block`, `none` → `d-none`; Tailwind `flex`, `inline-flex`, `grid`, `inline-grid`, `block`, `inline-block`, `hidden` (para `none`). Outro valor (ex.: `grid` no Vuetify) → regra 2 (`<style scoped>`).
    - `flex-direction`: Vuetify `row` → `flex-row`, `column` → `flex-column`; Tailwind `flex-row`, `flex-col`.
    - Conjuntos reconhecidos para substituir: Vuetify `d-flex d-inline-flex d-block d-inline d-inline-block d-none`, `flex-row flex-column flex-row-reverse flex-column-reverse`; Tailwind `block inline-block inline flex inline-flex grid inline-grid hidden contents`, `flex-row flex-col flex-row-reverse flex-col-reverse`.
    - `grid-column` e `grid-row` vão sempre para a regra 2.
  - `wrap`: insere `<div>` antes do elemento e `</div>` depois, com o elemento reindentado um nível (com `full`: `<div>` na linha do elemento com o recuo dele, elemento um nível abaixo, `</div>` numa linha própria). Depois aplica `applyStyle` no `<div>` novo (uma `SourceEntry` construída com linha/coluna do offset dele e `tag: 'div'`): `display: flex` (e `flex-direction: column` para `flex-column`) ou `display: grid`. `select` = offset do `<div>`. `ifChainProblem` → `ifChain`.
  - `unwrap`: remove a tag de abertura e a de fechamento e reindenta os filhos um nível para fora (do recuo dos filhos para o recuo do elemento). Componente → `unsupported`/`component`. Nó com `v-if`/`v-else-if`/`v-else`/`v-for`/`v-show`/`v-slot` → `unsupported`/`directive`. `select` = offset do primeiro filho elemento, senão do pai.

- [ ] **Step 1: Testes que falham:**
  - `styles-layout`: Vuetify `display: flex` → `class="d-flex"`, e `d-block` vira `d-flex`; Tailwind `flex-direction: column` → `flex-col`; Vuetify `display: grid` → classe gerada + `display: grid;` no `<style scoped>`; scoped `grid-column: span 2` → regra.
  - `wraps in a flex column` (estratégia scoped): o `<p>` fica dentro de `<div class="app-div">` (nome pelo gerador da Fase 2), com `display: flex;` e `flex-direction: column;` na regra; recuo e CRLF preservados; `select` = o `<div>`.
  - `wraps with utilities`: Tailwind `flex-row` → `<div class="flex flex-row">`.
  - `unwraps`: `<div>\n    <h1/>\n    <p/>\n  </div>` → `<h1/>\n  <p/>` no recuo do div; `directive` com `v-if`; `component` num `<BaseButton>`.
- [ ] **Step 2–4:** FALHA → implementar → PASSA.
- [ ] **Step 5:** `git commit -m "feat(edit-engine): wrap, unwrap and layout utilities"`

---

### Task 5: Extensão — aplicar operações estruturais e enviar a paleta

**Files:**
- Modify: `packages/extension/src/{edit-service.ts,helpers.ts,panel.ts}`; Create: `packages/extension/src/palette.ts`
- Test: `packages/extension/test/{edit-service,helpers,palette}.test.ts`

**Interfaces:**
- Consumes: `applyEdit(..., ref)` (Tasks 2–4), `cfId` (core), mensagens da Task 1.
- Produces:
  - `EditOutcome` ok passa a ser `{ ok: true; selectId?: string; unusedImport?: string }`. Em `editNow`: para `move`, `ref = deps.entry(op.refId)` (ausente → `refreshMap()` uma vez, como a entrada; ainda ausente → `notFound`); `ref.file !== entry.file` → `unsupported`/`crossFile` sem ler o arquivo. `select` do motor → `selectId = cfId(entry.file, select)`. O rótulo do histórico usa `editLabel(op, l10n, tag)` com `tag` = `entry.tag` (ou, em `insert`, a tag/nome inserido).
  - `parseEditOp` aceita os kinds novos com validação: `position` em `Placement`, `layout` em `WrapLayout`, `node.tag` em `INSERT_TAGS`, `node.name` casando `^[A-Za-z][A-Za-z0-9-]*$`, `node.file` string terminada em `.vue` ou `null`, `name` de `removeImport` como identificador JS.
  - `panel.ts`: o `editResult` ok repassa `selectId`/`unusedImport`; manda `palette` depois de `ready` e de novo quando um `.vue` é criado, apagado ou renomeado (`FileSystemWatcher`, 300 ms de debounce).
  - `palette.ts` (sem `vscode`): `buildPalette(root: string, files: string[], packageJson: string | null): { components: { name: string; file: string }[]; library: 'vuetify' | null }`: `file` via `normalizeRelPath`; `name` = nome do arquivo sem `.vue`; ignora caminhos com `node_modules/`, `dist/` ou `.codeframe/`; ordenado por `name` e depois `file`; `library: 'vuetify'` quando `vuetify` está em `dependencies` ou `devDependencies`. O `panel.ts` alimenta com `vscode.workspace.findFiles('**/*.vue', '**/{node_modules,dist,.codeframe}/**', 500)`.

- [ ] **Step 1: Testes que falham:**
  - `edit-service`: um `move` válido grava e devolve `selectId === cfId('src/App.vue', <offset esperado>)`; `crossFile` sem gravar; ref desconhecido atualiza o mapa uma vez e depois `notFound`; um `delete` de componente devolve `unusedImport`; `undo` de um `move` restaura o arquivo byte a byte.
  - `helpers`: `parseWebviewMessage` aceita `insert` com `node` de elemento e de componente; recusa `position: 'middle'`, tag `script`, `file: '../x.js'`.
  - `palette`: três `.vue` (um em `node_modules`) → dois itens ordenados; `vuetify` em `devDependencies` → `library: 'vuetify'`.
- [ ] **Step 2–4:** FALHA → implementar → PASSA; `npm run test:e2e -w codeframe` → PASSA.
- [ ] **Step 5:** `git commit -m "feat(extension): structure edits with selection follow-up, component palette"`

---

### Task 6: Runtime — encaixe de soltura, arrastar no canvas, pai do elemento e atalhos

**Files:**
- Create: `packages/runtime/src/{drop.ts,drag.ts}`; Modify: `inspect.ts`, `keys.ts`, `bridge.ts`, `index.ts`
- Test: `packages/runtime/test/{drop,drag,keys,inspect}.test.ts` (jsdom; `getBoundingClientRect`, `elementsFromPoint` e `getComputedStyle` simulados como nos testes existentes)

**Interfaces:**
- Consumes: `DropSlot`, mensagens da Task 1; `readIds`, `primaryId`, `computeKeys` (Fase 1).
- Produces:
  - `inspect(el)` preenche `parent: el.parentElement ? { display: getComputedStyle(el.parentElement).display } : null`.
  - `dropSlotAt(doc: Document, x: number, y: number, dragged: Element | null, keyOf: (el: Element) => string | null): DropSlot | null`:
    1. Em `doc.elementsFromPoint(x, y)`, o primeiro elemento que não está dentro de `dragged`; subir até o elemento com id mais próximo, `T`. Nenhum → `null`.
    2. Eixo de um elemento = eixo do pai dele: `display` `flex`/`inline-flex` com `flex-direction` `row`/`row-reverse`, ou `grid`/`inline-grid` → `x`; senão `y`.
    3. Filhos com id de `T` (achatados como em `buildTree`, sem `dragged`): se existem, o ponto não está sobre nenhum deles, logo pegar o filho mais próximo pelo eixo de `T`, e `before`/`after` dele pelo meio.
    4. `T` sem filhos com id: se `T` pode conter (tag não vazia, ver Task 3) e o ponto está nos 50% centrais de `T` no eixo dele → `inside`, `line` = retângulo de `T`. Senão, `before`/`after` de `T` pelo meio.
    5. `line` para `before`/`after`: faixa de 2 px na borda correspondente (horizontal no eixo `y`, vertical no eixo `x`), com a largura ou altura do elemento.
  - `drag.ts`: `createDragger(win, bridge, opts: { selected: () => Element | null; keyOf: (el: Element) => string | null; isEditing: (t: EventTarget | null) => boolean }): { dispose(): void }`. No modo `edit`, `pointerdown` (botão 0) dentro do elemento selecionado, fora de edição de texto, inicia; ao passar de 4 px vira arraste: a cada quadro manda `cf:dragOver { key, slot }`; `pointerup` manda `cf:drop` se há `slot` (senão `cf:dragOver` com `null`) e engole o `click` seguinte; `Esc` cancela (`cf:dragOver` com `null`). Menos de 4 px continua sendo um clique normal. Listeners na `window` em captura (antes do picker).
  - `cf:dropProbe { probe, x, y, dragKey }` (depois do hello, modo `edit`) → `cf:dropSlot { probe, slot }`, com `dragged` = o elemento de `dragKey` (ou nenhum).
  - `keys.ts`: no modo `edit`, fora de digitação, encaminha `Delete`/`Backspace` → `'delete'`, Ctrl/Cmd+D → `'duplicate'`, Alt+↑ → `'moveUp'`, Alt+↓ → `'moveDown'` (todos com `preventDefault`). Hoje o forwarder ignora qualquer tecla com Alt: a exceção é só Alt+setas.

- [ ] **Step 1: Testes que falham:**
  - `drop`: lista vertical com três `<p>` → ponto na metade de cima do segundo dá `before` dele, e a `line` fica na borda de cima; pai `display:flex` em linha → `before`/`after` pelo eixo x, com `line` vertical; `<section>` vazia → `inside`; ponto no espaço entre filhos → filho mais próximo; elemento arrastado e seus filhos nunca são alvo; `<img>` nunca recebe `inside`.
  - `drag`: pointerdown + 10 px → `cf:dragOver` com o slot; pointerup → `cf:drop`, e o `click` seguinte não seleciona; 2 px → nenhuma mensagem de arraste e o clique seleciona; Esc cancela; no modo `navigate` nada acontece.
  - `keys`: Delete no modo `edit` → `cf:key 'delete'`; num `<input>` → nada; Alt+↓ → `'moveDown'`; Alt+E continua ignorado.
  - `inspect`: `parent.display` vem do pai.
- [ ] **Step 2–4:** FALHA → implementar → PASSA.
- [ ] **Step 5:** `git commit -m "feat(runtime): drop slots, drag to move, parent display and structure keys"`

---

### Task 7: Webview — ações estruturais no painel, atalhos e seleção do resultado

**Files:**
- Create: `packages/webview/src/structure.ts`, `packages/webview/src/components/properties/StructureSection.vue`
- Modify: `selection-inspect.ts`, `edit.ts` (repassa `selectId`/`unusedImport`), `App.vue`, `PropertiesPanel.vue`, `EditNotice.vue`, `LayoutSection.vue`, `LayersPanel.vue` (Alt+setas não movem a seleção), `CanvasView.vue` (aceita os `cf:key` novos), `i18n.ts`
- Test: `packages/webview/test/{structure,structure-actions}.test.ts`

**Interfaces:**
- Consumes: Tasks 1, 5 e 6; `useSelectionInspect`, `scopeTargets` (Fase 2).
- Produces:
  - `structure.ts` (puro):
    - `structuralId(node: NodeRef): string | undefined` = `node.useIds[0] ?? node.ownId`.
    - `containerId(node: NodeRef, entries: Record<string, SourceEntry>): string | undefined` = `node.ownId` quando a entrada é `kind: 'element'`.
    - `placementFor(ref: NodeRef, position: Placement, sourceFile: string | null, entries): { refId: string; position: Placement } | null`: `refId` = `containerId` para `inside`, `structuralId` para `before`/`after`; `null` sem id ou quando `sourceFile` não é nulo e `entries[refId].file !== sourceFile`.
    - `siblingMove(parentChildren: TreeNode[], node: NodeRef, dir: 'up' | 'down', entries): { refId: string; position: Placement } | null`: o irmão anterior (`up` → `before`) ou o seguinte (`down` → `after`) cujo `structuralId` é diferente do do nó e fica no mesmo arquivo; nenhum → `null`.
    - `insertPlacement(selected: NodeRef | null, entries): { refId: string; position: Placement } | null`: `inside` do selecionado quando ele tem `containerId` e a tag não é vazia; senão `after` do `structuralId`; sem seleção → `null`.
    - `fileUsages(file: string, entries): number` = entradas `kind: 'component'` cuja tag (em PascalCase) é o nome do arquivo.
  - `selection-inspect.ts`:
    - `needs(op)` para kinds estruturais: alvo `forItem` como hoje; `scope` quando `fileUsages(entries[op.id].file) > 1` e o arquivo não foi confirmado.
    - `apply` repassa o `selectId` para `opts.onSelectId(id)`; `unusedImport` vira `unusedImport: Ref<{ file: string; name: string } | null>`, limpo na próxima edição ou em `dismissUnusedImport()` (não na troca de seleção) e removido por `removeUnusedImport()`, que manda `{ kind: 'removeImport', id: <qualquer entrada atual daquele arquivo>, name }`.
  - `App.vue`:
    - `pendingSelect: { id: string; until: number } | null` (5 s): a cada `cf:tree`, o nó com `ownId === id` ou `useIds.includes(id)` é selecionado (`selectKey`) e a pendência some.
    - Atalhos no modo Editar com seleção, fora de digitação e sem a prévia de código aberta: `Delete`/`Backspace` → `delete`; Ctrl/Cmd+D → `duplicate`; Alt+↑/↓ → `move` por `siblingMove`. Os `cf:key` equivalentes vindos do runtime fazem o mesmo.
  - `StructureSection.vue` (primeira seção do painel, depois da barra de alcance): botões Mover para cima, Mover para baixo, Duplicar, Envolver em (menu: Flex em linha, Flex em coluna, Grid), Desagrupar e Excluir, cada um com `aria-label`, `title` com o atalho e `disabled` quando não se aplica (mover sem irmão; desagrupar num componente). Todas as ops usam `structuralId(selected)`.
  - `EditNotice`: aviso `unusedImport` ("BaseButton não é mais usado em App.vue." + "Remover o import" + "Dispensar"), visível mesmo sem seleção; textos de falha para os detalhes `ifChain`, `crossFile`, `container`, `self`, `directive`, `component`, `noScriptSetup`, `nameTaken`.
  - `LayoutSection`: com `data.parent?.display` igual a `grid` ou `inline-grid`, campos "Coluna" e "Linha" (`TextField`) que mandam `setStyle` de `grid-column` e `grid-row`.

- [ ] **Step 1: Testes que falham:**
  - `structure`: `placementFor` de um ref no mesmo arquivo → `{ refId, position }`; `rejects a placement in another file` → `null`; `siblingMove` pula irmãos do mesmo `v-for` (mesmo `structuralId`) e de outro arquivo; `insertPlacement` num `<p>` → `inside`, num `<BaseButton>` (raiz de componente) → `after` do uso.
  - `structure-actions`: clicar em Excluir manda `{ kind: 'delete', id: <uso> }` para a raiz de `BaseButton`; Delete no teclado faz o mesmo; num item de `v-for` aparece o aviso antes; `editResult` com `selectId` + um `cf:tree` com esse id → o nó fica selecionado; `unusedImport` mostra o aviso e "Remover o import" manda `removeImport`; Alt+↓ manda `move` com `position: 'after'`; falha `ifChain` mostra o texto; pai em grid mostra "Coluna" e manda `grid-column`.
- [ ] **Step 2–4:** FALHA → implementar → PASSA; `npm run build -w @codeframe/webview` → PASSA.
- [ ] **Step 5:** `git commit -m "feat(webview): structure actions, shortcuts and selecting the result"`

---

### Task 8: Webview — arrastar no canvas e paleta de componentes

**Files:**
- Create: `packages/webview/src/drag.ts`, `packages/webview/src/components/{PalettePanel.vue,LeftPanel.vue}`, `packages/webview/src/palette.ts`
- Modify: `App.vue` (o `LayersPanel` passa a ficar dentro do `LeftPanel`), `CanvasView.vue`, `SelectionOverlay.vue`, `i18n.ts`
- Test: `packages/webview/test/{palette,canvas-drag}.test.ts`

**Interfaces:**
- Consumes: Tasks 1, 6 e 7 (`placementFor`, `insertPlacement`, `structuralId`).
- Produces:
  - `palette.ts`: `HTML_ITEMS: { tag: InsertTag; labelKey: MessageKey; textKey: MessageKey | null }[]` (textos padrão: `h2` "Heading"/"Título", `p` e `span` "Text"/"Texto", `a` "Link", `button` "Button"/"Botão"; `div` e `section` sem texto); `VUETIFY_ITEMS = ['v-btn', 'v-card', 'v-card-title', 'v-card-text', 'v-container', 'v-row', 'v-col', 'v-text-field', 'v-chip', 'v-alert', 'v-sheet', 'v-divider', 'v-spacer']`.
  - `LeftPanel.vue`: abas `Camadas | Componentes` (`role="tablist"`, setas trocam de aba).
  - `PalettePanel.vue`: grupos HTML, Projeto (da mensagem `palette`) e Vuetify (só com `library: 'vuetify'`). Cada item é um botão: Enter/clique insere em `insertPlacement(selected)` (sem seleção: desabilitado, com a dica "Selecione onde inserir"); arrastar com o ponteiro (`setPointerCapture`) chama o controlador de arraste.
  - `CanvasView`: `defineExpose` ganha `probe(clientX: number, clientY: number, dragKey: string | null): void` (converte para coordenadas do app: `(clientX - iframe.left) / scale`, manda `cf:dropProbe` com um `probe` crescente) e `containsPoint(clientX, clientY): boolean`; emite `dropSlot(slot: DropSlot | null)` (só o `probe` mais recente), `dragOver(key, slot)` e `drop(key, slot)`; recebe a prop `dropIndicator: { line: Rect; valid: boolean } | null` e repassa ao overlay.
  - `SelectionOverlay`: desenha o indicador (linha de 2 px ou contorno para `inside`) com a cor de acento; inválido usa a cor de erro, tracejado e com o rótulo "Não dá para soltar aqui" (nada só pela cor).
  - `drag.ts`: `useDragController(opts)` com o estado `{ source: { kind: 'move'; node: NodeRef } | { kind: 'insert'; node: InsertNode }; slot; valid } | null`:
    - arraste no canvas (`cf:dragOver` / `cf:drop` do runtime): `placementFor(ref, position, arquivo do structuralId do nó)`; válido → indicador; `cf:drop` válido → `selection.send({ kind: 'move', id: structuralId(nó), refId, position })`.
    - arraste da paleta: `pointermove` sobre o canvas → `probe` (no máximo um em andamento); `pointerup` com slot válido → `insert` com `{ id: refId, position, node }` (`sourceFile` nulo: inserir em qualquer arquivo, com o aviso de componente com vários usos da Task 7); `Esc` ou soltar fora → cancela.

- [ ] **Step 1: Testes que falham:**
  - `palette`: sem seleção os itens ficam desabilitados com a dica; com um `<section>` selecionado, clicar em `p` manda `{ kind: 'insert', id: <section>, position: 'inside', node: { type: 'element', tag: 'p', text: 'Text' } }`; projeto lista os componentes da mensagem `palette`; o grupo Vuetify só aparece com `library: 'vuetify'` e manda `file: null`.
  - `canvas-drag`: `cf:dragOver` com slot no mesmo arquivo → indicador válido; slot cujo ref está em outro arquivo → indicador inválido; `cf:drop` válido → op `move`; inválido → nada; arraste da paleta: `probe` manda `cf:dropProbe` com coordenadas divididas pela escala, `cf:dropSlot` desenha o indicador, `pointerup` manda `insert`; respostas de probes antigos são ignoradas.
- [ ] **Step 2–4:** FALHA → implementar → PASSA.
- [ ] **Step 5:** `git commit -m "feat(webview): drag to move on the canvas, component palette"`

---

### Task 9: Webview — arrastar nas camadas

**Files:**
- Modify: `packages/webview/src/components/LayersPanel.vue`, `drag.ts`, `structure.ts`
- Test: `packages/webview/test/layers-drag.test.ts`

**Interfaces:**
- Consumes: Tasks 7–8.
- Produces:
  - `rowDropPosition(offsetY: number, height: number, canContain: boolean): Placement` em `structure.ts`: quarto de cima → `before`; quarto de baixo → `after`; meio → `inside` se `canContain`, senão `before`/`after` pela metade.
  - Arrastar uma linha das camadas (ponteiro, `setPointerCapture`, limiar de 4 px) ou um item da paleta sobre as camadas: o controlador acha a linha sob o ponteiro com `document.elementFromPoint` → `[data-key]`, calcula a posição por `rowDropPosition` (`canContain` = `containerId` existe) e valida com `placementFor`. A linha alvo mostra o indicador (`data-drop="before|after|inside"`; inválido com `data-drop-invalid` e o mesmo rótulo do canvas). Soltar manda `move` ou `insert`.
  - Uma linha não pode ser solta nela mesma nem nos descendentes (indicador inválido).

- [ ] **Step 1: Testes que falham:** `rowDropPosition` nos três terços; arrastar a linha do `<h1>` para a metade de baixo da linha do `<p>` → `move` com `position: 'after'`; soltar num descendente → inválido e nada enviado; item `section` da paleta solto no meio de uma linha `<main>` → `insert` `inside`; clique simples (sem passar o limiar) continua selecionando.
- [ ] **Step 2–4:** FALHA → implementar → PASSA.
- [ ] **Step 5:** `git commit -m "feat(webview): drag and drop in the layers tree"`

---

### Task 10: Verificação de ponta a ponta e documentação

**Files:**
- Modify: `scripts/smoke-fixture.mjs`, `docs/dev-setup.md`, `README.md`

- [ ] **Step 1:** no smoke, num `checkStructure` novo (cópia do fixture fora do repo, com o `EditService` real, como o `checkEdit`), depois de cada op esperar o HMR e buscar o mapa de novo:
  - `move` do `<h1>` para depois do `<p>`: o mapa tem o `<p>` numa linha acima do `<h1>`, e o `selectId` devolvido está no mapa novo com a tag `h1`;
  - `duplicate` do `<p>`: dois `<p>` no mapa;
  - `wrap` do `<p>` em `flex-column`: um `<div>` no mapa, com `display: flex` no `<style scoped>` servido;
  - `insert` de `BaseButton` dentro do `<main>`: mais um uso no mapa;
  - `delete` do `<PageHeader>`: devolve `unusedImport: 'PageHeader'`; `removeImport` tira a linha;
  - desfazer tudo restaura o `App.vue` original byte a byte.
- [ ] **Step 2:** `npm run smoke` → PASSA; `npm test`, `npm run typecheck`, `npm run build`, `npm run test:e2e -w codeframe` → PASSA.
- [ ] **Step 3:** `docs/dev-setup.md`: roteiro manual da Fase 3A (arrastar um elemento no canvas e nas camadas; Alt+↑/↓; Ctrl+D; Delete; inserir da paleta por clique e por arraste; envolver em flex e desagrupar; posição no grid; soltar em outro arquivo mostra o indicador inválido; excluir o último uso oferece remover o import). README: o que a Fase 3A faz.
- [ ] **Step 4:** `git commit -m "test: phase 3A structure round trip in the smoke test, docs"`

---

## Próximos planos

- **Fase 3B, Larguras:** predefinições desktop/tablet/celular/personalizada (7.1), "Todas as larguras" com três frames vivos e seleção sincronizada, largura ativa e "Só nesta largura" com a escrita responsiva (7.2.1: `pa-md-4`, `md:p-4`, `@media`), valores marcados com "Remover ajuste", posição livre em "Avançado" com guias de alinhamento (7.5), rota atual na barra de topo.
- **Fase 3C:** forçar `v-if` no canvas (7.6) e "Criar uma prop para mudar só este" (7.2.1).
- **Fase 4, Design system;** **Fase 5, IA;** **Fase 6, Produto.**
