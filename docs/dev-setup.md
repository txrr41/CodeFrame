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

The plugin only runs in `vite serve`. While the server is up it writes `.codeframe/runtime.json` (git-ignored) and removes it on exit. The workspace packages `@codeframe/*` must be built first (`npm run build` in this repository).

## Automated checks

- `npm test`, `npm run typecheck`, `npm run build`.
- `npm run smoke`: starts the fixture dev server and checks `runtime.json`, `/__codeframe/ping`, `data-cf` ids, `/__codeframe/map`, the map after an edit (on a temporary copy of the fixture) and `runtime.json` removal on stop.
- `npm run test:e2e -w codeframe`: extension tests inside VS Code (CI runs it under `xvfb-run` on Linux).

## Manual check

Needs a human in front of VS Code.

### fixtures/vue-vite

1. In `fixtures/vue-vite`, run the dev server (`npx vite`), then open Codeframe from the F5 host.
2. The status bar shows System, Plugin and Git in green.
3. Navegar mode: links on the page work.
4. Editar mode: clicking a button selects it without navigating.
5. Esc selects the parent element.
6. "Ver código" shows the right snippet.
7. "Abrir no editor" opens the file at the right line.
8. Stop the server: Codeframe shows the stopped screen with "Rodar npm run dev".

### Passe (Laravel + Inertia)

Ask the owner before doing this: it adds the plugin to the Passe `vite.config.js` and `package.json` locally, without committing. Do not commit anything in the Passe repo.

1. Install the plugin by path and add it to `vite.config.js`.
2. App and Vite appear as separate URLs.
3. The session warning shows the `.env` diff; apply it.
4. Log in while in Navegar mode, then switch to Editar.
5. Selecting Vuetify and project components shows the right `file:line`.
6. Undo the local changes in Passe (`git checkout` on those two files, `npm install` to restore `node_modules`).
