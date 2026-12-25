import test from "node:test";
import assert from "node:assert/strict";
import { createYandexGenSearchClient, YandexSearchError } from "../src/integrations/yandex-gen-search.mjs";

function successfulResponse(overrides = {}) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      message: {
        role: "ROLE_ASSISTANT",
        content: JSON.stringify({ claim: "В Испании едят 12 виноградин", verdict: "correct", rationale: "Такова новогодняя традиция." })
      },
      sources: [{ url: "https://example.org/new-year", title: "Праздничная традиция", used: true }],
      searchQueries: [{ text: "новый год Испания виноград" }],
      ...overrides
    })
  };
}

test("sends GenSearch requests with server-side API key and folder ID", async () => {
  let request;
  const client = createYandexGenSearchClient({
    apiKey: "test-secret",
    folderId: "folder-1",
    minimumIntervalMs: 0,
    fetchImpl: async (url, options) => {
      request = { url, options };
      return successfulResponse();
    }
  });

  const result = await client.check({ question: "Что едят в Испании?", answer: "12 виноградин" });
  const body = JSON.parse(request.options.body);
  assert.equal(request.url, "https://searchapi.api.cloud.yandex.net/v2/gen/search");
  assert.equal(request.options.headers.Authorization, "Api-Key test-secret");
  assert.equal(body.folderId, "folder-1");
  assert.equal(body.searchType, "SEARCH_TYPE_RU");
  assert.equal(body.messages[0].role, "ROLE_USER");
  assert.match(body.messages[0].content, /Отдели проверяемое фактическое утверждение/);
  assert.equal(result.status, "suggested");
  assert.equal(result.suggestedVerdict, "correct");
  assert.equal(result.sources[0].url, "https://example.org/new-year");
});

test("keeps missing sources, uncertain answers and warning flags for host review", async (t) => {
  await t.test("missing used source", async () => {
    const client = createYandexGenSearchClient({ apiKey: "key", folderId: "folder", minimumIntervalMs: 0, fetchImpl: async () => successfulResponse({ sources: [] }) });
    const result = await client.check({ question: "Факт?", answer: "Ответ." });
    assert.equal(result.status, "needs-review");
    assert.equal(result.suggestedVerdict, "correct");
  });

  await t.test("uncertain answer", async () => {
    const client = createYandexGenSearchClient({
      apiKey: "key", folderId: "folder", minimumIntervalMs: 0,
      fetchImpl: async () => successfulResponse({ message: { content: JSON.stringify({ claim: "", verdict: "uncertain", rationale: "Недостаточно данных." }) } })
    });
    const result = await client.check({ question: "Факт?", answer: "Ответ." });
    assert.equal(result.status, "needs-review");
    assert.equal(result.suggestedVerdict, "uncertain");
  });

  await t.test("problematic content", async () => {
    const client = createYandexGenSearchClient({ apiKey: "key", folderId: "folder", minimumIntervalMs: 0, fetchImpl: async () => successfulResponse({ problematicAnswer: true }) });
    const result = await client.check({ question: "Факт?", answer: "Ответ." });
    assert.equal(result.status, "needs-review");
    assert.equal(result.warnings.problematic, true);
  });
});

test("returns a review result when the generated response is not valid JSON", async () => {
  const client = createYandexGenSearchClient({
    apiKey: "key", folderId: "folder", minimumIntervalMs: 0,
    fetchImpl: async () => successfulResponse({ message: { content: "Не могу надёжно проверить." } })
  });
  const result = await client.check({ question: "Факт?", answer: "Ответ." });
  assert.equal(result.status, "needs-review");
  assert.equal(result.rationale, "Не могу надёжно проверить.");
});

test("reports API and configuration failures without exposing credentials", async () => {
  assert.throws(() => createYandexGenSearchClient({ apiKey: "", folderId: "folder" }), /apiKey is required/);
  const client = createYandexGenSearchClient({ apiKey: "secret", folderId: "folder", minimumIntervalMs: 0, fetchImpl: async () => ({ ok: false, status: 403 }) });
  await assert.rejects(() => client.check({ question: "Факт?", answer: "Ответ." }), (error) => {
    assert.ok(error instanceof YandexSearchError);
    assert.equal(error.code, "HTTP_ERROR");
    assert.doesNotMatch(error.message, /secret/);
    return true;
  });
});

test("enforces the configured request rate in the server queue", async () => {
  const starts = [];
  const client = createYandexGenSearchClient({
    apiKey: "key", folderId: "folder", minimumIntervalMs: 30,
    fetchImpl: async () => {
      starts.push(Date.now());
      return successfulResponse();
    }
  });
  await Promise.all([
    client.check({ question: "Факт A?", answer: "Ответ A." }),
    client.check({ question: "Факт B?", answer: "Ответ B." })
  ]);
  assert.equal(starts.length, 2);
  assert.ok(starts[1] - starts[0] >= 25);
});
