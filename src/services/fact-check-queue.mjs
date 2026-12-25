import { randomUUID } from "node:crypto";

const TERMINAL_STATUSES = new Set(["completed", "failed", "cancelled"]);

function requiredText(value, field) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new TypeError(`${field} is required`);
  }
  return value.trim();
}

function cloneSnapshot(job) {
  return {
    id: job.id,
    roomId: job.roomId,
    roundId: job.roundId,
    answerId: job.answerId,
    status: job.status,
    attempts: job.attempts,
    result: job.result ? {
      ...job.result,
      sources: job.result.sources.map((source) => ({ ...source })),
      searchQueries: [...job.result.searchQueries],
      warnings: { ...job.result.warnings }
    } : null,
    errorCode: job.errorCode
  };
}

export class FactCheckQueue {
  constructor({ client, idFactory = randomUUID, onChange = () => {} }) {
    if (!client || typeof client.check !== "function") throw new TypeError("client.check is required");
    if (typeof idFactory !== "function") throw new TypeError("idFactory must be a function");
    if (typeof onChange !== "function") throw new TypeError("onChange must be a function");
    this.client = client;
    this.idFactory = idFactory;
    this.onChange = onChange;
    this.jobs = new Map();
    this.byAnswer = new Map();
    this.serial = Promise.resolve();
    this.activeController = null;
    this.closed = false;
  }

  enqueue({ roomId, roundId, answerId, question, answer }) {
    if (this.closed) throw new Error("Fact-check queue is closed");
    const normalized = {
      roomId: requiredText(roomId, "roomId"),
      roundId: requiredText(roundId, "roundId"),
      answerId: requiredText(answerId, "answerId"),
      question: requiredText(question, "question"),
      answer: requiredText(answer, "answer")
    };
    const key = `${normalized.roomId}/${normalized.roundId}/${normalized.answerId}`;
    const existingId = this.byAnswer.get(key);
    if (existingId) return cloneSnapshot(this.jobs.get(existingId));

    const job = {
      id: this.idFactory(),
      ...normalized,
      key,
      status: "queued",
      attempts: 0,
      result: null,
      errorCode: null
    };
    this.jobs.set(job.id, job);
    this.byAnswer.set(key, job.id);
    this.#notify(job);
    this.#schedule(job);
    return cloneSnapshot(job);
  }

  get(jobId) {
    const job = this.jobs.get(jobId);
    return job ? cloneSnapshot(job) : null;
  }

  getForAnswer({ roomId, roundId, answerId }) {
    const key = `${roomId}/${roundId}/${answerId}`;
    const jobId = this.byAnswer.get(key);
    return jobId ? this.get(jobId) : null;
  }

  retry(jobId) {
    if (this.closed) throw new Error("Fact-check queue is closed");
    const job = this.jobs.get(jobId);
    if (!job) throw new Error("Unknown fact-check job");
    if (job.status !== "failed") throw new Error("Only a failed fact check can be retried");
    job.status = "queued";
    job.errorCode = null;
    this.#notify(job);
    this.#schedule(job);
    return cloneSnapshot(job);
  }

  async waitForIdle() {
    await this.serial;
  }

  close() {
    this.closed = true;
    this.activeController?.abort(new Error("Fact-check queue closed"));
  }

  #schedule(job) {
    const task = this.serial.then(async () => {
      if (this.closed) {
        job.status = "cancelled";
        job.errorCode = "QUEUE_CLOSED";
        this.#notify(job);
        return;
      }

      job.status = "running";
      job.attempts += 1;
      this.#notify(job);
      const controller = new AbortController();
      this.activeController = controller;
      try {
        const result = await this.client.check({ question: job.question, answer: job.answer }, { signal: controller.signal });
        if (controller.signal.aborted || this.closed) {
          job.status = "cancelled";
          job.errorCode = "QUEUE_CLOSED";
        } else {
          job.status = "completed";
          job.result = result;
          job.errorCode = null;
        }
      } catch (error) {
        job.status = controller.signal.aborted || this.closed ? "cancelled" : "failed";
        job.errorCode = controller.signal.aborted || this.closed ? "QUEUE_CLOSED" : (error?.code || "FACT_CHECK_FAILED");
      } finally {
        if (this.activeController === controller) this.activeController = null;
        this.#notify(job);
      }
    });
    this.serial = task.catch(() => undefined);
  }

  #notify(job) {
    try {
      this.onChange(cloneSnapshot(job));
    } catch {
      // A UI observer must not prevent the fact-check queue from progressing.
    }
  }
}
