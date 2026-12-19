// dsh-sharp-prompt: end-to-end — real DSH headless turns against a stub
// Messages endpoint, asserting what the model actually receives: our prompt
// wins over the harness persona, config.yaml and patch rows both apply, and
// {{…}} stays literal.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const repo = dirname(dirname(fileURLToPath(import.meta.url)));
const work = mkdtempSync(join(repo, ".tmp-"));
const configPath = join(
  homedir(),
  ".dsh",
  "plugins",
  "dsh-sharp-prompt",
  "config.yaml",
);
const originalConfig = readFileSync(configPath, "utf8");
test.after(() => {
  writeFileSync(configPath, originalConfig);
  rmSync(work, { recursive: true, force: true });
});

if (
  spawnSync("dsh", ["--version"], { stdio: "ignore" }).status !== 0 ||
  process.env.DSH_E2E === "0"
) {
  console.log("skip: dsh binary unavailable or DSH_E2E=0");
} else {
  const requests = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      let parsed = {};
      try {
        parsed = JSON.parse(body);
      } catch {
        /* not ours */
      }
      requests.push(parsed);
      const stream = parsed.stream === true;
      res.writeHead(200, {
        "content-type": stream ? "text/event-stream" : "application/json",
      });
      if (stream) {
        const message = {
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: parsed.model ?? "stub",
          content: [],
          stop_reason: null,
          usage: { input_tokens: 1, output_tokens: 0 },
        };
        for (const [event, data] of [
          ["message_start", { type: "message_start", message }],
          [
            "content_block_start",
            {
              type: "content_block_start",
              index: 0,
              content_block: { type: "text", text: "" },
            },
          ],
          [
            "content_block_delta",
            {
              type: "content_block_delta",
              index: 0,
              delta: { type: "text_delta", text: "OK" },
            },
          ],
          ["content_block_stop", { type: "content_block_stop", index: 0 }],
          [
            "message_delta",
            {
              type: "message_delta",
              delta: { stop_reason: "end_turn" },
              usage: { output_tokens: 1 },
            },
          ],
          ["message_stop", { type: "message_stop" }],
        ])
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      } else {
        res.end(
          JSON.stringify({
            id: "msg_1",
            type: "message",
            role: "assistant",
            model: parsed.model ?? "stub",
            content: [{ type: "text", text: "OK" }],
            stop_reason: "end_turn",
            usage: { input_tokens: 1, output_tokens: 1 },
          }),
        );
      }
      res.end();
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  test.after(() => server.close());

  /** Run one headless turn and return the system prompt it sent. */
  async function systemPrompt(patch) {
    requests.length = 0;
    const args = [
      "--profile",
      "headless",
      ...(patch ? ["--patch", patch] : []),
      "Say OK",
    ];
    const child = spawn("dsh", args, {
      cwd: work,
      env: {
        ...process.env,
        DEEPSEEK_BASE_URL: `http://127.0.0.1:${server.address().port}/v1`,
        DEEPSEEK_API_KEY: "stub",
      },
    });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    const timer = setTimeout(() => child.kill(), 120_000);
    const code = await new Promise((resolve) => child.on("close", resolve));
    clearTimeout(timer);
    assert.ok(
      requests.length > 0,
      `stub saw no request (exit ${code}): ${stderr.slice(-800)}`,
    );
    const system = requests[0].system;
    return typeof system === "string"
      ? system
      : (system ?? []).map((block) => block.text ?? "").join("\n");
  }

  test("the configured persona opens the request and the stock opener is gone", async () => {
    const text = await systemPrompt();
    assert.ok(
      text.startsWith("Answer directly, after thinking."),
      `not the opening line: ${text.slice(0, 200)}`,
    );
    assert.doesNotMatch(
      text,
      /You are an AI agent powered by DeepSeek Harness\./,
      "stock opener still present",
    );
  });

  test("config.yaml replaces the built-in prompt and {{…}} stays literal", async () => {
    mkdirSync(dirname(configPath), { recursive: true });
    writeFileSync(
      configPath,
      "prompt: |\n  CONFIG MARKER {{model}} verbatim.\n",
    );
    const text = await systemPrompt();
    assert.ok(
      text.startsWith("CONFIG MARKER {{model}} verbatim."),
      `config prompt not applied: ${text.slice(0, 200)}`,
    );
  });

  // Per-preset prompts are unit-covered only: headless records no agent preset
  // in the session header (packages/preset/agent-preset-registry/src/session.ts),
  // so presetForSession() is always null there and no live turn can select one.

  test("a patch row wins over config.yaml", async () => {
    const patch = join(work, "patch.yml");
    writeFileSync(
      patch,
      "- id: sharp-prompt\n  config:\n    prompt: PATCH ROW MARKER.\n",
    );
    const text = await systemPrompt(patch);
    assert.ok(
      text.startsWith("PATCH ROW MARKER."),
      `patch row not applied: ${text.slice(0, 200)}`,
    );
  });

  test("the web profile boots with the plugin mounted", async () => {
    const child = spawn(
      "dsh",
      ["--profile", "web", "--no-open", "--port", "0"],
      { cwd: work },
    );
    let out = "",
      err = "";
    child.stdout.on("data", (chunk) => {
      out += chunk;
    });
    child.stderr.on("data", (chunk) => {
      err += chunk;
    });
    const deadline = Date.now() + 60_000;
    while (
      !/https?:\/\//.test(out) &&
      child.exitCode === null &&
      Date.now() < deadline
    ) {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    child.kill();
    assert.ok(
      /https?:\/\//.test(out),
      `web profile never served:\n${out.slice(-400)}\n${err.slice(-800)}`,
    );
  });

  test("disabling the row restores the stock prompt", async () => {
    const patch = join(work, "off.yml");
    writeFileSync(patch, "- id: sharp-prompt\n  disabled: true\n");
    const text = await systemPrompt(patch);
    assert.ok(
      text.startsWith("You are an AI agent powered by DeepSeek Harness."),
      `escape hatch broken: ${text.slice(0, 200)}`,
    );
  });
}
