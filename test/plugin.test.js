// dsh-sharp-prompt: plugin wiring checks (stub cordis ctx, no DSH).
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const home = mkdtempSync(join(repo, ".tmp-"));
const configPath = join(home, "plugins", "dsh-sharp-prompt", "config.yaml");
test.after(() => rmSync(home, { recursive: true, force: true }));

process.env.DSH_HOME = home;
const mod = await import("../index.js");
const { apply } = mod;
const { DEFAULT_PROMPT } = await import("../lib/prompt-config.js");

const handlers = [];
/** A cordis ctx stub reporting `presetId` as the session's agent preset. */
const stubCtx = (presetId) => ({
  on: (event, handler) => handlers.push([event, handler]),
  get: (name) =>
    name === "agentPresets" ? { presetForSession: () => presetId } : undefined,
});

apply(stubCtx());

/** Fire one agent/created through handler `index` and return its section specs. */
function registerAgent(index = 0) {
  const specs = [];
  handlers[index][1]({
    agent: {
      session: {},
      ctx: {
        systemPrompt: {
          getSectionOrder: (slot) => slot,
          section: (spec) => {
            specs.push({
              ...spec,
              text: typeof spec.text === "function" ? spec.text() : spec.text,
            });
            return () => {};
          },
        },
      },
    },
  });
  return specs;
}

test("seeds the editable config on first load", () => {
  assert.ok(readFileSync(configPath, "utf8").includes("prompt: |"));
});

test("registers the persona prefix and drops the stock opener", () => {
  assert.equal(handlers[0][0], "agent/created");
  const [identity, persona] = registerAgent();
  assert.equal(identity.name, "harness:identity");
  assert.equal(identity.text, "");
  assert.equal(identity.order, "HARNESS_IDENTITY");
  assert.equal(persona.name, "deployment:persona-prefix");
  assert.equal(persona.order, "DEPLOYMENT_PERSONA_PREFIX");
  assert.equal(persona.text, DEFAULT_PROMPT);
  assert.equal(persona.interpolate, false);
});

test("config edits reach agents created afterwards", () => {
  writeFileSync(configPath, "prompt: |\n  Be terse.\n");
  assert.equal(registerAgent()[1].text, "Be terse.");
});

test("a cordis row beats config.yaml; a blank row does not", () => {
  const applyWith = (rowConfig) => {
    apply(stubCtx(), rowConfig);
    return handlers.length - 1;
  };
  assert.equal(
    registerAgent(applyWith({ prompt: "ROW PERSONA" }))[1].text,
    "ROW PERSONA",
  );
  assert.equal(
    registerAgent(applyWith({ prompt: "   " }))[1].text,
    "Be terse.",
  );
  assert.equal(registerAgent(applyWith({}))[1].text, "Be terse.");
});

test("declares no row-level systemPrompt inject (it blocks sibling rows at boot)", () => {
  assert.ok(
    !(mod.inject ?? []).includes("systemPrompt"),
    "resolve agent.ctx.systemPrompt lazily in the handler; a row-level inject couples boot and blocks dsh-better-edit",
  );
});

test("the agent preset selects its own prompt", () => {
  writeFileSync(configPath, "prompt: base\nprompt_chat: chat-only\n");
  const applyFor = (presetId) => {
    apply(stubCtx(presetId));
    return handlers.length - 1;
  };
  assert.equal(registerAgent(applyFor("chat"))[1].text, "chat-only");
  assert.equal(registerAgent(applyFor("standard"))[1].text, "base");
  assert.equal(registerAgent(applyFor(undefined))[1].text, "base");
});
