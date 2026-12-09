import test from "node:test";
import assert from "node:assert";
import {
  normalizeOpenAiBaseUrl,
  stripThinkBlocks,
  unwrapMarkdownCodeResponse,
  hasImageContent,
  attachImagesToMessages,
  stripImagesFromMessages,
  fetchOpenAiModels,
  generateWithOpenAi,
  stripImagesFromOlderTurns,
  isAgenticApprovalResponse,
  parseAgenticFeedbackResponse,
  buildAgenticInspectionPrompt,
} from "../editor/src/ai-client.js";

function createSseStream(chunks) {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const c of chunks) {
        controller.enqueue(encoder.encode(c));
      }
      controller.close();
    },
  });
}

test("ai-client - normalizeOpenAiBaseUrl trims slashes and known endpoint suffixes", () => {
  assert.strictEqual(normalizeOpenAiBaseUrl(""), "");
  assert.strictEqual(
    normalizeOpenAiBaseUrl("  http://localhost:11434/v1///  "),
    "http://localhost:11434/v1",
  );
  assert.strictEqual(
    normalizeOpenAiBaseUrl("https://api.openai.com/v1/chat/completions"),
    "https://api.openai.com/v1",
  );
  assert.strictEqual(
    normalizeOpenAiBaseUrl("http://localhost:1234/v1/models"),
    "http://localhost:1234/v1",
  );
});

test("ai-client - stripThinkBlocks separates reasoning tags from output", () => {
  const res = stripThinkBlocks(
    "<think>Step 1\nStep 2</think>\n\n```openscad\ncube(10);\n```",
  );
  assert.strictEqual(res.reasoning, "Step 1\nStep 2");
  assert.strictEqual(res.content, "```openscad\ncube(10);\n```");

  const unclosed = stripThinkBlocks("Hello\n<think>unfinished thought");
  assert.strictEqual(unclosed.content, "Hello");
  assert.strictEqual(unclosed.reasoning, "unfinished thought");
});

test("ai-client - unwrapMarkdownCodeResponse extracts raw SCAD and multi-file Markdown", () => {
  const rawScadReply = [
    "<think>Planning cube</think>",
    "Here is your model:",
    "```openscad",
    "/* Model Name: test_cube */",
    "cube([10, 10, 10]);",
    "```",
    "Enjoy!",
  ].join("\n");

  assert.strictEqual(
    unwrapMarkdownCodeResponse(rawScadReply, { isRawScad: true }),
    "/* Model Name: test_cube */\ncube([10, 10, 10]);",
  );

  const wrappedMdReply = [
    "````markdown",
    "### my_game/project.godot",
    "```ini",
    "config_version=5",
    "```",
    "### my_game/main.scad",
    "```openscad",
    "sphere(2);",
    "```",
    "````",
  ].join("\n");

  assert.strictEqual(
    unwrapMarkdownCodeResponse(wrappedMdReply, { isRawScad: false }),
    [
      "### my_game/project.godot",
      "```ini",
      "config_version=5",
      "```",
      "### my_game/main.scad",
      "```openscad",
      "sphere(2);",
      "```",
    ].join("\n"),
  );

  const prosePrefixedMd = [
    "Sure! Here is the project:",
    "",
    "### demo/Cargo.toml",
    "```toml",
    '[package]\nname = "demo"',
    "```",
  ].join("\n");

  assert.strictEqual(
    unwrapMarkdownCodeResponse(prosePrefixedMd, { isRawScad: false }),
    ["### demo/Cargo.toml", "```toml", '[package]\nname = "demo"', "```"].join(
      "\n",
    ),
  );
});

test("ai-client - fetchOpenAiModels queries /models and sorts unique IDs", async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, init });
    return new Response(
      JSON.stringify({
        data: [{ id: "gpt-4o" }, { id: "claude-3.5" }, { id: "gpt-4o" }],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };

  const models = await fetchOpenAiModels({
    baseUrl: "http://localhost:1234/v1/",
    apiKey: "sk-test",
    fetchImpl: mockFetch,
  });

  assert.deepStrictEqual(models, ["claude-3.5", "gpt-4o"]);
  assert.strictEqual(calls[0].url, "http://localhost:1234/v1/models");
  assert.strictEqual(calls[0].init.headers.Authorization, "Bearer sk-test");

  await assert.rejects(
    () => fetchOpenAiModels({ baseUrl: "", fetchImpl: mockFetch }),
    /URL is required/,
  );
});

test("ai-client - generateWithOpenAi streams SSE chunks and reasoning_content", async () => {
  const streamChunks = [
    'data: {"model":"qwen2.5-coder","choices":[{"delta":{"reasoning_content":"Think "}}]}\n\n',
    'data: {"choices":[{"delta":{"reasoning_content":"more"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"cube("}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"10);"}}]}\n\n',
    "data: [DONE]\n\n",
  ];

  let seenRequest = null;
  const mockFetch = async (url, init) => {
    seenRequest = { url, body: JSON.parse(init.body), headers: init.headers };
    return new Response(createSseStream(streamChunks), {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    });
  };

  const deltas = [];
  const thoughts = [];
  const result = await generateWithOpenAi({
    baseUrl: "http://localhost:11434/v1/chat/completions",
    apiKey: "",
    model: "qwen2.5-coder",
    messages: [{ role: "user", content: "Make a cube" }],
    stream: true,
    onDelta: (_c, full) => deltas.push(full),
    onReasoning: (_r, full) => thoughts.push(full),
    fetchImpl: mockFetch,
  });

  assert.strictEqual(
    seenRequest.url,
    "http://localhost:11434/v1/chat/completions",
  );
  assert.strictEqual(seenRequest.headers.Authorization, undefined);
  assert.strictEqual(seenRequest.body.stream, true);
  assert.strictEqual(seenRequest.body.model, "qwen2.5-coder");
  assert.deepStrictEqual(thoughts, ["Think ", "Think more"]);
  assert.deepStrictEqual(deltas, ["cube(", "cube(10);"]);
  assert.strictEqual(result.content, "cube(10);");
  assert.strictEqual(result.reasoning, "Think more");
  assert.strictEqual(result.model, "qwen2.5-coder");
});

test("ai-client - generateWithOpenAi handles non-streaming JSON and API errors", async () => {
  const jsonFetch = async () =>
    new Response(
      JSON.stringify({
        model: "gpt-4o",
        choices: [
          {
            message: {
              content: "<think>ok</think>\nsphere(5);",
            },
          },
        ],
        usage: { total_tokens: 42 },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );

  const res = await generateWithOpenAi({
    baseUrl: "https://api.openai.com/v1",
    apiKey: "sk-123",
    model: "gpt-4o",
    messages: [{ role: "user", content: "Make a sphere" }],
    stream: true,
    fetchImpl: jsonFetch,
  });

  assert.strictEqual(res.content, "sphere(5);");
  assert.strictEqual(res.reasoning, "ok");
  assert.strictEqual(res.usage.total_tokens, 42);

  const errFetch = async () =>
    new Response(JSON.stringify({ error: { message: "Invalid API key" } }), {
      status: 401,
      statusText: "Unauthorized",
    });

  await assert.rejects(
    () =>
      generateWithOpenAi({
        baseUrl: "https://api.openai.com/v1",
        messages: [{ role: "user", content: "hi" }],
        fetchImpl: errFetch,
      }),
    /AI API Error \(401 Unauthorized\): Invalid API key/,
  );
});

test("ai-client - attachImagesToMessages and stripImagesFromMessages round-trip cleanly", () => {
  const base = [
    { role: "system", content: "You are helpful." },
    { role: "user", content: "Make it taller" },
  ];

  assert.strictEqual(hasImageContent(base), false);

  const unchanged = attachImagesToMessages(base, []);
  assert.deepStrictEqual(unchanged, base);

  const withImages = attachImagesToMessages(base, [
    "data:image/png;base64,AAA",
    "data:image/png;base64,BBB",
  ]);
  assert.strictEqual(hasImageContent(withImages), true);
  assert.strictEqual(withImages[0].content, "You are helpful.");
  assert.deepStrictEqual(withImages[1].content, [
    { type: "text", text: "Make it taller" },
    { type: "image_url", image_url: { url: "data:image/png;base64,AAA" } },
    { type: "image_url", image_url: { url: "data:image/png;base64,BBB" } },
  ]);

  const stripped = stripImagesFromMessages(withImages);
  assert.strictEqual(hasImageContent(stripped), false);
  assert.deepStrictEqual(stripped, base);
});

test("ai-client - generateWithOpenAi sends images and falls back to text-only if vision is unsupported", async () => {
  const requests = [];
  const fallbackFetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    if (requests.length === 1) {
      return new Response(
        JSON.stringify({
          error: { message: "This model does not support image input." },
        }),
        { status: 400, statusText: "Bad Request" },
      );
    }
    return new Response(
      JSON.stringify({
        model: "text-only-model",
        choices: [{ message: { content: "cube(20);" } }],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };

  let fallbackNotified = false;
  const res = await generateWithOpenAi({
    baseUrl: "http://localhost:11434/v1",
    model: "text-only-model",
    messages: [{ role: "user", content: "Double the cube size" }],
    images: ["data:image/png;base64,FAKE"],
    stream: false,
    onFallbackTextOnly: () => {
      fallbackNotified = true;
    },
    fetchImpl: fallbackFetch,
  });

  assert.strictEqual(requests.length, 2);
  assert.strictEqual(hasImageContent(requests[0].messages), true);
  assert.strictEqual(hasImageContent(requests[1].messages), false);
  assert.strictEqual(requests[1].messages[0].content, "Double the cube size");
  assert.strictEqual(fallbackNotified, true);
  assert.strictEqual(res.fellBackToTextOnly, true);
  assert.strictEqual(res.content, "cube(20);");

  // Non-vision 400 errors (e.g. missing model) should not retry
  let nonVisionCalls = 0;
  const badModelFetch = async () => {
    nonVisionCalls++;
    return new Response(
      JSON.stringify({ error: { message: "Model 'missing' not found" } }),
      { status: 400, statusText: "Bad Request" },
    );
  };

  await assert.rejects(
    () =>
      generateWithOpenAi({
        baseUrl: "http://localhost:11434/v1",
        model: "missing",
        messages: [{ role: "user", content: "hi" }],
        images: ["data:image/png;base64,FAKE"],
        stream: false,
        fetchImpl: badModelFetch,
      }),
    /Model 'missing' not found/,
  );
  assert.strictEqual(nonVisionCalls, 1);
});

test("ai-client - stripImagesFromOlderTurns retains only recent image turns", () => {
  const msgs = [
    { role: "system", content: "Rules" },
    {
      role: "user",
      content: [
        { type: "text", text: "Turn 1" },
        { type: "image_url", image_url: { url: "data:image/png;base64,OLD1" } },
      ],
    },
    { role: "assistant", content: "Patch 1" },
    {
      role: "user",
      content: [
        { type: "text", text: "Turn 2" },
        { type: "image_url", image_url: { url: "data:image/png;base64,NEW2" } },
      ],
    },
  ];

  const prunedAll = stripImagesFromOlderTurns(msgs, 0);
  assert.strictEqual(hasImageContent(prunedAll), false);
  assert.strictEqual(prunedAll[1].content, "Turn 1");
  assert.strictEqual(prunedAll[3].content, "Turn 2");

  const keepLatest = stripImagesFromOlderTurns(msgs, 1);
  assert.strictEqual(keepLatest[1].content, "Turn 1");
  assert.strictEqual(hasImageContent([keepLatest[3]]), true);
});

test("ai-client - isAgenticApprovalResponse and parseAgenticFeedbackResponse", () => {
  assert.strictEqual(
    isAgenticApprovalResponse("DONE: Proportions look good."),
    true,
  );
  assert.strictEqual(
    isAgenticApprovalResponse("<think>Checked views</think>\nAPPROVED - ready"),
    true,
  );
  assert.strictEqual(
    isAgenticApprovalResponse("DONE\n```openscad\ncube(1);\n```"),
    false,
  );
  assert.strictEqual(
    isAgenticApprovalResponse("### main.scad\n```openscad\ncube(1);\n```"),
    false,
  );

  const parsed = parseAgenticFeedbackResponse(
    "<think>Looks symmetric</think>\nDONE: The gear teeth align cleanly.",
  );
  assert.strictEqual(parsed.done, true);
  assert.strictEqual(parsed.summary, "The gear teeth align cleanly.");
  assert.strictEqual(parsed.reasoning, "Looks symmetric");

  const editReply = parseAgenticFeedbackResponse(
    "The wheel is floating.\n```openscad\n<<<<<<< SEARCH\nz=5;\n=======\nz=0;\n>>>>>>> REPLACE\n```",
  );
  assert.strictEqual(editReply.done, false);
  assert.strictEqual(editReply.summary, "");
});

test("ai-client - buildAgenticInspectionPrompt handles visual inspection, compile errors, and patch errors", () => {
  const visualPrompt = buildAgenticInspectionPrompt({
    originalTask: "A coffee mug",
    round: 2,
    maxRounds: 3,
    isRawScad: true,
    sceneSummary: "Bounding Box: 10 x 10 x 10",
    imageLabels: ["Front-Right 3/4 view", "Back-Left 3/4 view"],
  });
  assert.ok(visualPrompt.includes("VISUAL INSPECTION (Agent Step 2/3)"));
  assert.ok(visualPrompt.includes("Goal: A coffee mug"));
  assert.ok(visualPrompt.includes("1. Front-Right 3/4 view"));
  assert.ok(visualPrompt.includes("Bounding Box: 10 x 10 x 10"));
  assert.ok(visualPrompt.includes("DONE:"));

  const errPrompt = buildAgenticInspectionPrompt({
    round: 1,
    maxRounds: 3,
    isRawScad: false,
    compileError: "ERROR: syntax error on line 4",
  });
  assert.ok(errPrompt.includes("BUILD / RUNTIME ERROR (Agent Step 1/3)"));
  assert.ok(errPrompt.includes("ERROR: syntax error on line 4"));
  assert.ok(errPrompt.includes("Markdown Patch format"));

  const patchErrPrompt = buildAgenticInspectionPrompt({
    round: 1,
    maxRounds: 3,
    isRawScad: true,
    patchError: "Hunk #1 not found",
  });
  assert.ok(
    patchErrPrompt.includes("PATCH APPLICATION ERROR (Agent Step 1/3)"),
  );
  assert.ok(patchErrPrompt.includes("Hunk #1 not found"));
});
