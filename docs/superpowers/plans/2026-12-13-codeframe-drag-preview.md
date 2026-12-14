# Codeframe: prévia ao vivo no arraste — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Durante um arraste (mover na tela, paleta, camadas), a página do usuário mostra o elemento já no lugar de destino, com o layout real refeito, sem mudar o código antes da soltura.

**Architecture:** A webview, que já valida cada destino, manda ao runtime `cf:preview` (o que mostrar e onde) e `cf:previewEnd` (tirar agora, ou manter até a página mudar). O runtime (iframe) põe no DOM um nó próprio, sem ids e com `pointer-events: none`, ao lado do elemento de referência, e esconde o original de um movimento com um atributo marcador e uma regra CSS. Os nós do Vue nunca são movidos.

**Tech Stack:** TypeScript, Vue 3.5 (webview), DOM puro (runtime), vitest com happy-dom.

**Spec:** `docs/superpowers/specs/2026-12-13-codeframe-drag-preview-design.md`

## Global Constraints

- O código do usuário só muda na soltura, pelo `EditOp` de hoje. A prévia é só DOM no iframe.
- Os nós do Vue não são movidos, removidos nem estilizados inline. O original é escondido só pelo atributo `data-cf-hidden`, com a regra `[data-cf-hidden]{display:none!important}` numa `<style data-cf-preview="sheet">`.
- O nó de prévia tem `data-cf-preview="node"`. Ele e todos os seus descendentes não têm `data-cf` nem `data-cf-u-*` e têm `pointer-events: none`. Os `data-v-*` e as classes ficam.
- Mudanças no DOM causadas pela prévia (nó, folha de estilos, marcador) não disparam a reconstrução da árvore.
- O destino fica congelado enquanto o ponteiro estiver dentro do retângulo do nó de prévia.
- Depois de soltar, uma prévia mantida (`keep: true`) some na primeira mudança relevante da página (o mesmo critério de `isRelevantMutation`), após 2000 ms, ou com `cf:previewEnd { keep: false }`.
- Destino inválido ou nulo: sem prévia e original visível. O indicador de inválido de hoje continua. Destino válido na tela: sem a linha nem o contorno de hoje, porque a prévia ocupa o lugar deles.
- O contorno da prévia é de 2 px, na cor de destaque. A caixa de componente sem amostra é tracejada, com altura mínima de 32 px e o nome do componente.
- Mensagens novas são validadas em `parseHostMessage` como as outras, e só valem em modo edição.

## Review Focus

- **Cancelar no meio** (Esc, `pointercancel`, troca de modo, recarga do iframe): nada sobra no DOM, nem nó de prévia, nem `data-cf-hidden`, nem a folha de estilos. → teste na Task 1 (`end(false)` e `dispose`) e na Task 2 (troca de modo).
- **Tremor perto da borda entre dois vizinhos:** a prévia empurra o vizinho e o destino alterna. → teste `holds` na Task 1 e de congelamento no arraste na Task 2.
- **A árvore de camadas mostrando a prévia como elemento:** ou a prévia dispara `cf:tree` em loop. → teste na Task 2 (observer).
- **Soltura bem-sucedida:** o original reaparece por um instante antes do HMR (salto), ou a prévia fica para sempre se o HMR não vier. → testes `keep` na Task 1.
- **Edição recusada depois da soltura** (por exemplo `ifChain`): a prévia some na hora, sem esperar 2 s. → teste na Task 3.

---

### Task 1: Tipos do protocolo e o módulo de prévia do runtime

**Files:**
- Modify: `packages/core/src/protocol.ts` (tipos novos em `HostToRuntime`)
- Create: `packages/runtime/src/preview.ts`
- Test: `packages/runtime/test/preview.test.ts`

**Interfaces:**
- Produces (core):
  ```ts
  export type PreviewSource =
    | { kind: 'move'; key: string }
    | { kind: 'insert'; node: InsertNode; label: string; sampleKey: string | null };
  export type PreviewSlot = { refKey: string; position: Placement };
  // em HostToRuntime:
  | { type: 'cf:preview'; source: PreviewSource; slot: PreviewSlot }
  | { type: 'cf:previewEnd'; keep: boolean }
  ```
- Produces (runtime):
  ```ts
  export type Preview = {
    show(source: PreviewSource, slot: PreviewSlot): void; // substitui a prévia anterior
    end(keep: boolean): void;      // keep=false: limpa já; keep=true: mantém até appChanged()/2000 ms
    appChanged(): void;            // a página mudou: limpa uma prévia mantida (não faz nada com uma prévia ativa)
    holds(x: number, y: number): boolean; // ponteiro dentro do retângulo do nó de prévia
    active(): boolean;
    dispose(): void;               // limpa tudo, inclusive a folha de estilos
  };
  export function createPreview(doc: Document, elementByKey: (key: string) => Element | null): Preview;
  export const isPreviewNode: (n: Node) => boolean; // Element com data-cf-preview, ou dentro de um
  ```

- [ ] **Step 1: Escrever os testes que falham** em `preview.test.ts` (happy-dom; `getBoundingClientRect` simulado como em `drop.test.ts`). DOM base: `<main data-cf="m"><p data-cf="a">A</p><p data-cf="b">B</p></main>`, com `elementByKey` resolvendo `'a#0'`, `'b#0'`, `'m#0'` e `'s#0'`.
  - `move before`: `show({kind:'move',key:'b#0'}, {refKey:'a#0',position:'before'})`. Então `main.children[0]` tem `data-cf-preview="node"` e texto `B`, não tem `data-cf`, e `p[data-cf=b]` tem `data-cf-hidden`.
  - `move inside`: `inside` de `m#0` põe o nó como último filho de `main`.
  - `strips ids in depth`: um original com filho `<span data-cf="x" data-cf-u-y>` gera uma cópia em que nenhum nó tem atributo `data-cf` nem que comece com `data-cf-u-`. O atributo `data-v-123` fica.
  - `insert element`: `{kind:'insert', node:{type:'element',tag:'h2',text:'Título'}, label:'h2', sampleKey:null}` com `after a#0` dá um `H2` com texto `Título` logo depois de `a`.
  - `insert component with sample`: `sampleKey:'s#0'` aponta para um `<button data-cf-u-z class="btn">OK</button>` com retângulo 80×30. A prévia é a cópia sem `data-cf-u-z`, com a classe `btn`.
  - `insert component without sample`: com `sampleKey: null`, ou uma amostra com retângulo 0×0, a prévia é um elemento com o texto do `label` e `min-height: 32px` no estilo.
  - `show replaces`: dois `show` seguidos deixam exatamente um `[data-cf-preview="node"]` no documento. Mudar de `move b` para `insert` tira `data-cf-hidden` de `b`.
  - `end(false) restores`: depois de `end(false)` não há `[data-cf-preview="node"]` nem `[data-cf-hidden]`, e `active()` é `false`.
  - `end(true) keeps until appChanged`: depois de `end(true)` o nó continua. `appChanged()` o remove e tira `data-cf-hidden`.
  - `end(true) expires`: com `vi.useFakeTimers()`, avançar 2000 ms remove o nó.
  - `appChanged ignores an active preview`: sem `end`, `appChanged()` não remove nada.
  - `holds`: com o nó de prévia em `[0,0,100,30]`, `holds(50,10)` é `true`, `holds(50,40)` é `false`, e sem prévia é sempre `false`.
  - `unknown refKey`: `show` com um `refKey` que não resolve não põe nada e não esconde o original.
  - `dispose`: remove o nó, o marcador e a `<style data-cf-preview="sheet">`.
  - `isPreviewNode`: é `true` para o nó, para um descendente dele e para a folha de estilos, e `false` para `p[data-cf=a]`.

- [ ] **Step 2: Rodar** `npx vitest run packages/runtime/test/preview.test.ts`. Esperado: falha (o módulo não existe).

- [ ] **Step 3: Adicionar os tipos ao core e implementar `preview.ts`.**
  - **Folha de estilos:** é injetada no `<head>` (ou no `documentElement`) no primeiro `show` e removida em `dispose`. Regras:
    - `[data-cf-hidden]{display:none!important}`
    - `[data-cf-preview="node"],[data-cf-preview="node"] *{pointer-events:none!important}`
    - `[data-cf-preview="node"]{outline:2px solid <destaque>!important;outline-offset:-2px}`
    - a caixa de componente sem amostra, com `border:2px dashed <destaque>`, `min-height:32px`, padding pequeno, fonte 12px system-ui e cor `<destaque>`.
  - **Cor de destaque:** use o mesmo valor da linha de destino de hoje (`.cf-overlay__drop` em `packages/webview/src/components/SelectionOverlay.vue`) como constante literal, porque o iframe não tem as variáveis CSS da webview.
  - **Retirar os ids:** `removeAttribute` em `data-cf` e em todo atributo `data-cf-u-*`, no nó e em `querySelectorAll('*')`.
  - **Posição:** `before` → `ref.before(node)`, `after` → `ref.after(node)`, `inside` → `ref.append(node)`.
  - **Timer de 2000 ms:** é cancelado em `show`, `end(false)`, `appChanged` e `dispose`.

- [ ] **Step 4: Rodar** o mesmo comando. Esperado: todos passam. Rodar também `npm run typecheck`.

- [ ] **Step 5: Commit**
  ```bash
  git add packages/core/src/protocol.ts packages/runtime/src/preview.ts packages/runtime/test/preview.test.ts
  git commit -m "feat(runtime): live drag preview node, hidden original and cleanup"
  ```

### Task 2: Ligar a prévia ao runtime

**Files:**
- Modify: `packages/runtime/src/bridge.ts` (parse e handlers de `cf:preview` / `cf:previewEnd`)
- Modify: `packages/runtime/src/ids.ts` (`isRelevantMutation` ignora os nós de prévia)
- Modify: `packages/runtime/src/drag.ts` (congelar o destino com `holds`)
- Modify: `packages/runtime/src/index.ts` (criar a prévia, handlers, `onDropProbe` congelado, modo, `pagehide`, `dispose`)
- Test: `packages/runtime/test/bridge.test.ts`, `packages/runtime/test/ids.test.ts`, `packages/runtime/test/drag.test.ts`, `packages/runtime/test/wiring.test.ts` (seguir o estilo de cada arquivo)

**Interfaces:**
- Consumes: `createPreview`, `Preview`, `isPreviewNode` (Task 1); `PreviewSource`, `PreviewSlot` (core).
- Produces:
  - `BridgeHandlers.onPreview?(source: PreviewSource, slot: PreviewSlot)` e `BridgeHandlers.onPreviewEnd?(keep: boolean)`, chamados só em modo edição; `onPreviewEnd` também é chamado fora dele.
  - `DraggerOpts.holds?: (x: number, y: number) => boolean`.

- [ ] **Step 1: Escrever os testes que falham.**
  - **bridge:** um `cf:preview` válido (cada forma de `source` e cada `position`) chama `onPreview` com os mesmos dados em modo edição, e nada em navegação. São recusados:
    - `position: 'over'`;
    - `node.type: 'element'` com `tag: 'script'` (fora de `INSERT_TAGS`);
    - `text` numérico;
    - `sampleKey: 3`;
    - um `refKey` que não é string;
    - um `keep` que não é booleano.

    `cf:previewEnd {keep:true}` chama `onPreviewEnd(true)`.
  - **ids:** `isRelevantMutation` é `false` para um `childList` cujos nós adicionados e removidos são todos de prévia (o nó, um descendente ou a folha de estilos). Continua `true` se houver também um nó comum.
  - **drag:** com `holds` sempre `true` depois do primeiro quadro, mover o ponteiro para outro elemento repete o `slot` anterior no `cf:dragOver` seguinte (mesmo `refKey` e `position`).
  - **wiring:**
    - Depois do hello e de `cf:setMode edit`, um `cf:preview` põe `[data-cf-preview="node"]` no documento sem enviar um novo `cf:tree`. Avance os timers além do debounce da árvore e confira que nenhum `cf:tree` novo saiu.
    - Trocar para `navigate` remove o nó.
    - Um `cf:previewEnd {keep:true}` seguido de uma mudança real da página (adicionar um elemento com `data-cf`) remove o nó.
    - `cf:dropProbe` com o ponteiro dentro do retângulo da prévia responde com o `slot` anterior.

- [ ] **Step 2: Rodar** `npx vitest run packages/runtime`. Esperado: os testes novos falham.

- [ ] **Step 3: Implementar.**
  - **`isRelevantMutation`:** o `childList` deixa de contar quando todos os nós são do runtime: o `data-cf-force` de hoje, ou `isPreviewNode`.
  - **`index.ts`:**
    - criar a prévia com `picker.elementByKey`;
    - `onPreview` → `preview.show`;
    - `onPreviewEnd` → `preview.end`;
    - no callback do `MutationObserver`, quando houver uma mudança relevante, chamar `preview.appChanged()` antes de `scheduleTree()`;
    - `onModeChange` → `preview.end(false)`;
    - `win.addEventListener('pagehide', …)` → `preview.dispose()`;
    - a função de parada chama `preview.dispose()` e remove o listener;
    - `onDropProbe`: se `preview.holds(x, y)`, responde com o último `slot` que respondeu (guardado numa variável); senão calcula como hoje e guarda.
  - **`drag.ts`:** em `tick`, se `opts.holds?.(s.x, s.y)`, mantém `session.slot`, mas ainda reenvia `cf:dragOver`.

- [ ] **Step 4: Rodar** `npx vitest run packages/runtime` e `npm run typecheck`. Esperado: tudo passa.

- [ ] **Step 5: Commit**
  ```bash
  git add packages/runtime packages/core
  git commit -m "feat(runtime): preview messages, frozen slot over the preview, cleanup on mode and unload"
  ```

### Task 3: A webview pede a prévia

**Files:**
- Modify: `packages/webview/src/structure.ts` (adicionar `sampleKeyFor`)
- Modify: `packages/webview/src/selection-inspect.ts` (`send` e `apply` devolvem `Promise<boolean>`)
- Modify: `packages/webview/src/drag.ts` (opção `preview`, envio a cada mudança de estado, `keep` na soltura, falha)
- Modify: `packages/webview/src/components/CanvasView.vue` (expor `preview` e `previewEnd`)
- Modify: `packages/webview/src/App.vue` (ligar a opção)
- Modify: `README.md`, `docs/dev-setup.md` (uma linha na seção da Fase 3A sobre a prévia)
- Test: `packages/webview/test/structure.test.ts`, `packages/webview/test/canvas-drag.test.ts`, `packages/webview/test/layers-drag.test.ts`

**Interfaces:**
- Consumes: `cf:preview`, `cf:previewEnd`, `PreviewSource`, `PreviewSlot` (core, Task 1).
- Produces:
  - `sampleKeyFor(name: string, tree: TreeNode[], entries: Record<string, SourceEntry>): string | null`. Devolve o primeiro nó, em ordem de documento, que tem um id de uso cujo registro é `kind: 'component'` com `pascal(tag) === pascal(name)`.
  - `useDragController` passa a aceitar a opção `preview?: { show(source: PreviewSource, slot: PreviewSlot): void; end(keep: boolean): void }`.
  - `selection.send(op, textKey?)` passa a devolver `Promise<boolean>`: `true` só quando a edição foi enviada e voltou `ok`. Ela devolve `false` quando ficou esperando uma confirmação (o pedido de confirmação aparece e a prévia não deve ficar) ou quando falhou. Os chamadores de hoje ignoram o valor.
  - A opção `send` de `useDragController` passa a ser `(op: EditOp) => Promise<boolean>`.

- [ ] **Step 1: Escrever os testes que falham.**
  - **structure:** com `entries` contendo `bb` (componente `BaseButton`) e uma árvore em que `k1` tem `useIds: ['bb']`, `sampleKeyFor('BaseButton', tree, entries)` é `'k1'`. Também `sampleKeyFor('base-button', …)` é `'k1'`, e `sampleKeyFor('Other', …)` é `null`.
  - **canvas-drag:** seguir o padrão dos testes de hoje, que leem as mensagens postadas no iframe.
    - Um `cf:dragOver` válido faz a webview postar `cf:preview` com `source: {kind:'move', key}` e `slot: {refKey, position}`, e `[data-test=drop-indicator]` não aparece.
    - Um `cf:dragOver` inválido (outro arquivo) posta `cf:previewEnd {keep:false}` e mostra o indicador de inválido de hoje.
    - Um `cf:drop` válido posta `cf:previewEnd {keep:true}` depois de enviar o `move`.
    - Se o `editResult` vier `ok: false`, posta também `cf:previewEnd {keep:false}`.
    - Se a soltura cair num destino que pede confirmação (um item de `v-for`), posta `cf:previewEnd {keep:false}`.
    - Esc durante um arraste da paleta posta `cf:previewEnd {keep:false}`.
    - O arraste da paleta de `p` posta `cf:preview` com `source.kind === 'insert'`, `source.node` igual ao item e `sampleKey: null`.
    - Os testes de hoje que exigem a linha válida passam a exigir o `cf:preview`.
  - **layers-drag:** mover uma linha para a parte de baixo de outra posta `cf:preview` com `{refKey:'pp#0', position:'after'}`. O `data-drop` da linha continua como hoje.

- [ ] **Step 2: Rodar** `npx vitest run packages/webview`. Esperado: os testes novos falham.

- [ ] **Step 3: Implementar.**
  - **`drag.ts`:**
    - um `watch` sobre `state` envia `preview.show(previewSource(s.source), {refKey: s.slot.refKey, position: s.slot.position})` quando `s.slot && s.valid`, e `preview.end(false)` quando não, mas só se antes havia uma prévia mostrada (sem mensagens repetidas);
    - `previewSource`: `move` → `{kind:'move', key: node.key}`; `insert` → `{kind:'insert', node, label, sampleKey}`, com o `label` vindo de `start` e o `sampleKey` de `sampleKeyFor` para componentes (`null` para elementos);
    - ao soltar com edição enviada (`finish` e `onDrop`), marcar para não mandar `end(false)` no `reset`. Chamar `preview.end(true)` e, quando a promessa de `send` resolver `false`, `preview.end(false)`;
    - nos outros finais (`reset` sem edição), `end(false)`;
    - `indicator` devolve `null` quando `s.valid` e o destino é da tela; o inválido fica como hoje.
  - **`CanvasView.vue`:** expõe `preview(source, slot)` e `previewEnd(keep)`, que postam as mensagens pelo `send` existente.
  - **`App.vue`:** passa `preview: { show: (s, sl) => canvas.value?.preview(s, sl), end: (k) => canvas.value?.previewEnd(k) }`.
  - **Docs:** uma frase sobre a prévia ao vivo no README e no `docs/dev-setup.md`, nas seções da Fase 3A.

- [ ] **Step 4: Rodar** `npx vitest run`, `npm run typecheck`, `npm run build` e `npm run smoke`. Esperado: tudo passa.

- [ ] **Step 5: Commit**
  ```bash
  git add packages/webview README.md docs/dev-setup.md
  git commit -m "feat(webview): request the live preview while dragging; keep it through a drop, drop it on failure"
  ```
