import test from "node:test";
import assert from "node:assert/strict";
import {
  AliceWebhookError,
  aliceResponse,
  createAliceWebhookHandler,
  normalizeAliceRequest
} from "../src/integrations/alice-dialogs.mjs";

function alicePayload(overrides = {}) {
  return {
    meta: { locale: "ru-RU" },
    request: { type: "SimpleUtterance", command: "ответ игрока", original_utterance: "ответ игрока" },
    session: {
      message_id: 3,
      session_id: "dialogs-session",
      application: { application_id: "station-surface" },
      user: { user_id: "yandex-account" },
      new: false
    },
    version: "1.0",
    ...overrides
  };
}

test("normalizes Alice text and keeps account and surface identifiers separate", () => {
  const request = normalizeAliceRequest(alicePayload());
  assert.equal(request.command, "ответ игрока");
  assert.equal(request.dialogSessionId, "dialogs-session");
  assert.equal(request.surfaceId, "station-surface");
  assert.equal(request.yandexUserId, "yandex-account");
  assert.notEqual(request.surfaceId, request.yandexUserId);
});

test("accepts a Dialogs button request without treating it as a voice identity", () => {
  const request = normalizeAliceRequest(alicePayload({
    request: { type: "ButtonPressed", payload: { action: "repeat" } }
  }));
  assert.equal(request.type, "ButtonPressed");
  assert.deepEqual(request.buttonPayload, { action: "repeat" });
  assert.equal(request.command, "");
});

test("returns the required Dialogs envelope and small session pointer", () => {
  const response = aliceResponse({ text: "Скажите ответ.", sessionState: { gameId: "game-17" } });
  assert.deepEqual(response, {
    response: { text: "Скажите ответ.", end_session: false },
    version: "1.0",
    session_state: { gameId: "game-17" }
  });
  assert.equal("session_state" in aliceResponse({ text: "Скажите ответ.", sessionState: null }), false);
  assert.throws(() => aliceResponse({ text: "Скажите ответ.", sessionState: "not-object" }), (error) => error.code === "INVALID_SESSION_STATE");
});

test("keeps spoken text within the Dialogs 1024-character limit", () => {
  const response = aliceResponse({ text: "я".repeat(1100) });
  assert.equal(Array.from(response.response.text).length, 1024);
  assert.equal(response.response.text.endsWith("…"), true);
});

test("turns invalid requests and handler errors into short retry prompts", async () => {
  const handler = createAliceWebhookHandler({ handleUtterance: () => { throw new Error("internal detail"); } });
  const invalid = await handler({});
  const failed = await handler(alicePayload());
  assert.match(invalid.response.text, /Повторите/);
  assert.match(failed.response.text, /Связь с игрой прервалась/);
  assert.doesNotMatch(failed.response.text, /internal detail/);
});

test("does not let a slow skill handler exceed its response budget", async () => {
  let signal;
  const handler = createAliceWebhookHandler({
    timeoutMs: 100,
    handleUtterance: (_context, options) => {
      signal = options.signal;
      return new Promise(() => {});
    }
  });
  const response = await handler(alicePayload());
  assert.match(response.response.text, /телевизора/);
  assert.equal(signal.aborted, true);
});

test("rejects malformed protocol input and unsupported request types", () => {
  assert.throws(() => normalizeAliceRequest({ version: "2.0" }), (error) => error instanceof AliceWebhookError && error.code === "INVALID_VERSION");
  assert.throws(() => normalizeAliceRequest(alicePayload({ request: { type: "Other" } })), (error) => error.code === "UNSUPPORTED_REQUEST_TYPE");
});
