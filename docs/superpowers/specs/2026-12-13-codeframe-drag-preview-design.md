# Codeframe: prévia ao vivo durante o arraste

## Intenção

Ao arrastar um elemento ou um item da paleta, o usuário quer **ver onde ele vai parar antes de soltar**, como no Webflow ou no Framer.
Hoje ele só vê uma linha de 2 px (ou um contorno, para "dentro") e, na paleta, um rótulo com o nome junto ao mouse. O elemento movido fica parado na origem até soltar. Isso basta para o editor saber o destino, mas não para a pessoa enxergar o resultado.

**Sucesso:** durante o arraste, a página mostra o elemento já no lugar de destino, com os vizinhos afastados como ficariam depois da edição. Ao soltar, o resultado real substitui a prévia sem salto visível. Ao cancelar, a página volta exatamente ao que era.

## Metas

- **Mover na tela:** o elemento some da origem e aparece no destino, e a página se reorganiza ao redor.
- **Arrastar da paleta para a tela:** o item novo aparece no destino.
  - Tags HTML aparecem como o elemento real, com o texto padrão.
  - Componentes aparecem como uma cópia de uma instância existente na página, ou como uma caixa tracejada com o nome quando não há nenhuma.
- **Arrastar na árvore de camadas** (mover ou da paleta): a mesma prévia aparece na tela.
- **Destino inválido ou fora de qualquer elemento:** sem prévia. O elemento movido volta a aparecer na origem e o indicador de inválido de hoje continua igual.

## Fora do escopo

- Prévia do resultado das outras ações (envolver, duplicar etc.).
- Renderizar de verdade um componente Vue que ainda não está na página.
- Animação dos vizinhos (podem entrar depois).

## Anti-metas: falhou mesmo funcionando, se...

- A prévia **treme**: o destino fica alternando porque a própria prévia muda o layout sob o mouse.
- A página **não volta ao estado exato** depois de cancelar (Esc, perder o ponteiro, trocar de modo, recarregar), com elementos escondidos ou cópias sobrando.
- A prévia **interfere no Vue**: o editor move nós que o Vue controla e quebra a próxima atualização da página.
- A cópia é **confundida com elementos reais**: a cópia é selecionada, entra na árvore de camadas, ou os ids `data-cf` aparecem em dobro.

## Restrições

- **O código do usuário nunca muda durante o arraste.** Só a soltura gera a edição, como hoje.
- **A prévia vive só no runtime**, dentro do iframe. A webview diz o que mostrar.
- **Os nós do Vue não são movidos nem removidos.** O original é escondido por um atributo marcador com uma regra CSS `display: none !important`, e a prévia é um nó novo, de propriedade do runtime.
- **A cópia não tem `data-cf` nem os outros marcadores de id.** Ela tem `pointer-events: none`, é ignorada pelo picker, pela construção da árvore e por `dropSlotAt`, e é marcada com `data-cf-preview`.
- **Os atributos `data-v-*` de estilo com escopo continuam na cópia**, para ela ter a mesma aparência.
- **As regras de hoje para destinos válidos não mudam:** mesmo arquivo, sem `v-if` partido, sem escopo cruzado, sem soltar dentro da raiz de um componente.

## Abordagens consideradas

1. **Prévia real na página** (escolhida pelo usuário): uma cópia no destino, o original escondido, e o layout real refeito. É a única que mostra como vai ficar, ao custo de mexer no DOM do site e de exigir uma limpeza cuidadosa.
2. **Espaço reservado:** uma caixa tracejada no destino e o original semitransparente. É mais simples, mas não mostra o layout final.
3. **Miniatura junto ao mouse:** uma cópia segue o ponteiro e a linha de destino fica mais forte. Também não mostra o layout final.

## Como funciona (decidido)

**Fluxo:**
1. O runtime (num arraste na tela) ou a webview (paleta e camadas, via `cf:dropProbe`) calcula o destino, como hoje.
2. A webview valida o destino como hoje (`placeOf`).
3. Com o resultado, a webview manda uma mensagem nova para o runtime: `cf:preview` com `{ source, slot }`, ou com `slot: null` para tirar a prévia.
   - `source` é `{ kind: 'move', key }` ou `{ kind: 'insert', node: InsertNode, label: string, sampleKey: string | null }`.
   - `sampleKey` é a chave de árvore de uma instância já visível do mesmo componente. A webview a escolhe pelo mapa (o primeiro nó da árvore cujo id de uso aponta para um registro `component` com o mesmo nome). Ela é `null` para tags HTML e quando não há instância.
4. O runtime mostra ou remove a prévia.
5. Ao terminar o arraste (soltar, cancelar, trocar de modo, desmontar), a webview manda `cf:preview` com `slot: null`, a menos que a soltura tenha gerado uma edição (passo seguinte).

**Ao soltar:** a prévia fica na tela até que o runtime monte a árvore seguinte (depois do HMR, o mesmo momento em que hoje ele envia `cf:tree`), ou até 2 s, ou até a webview mandar `slot: null` (edição recusada ou falha). Isso evita o salto entre a prévia sumir e o resultado real aparecer.

**Posição da prévia:**
- `before` / `after` de `refKey`: a prévia entra antes ou depois do elemento de `refKey` no DOM.
- `inside`: a prévia entra como último filho, que é onde o motor insere hoje.

**Origem (mover):**
- O original recebe o marcador e fica escondido enquanto houver uma prévia válida.
- Sem destino válido, o original reaparece na origem.

**Estabilidade:** com o ponteiro sobre a prévia, o destino atual é mantido; o runtime não recalcula. Isso impede o tremor quando a prévia empurra o vizinho para fora do ponteiro.

**Conteúdo da prévia:**
- **Mover:** `cloneNode(true)` do original, sem os marcadores de id em todos os nós.
- **Tag HTML da paleta:** o elemento criado com o texto padrão que a inserção usa.
- **Componente com uma instância na página:** a cópia do elemento de `sampleKey`.
- **Componente sem instância** (ou da Vuetify): uma caixa tracejada com o nome, na cor de destaque, com altura mínima de 32 px.

**Visual:** a prévia tem um contorno de 2 px na cor de destaque. Enquanto há prévia, a linha e o contorno de destino de hoje ficam escondidos. O indicador de inválido continua como hoje.

**Limpeza garantida:** todas as saídas do arraste que existem hoje removem a prévia e o marcador do original. Também removem ao trocar de modo, ao desconectar a ponte e ao descarregar a página. A regra CSS do marcador é injetada uma vez, numa `<style>` do runtime.

## Detalhes decididos depois da revisão (decisões minhas)

- **Estabilidade:** a prévia tem `pointer-events: none`, então "o ponteiro sobre a prévia" é medido pelo retângulo dela. Enquanto o ponteiro estiver dentro desse retângulo, o destino atual fica congelado e `dropSlotAt` não é chamado. Ao sair, o destino é recalculado. Não há tolerância extra.
- **Original escondido:** `dropSlotAt` continua ignorando o elemento arrastado, como hoje. Escondido, ele também não é atingido. Soltar ao lado da posição original é um movimento válido que não muda nada; o motor já trata isso.
- **Vida da prévia depois de soltar:** o runtime remove a prévia na primeira árvore que montar depois da soltura (seja qual for a causa), depois de 2 s, ou com `slot: null`. Um arraste novo substitui a prévia anterior na hora.
- **Marcadores de id:** a cópia perde todos os atributos `data-cf*` em todos os nós; os nomes exatos estão no código do runtime (`ids.ts`). O picker, a árvore e `dropSlotAt` ignoram qualquer nó dentro de `[data-cf-preview]` (testado com `closest`).
- **Componente de amostra:** a cópia é do estado renderizado atual. Se o elemento de `sampleKey` não estiver visível (retângulo vazio ou escondido), a prévia usa a caixa tracejada.
- **Resolução de `refKey`:** a mesma usada para selecionar por chave. `before` entra antes desse elemento e `after` depois dele, inclusive na raiz de um componente e num item de `v-for`.
- **Arraste interrompido sem aviso da webview:** a limpeza no runtime acontece ao trocar de modo, ao desconectar a ponte e ao descarregar a página. Não há tempo limite durante o arraste, porque um arraste pode ser longo.

## Fica para quem construir

- Os nomes dos arquivos e funções do runtime (sugestão: `preview.ts`).
- Como achar o elemento de `refKey` no runtime: provavelmente a mesma resolução de chave já usada para `cf:selectByKey`.
- Os testes, seguindo o padrão do projeto: unitários em happy-dom com rects simulados, e testes da webview com mensagens.
- A atualização do README e de `docs/dev-setup.md`.
