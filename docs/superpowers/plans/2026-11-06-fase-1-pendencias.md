# Fase 1 — pendências menores (para as próximas fases)

Itens menores aceitos durante a construção da Fase 1. Nenhum bloqueia o uso; entram nos planos das fases seguintes.

- Task 3: minor (deferred): unused 'require-dev' type in detect.ts; inline # comments not stripped; package.json reformat noise
- Task 5: minor (deferred): pointerleave on document unreliable (use pointerout relatedTarget null); stopImmediatePropagation; startRuntime/index.ts untested (no-op, idempotence, debounce); buildTree push(...spread) stack risk; version option unused; #n key shifts when items inserted before selection
- Task 5: minor (deferred): hovered/selected element losing key sends rect null but no cf:hover/cf:select null; selectByKey unknown key sends no rect null for previous
- Task 4: minor (deferred): loadEnv ignores config.envDir; Laravel appUrl branch untested; HMR with plugin-vue handleHotUpdate (raw vs instrumented descriptor) untested -> check in T9 smoke; token compare not constant-time
- Task 4: minor (deferred): stale-entry test weak; signal handling untested
- Task 6: minor (deferred): app/session not probed when pid dead; readSnippet trailing newline/past-EOF untested; UNC roots; only UU conflict tested
- Task 6: minor (deferred): frameBlocked evaluated on redirect response headers, not final page
- Task 7: minor (deferred): runtime payloads not validated beyond cf: prefix; bridge.ts accepts e.source null; STATUS_KEYS hand-copied (type labelKey/detailKey as literal union in core); SystemStopped role=status wraps heading+button; aria-controls to absent element; overlay label vs inspector id precedence; missing tests (overlay hidden in navigate, clearHover on switch, Esc at root)
- Task 7: minor (deferred): hello re-send on token change mostly dead code (verify dev-server restart reloads iframe in T9 smoke); --vscode-widget-shadow may be transparent in high contrast (backdrop disappears)
- Task 8: minor (deferred): ProposalProvider map never drops entries; 5 s probe runs git status each time; double render on fast state changes; no unit test for panel message routing; isNum accepts fractions; img-src/font-src/connect-src may block data: assets (verify visually)
- Task 9: minor (deferred): cleanup errors in smoke finally can mask the original error
- Final review fix wave: 9d77170..bf06ccb, re-review clean (minors only: esbuild undeclared root devDep, smoke watchdog leaks clientDir/browser, npm() fallback quoting, MutationObserver per-attribute overhead, prod attr-order fallback, collision warn repeats per HMR, bare e toggles mode in navigate)
