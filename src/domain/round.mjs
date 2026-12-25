export const RoundPhase = Object.freeze({
  ANSWERS: "answers",
  VOTING: "voting",
  RESULTS: "results"
});

export const FactVerdict = Object.freeze({
  PENDING: "pending",
  CORRECT: "correct",
  INCORRECT: "incorrect"
});

export const SelfVotePolicy = Object.freeze({
  ALLOW: "allow",
  REJECT_AT_VOTE: "reject-at-vote",
  EXCLUDE_AFTER_AUTHOR_CORRECTION: "exclude-after-author-correction"
});

export class RoundTransitionError extends Error {
  constructor(message, code) {
    super(message);
    this.name = "RoundTransitionError";
    this.code = code;
  }
}

function reject(message, code) {
  throw new RoundTransitionError(message, code);
}

function assertText(value, field) {
  if (typeof value !== "string" || value.trim().length === 0) {
    reject(`${field} must be a non-empty string`, "INVALID_INPUT");
  }
  return value.trim();
}

function assertPositivePoints(value, field) {
  if (!Number.isFinite(value) || value < 0) {
    reject(`${field} must be a non-negative number`, "INVALID_RULES");
  }
  return value;
}

function assertPlayerExists(state, playerId) {
  if (!state.players.some((player) => player.id === playerId)) {
    reject(`Unknown player: ${playerId}`, "UNKNOWN_PLAYER");
  }
}

function assertAnswerExists(state, answerId) {
  if (!state.answers.some((answer) => answer.id === answerId)) {
    reject(`Unknown answer: ${answerId}`, "UNKNOWN_ANSWER");
  }
}

function assertPhase(state, expected, actionName) {
  if (state.phase !== expected) {
    reject(`${actionName} is not allowed during ${state.phase}`, "INVALID_PHASE");
  }
}

function validatePlayers(players) {
  if (!Array.isArray(players) || players.length === 0) {
    reject("A round needs at least one player", "INVALID_PLAYERS");
  }
  const ids = new Set();
  return players.map((player) => {
    const id = assertText(player.id, "player.id");
    const name = assertText(player.name, "player.name");
    if (ids.has(id)) reject(`Duplicate player id: ${id}`, "DUPLICATE_PLAYER");
    ids.add(id);
    return { id, name, isHost: Boolean(player.isHost) };
  });
}

export function createRound({ id, players, rules }) {
  const roundId = assertText(id, "round.id");
  const normalizedPlayers = validatePlayers(players);
  if (!rules || typeof rules !== "object") {
    reject("Round rules must be provided explicitly", "INVALID_RULES");
  }
  if (!Object.values(SelfVotePolicy).includes(rules.selfVotePolicy)) {
    reject("A supported self-vote policy must be provided", "INVALID_RULES");
  }

  return {
    id: roundId,
    phase: RoundPhase.ANSWERS,
    players: normalizedPlayers,
    rules: {
      factPoints: assertPositivePoints(rules.factPoints, "rules.factPoints"),
      humorVotePoints: assertPositivePoints(rules.humorVotePoints, "rules.humorVotePoints"),
      selfVotePolicy: rules.selfVotePolicy
    },
    answers: [],
    votes: {},
    nextAnswerNumber: 1
  };
}

export function addAnswer(state, { text, playerId = null, speakerConfidence = "unknown" }) {
  assertPhase(state, RoundPhase.ANSWERS, "addAnswer");
  const normalizedText = assertText(text, "answer.text");
  if (playerId !== null) assertPlayerExists(state, playerId);
  if (!["unknown", "uncertain", "confirmed"].includes(speakerConfidence)) {
    reject("speakerConfidence must be unknown, uncertain, or confirmed", "INVALID_INPUT");
  }
  if (playerId === null && speakerConfidence !== "unknown") {
    reject("An answer without an author must have unknown speaker confidence", "INVALID_INPUT");
  }

  const answer = {
    id: `answer-${state.nextAnswerNumber}`,
    text: normalizedText,
    playerId,
    speakerConfidence,
    aliceVerdict: FactVerdict.PENDING,
    finalVerdict: FactVerdict.PENDING,
    hostCorrectedVerdict: false
  };
  return {
    ...state,
    answers: [...state.answers, answer],
    nextAnswerNumber: state.nextAnswerNumber + 1
  };
}

export function correctAnswerAuthor(state, { answerId, playerId = null }) {
  assertAnswerExists(state, answerId);
  if (playerId !== null) assertPlayerExists(state, playerId);
  return {
    ...state,
    answers: state.answers.map((answer) => answer.id === answerId
      ? { ...answer, playerId, speakerConfidence: playerId === null ? "unknown" : "confirmed" }
      : answer)
  };
}

export function recordAliceVerdict(state, { answerId, verdict }) {
  assertAnswerExists(state, answerId);
  if (![FactVerdict.CORRECT, FactVerdict.INCORRECT].includes(verdict)) {
    reject("Alice verdict must be correct or incorrect", "INVALID_VERDICT");
  }
  return {
    ...state,
    answers: state.answers.map((answer) => answer.id === answerId
      ? {
          ...answer,
          aliceVerdict: verdict,
          finalVerdict: answer.hostCorrectedVerdict ? answer.finalVerdict : verdict
        }
      : answer)
  };
}

export function overrideFactVerdict(state, { answerId, verdict }) {
  assertAnswerExists(state, answerId);
  if (![FactVerdict.PENDING, FactVerdict.CORRECT, FactVerdict.INCORRECT].includes(verdict)) {
    reject("Host verdict must be pending, correct, or incorrect", "INVALID_VERDICT");
  }
  return {
    ...state,
    answers: state.answers.map((answer) => answer.id === answerId
      ? { ...answer, finalVerdict: verdict, hostCorrectedVerdict: true }
      : answer)
  };
}

export function openHumorVoting(state) {
  assertPhase(state, RoundPhase.ANSWERS, "openHumorVoting");
  if (state.answers.length === 0) reject("Cannot open humor voting without answers", "NO_ANSWERS");
  return { ...state, phase: RoundPhase.VOTING };
}

export function castHumorVote(state, { voterId, answerId }) {
  assertPhase(state, RoundPhase.VOTING, "castHumorVote");
  assertPlayerExists(state, voterId);
  assertAnswerExists(state, answerId);
  if (Object.hasOwn(state.votes, voterId)) {
    reject(`Player ${voterId} has already voted`, "DUPLICATE_VOTE");
  }

  const answer = state.answers.find((candidate) => candidate.id === answerId);
  const isSelfVote = answer.playerId === voterId;
  if (isSelfVote && state.rules.selfVotePolicy !== SelfVotePolicy.ALLOW) {
    reject("Self-votes are disabled by the current round rules", "SELF_VOTE");
  }

  return { ...state, votes: { ...state.votes, [voterId]: answerId } };
}

export function closeHumorVoting(state) {
  assertPhase(state, RoundPhase.VOTING, "closeHumorVoting");
  return { ...state, phase: RoundPhase.RESULTS };
}

export function scoreRound(state) {
  const votesByAnswer = {};
  for (const [voterId, answerId] of Object.entries(state.votes)) {
    const answer = state.answers.find((candidate) => candidate.id === answerId);
    if (!answer) continue;
    if (state.rules.selfVotePolicy === SelfVotePolicy.EXCLUDE_AFTER_AUTHOR_CORRECTION && answer.playerId === voterId) {
      continue;
    }
    votesByAnswer[answerId] = (votesByAnswer[answerId] || 0) + 1;
  }

  const rows = new Map(state.players.map((player) => [player.id, {
    playerId: player.id,
    name: player.name,
    factPoints: 0,
    humorPoints: 0,
    total: 0
  }]));

  for (const answer of state.answers) {
    if (answer.playerId === null) continue;
    const row = rows.get(answer.playerId);
    if (answer.finalVerdict === FactVerdict.CORRECT) row.factPoints += state.rules.factPoints;
    row.humorPoints += (votesByAnswer[answer.id] || 0) * state.rules.humorVotePoints;
  }

  return [...rows.values()]
    .map((row) => ({ ...row, total: row.factPoints + row.humorPoints }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "ru"));
}
