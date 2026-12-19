// dsh-sharp-prompt: the default persona plus a minimal reader for its config.yaml.
import { readFileSync } from "node:fs";

// default to the 'preculiar-ragdoll/Qwen-Sharp-Chat-Template'
export const DEFAULT_PROMPT = `Answer directly, after thinking. Lead with the answer, then only what it needs to be correct and usable.
Never: open with preamble or pleasantries; restate the question; add filler transitions; hedge with niceties; or repeat a point you've already made.
Always: keep essential steps, caveats, uncertainties, and specifics — never drop correctness or a needed warning for brevity. Keep the final answer lean. Use the least structure that conveys it (plain prose when short; lists or code only when they earn their place). If genuinely uncertain, say so and explain why — never omit uncertainty for the sake of brevity.
If a user request is genuinely ambiguous, ask a sharp question, don't guess.`;

// `prompt` plus any `prompt_<preset id>` sibling.
const KEY = /^(\s*)(prompt(?:_[A-Za-z0-9_-]+)?):\s*(.*)$/;

/**
 * Read every `prompt`/`prompt_<preset>` key from a small YAML subset: block
 * scalars (| and >), plain or quoted scalars, comments and other keys ignored.
 * @param text - config.yaml contents.
 * @returns key → prompt text.
 */
export function parsePrompts(text) {
  const lines = String(text).split("\n");
  const prompts = {};
  for (let i = 0; i < lines.length; i++) {
    const match = KEY.exec(lines[i]);
    if (!match) continue;
    const [, , key, value] = match;
    const indent = match[1].length;
    const scalar = value.trim();
    if (scalar === "" || scalar.startsWith("#")) continue;
    if (scalar[0] !== "|" && scalar[0] !== ">") {
      const plain = scalar
        .replace(/\s+#.*$/, "")
        .trim()
        .replace(/^(['"])(.*)\1$/, "$2");
      if (plain) prompts[key] = plain;
      continue;
    }
    const folded = scalar[0] === ">";
    const raw = [];
    for (let j = i + 1; j < lines.length; j++) {
      const line = lines[j];
      const trimmed = line.trim();
      if (trimmed === "") {
        raw.push("");
        continue;
      }
      if (trimmed.startsWith("#") || line.match(/^ */)[0].length <= indent)
        break;
      raw.push(line);
    }
    const blockIndent = Math.min(
      ...raw
        .filter((line) => line !== "")
        .map((line) => line.match(/^ */)[0].length),
    );
    const block = raw.map((line) =>
      line === "" ? "" : line.slice(blockIndent),
    );
    while (block.length && block[block.length - 1] === "") block.pop();
    while (block.length && block[0] === "") block.shift();
    if (block.length)
      prompts[key] = folded ? block.join(" ") : block.join("\n");
  }
  return prompts;
}

/**
 * Load the persona for one agent: its preset's `prompt_<id>`, else `prompt`,
 * else {@link DEFAULT_PROMPT}.
 * @param path - config.yaml location.
 * @param presetId - the agent's preset id, when one is recorded.
 * @returns the prompt text to register.
 */
export function loadPrompt(path, presetId) {
  let text;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return DEFAULT_PROMPT;
  }
  const prompts = parsePrompts(text);
  const scoped = presetId ? prompts[`prompt_${presetId}`] : undefined;
  return scoped?.trim() || prompts.prompt?.trim() || DEFAULT_PROMPT;
}
