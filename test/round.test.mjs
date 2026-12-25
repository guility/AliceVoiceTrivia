import test from "node:test";
import assert from "node:assert/strict";
import {
  FactVerdict,
  RoundPhase,
  RoundTransitionError,
  SelfVotePolicy,
  addAnswer,
  castHumorVote,
  closeHumorVoting,
  correctAnswerAuthor,
  createRound,
  openHumorVoting,
  overrideFactVerdict,
  recordAliceVerdict,
  scoreRound
} from "../src/domain/round.mjs";

const players = [
  { id: "host", name: "Лена · ведущая", isHost: true },
  { id: "boris", name: "Борис", isHost: false },
  { id: "ira", name: "Ира", isHost: false }
];

function newRound(selfVotePolicy = SelfVotePolicy.REJECT_AT_VOTE) {
  return createRound({
    id: "round-1",
    players,
    rules: { factPoints: 2, humorVotePoints: 1, selfVotePolicy }
  });
}

function pointsFor(state, playerId) {
  return scoreRound(state).find((row) => row.playerId === playerId);
}

test("the host remains a player and one answer can earn fact and humor points", () => {
  let state = newRound();
  state = addAnswer(state, { text: "Снеговик просит отпуск в холодильнике", playerId: "host", speakerConfidence: "uncertain" });
  state = recordAliceVerdict(state, { answerId: "answer-1", verdict: FactVerdict.CORRECT });
  state = openHumorVoting(state);
  state = castHumorVote(state, { voterId: "boris", answerId: "answer-1" });
  state = castHumorVote(state, { voterId: "ira", answerId: "answer-1" });
  state = closeHumorVoting(state);

  assert.equal(state.phase, RoundPhase.RESULTS);
  assert.deepEqual(pointsFor(state, "host"), {
    playerId: "host", name: "Лена · ведущая", factPoints: 2, humorPoints: 2, total: 4
  });
  assert.equal(scoreRound(state)[0].playerId, "host");
});

test("host corrections preserve Alice's assessment and recalculate without adding a second award", () => {
  let state = newRound();
  state = addAnswer(state, { text: "Двенадцать виноградин", playerId: null });
  state = recordAliceVerdict(state, { answerId: "answer-1", verdict: FactVerdict.INCORRECT });
  state = openHumorVoting(state);
  state = castHumorVote(state, { voterId: "boris", answerId: "answer-1" });
  state = closeHumorVoting(state);
  state = correctAnswerAuthor(state, { answerId: "answer-1", playerId: "ira" });
  state = overrideFactVerdict(state, { answerId: "answer-1", verdict: FactVerdict.CORRECT });

  const answer = state.answers[0];
  assert.equal(answer.aliceVerdict, FactVerdict.INCORRECT);
  assert.equal(answer.finalVerdict, FactVerdict.CORRECT);
  assert.equal(answer.hostCorrectedVerdict, true);
  assert.deepEqual(pointsFor(state, "ira"), {
    playerId: "ira", name: "Ира", factPoints: 2, humorPoints: 1, total: 3
  });

  state = recordAliceVerdict(state, { answerId: "answer-1", verdict: FactVerdict.INCORRECT });
  assert.equal(state.answers[0].aliceVerdict, FactVerdict.INCORRECT);
  assert.equal(state.answers[0].finalVerdict, FactVerdict.CORRECT);
  assert.deepEqual(pointsFor(state, "ira"), {
    playerId: "ira", name: "Ира", factPoints: 2, humorPoints: 1, total: 3
  });
});

test("a repeat QR vote is rejected and leaves the original vote unchanged", () => {
  let state = newRound();
  state = addAnswer(state, { text: "Первый ответ", playerId: "ira", speakerConfidence: "confirmed" });
  state = addAnswer(state, { text: "Второй ответ", playerId: "ira", speakerConfidence: "confirmed" });
  state = openHumorVoting(state);
  state = castHumorVote(state, { voterId: "host", answerId: "answer-1" });

  assert.throws(
    () => castHumorVote(state, { voterId: "host", answerId: "answer-2" }),
    (error) => error instanceof RoundTransitionError && error.code === "DUPLICATE_VOTE"
  );
  assert.deepEqual(state.votes, { host: "answer-1" });
  assert.equal(pointsFor(state, "ira").humorPoints, 1);
});

test("votes remain attached to an answer when the host corrects its author", () => {
  let state = newRound();
  state = addAnswer(state, { text: "Голос пока не распознан" });
  state = openHumorVoting(state);
  state = castHumorVote(state, { voterId: "boris", answerId: "answer-1" });
  state = closeHumorVoting(state);
  state = correctAnswerAuthor(state, { answerId: "answer-1", playerId: "ira" });

  assert.equal(pointsFor(state, "ira").humorPoints, 1);
  assert.equal(pointsFor(state, "boris").humorPoints, 0);
});

test("self-vote policy can be varied without changing answer data", () => {
  let state = newRound(SelfVotePolicy.ALLOW);
  state = addAnswer(state, { text: "Шутка ведущей", playerId: "host", speakerConfidence: "confirmed" });
  state = openHumorVoting(state);
  state = castHumorVote(state, { voterId: "host", answerId: "answer-1" });
  assert.equal(pointsFor(state, "host").humorPoints, 1);

  let stricter = newRound(SelfVotePolicy.EXCLUDE_AFTER_AUTHOR_CORRECTION);
  stricter = addAnswer(stricter, { text: "Ответ без автора" });
  stricter = openHumorVoting(stricter);
  stricter = castHumorVote(stricter, { voterId: "host", answerId: "answer-1" });
  stricter = closeHumorVoting(stricter);
  stricter = correctAnswerAuthor(stricter, { answerId: "answer-1", playerId: "host" });
  assert.equal(pointsFor(stricter, "host").humorPoints, 0);
});

test("scoring is derived and repeatable rather than appended to a ledger", () => {
  let state = newRound();
  state = addAnswer(state, { text: "Факт", playerId: "ira", speakerConfidence: "confirmed" });
  state = recordAliceVerdict(state, { answerId: "answer-1", verdict: FactVerdict.CORRECT });
  assert.deepEqual(scoreRound(state), scoreRound(state));
});

test("illegal phase transitions and unknown players are rejected", () => {
  const state = newRound();
  assert.throws(() => closeHumorVoting(state), (error) => error.code === "INVALID_PHASE");
  assert.throws(() => addAnswer(state, { text: "Текст", playerId: "missing" }), (error) => error.code === "UNKNOWN_PLAYER");
  assert.throws(() => openHumorVoting(state), (error) => error.code === "NO_ANSWERS");
});
