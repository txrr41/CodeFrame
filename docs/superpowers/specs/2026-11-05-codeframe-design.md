# Codeframe — Documento de design

Data: 2026-11-05 · Status: rascunho para aprovação

Marcação usada neste documento:
- **(decidido)**: o autor do produto decidiu na conversa.
- **(proposta)**: decisão tomada no design e ainda não vetada; pode mudar.
- **(construtor)**: fica a critério de quem constrói.

---

## 1. O que é e por quê

O Codeframe é uma **extensão gratuita e open source do VS Code** que transforma o site que a pessoa está desenvolvendo num editor visual com cara de Figma. O site real roda num canvas. A pessoa seleciona elementos, move, exclui, insere componentes e edita propriedades, margin, padding, borda, cor e texto, e o Codeframe grava cada mudança no arquivo certo do projeto. **(decidido)**

Também é possível **desenhar uma tela ou um trecho de tela** com as ferramentas do Codeframe, rotular cada forma ("card", "avatar", "botão enviar") e pedir para a **IA que a pessoa já usa** gerar o front-end daquilo, seguindo o design system do projeto. **(decidido)**

**Para quem:** alguém que quer fazer uma alteração na interface e, em vez de abrir o código e caçar onde mexer, faz direto na tela. **(decidido)**

**Por quê:** produto publicado no Marketplace do VS Code e peça de portfólio. Gratuito, com o repositório público no GitHub. **(decidido)** A qualidade de produto (acabamento, documentação, estabilidade) importa tanto quanto as funções.

**Escopo:** este documento cobre o **sistema inteiro**, não um MVP. A construção acontece em fases (seção 14), mas cada fase já encaixa na arquitetura final. **(decidido)**

## 2. Objetivos, não objetivos e antiobjetivos

### Objetivos
1. Editar visualmente a interface de um projeto Vue real, gravando código limpo, no estilo do projeto.
2. Selecionar → ver código sob demanda → abrir no editor, sem abrir nada sozinho.
3. Mover, excluir e inserir componentes com layout real (flex e grid), com guias e encaixe.
4. Editar props de componentes (do projeto e do Vuetify) e estilos (espaçamento, borda, raio, cor, tipografia, tamanho, layout).
5. Extrair, revisar e editar o design system do projeto dentro do Codeframe.
6. Desenhar e rotular telas ou trechos e gerar o front com a IA do usuário, sempre com prévia e diff antes de aplicar.
7. Mostrar o estado de tudo numa barra de status (app, Vite, plugin, IA, design system, git).

### Não objetivos
- Gerar back-end, rotas de servidor, banco ou API. A IA gera **só front**. **(decidido)**
- Hospedar, publicar ou fazer deploy do site.
- Edição colaborativa em tempo real entre várias pessoas.
- Importar ou exportar arquivos do Figma (pode virar um item futuro).
- Editar builds de produção. O Codeframe trabalha só com o dev server.
- Conta de usuário, login, licença ou plano pago. **(decidido)**
- Servidor próprio do Codeframe. Nenhuma infraestrutura nossa é necessária.

### Antiobjetivos (falhou, mesmo funcionando)
- **Beco sem saída:** a pessoa não consegue mexer ou editar o que quer. **(decidido; é o maior risco do produto)** Nenhum elemento pode terminar em "não dá" sem explicação e sem um caminho alternativo (seção 7.6).
- **Estragar o código:** diffs enormes, reformatação de arquivos inteiros, estilo inline num projeto que proíbe, `position: absolute` espalhado.
- **Gravar sem a pessoa ver:** a IA ou a edição mexendo em arquivos sem prévia e sem desfazer.
- **Cara de brinquedo:** o produto precisa parecer sério e empresarial. **(decidido)**
- **Brigar com o usuário pelo servidor:** subir um segundo dev server ou trocar porta por conta própria. **(decidido)**

## 3. Restrições

- **Plataforma:** extensão do VS Code, publicada no **Visual Studio Marketplace** e no **Open VSX** (Cursor, Windsurf, VSCodium). **(proposta)**
- **Frameworks na primeira entrega:** **Vue 3 + Vite** e **Laravel + Inertia + Vue 3 (Vite)**. Nuxt, React, Next e Svelte entram depois, por adaptadores. **(proposta)** O Passe (`C:\estudos-hipe\passeweb`, Laravel 13 + Inertia + Vue 3 + Vuetify 4) é o primeiro projeto real de teste.
- **Quem roda o sistema é o usuário.** O Codeframe nunca sobe o dev server sozinho. **(decidido)**
- **Custo de IA é do usuário:** assinatura do Copilot, assinatura de um agente (Claude Code, Codex) ou chave de API própria. **(decidido / proposta)**
- **Licença:** MIT. **(proposta)**
- **Linguagem do Codeframe:** TypeScript em todo o código. A interface é feita em Vue 3. **(proposta)**
- Funcionar no Windows, macOS e Linux, inclusive em Remote/WSL (seção 12.4).

## 4. Abordagens consideradas

| | Como funciona | Ganha | Perde |
|---|---|---|---|
| **A. Site real + mapa do código** *(escolhida)* | Plugin do Vite marca cada elemento com sua origem; o canvas mostra o site real; edições alteram o `.vue` pela árvore sintática e o Vite atualiza na hora | Fidelidade total (dados, estado, login); linha exata de cada elemento; funciona em projetos existentes | Precisa de um plugin por ferramenta de build; o projeto precisa estar rodando |
| B. Navegador observando o Vue | Descobre componentes pelo gancho do Vue DevTools, sem plugin | Zero instalação | Só sabe o arquivo do componente, não a linha do elemento; contraria o antiobjetivo "beco sem saída" |
| C. Modelo próprio (estilo Webflow) | Lê o `.vue` para um modelo interno e renderiza sozinho | Controle total | Não roda o site real; quebra com código complexo; na prática reescreve o código da pessoa |

**Escolha: A** **(decidido)**, com **B como reserva**: sem o plugin instalado, o Codeframe ainda mostra a árvore de componentes pelo gancho do DevTools, em modo só leitura, e oferece "Instalar o plugin para editar". C foi descartada.

## 5. Arquitetura

### 5.1 Peças

```
┌──────────────────────── VS Code ─────────────────────────────────┐
│  Extension host (Node, TS)                                       │
│   ├ ProjectService      detecta framework, lê config, adaptador  │
│   ├ RuntimeService      descobre app/Vite rodando (runtime.json) │
│   ├ SourceIndex         mapa id → arquivo:linha:coluna, árvore   │
│   ├ EditEngine          operações → patches mínimos no código    │
│   ├ ComponentIndex      componentes do projeto + Vuetify, props  │
│   ├ DesignSystemService extrai, guarda, aplica tokens            │
│   ├ DraftService        rascunhos (git worktree), diff, aplicar  │
│   ├ AIService           provedores (Copilot, agentes, chave)     │
│   └ StatusService       estados da barra de status               │
│                                                                  │
│  Webview do Codeframe (Vue 3 + TS)                               │
│   ├ barra de topo · painéis esquerdo/direito · barra de status   │
│   ├ camada de seleção/medidas/guias (overlay)                    │
│   ├ camada de desenho (rascunhos para IA)                        │
│   └ <iframe> → app do usuário (localhost)                        │
└──────────────────────────────────────────────────────────────────┘
           ▲ postMessage                     ▲ arquivo + WebSocket
           │                                 │
┌──────── App do usuário (no iframe) ──┐   ┌─ Dev server do usuário ───┐
│  @codeframe/runtime (cliente)        │   │  @codeframe/vite-plugin    │
│  hit-test, rects, estado Vue,        │◄──│  marca elementos, injeta  │
│  forçar estados, captura de props    │   │  runtime, anuncia servidor │
└──────────────────────────────────────┘   └────────────────────────────┘
```

### 5.2 Pacotes do repositório (monorepo, pnpm workspaces) **(proposta)**

| Pacote | Conteúdo |
|---|---|
| `packages/core` | Tipos compartilhados, protocolo de mensagens, modelo de operações de edição, modelo do design system |
| `packages/extension` | Extension host (serviços da 5.1) |
| `packages/webview` | Interface (Vue 3 + TS + Vite) |
| `packages/vite-plugin` | `@codeframe/vite-plugin`, publicado no npm |
| `packages/runtime` | Cliente que roda dentro do app no iframe |
| `packages/adapter-vue` | Parse e transformação de SFC, índice de componentes Vue |
| `packages/adapter-laravel-inertia` | Descoberta do `APP_URL`, páginas Inertia, captura de props de página |
| `packages/ai` | Provedores de IA e montagem do pedido |
| `fixtures/` | Projetos de teste: `vue-vite`, `vue-vite-vuetify`, `laravel-inertia-vue` |

O nome `@codeframe` no npm precisa ter a disponibilidade conferida. Se estiver ocupado, use um escopo alternativo. **(construtor)**

### 5.3 Adaptadores de framework

Interface única, para que React, Nuxt e outros entrem depois sem mexer no núcleo:

- `detect(workspace)`: este projeto é meu?
- `buildPlugin`: como marcar os elementos (Vite hoje; Webpack e Turbopack depois).
- `parse(file)` / `applyEdit(file, op)`: ler e transformar o código-fonte.
- `indexComponents()`: catálogo de componentes e props.
- `styleStrategy`: como gravar estilos neste projeto (seção 7.3).
- `pagePreview(file)`: como renderizar uma página ou componente isolado.

## 6. Ponte com o projeto em execução

### 6.1 Quem roda é o usuário **(decidido)**
O usuário roda o projeto como sempre (`npm run dev`, `composer dev`). O `@codeframe/vite-plugin` (ativo só em `serve`, nunca no build) faz o seguinte ao subir:
1. grava `.codeframe/runtime.json` com `{ viteUrl, appUrl, pid, pluginVersion, framework }` e o apaga ao fechar;
2. abre um canal pelo WebSocket de HMR do Vite para eventos ao vivo (arquivo recompilado, erro de compilação).

A extensão observa esse arquivo. Não existe adivinhação de porta e não existe segundo servidor. Um processo morto deixa o arquivo para trás, e isso é detectado pelo `pid` e por um teste de conexão.

### 6.2 Laravel + Inertia
A página vem do Laravel (`APP_URL`, ex.: `localhost:8000`), não do Vite. O adaptador lê o `APP_URL` do `.env` (sobrescrevível em `codeframe.config.json`). A barra de status mostra **App** e **Vite** separados. O canvas tem sessão própria: o usuário faz login no app dentro do canvas uma vez, e a sessão fica guardada no armazenamento da webview.

**Cookies de sessão (proposta):** dentro da webview (`vscode-webview://`), o app em `localhost` é tratado como site de terceiro, e o cookie padrão do Laravel (`SameSite=Lax`) não é enviado. O login falha sem ajuste. O Codeframe detecta isso (o login no canvas volta sem sessão) e oferece o ajuste **só para o ambiente local**: `SESSION_SAME_SITE=none` e `SESSION_SECURE_COOKIE=true` no `.env`. O Chromium trata `http://localhost` como contexto seguro, então o cookie `Secure` funciona. O ajuste aparece como diff, com a explicação, e só é aplicado se a pessoa aceitar. Nunca mexe em `.env.production` nem em arquivos de config versionados. Sem o ajuste, o canvas mostra as páginas públicas e avisa que as páginas com login precisam dele.

### 6.3 Sistema parado
O canvas mostra "O sistema não está rodando · Rode o projeto para ver e editar as telas" e um botão que **digita o script de dev do projeto no terminal integrado do VS Code**, à vista do usuário. **(proposta)** O processo continua sendo do usuário.

### 6.4 Instalação do plugin
Sem o plugin, o Codeframe oferece "Instalar o plugin". Ele adiciona a dependência e edita o `vite.config.*` pela árvore sintática, mostrando o diff antes, como qualquer outra edição.

### 6.5 Mapa tela → código
O plugin transforma cada template `.vue` e adiciona `data-cf="<id curto>"` em cada elemento e `data-cf-u-<id curto>` (sem valor) em cada ponto de uso de componente; esse atributo atravessa o fall-through até o elemento raiz do componente sem sobrescrever o `data-cf` dele nem o de outros pontos de uso. O mapa `id → { arquivo, linha, coluna, tipo, componente pai, dentro de v-for/v-if/slot }` fica no plugin e é servido em `/__codeframe/map`. **Caminhos não vão para o DOM.** Para componentes, o runtime liga a instância ao `data-cf-u-*` do ponto de uso (do mais externo ao mais interno), para distinguir "o `BaseButton` usado no `HeroSection.vue:19`" de "o arquivo `BaseButton.vue`".

## 7. Edição visual

### 7.1 Seleção e canvas
- **Dois modos (decidido):** **Navegar** (padrão), em que o site funciona normalmente (clicar, fazer login, trocar de tela) e o Codeframe não interfere; e **Editar**, em que o clique seleciona em vez de acionar, e a edição fica disponível. A alternância fica na barra de topo, com atalho `E`.
- Clique seleciona; duplo clique entra no filho; Esc sobe para o pai; Cmd/Ctrl+clique seleciona o elemento mais profundo.
- Contorno, nome, medidas, distância entre elementos (com Alt) e destaque de padding e margin ao passar o mouse.
- Zoom e pan.
- **Larguras de tela (decidido):** desktop, tablet, celular e personalizada, com predefinições editáveis (ex.: 1440, 768, 390).
- **Lado a lado (decidido):** o modo "Todas as larguras" mostra **desktop, tablet e celular ao mesmo tempo**, cada um num frame vivo com o site real. A seleção é sincronizada: selecionar um elemento num frame destaca o mesmo elemento nos outros. Uma edição aparece em todos os frames na hora. O frame em que a pessoa está editando define a largura "ativa" da seção 7.2.1.
- O canvas pode mostrar mais de uma rota ao mesmo tempo, como artboards. **(proposta)**

### 7.2 Painel de propriedades
Seções: **Componente** (nome, instância de qual arquivo, "Ir para o componente"), **Props** (tipadas: texto, número, booleano, enum, cor, ícone, objeto em JSON), **Layout** (display, direção, gap, alinhamento, wrap, grid com colunas e linhas), **Tamanho** (largura e altura, fill/hug/fixo, mín. e máx.), **Espaçamento** (margin e padding por lado, com cadeado), **Aparência** (fundo, opacidade, raio por canto, borda por lado com espessura, estilo e cor, sombra), **Tipografia**, **Classes** (lista editável) e **Estados** (forçar hover, focus, ativo e variantes de `v-if`).

Todo valor mostra **o token do design system** quando existe (ex.: `brand-700` em vez de `#1F5136`), e o seletor oferece primeiro os tokens.

Props vêm de `defineProps` (declaração runtime ou tipos TS) para componentes do projeto e dos metadados publicados pelo Vuetify (`web-types` / `attributes.json`) para componentes Vuetify.

#### 7.2.1 Alcance de uma edição **(decidido)**

**Instância × componente (modelo do Figma).** Editar algo que está dentro de um componente do projeto (ex.: o texto de dentro do `BaseButton` usado no `HeroSection`) muda, por padrão, **só aquela instância**. A mudança é gravada no ponto de uso, por prop, classe passada ou slot. O painel mostra "Aplicar no componente (N usos)", que grava no arquivo do componente e muda todos. Quando só aquela instância não pode ser alterada sem mexer no componente (ex.: falta uma prop), o Codeframe explica e pergunta: "Mudar todos os N usos" ou "Criar uma prop para permitir mudar só este". A segunda opção edita o componente para expor a prop e usa a prop aqui.

**Largura e estado.** Por padrão, uma edição vale **em todas as larguras e estados**. Fora da largura desktop, ou com um estado forçado (hover, focus, modo escuro), o painel mostra o interruptor **"Só nesta largura"** ou **"Só neste estado"**. Ligado, ele grava a versão responsiva ou de estado conforme a estratégia de estilos (utilitário responsivo como `pa-md-4` ou `md:p-4`, bloco `@media`, regra `:hover`, token do tema escuro). Valores que vêm de uma largura ou estado específico aparecem marcados no painel, com a origem e a opção "Remover ajuste".

### 7.3 Como estilos são gravados **(proposta, configurável)**
Ordem de preferência, decidida por projeto (detectada e sobrescrevível em `codeframe.config.json` → `styleStrategy`):
1. **Prop do componente**, quando existe (ex.: `rounded="lg"` no `v-btn`).
2. **Classe utilitária do projeto**, quando o valor bate com a escala (Vuetify `pa-4`, `ga-2`; Tailwind `p-4`).
3. **Classe no `<style scoped>`** do arquivo, com nome derivado do elemento (BEM quando o projeto usa BEM), referenciando tokens por variável CSS.
4. **Estilo inline**, só se o projeto já usa e não proíbe.

O Codeframe lê as instruções do projeto (`CLAUDE.md`, `AGENTS.md`, `.cursorrules`, `.github/copilot-instructions.md`) e trata proibições explícitas como regra. Exemplo: o Passe proíbe CSS inline, então a opção 4 fica desligada lá. **(proposta)**

### 7.4 Motor de edição
- Cada ação vira uma **operação tipada** (`setProp`, `setStyle`, `setText`, `setClass`, `move`, `delete`, `insert`, `wrap`, `unwrap`, `duplicate`).
- A operação é resolvida para uma posição no fonte e aplicada como **patch mínimo**: parse com `@vue/compiler-sfc`, alteração cirúrgica do texto (estilo `magic-string`). Nunca reformata o arquivo inteiro. Respeita o Prettier/ESLint do projeto quando houver.
- Inserir componente adiciona o `import` no `<script setup>` quando necessário.
- Aplicação via `WorkspaceEdit` do VS Code. O Ctrl+Z do editor também desfaz, e o Codeframe tem desfazer/refazer próprio com o histórico de operações.
- Depois de gravar, o HMR atualiza o iframe e o `SourceIndex` se reconcilia com o novo mapa. Meta: **mudança visível em menos de 500 ms** num projeto médio.
- Arquivo alterado por fora (no editor ou por git): o índice recarrega, e uma operação pendente em cima de código desatualizado é rejeitada com aviso, nunca aplicada às cegas.

### 7.5 Mover, excluir, inserir **(decidido: com layout e grid)**
- **Mover** reordena dentro do pai (flex ou grid) ou leva para outro contêiner, com indicador de soltura e guias de encaixe. No grid, também edita a posição e a extensão (coluna e linha).
- **Posição livre** (absoluta) existe só como ação explícita em "Avançado" e avisa que quebra o responsivo.
- **Excluir** remove o nó. Se um componente ficar sem uso, oferece remover o import e, separadamente, o arquivo.
- **Inserir** arrasta da paleta (componentes do projeto, Vuetify e elementos HTML básicos) para o canvas ou para a árvore de camadas.
- **Envolver em** flex ou grid e **desagrupar**.

### 7.6 Nada é beco sem saída **(decidido)**
Quando a edição direta não é possível, o painel explica a origem e oferece caminhos:

| Caso | O que o Codeframe oferece |
|---|---|
| Elemento em `v-for` | "Editar todos" ou "Editar só este" (vira condição ou prop no código) |
| Texto de prop, variável, computed ou i18n | Mostra a origem (`OffersGrid.vue:11`), "Editar na origem" ou "Pedir para a IA" |
| Classe ou estilo dinâmico | Lista os estados e permite editar cada um |
| Dentro de `v-if` / `v-show` | Forçar o estado no canvas para enxergar e editar |
| Peça interna de biblioteca (Vuetify) | Edição pelas props e slots expostos; o resto via classe no ponto de uso |
| Estilo herdado de pai ou CSS global | Mostra de onde vem; "Sobrescrever aqui" ou "Editar na origem" |
| Qualquer outro | "Pedir para a IA" (passa pelo fluxo de rascunho, seção 9) |

Cada vez que alguém cai num desses caminhos, isso vai para um **registro local**. Em Configurações, "Enviar relatório" abre uma issue no GitHub já preenchida, sem conteúdo do código e com revisão do usuário. Assim o produto aprende o que melhorar sem precisar de servidor. **(proposta)**

## 8. Código sob demanda **(decidido)**

Clicar num elemento **nunca** abre o código. A seleção mostra:
- uma **barra contextual** com o nome, o tipo, "Ver código", "Ir para o componente" e mais ações;
- no painel direito, o caminho `arquivo:linha` e "Ver código".

"Ver código" abre uma **prévia** dentro do Codeframe, com o trecho e a linha destacada. Dali, "Abrir no editor" (abre o arquivo na linha exata, em outra aba ou em split) ou "Copiar caminho".

## 9. Desenhar e gerar com IA **(decidido)**

### 9.1 Onde se usa
1. **Criar tela:** abre um frame em branco no canvas.
2. **Dentro de uma tela existente:** desenha numa área da tela (ex.: um card com avatar que ainda não existe).

### 9.2 Ferramentas de desenho
Frame, retângulo, elipse, linha, seta, texto, espaço reservado de imagem e ícone, mais **desenho livre (lápis)** e **borracha** **(decidido)**. A borracha apaga traços do lápis e formas inteiras ao passar por cima. Também há selecionar/mover/redimensionar formas, cor e espessura do traço, e desfazer/refazer do desenho. Um traço livre pode receber rótulo como qualquer forma (ex.: um rabisco marcado "gráfico de vendas"); a IA recebe o traço como contorno aproximado (caixa + pontos simplificados) e a imagem do desenho. Cada forma tem um **rótulo** livre ("card", "avatar", "botão enviar"), e o frame inteiro tem uma descrição opcional. Formas podem ser aninhadas. O Codeframe infere um layout (linha, coluna, grid) pela posição, e o usuário pode corrigir. O rascunho fica em `.codeframe/sketches/<id>.json`.

### 9.3 O pedido para a IA
O Codeframe monta um pedido único, igual para todos os provedores:
- estrutura do desenho (formas, rótulos, aninhamento, medidas, layout inferido) em JSON e uma imagem do desenho;
- alvo: arquivo novo (tela) ou ponto de inserção (`arquivo:linha`) com o código ao redor;
- **design system do projeto** (tokens) e **catálogo de componentes** com props, para reaproveitar o `BaseButton` em vez de inventar outro;
- convenções e regras do projeto (seção 7.3);
- regra fixa: só front, sem back-end.

**Fallback de estilo (decidido):** se o projeto não tem design system, ou se o que foi desenhado não existe nele, a IA usa o **padrão do Vuetify**. Sem design system, o Codeframe mostra o aviso "Este projeto não tem design system · Criar agora".
- **Projeto com Vuetify:** a IA usa os componentes do Vuetify de verdade.
- **Projeto sem Vuetify:** o Codeframe **nunca instala o Vuetify**. A IA usa só os **valores** padrão do Vuetify (cores, espaçamentos, raios, tipografia) com HTML e CSS comuns, seguindo a estratégia de estilos do projeto (seção 7.3). **(decidido)**

Para Laravel + Inertia, uma tela nova é criada como página em `resources/js/pages/...`. Ligar a uma rota do Laravel é back-end e fica fora do escopo. O Codeframe mostra a tela pela prévia isolada (9.5) e avisa que falta a rota. **(proposta)**

### 9.4 Provedores ("Conectar IA") **(decidido: as três portas)**

| Porta | Para quem | Como |
|---|---|---|
| **Copilot** | Quem tem o plano do Copilot | API de modelos do VS Code (`vscode.lm`), escolha do modelo |
| **Agente com assinatura** | Quem paga Claude Pro/Max ou ChatGPT Plus | Roda o CLI do agente (Claude Code em modo não interativo, Codex `exec`) **com a pasta do rascunho como diretório de trabalho** |
| **Chave de API** | Quem já tem uma chave | Anthropic, OpenAI, Gemini, OpenRouter, Ollama (local); a chave fica no `SecretStorage` do VS Code |

Nas portas Copilot e chave, o modelo devolve arquivos por chamadas de ferramenta restritas (escrever e ler só dentro do rascunho). Na porta agente, o agente escreve no rascunho. A escolha do modelo de cada provedor e os detalhes de cada CLI ficam com o construtor.

### 9.5 Rascunho, prévia e aplicação **(decidido: sempre há prévia)**
- Toda geração (e toda edição de token do design system) acontece num **rascunho**: uma `git worktree` numa pasta fora do projeto (armazenamento da extensão). Sem git, uma cópia dos arquivos envolvidos.
- **Prévia sem segundo servidor (proposta):** o plugin do Vite do usuário serve uma rota de prévia (`/__codeframe/preview`) que resolve os arquivos alterados a partir do rascunho e o resto do projeto normal. Páginas Inertia são renderizadas com as props capturadas da página real atual. Componentes novos são renderizados isolados, com props de exemplo.
- **Quando a prévia num servidor só não basta (proposta):** mudanças globais (token no `vuetify.js`, `app.scss`) exigem ver o app inteiro com os arquivos do rascunho. Nesse caso, o Codeframe sobe uma **instância de prévia isolada** do Vite, só de leitura do rascunho, numa porta livre. Ela é iniciada e encerrada pelo Codeframe e aparece na barra de status como "Prévia". Nunca usa a porta do usuário, nunca escreve o `public/hot` do Laravel e nunca substitui o dev server do usuário. Isso respeita a regra "quem roda o sistema é o usuário": a instância só existe enquanto um rascunho global está aberto. Os detalhes de como a página Inertia carrega os assets dessa instância ficam com o construtor.
- Painel do rascunho: prévia no canvas, "Ver mudanças" (diff por arquivo, no visualizador de diff do VS Code), "Pedir ajuste" (novo pedido no mesmo rascunho), **Descartar** e **Aplicar**.
- Erros de compilação do rascunho aparecem na prévia, e "Aplicar" fica desabilitado até resolver ou até o usuário confirmar.
- Nada chega ao projeto sem "Aplicar".

## 10. Design system **(decidido)**

### 10.1 Criação
"Criar design system" lê o projeto inteiro: tema do Vuetify (`createVuetify`), CSS e SCSS, variáveis CSS, config do Tailwind (quando houver) e valores usados nos `.vue`. Extrai:
- **cores** (com modos claro e escuro quando existem);
- **tipografia** (famílias, tamanhos, pesos, alturas de linha, estilos nomeados);
- **espaçamento**, **raios**, **bordas**, **sombras**, **breakpoints**, **ícones**;
- **componentes** do projeto: variantes, props, slots, onde são usados e quantas vezes.

### 10.2 Aba "Design system"
Abas internas: Cores, Tipografia, Espaçamento, Bordas e raios, Sombras, Ícones, Componentes e **Revisar**. Cada token mostra onde é usado. Componentes têm prévia viva de cada variante (pela rota de prévia), props e usos.

**Revisar** reúne sugestões: valores quase iguais ("unificar"), valores soltos no código ("virar token"), tokens sem uso. Nada muda sem aceite. O agrupamento de valores parecidos (limiar de cor e de espaçamento) fica com o construtor.

### 10.3 Onde mora **(proposta)**
- Fonte da verdade: `codeframe/design-system.json`, no formato de tokens do W3C (Design Tokens Community Group), versionado no git do projeto.
- O Codeframe também **escreve onde o código já usa**: tema do Vuetify, variáveis CSS ou config do Tailwind. O projeto funciona sem o Codeframe.
- Editar um token gera um rascunho com o diff (seção 9.5) e só muda o projeto ao aplicar.

### 10.4 Sem design system
O Codeframe usa os tokens padrão do Vuetify como referência, mostra o aviso para criar um e marca o item "Design system" da barra de status em amarelo.

## 11. Interface

### 11.1 Estrutura
- **Barra de topo:** marca, ferramentas (Mover V, Frame F, Retângulo R, Texto T, Componente C, Desenhar para IA D), caminho do arquivo e da rota, larguras de tela, zoom, "Design system", "Conectar IA".
- **Painel esquerdo:** Camadas · Componentes · Páginas (rotas) · Design system.
- **Canvas** no centro.
- **Painel direito:** propriedades (7.2) ou rascunho de IA (9.5).
- **Barra de status** no canto inferior esquerdo (11.2).

Referência visual inicial (precisa ser revisada para o tom empresarial): https://claude.ai/artifact/GtM52TmMw8M1AyT9r5KwY8

### 11.2 Barra de status **(decidido)**

```
● App  ● Vite  ● Plugin  ● IA: Claude Code  ● Design system  ● Git
```

| Item | Verde | Amarelo | Vermelho |
|---|---|---|---|
| App | respondendo em `APP_URL` | lento ou com erro 5xx | parado |
| Vite | rodando | reiniciando ou com erro de compilação | parado |
| Plugin | instalado e ativo | versão incompatível | não instalado |
| IA | conectada (qual provedor) | limite de uso perto ou erro de autenticação | não conectada |
| Design system | criado | sugestões para revisar ou ausente (usando Vuetify) | arquivo inválido |
| Git | limpo | rascunho aberto | conflito ou arquivo alterado por fora |

Em projetos sem Laravel, "App" e "Vite" viram um item só, "Sistema". Cada item tem **ícone e texto além da cor** e abre um painel com o detalhe e a ação que resolve. Um resumo também aparece na barra de status do próprio VS Code.

### 11.3 Tom visual **(decidido: sério e empresarial)**
- Aparência de ferramenta profissional: neutros sóbrios, um acento único, tipografia e espaçamento consistentes, sem enfeite, sem emoji, sem gradiente decorativo.
- **Segue o tema do VS Code** (claro, escuro, alto contraste) pelas variáveis `--vscode-*`, com o acento do Codeframe por cima. **(proposta)**
- Densidade de ferramenta de design: controles de 28–32 px, painéis de 260–300 px.
- Acessibilidade: tudo operável por teclado, foco visível, contraste de 4.5:1 no texto, rótulos para leitor de tela, nada só pela cor, respeito a "reduzir movimento".
- Interface em inglês e português (pt-BR), seguindo o idioma do VS Code. **(proposta)**

## 12. Segurança e confiabilidade

1. **Nada é gravado sem ação do usuário.** Edição visual grava na hora em que a ação acontece (como no Figma) e pode ser desfeita. IA e tokens só gravam com "Aplicar".
2. **Agentes só rodam dentro do rascunho.** O diretório de trabalho é a worktree, e o Codeframe nunca dá ao agente o caminho do projeto real. Além disso, cada agente roda com **as permissões mais restritas que ele mesmo oferece** **(proposta)**:
   - Claude Code: ferramentas limitadas a ler e editar arquivos, sem shell e sem acesso a outros diretórios;
   - Codex: modo sandbox `workspace-write`.

   A documentação pública diz isso com honestidade: a restrição vem das permissões do próprio agente, não de um sandbox do sistema operacional. Nas portas Copilot e chave, o próprio Codeframe executa as ferramentas e recusa qualquer caminho fora do rascunho.
3. **Segredos** só no `SecretStorage`, nunca em arquivos do projeto.
4. **Remote/WSL/Codespaces:** URLs do app via `asExternalUri`; o iframe aceita só `localhost` ou o endereço encaminhado. A CSP da webview libera somente essas origens.
5. **Telemetria:** desligada por padrão; respeita `telemetry.telemetryLevel` do VS Code. Não existe servidor; o relatório opcional vai como issue do GitHub (7.6).
6. **Plugin do Vite** ativo só em `serve`. Nunca altera o build de produção.
7. Sites que bloqueiam iframe (`X-Frame-Options`, CSP `frame-ancestors`) em dev: o Codeframe detecta e explica como liberar só em ambiente local.

## 13. Distribuição e repositório

- Repositório público no GitHub, licença MIT, README com GIFs e um vídeo curto, documentação (site estático), guia de contribuição, código de conduta e templates de issue.
- CI: lint, typecheck e testes em Windows, macOS e Linux; release por tag publicando no Marketplace (`vsce`), no Open VSX (`ovsx`) e o plugin no npm.
- Versionamento semântico; o plugin do Vite e a extensão checam compatibilidade entre si (item "Plugin" da barra de status).
- **Testes** **(proposta)**:
  - unitários (Vitest) do motor de edição com casos de arquivo **antes → depois**, cobrindo cada operação e cada caso da 7.6;
  - integração da extensão com `@vscode/test-electron` contra os `fixtures/`;
  - ponta a ponta da webview (Playwright) contra os fixtures rodando;
  - teste real com o Passe antes de cada release.

## 14. Fases de construção **(proposta)**

O sistema inteiro está desenhado; a construção segue esta ordem, cada fase utilizável sozinha:

1. **Fundação:** monorepo, extensão e webview, plugin do Vite, runtime, `runtime.json`, adaptadores Vue+Vite e Laravel+Inertia, canvas com o site, seleção, camadas, barra de status (App, Vite, Plugin, Git), "Ver código".
2. **Edição:** motor de edição, painel de propriedades completo, estratégia de estilos, desfazer/refazer, estados forçados, todos os caminhos da 7.6.
3. **Layout:** mover, excluir, inserir, envolver em flex ou grid, paleta de componentes, guias e encaixe, larguras de tela e o modo "Todas as larguras" lado a lado.
4. **Design system:** extração, aba, revisão, gravação no tema, edição de tokens com rascunho (traz o `DraftService`).
5. **IA:** camada de desenho, rótulos, os três provedores, pedido, rascunho com prévia, ajuste, aplicar.
6. **Produto:** tom visual final, i18n, documentação, site, publicação nas lojas, relatório de "não consegui editar".

## 15. Fica com o construtor

- Bibliotecas exatas (parse, patch de texto, diff, canvas da camada de desenho).
- Formato do id em `data-cf` e o protocolo de mensagens, desde que caminhos não vão para o DOM.
- Algoritmos de agrupamento de valores parecidos e de inferência de layout do desenho.
- Como montar o prompt e o esquema de ferramentas de cada provedor de IA.
- Estrutura interna de pastas de cada pacote.
- Atalhos de teclado além dos listados.
