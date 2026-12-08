# Lean-code rules (always on)

1. Reuse first. Before writing a function, component or hook, search the repo and extend what exists. The second time a pattern appears it becomes a shared function, hook or component. UI primitives live in src/components/ui.
2. Small by construction. ESLint enforces max 150 lines per file, 40 per function, complexity 10. A job that fits in 10 lines gets 10 lines. If a module passes twice its planned size, stop and simplify.
3. Libraries over hand-rolling: node:crypto, @octokit/rest, zod, picomatch, yaml, parse-diff, recharts, sonner, @radix-ui/react-alert-dialog, lucide-react. Never re-implement what these provide.
4. Data over branching. The claim graph, slot globs and status styles are tables or objects, not if/else chains.
5. One place per concern. Errors are mapped once (src/lib/http.ts and the route() wrapper). No try/catch that only rethrows, no wrapper that only forwards a call, no utils.ts dumping ground.
6. Types come from zod schemas (z.infer). Never declare the same shape twice.
7. No speculative code: no unused exports, params, options, flags or "for later" abstractions. knip must pass.
8. Comments explain why, never what.
9. Never silence a tool (no eslint-disable, @ts-ignore, or knip/jscpd ignores). Fix by deleting or merging code.
10. Nothing fake: no mock data in the app, no placeholder controls, no invented numbers, no simulated progress. The labelled TEE simulator is the only allowed simulation.

Gate: `npm run check` = tsc --noEmit && eslint . && jscpd src --threshold 3 && knip && vitest run. It must pass before any milestone is called done.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
