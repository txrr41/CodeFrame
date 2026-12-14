# Codeframe

Codeframe is a VS Code extension that shows your running Vue site on a Figma-like canvas and links each element to the file and line that renders it.

## Status

Phase 3A (structure), pre-release. The extension can display the running site, switch between a browse mode (links work) and an edit mode (clicking selects), and show the source location of the selected element. Edits are written to your source files. Nothing is published to the VS Code Marketplace or npm.

## What phase 2 does

- Edit styles from a panel (spacing, size, layout, color, typography, borders). The change is written to the file following the project's style strategy: Vuetify utility classes, Tailwind classes, a scoped style block, or inline style.
- Edit static text by double-clicking it on the canvas, and change classes and props.
- Undo and redo (Ctrl+Z, Ctrl+Shift+Z) restore the files exactly.
- Safety checks: elements rendered by `v-for` or `v-if`, text that comes from a prop (offers to edit at the source) and components used in many places (asks before changing all uses) get a warning first. Files with unsaved changes are never touched.
- Every edit goes through the edit engine, which only changes the span it needs, and is verified end to end by `npm run smoke`.

## What phase 3A does

- Change the structure of a template: drag an element on the canvas or in the layers tree to move it (Alt+Up/Down moves it among its siblings), duplicate it (Ctrl+D) and delete it (Delete).
- Insert components from a palette, by click or by dragging them onto the canvas or into the layers tree. While dragging a palette item, rest the pointer on the Layers tab to open it (spring-loaded tab) and drop on a row.
- See the result while dragging: the page shows the element already in its new place (live preview) and the rest of the layout moves aside. Nothing is written until you drop; Esc puts the page back.
- Wrap an element in a flex container (row or column) or a grid, and unwrap it again. The layout is written with the project's style strategy.
- Drops show where the element lands and an invalid indicator when the drop is not allowed.
- When the last use of a component is deleted, it offers to remove the unused import.
- All of it is undoable and verified end to end by `npm run smoke`.

## Try it from source

Requires Node 20 or newer.

```
npm ci
npm run build
```

Then open the repository in VS Code and press F5 with the "Codeframe: run extension (fixtures/vue-vite)" launch configuration. To use it on a project, install the Vite plugin from the local path and start the dev server. See [docs/dev-setup.md](docs/dev-setup.md).

## Development

- `npm test` runs the unit tests.
- `npm run typecheck` checks all packages.
- `npm run build` builds everything, with the webview before the extension.
- `npm run smoke` starts the fixture's Vite dev server and checks the plugin end to end.

Packages live in `packages/` (core, adapter-vue, adapter-laravel-inertia, runtime, vite-plugin, webview, extension). `fixtures/vue-vite` is a minimal app used for checks.

## Documentation

- [Development setup](docs/dev-setup.md)
- [Design spec](docs/superpowers/specs/2026-11-05-codeframe-design.md)

## License

MIT
