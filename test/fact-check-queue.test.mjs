import test from "node:test";
import assert from "node:assert/strict";
import { FactCheckQueue } from "../src/services/fact-check-queue.mjs";

const input = {
  roomId: "room-1",
  roundId: "round-1",
  answerId: "answer-1",
  question: "Что едят в Испании под бой часов?",
  answer: "Двенадцать виноградин и обещание больше не есть после шести."
};

const suggested = {
  status: "suggested",
  suggestedVerdict: "correct",
  claim: "В Испании едят двенадцать виноградин.",
  rationale: "Официальный туристический источник подтверждает традицию.",
  sources: [{ url: "https://example.org", title: "Источник", used: true }],
  searchQueries: ["новый год Испания виноград"],
  warnings: { rejected: false, problematic: false, bulletAnswer: false }
};

test("returns a job quickly, then records source-backed result separately", async () => {
  const observed = [];
  let calls = 0;
  const queue = new FactCheckQueue({
    idFactory: () => "job-1",
    onChange: (job) => observed.push(job.status),
    client: { check: async () => { calls += 1; return suggested; } }
  });

  const accepted = queue.enqueue(input);
  assert.equal(accepted.status, "queued");
  await queue.waitForIdle();

  assert.equal(queue.get("job-1").status, "completed");
  assert.deepEqual(queue.get("job-1").result, suggested);
  assert.equal(calls, 1);
  assert.deepEqual(observed, ["queued", "running", "completed"]);
});

test("deduplicates retries of the same answer and avoids a second billable search", async () => {
  let calls = 0;
  const queue = new FactCheckQueue({
    idFactory: () => "job-1",
    client: { check: async () => { calls += 1; return suggested; } }
  });

  const first = queue.enqueue(input);
  const second = queue.enqueue(input);
  await queue.waitForIdle();

  assert.equal(first.id, second.id);
  assert.equal(queue.getForAnswer(input).id, "job-1");
  assert.equal(calls, 1);
});

test("a failed check can be retried only through an explicit host action", async () => {
  let calls = 0;
  const queue = new FactCheckQueue({
    idFactory: () => "job-1",
    client: { check: async () => {
      calls += 1;
      if (calls === 1) throw Object.assign(new Error("temporary"), { code: "NETWORK_ERROR" });
      return suggested;
    } }
  });

  queue.enqueue(input);
  await queue.waitForIdle();
  assert.equal(queue.get("job-1").status, "failed");
  assert.equal(queue.get("job-1").errorCode, "NETWORK_ERROR");
  assert.throws(() => queue.retry("missing"), /Unknown fact-check job/);
  assert.equal(queue.retry("job-1").status, "queued");
  await queue.waitForIdle();
  assert.equal(queue.get("job-1").status, "completed");
  assert.equal(calls, 2);
});

test("cancelled jobs and observer errors do not break later queue operations", async () => {
  let calls = 0;
  const queue = new FactCheckQueue({
    idFactory: () => `job-${calls + 1}`,
    onChange: () => { throw new Error("UI closed"); },
    client: { check: async () => { calls += 1; return suggested; } }
  });

  queue.enqueue(input);
  queue.close();
  await queue.waitForIdle();
  assert.equal(queue.getForAnswer(input).status, "cancelled");
  assert.equal(calls, 0);
});
