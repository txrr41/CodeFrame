# Development setup

## Run the extension

```
npm ci
npm run build
```

Open the repository in VS Code and press F5 with the launch configuration "Codeframe: run extension (fixtures/vue-vite)". It builds the extension and opens an Extension Development Host on `fixtures/vue-vite`.

## Use the plugin in a local project

In the project that has the Vite dev server:

```
npm install <path-to-codeframe>/packages/vite-plugin
```

Then add it to `vite.config`:

```js
import codeframe from '@codeframe/vite-plugin';

export default defineConfig({ plugins: [vue(), codeframe()] });
```

The plugin only runs in `vite serve`. While the server is up it writes `.codeframe/runtime.json` (git-ignored) and removes it on exit. The workspace packages `@codeframe/*` must be built first (`npm run build` in this repository). Installing by path only links the plugin folder; the plugin finds its own runtime inside this repository, so the project does not need `@codeframe/runtime` installed.

## Automated checks

- `npm test`, `npm run typecheck`, `npm run build`.
- `npm run smoke`: starts the fixture dev server and checks `runtime.json`, `/__codeframe/ping`, `data-cf` ids, `/__codeframe/map`, the map after an edit (on a temporary copy of the fixture) and `runtime.json` removal on stop. On a copy it also runs the edit round trip: the extension's real `EditService` (real file I/O) applies `setStyle` padding-top 16px, `setText` and `addClass` to `App.vue`, checks that the file changed only where expected, that the HMR serves it and that the map still points at the right tags, then three `undo` calls restore the file byte for byte. It then copies the fixture to the OS temp dir (outside the repository), installs the plugin there by path (`npm install <repo>/packages/vite-plugin`, offline), runs the extension's real probe and map fetch against that server, and loads the page in headless Chrome or Edge inside an iframe to check that the runtime starts and sends a tree with ids (skipped with a notice when no browser is found).
- `npm run test:e2e -w codeframe`: extension tests inside VS Code (CI runs it under `xvfb-run` on Linux).

## Manual check

Needs a human in front of VS Code.

### fixtures/vue-vite

1. In `fixtures/vue-vite`, run the dev server (`npm run dev`, or "Run the project" in Codeframe), then open Codeframe from the F5 host.
2. The status bar shows System, Plugin and Git in green.
3. Navegar mode: links on the page work.
4. Editar mode: clicking a button selects it without navigating.
5. Esc selects the parent element.
6. "Ver código" shows the right snippet.
7. "Abrir no editor" opens the file at the right line.
8. Stop the server: Codeframe shows the stopped screen with "Rodar npm run dev".

### Phase 2 manual check (editing)

In `fixtures/vue-vite` with the dev server running:

1. Editar mode: select the `<h1>`, change Padding top to 16 in the panel. The page updates and a `<style scoped>` rule appears in `App.vue`.
2. Double-click the "Static text" paragraph, type a new text and press Enter (or click away). `App.vue` changes only that text. Esc cancels.
3. Ctrl+Z undoes the last edit in the file and on the page; Ctrl+Shift+Z redoes it.
4. Select an `<li>` of the `v-for`: the panel warns that the element repeats and asks before editing.
5. Select the `<button>` inside `BaseButton`: its text comes from the `label` prop, so the panel offers "Editar na origem" (jumps to `label="Click"` in `App.vue`).
6. Type something in `App.vue` without saving, then edit from the panel: the edit is refused because the file has unsaved changes.
7. Component used in several places: add a second `<BaseButton label="Other" />` to `App.vue`, then edit the `<button>` from the panel. It asks "Isto muda os 2 usos" before applying (a component with 7 uses asks "Isto muda os 7 usos").

### Phase 3A manual check (structure)

In `fixtures/vue-vite` with the dev server running, in Editar mode:

1. Drag the `<h1>` on the canvas below the "Static text" paragraph. The page shows it in its new place while you drag (live preview); `App.vue` changes only the order and the `<h1>` stays selected.
2. In the layers tree, drag the `<p>` above the `<h1>`. Hovering a collapsed tab while dragging opens it (spring-loaded).
3. Select an element and press Alt+Up / Alt+Down: it moves one position among its siblings.
4. Ctrl+D duplicates the selected element and selects the copy.
5. Delete removes the selected element. Ctrl+Z restores it exactly.
6. Insert from the palette by click (adds inside the selected container) and by dragging a component onto the canvas. While dragging, the page shows the element in its new place (live preview, outlined in the accent colour); Esc puts the page back exactly as it was.
7. Select the `<p>` and choose "Envolver em flex" (column): a `<div>` with a generated class appears, with `display: flex` in the `<style scoped>` block. "Desagrupar" on that `<div>` brings the `<p>` back.
8. Select an element and choose "Envolver em grid": a `<div>` with `display: grid` wraps it. Then drag a palette item and rest the pointer on the Layers tab: it opens (spring-loaded), and dropping on a row inserts there.
9. Drag the `<h1>` next to the PageHeader's title (the `<h1 class="page-header__title">`, whose template lives in PageHeader.vue): the indicator shows 'Can't drop here' and nothing is written. Dropping it into the middle of the BaseButton's `<button>` (the root of BaseButton.vue) acts on the instance instead: the `<h1>` lands after `<BaseButton>` in `App.vue`.
10. Delete the `<PageHeader>` (its last use): the panel offers to remove the now unused import. Accepting removes the `import PageHeader` line; Ctrl+Z puts it back.

### Passe (Laravel + Inertia)

Ask the owner before doing this: it changes `vite.config.js`, `package.json`, `package-lock.json` and possibly `.env` in Passe locally, without committing. Do not commit anything in the Passe repo.

1. Back up `.env` first (it is not tracked by git, so `git checkout` cannot restore it): `cp .env .env.codeframe-backup`.
2. Install the plugin by path: `npm install <path-to-codeframe>/packages/vite-plugin`.
3. Passe's `vite.config.js` uses `vite-plus` with `lazyPlugins(() => [...])`. Add `import codeframe from '@codeframe/vite-plugin';` and put `codeframe()` inside the array returned by `lazyPlugins`, after `vue(...)`.
4. App and Vite appear as separate URLs.
5. The session cookie fix (`SESSION_SAME_SITE=none` + `SESSION_SECURE_COOKIE=true`) only works when the app is a secure context. With `APP_URL=http://passeweb.test:8000` Codeframe shows "needs https or localhost" and offers no fix; serve the site as https (Herd: "secure") or open it on `http://localhost:8000` (and set `APP_URL` accordingly) to get the `.env` diff, then apply it.
6. Log in while in Navegar mode, then switch to Editar.
7. Selecting Vuetify and project components shows the right `file:line`.
8. Undo every local change in Passe: `git checkout -- vite.config.js package.json package-lock.json`, `mv .env.codeframe-backup .env`, then `npm install` to restore `node_modules`.
