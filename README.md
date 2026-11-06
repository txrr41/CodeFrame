# Codeframe

Codeframe is a VS Code extension that shows your running Vue site on a Figma-like canvas and links each element to the file and line that renders it.

## Status

Phase 1 (foundation), pre-release. The extension can display the running site, switch between a browse mode (links work) and an edit mode (clicking selects), and show the source location of the selected element. Editing is not implemented yet. Nothing is published to the VS Code Marketplace or npm.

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
