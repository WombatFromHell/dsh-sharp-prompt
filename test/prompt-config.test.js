// dsh-sharp-prompt: config parsing checks (plain node, no DSH).
import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import test from "node:test";
import {
  DEFAULT_PROMPT,
  loadPrompt,
  parsePrompts,
} from "../lib/prompt-config.js";

/** The `prompt` key alone, or null. */
const parsePrompt = (text) => parsePrompts(text).prompt ?? null;

test("block scalar keeps line breaks", () => {
  assert.equal(parsePrompt("prompt: |\n  one\n  two\n"), "one\ntwo");
});

test("folded scalar joins lines with spaces", () => {
  assert.equal(parsePrompt("prompt: >-\n  one\n  two\n"), "one two");
});

test("plain scalar and quotes", () => {
  assert.equal(parsePrompt("prompt: terse\n"), "terse");
  assert.equal(parsePrompt("prompt: 'terse'\n"), "terse");
});

test("block ends at a dedented sibling key, comments skipped", () => {
  const text =
    "# leading comment\nother: 1\nprompt: |\n  one\n\n  two\nnext: true\n";
  assert.equal(parsePrompt(text), "one\n\ntwo");
});

test("no prompt key yields null", () => {
  assert.equal(parsePrompt("other: 1\n"), null);
  assert.equal(parsePrompt(""), null);
});

test("per-preset keys are read alongside prompt", () => {
  const prompts = parsePrompts(
    "prompt: base\nprompt_standard: |\n  std\nprompt_chat: terse-chat\n",
  );
  assert.deepEqual(prompts, {
    prompt: "base",
    prompt_standard: "std",
    prompt_chat: "terse-chat",
  });
});

test("the preset key wins, then prompt, then the default", () => {
  const file = new URL("../.tmp-load/config.yaml", import.meta.url);
  mkdirSync(dirname(file.pathname), { recursive: true });
  writeFileSync(file, "prompt: base\nprompt_standard: std\n");
  assert.equal(loadPrompt(file.pathname, "standard"), "std");
  assert.equal(loadPrompt(file.pathname, "chat"), "base");
  assert.equal(loadPrompt(file.pathname), "base");
  assert.equal(loadPrompt(file.pathname, undefined), "base");
});

test("a blank preset key falls back to prompt", () => {
  const file = new URL("../.tmp-load/blank.yaml", import.meta.url);
  mkdirSync(dirname(file.pathname), { recursive: true });
  writeFileSync(file, "prompt: base\nprompt_standard: \n");
  assert.equal(loadPrompt(file.pathname, "standard"), "base");
  rmSync(new URL("../.tmp-load", import.meta.url), {
    recursive: true,
    force: true,
  });
});

test("missing file falls back to the default prompt", () => {
  assert.equal(
    loadPrompt("/nonexistent/dsh-sharp-prompt/config.yaml"),
    DEFAULT_PROMPT,
  );
});

test("default prompt carries every requested rule", () => {
  for (const line of [
    "Answer directly, after thinking.",
    "Never: open with preamble",
    "Always: keep essential steps",
    "ask a sharp question, don",
  ])
    assert.ok(DEFAULT_PROMPT.includes(line), line);
});
