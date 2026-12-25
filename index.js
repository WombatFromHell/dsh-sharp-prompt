// dsh-sharp-prompt: give every DSH agent the configured persona as its system
// prompt prefix. Host-plane plugin (mounted by cordis.patch.yml): on
// agent/created it registers `deployment:persona-prefix` on the AGENT's own
// scope layer, which shadows the preset's `dsh-persona` row for that agent
// (nearest scope wins) and unwinds when the agent is disposed.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { DEFAULT_PROMPT, loadPrompt } from "./lib/prompt-config.js";

export const name = "dsh-sharp-prompt";
// Deliberately no row-level `inject: ["systemPrompt"]`: the handler resolves
// agent.ctx.systemPrompt lazily per agent, and a boot-time row inject here
// couples this row's activation to every other systemPrompt consumer and
// blocks sibling rows (dsh-better-edit failed to install) — do not re-add.

// Section names are inlined because @deepseek-ai/dsh-system-prompt is not
// resolvable from a profile plugin's node_modules.
// shortcut: hardcoded section names, upgrade to the package exports if renamed.
const PERSONA_PREFIX = "deployment:persona-prefix";
const HARNESS_IDENTITY = "harness:identity";

const configPath = join(
  process.env.DSH_HOME ?? join(homedir(), ".dsh"),
  "plugins",
  "dsh-sharp-prompt",
  "config.yaml",
);

// Seed the editable config once so the default is visible and changeable.
function seedConfig() {
  if (existsSync(configPath)) return;
  const body = DEFAULT_PROMPT.split("\n")
    .map((line) => `  ${line}`)
    .join("\n");
  mkdirSync(dirname(configPath), { recursive: true });
  writeFileSync(
    configPath,
    `# dsh-sharp-prompt: persona prefix for every DSH agent.\n` +
      `# Read on every request, so edits need no restart.\n` +
      `# Keys: "prompt" for every agent, "prompt_<preset id>" (standard, chat,\n` +
      `# minimal, ptc) to override one preset. Other keys are ignored.\nprompt: |\n${body}\n`,
  );
}

export function apply(ctx, rowConfig) {
  seedConfig();
  // A cordis.patch.yml row wins over config.yaml, which wins over the default.
  const fromRow =
    typeof rowConfig?.prompt === "string" && rowConfig.prompt.trim()
      ? rowConfig.prompt
      : null;
  ctx.on("agent/created", ({ agent }) => {
    // The preset projection is committed after agent/created, so resolve at render.
    const presetOf = () =>
      ctx.get("agentPresets")?.presetForSession(agent.session) ?? undefined;
    const prompt = agent.ctx.systemPrompt;
    const register = (name, order, text) =>
      prompt.section({ name, order, text, interpolate: false });
    // The handler must return undefined: `agent/created` is dispatched with
    // ctx.serial, which stops at the first truthy return and silently skips
    // every listener registered after this row (dsh-better-edit never saw the
    // event while this returned a disposer). Teardown is owned by the agent's
    // own scope effect instead, so sections unwind when the agent is disposed.
    agent.ctx.effect(() => [
      // Empty text drops the stock "You are an AI agent powered by…" opener.
      register(
        HARNESS_IDENTITY,
        prompt.getSectionOrder("HARNESS_IDENTITY"),
        "",
      ),
      // Read per request so config edits and preset switches apply immediately.
      register(
        PERSONA_PREFIX,
        prompt.getSectionOrder("DEPLOYMENT_PERSONA_PREFIX"),
        () => fromRow ?? loadPrompt(configPath, presetOf()),
      ),
    ]);
  });
}
