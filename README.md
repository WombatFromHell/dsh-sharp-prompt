# dsh-sharp-prompt

DSH bundle that replaces the stock system-prompt opener
("You are an AI agent powered by DeepSeek Harness.") with one configurable
persona, for **every** agent — no per-session setup.

Tested on DSH **v0.3.0-rc.4**.

- One persona text, applied to every agent in the profile.
- Per-preset overrides: give `standard`, `chat`, `minimal` or `ptc` their own text.
- The stock harness opener is dropped, so your text is the first line.
- Editable config, read on every request — no restart.

## Install

**GUI** — open **Plugins**, click **Add plugin**, and enter the plugin address
(a package name, a GitHub repository, or a local directory path).

**CLI** —

```sh
dsh plugin --profile web add /path/to/dsh-sharp-prompt
```

Replace `web` with your profile name.

**From a clone** —

```sh
git clone <your-fork>/dsh-sharp-prompt
dsh plugin --profile web add link:/path/to/dsh-sharp-prompt
```

The `link:` install symlinks the checkout into the profile, so you can edit the
source and restart DSH to pick up changes.

## Configuration

`~/.dsh/plugins/dsh-sharp-prompt/config.yaml` is generated with commented
defaults on first load — edit or delete it freely:

```yaml
# Read on every request, so edits need no restart.
# Keys: "prompt" for every agent, "prompt_<preset id>" (standard, chat,
# minimal, ptc) to override one preset. Other keys are ignored.
prompt: |
  Answer directly, after thinking. Lead with the answer, then only what it
  needs to be correct and usable.
  …

#prompt_standard: |
#  A different persona for the standard preset only.
```

Block scalars (`|`, `>`), folded scalars, plain and quoted scalars all work;
comments and unknown keys are ignored. `{{…}}` is literal, not a template.

Precedence (highest first): a `prompt:` on the `sharp-prompt` row in
`cordis.patch.yml` > `prompt_<preset>` > `prompt` > built-in default. An
unknown preset id falls back to `prompt` rather than erroring.

## Known limitations

- `chat` and `minimal` ship a `complete: true` persona. This plugin's row is
  registered later in the same scope, so it wins and `complete` is dropped:
  those presets gain the normal guidance sections plus your persona.
- Only presets that record a selection in the session are matched. The
  `headless` app records none, so it always uses `prompt`.
- The section names are inlined because `@deepseek-ai/dsh-system-prompt` is not
  resolvable from a profile plugin's `node_modules`.
