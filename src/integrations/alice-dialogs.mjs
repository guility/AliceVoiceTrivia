const MAX_ALICE_TEXT_LENGTH = 1024;

export class AliceWebhookError extends Error {
  constructor(message, code) {
    super(message);
    this.name = "AliceWebhookError";
    this.code = code;
  }
}

function asText(value) {
  return typeof value === "string" ? value : "";
}

function fitAliceText(value) {
  const text = asText(value).trim();
  if (!text) throw new AliceWebhookError("A non-empty spoken response is required", "EMPTY_RESPONSE");
  const chars = Array.from(text);
  if (chars.length <= MAX_ALICE_TEXT_LENGTH) return text;
  return `${chars.slice(0, MAX_ALICE_TEXT_LENGTH - 1).join("")}…`;
}

export function normalizeAliceRequest(payload) {
  if (!payload || payload.version !== "1.0") {
    throw new AliceWebhookError("Unsupported Dialogs protocol version", "INVALID_VERSION");
  }

  const request = payload.request;
  const session = payload.session;
  if (!request || !session || typeof session.session_id !== "string") {
    throw new AliceWebhookError("Dialogs request is missing request or session data", "INVALID_REQUEST");
  }
  if (!["SimpleUtterance", "ButtonPressed"].includes(request.type)) {
    throw new AliceWebhookError("Unsupported Dialogs request type", "UNSUPPORTED_REQUEST_TYPE");
  }

  return {
    type: request.type,
    command: asText(request.command).trim(),
    originalUtterance: asText(request.original_utterance).trim(),
    buttonPayload: request.payload ?? null,
    dialogSessionId: session.session_id,
    messageId: session.message_id ?? null,
    surfaceId: asText(session.application?.application_id) || null,
    yandexUserId: asText(session.user?.user_id) || null,
    isNewSession: Boolean(session.new),
    locale: asText(payload.meta?.locale) || "ru-RU"
  };
}

export function aliceResponse({ text, endSession = false, sessionState = undefined }) {
  const response = {
    response: { text: fitAliceText(text), end_session: Boolean(endSession) },
    version: "1.0"
  };
  if (sessionState !== undefined && sessionState !== null) {
    if (typeof sessionState !== "object" || Array.isArray(sessionState)) {
      throw new AliceWebhookError("sessionState must be an object", "INVALID_SESSION_STATE");
    }
    response.session_state = sessionState;
  }
  return response;
}

function timeoutError() {
  return new AliceWebhookError("The local game handler exceeded its response budget", "HANDLER_TIMEOUT");
}

export function createAliceWebhookHandler({ handleUtterance, timeoutMs = 3000 }) {
  if (typeof handleUtterance !== "function") {
    throw new TypeError("handleUtterance must be a function");
  }
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 4000) {
    throw new RangeError("timeoutMs must be between 100 and 4000 milliseconds");
  }

  return async function handleDialogsPayload(payload) {
    let context;
    try {
      context = normalizeAliceRequest(payload);
    } catch {
      return aliceResponse({ text: "Не получилось прочитать реплику. Повторите, пожалуйста." });
    }

    const controller = new AbortController();
    let timer;
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => {
        controller.abort(timeoutError());
        resolve({ timedOut: true });
      }, timeoutMs);
    });

    try {
      const outcome = await Promise.race([
        // Keep this callback to bounded local game work. Internet search belongs in a background job.
        Promise.resolve().then(() => handleUtterance(context, { signal: controller.signal })),
        timeout
      ]);
      if (outcome?.timedOut) {
        return aliceResponse({ text: "Игра пока не ответила. Попробуйте ещё раз или продолжите с экрана телевизора." });
      }
      if (!outcome || typeof outcome.text !== "string") {
        return aliceResponse({ text: "Я не поняла, что сделать. Повторите ответ ещё раз." });
      }
      return aliceResponse({
        text: outcome.text,
        endSession: outcome.endSession,
        sessionState: outcome.sessionState
      });
    } catch {
      return aliceResponse({ text: "Связь с игрой прервалась. Ответьте ещё раз или попросите ведущего продолжить на телевизоре." });
    } finally {
      clearTimeout(timer);
    }
  };
}
