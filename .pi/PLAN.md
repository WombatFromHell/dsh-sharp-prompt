# dsh-sharp-prompt — plan

Goal: a DeepSeek Harness (`dsh`) bundle that makes one text the harness-wide
persona prompt, edited through `~/.dsh/plugins/dsh-sharp-prompt/config.yaml`.

## Grounded facts (verified in /var/mnt/data0/temp/deepseek-harness @0.3.0-rc.4)

- Prompt registry: `ctx.systemPrompt.section({ name, order, text, complete?, interpolate? })`
  (`packages/core/system-prompt/src/index.ts`). Name resolution: **nearest scope wins,
  latest live registration within a scope wins**.
- `complete: true` is exclusive; **two effective complete sections throw at assembly**
  (`src/index.ts` `multiple complete prompt sections are active`).
- Shipped presets mount `@deepseek-ai/dsh-persona`, which registers
  `deployment:persona-prefix` (order slot `DEPLOYMENT_PERSONA_PREFIX`) and
  `deployment:persona-suffix`. `chat` and `minimal` ship `complete: true`.
  → a **global/host-level** registration is shadowed by every preset. It must be
  registered through the **agent** ctx.
- Cookbook `docs/cookbook/contributing-system-messages.md`: "For persona overrides,
  register `PERSONA_PREFIX_SECTION` … with the corresponding `getSectionOrder()` slot";
  "`complete: true` is strongly discouraged for plugins".
- Per-agent pattern proven in-tree and in the user's own plugins:
  `agent/created` → `agent.ctx.systemPrompt.section(…)`
  (`packages/context/file-reference-local`, `~/Projects/dsh-better-edit/src/index.ts:311`).
- `config.yaml` convention (`dsh-llama-unload/lib/user-config.js`, `dsh-better-edit`):
  `$DSH_HOME/plugins/<bundle>/config.yaml`, seeded once with `wx`, precedence
  **row config (cordis.patch.yml) > config.yaml > built-in defaults**.
- No `yaml` package resolves in `~/.dsh/profiles/web/node_modules` → hand-rolled
  minimal parse (precedent: dsh-llama-unload, flagged with a `shortcut:` comment).
- Plain-JS bundles need no build; tests are `node --test` (dsh-llama-unload).

## Re-verification (second pass)

- Clone is current: `HEAD == origin/master` (`9e7a095`, 0 behind), version `0.3.0-rc.4`;
  the installed runtime is the same version (`dsh --version`, nix store `…-0.3.0-rc.4`).
- `packages/preset/persona/src/index.ts` on live GitHub `master` is byte-equivalent to
  the local copy (same `PERSONA_PREFIX_SECTION` / `DEPLOYMENT_PERSONA_PREFIX` rows).
- Live persona README (ketch) states the rule directly: "Preset and agent scopes override
  enclosing persona sections; within the same scope, the latest live registration wins"
  and "A global mount applies to every scope that does not override it" — a host-level row
  is shadowed by every preset's `persona`, confirming the per-agent registration.
- `assemble()` source comment + loop: "Outer scopes are visited first; later registrations
  replace the effective definition" (`src/index.ts:706-717`); the throw is at `:781`.
- Shipped runtime agrees: the installed `app.asar` contains
  `multiple complete prompt sections`, `deployment:persona-prefix`, and the harness
  identity opener.
- `agent/created` payload is `{ agent, source, signal? }` and `Agent.ctx: Context`
  (`packages/core/agent/src/runtime-types.ts:291`, `:203`).
- No `yaml` resolves from the profile (`nodeLinker: hoisted`, absent) → hand-rolled parse.

## Decision (needs approval)

Register **`deployment:persona-prefix` only** (prefix override, `interpolate: false`).
Skipped on purpose: `complete: true` (docs discourage it; it would also drop every
other plugin's instructions), a suffix knob, runtime-context suppression, and
`{{var}}` interpolation (a stray `{{foo}}` in a hand-edited file would fail every
assembly). Consequence to accept: `chat`/`minimal` presets lose their
`complete: true` one-liner persona and gain the normal guidance sections plus ours.

## Slices

1. **Scaffold** — `package.json` (name `dsh-sharp-prompt`, `type: module`,
   `engines.dsh`, `dsh.bundle.patch`, `files`), `README.md`, `.gitignore`.
2. **Config layer** — `lib/user-config.js`: `configDir(env)`, `DEFAULT_CONFIG_YAML`
   (the prompt as a `prompt: |` block scalar), `ensureConfig` (`wx`), minimal
   `parseConfig` (comments, `key: value`, `key: |` block), `mergeUserConfig`
   precedence. **Test first**: `test/user-config.test.js` (parse, seed-once,
   precedence, block scalar) — red, then green.
3. **Prompt layer** — `index.js`: `inject = ['systemPrompt']`, `apply(ctx, config)`
   seeds the config, then on `agent/created` registers
   `deployment:persona-prefix` at `getSectionOrder('DEPLOYMENT_PERSONA_PREFIX')`
   through `agent.ctx`; failures warn, never break the agent. **Test**:
   `test/sections.test.js` with a fake ctx/agent (name, order, text, disposer).
4. **Mount** — `cordis.patch.yml`: one `- insert:` host row `dsh-sharp-prompt`
   (commented `config:` override example).
5. **Verify** — `node --test`, then install into the web profile
   (`dsh plugin --profile web add link:/var/home/josh/Projects/dsh-sharp-prompt`)
   and confirm a new session's `system/message` carries the prompt.

## Progress

- [x] 1 scaffold — `package.json` (+`dsh.bundle.patch`), `cordis.patch.yml`, README.
- [x] 2 config layer (+test) — `lib/prompt-config.js`, 7 tests.
- [x] 3 prompt layer (+test) — `index.js` registers on `agent/created`, 3 wiring tests.
- [x] 4 mount — `dsh plugin --profile web add file:…` + bundle added to the profile.
- [x] 5 verify — 10/10 tests; `--dump-config` shows the row; a real boot seeded
      `~/.dsh/plugins/dsh-sharp-prompt/config.yaml`, which round-trips to
      `DEFAULT_PROMPT` byte-for-byte.
- [x] 6. Live end-to-end (`test/e2e-prompt.test.js`): stub Messages endpoint via
      `DEEPSEEK_BASE_URL`, one real `dsh --profile headless` turn, asserts the
      request's system prompt. Found a real gap — the stock opener comes from the
      service-owned `harness:identity` section, not the persona row, so the plugin
      now registers it empty too. Negative check: with the plugin off the test fails
      on "You are an AI agent powered by DeepSeek Harness."
- [x] 7. Deepened live suite (16 tests, ~4s). Second bug found: the cordis row
      `prompt:` was **dead** — `apply(ctx)` never read row config, so config.yaml
      always won. Fixed (`apply(ctx, rowConfig)`, row > file > default) and locked
      by a unit test plus a live `--patch` turn.
- [x] 8. Added live coverage: `config.yaml` end-to-end with `{{model}}` kept
      literal, cordis-row precedence, `disabled: true` restoring the stock prompt
      (escape hatch), and a `web`-profile boot smoke. Plugin installed into the
      `headless` profile so the live turns can run.
- [ ] Not covered: subagent personas (source says every live agent is announced
      through one registry path, so they inherit — unverified live), CRLF config files.

## Slice 9 — per-preset personas (done: flat keys + accept `complete`)

Grounded facts (harness @0.3.0-rc.4):

- A preset is a `@deepseek-ai/dsh-agent-preset` row (`packages/bundle/web-app/presets/
{standard,chat,minimal,ptc}.patch.yml`) whose `config.plugins` contains a
  `@deepseek-ai/dsh-persona` row with `prefix` (and `complete` for chat/minimal).
- Presets mount on the **agent** ctx (`presets.mount(agentCtx, resolvedId)`,
  `packages/api/session-controller/src/agent.ts:264`) — the scope our rows already
  win in (proved live: our text beat the standard preset's prefix).
- Preset id for a live agent: `ctx.get('agentPresets')?.presetForSession(agent.session)`
  (`packages/preset/agent-preset-registry/src/index.ts:115`), `null` when unset.
- Headless has no `--preset` flag, so only `standard` is reachable in a live test.

Shape (recommended, flat — keeps the hand-rolled parser unchanged):

```yaml
prompt: | # every agent
  …
prompt_standard: | # only the standard preset
  …
```

Resolution: `prompt_<preset id>` → `prompt` → built-in default. An unknown or
absent preset id falls through, so a typo degrades to the default, never an error.

Slices:

1. [x] Parser: `parsePrompts` returns every `prompt`/`prompt_<id>` key;
       `loadPrompt(path, presetId)` resolves `prompt_<id>` → `prompt` → default.
2. [x] `index.js`: the persona text is a thunk resolving
       `agentPresets.presetForSession(agent.session)` at render. Required — the
       projection is committed _after_ `agent/created`, so reading it there is
       always null (probed live).
3. [x] README rewritten (install / features / configuration / limitations, in
       the dsh-llama-unload shape) + seeded config comment + `LICENSE.md` copied
       in and added to `files`.

Live-test limit, verified not a code bug: the `headless` app records no preset in
the session header, so `presetForSession()` is null there no matter what a patch
overlay declares. Per-preset selection is unit-covered only; noted in the test
file and the README.

Accepted caveat: `chat`/`minimal` ship `complete: true`; our later agent-scope row
wins and `complete` is dropped, so they gain the guidance sections plus your
persona.
