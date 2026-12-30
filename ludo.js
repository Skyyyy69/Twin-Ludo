/* =========================================================
   TWIN'S LUDO — Pure Game Rules Engine & 15x15 Geometry
   No DOM or Firebase imports. Safe, deterministic logic.
   ========================================================= */

export const ALL_COLORS = ['pink', 'purple', 'blue', 'yellow'];

export const COLOR_LABELS = {
  pink: 'Pink',
  purple: 'Purple',
  blue: 'Blue',
  yellow: 'Yellow',
};

/**
 * Traditional fair seating arrangement by player count:
 * - 2 players: Pink (bottom-left) vs Blue (top-right) — diagonally opposite
 * - 3 players: Pink, Purple, Blue
 * - 4 players: Pink, Purple, Blue, Yellow (clockwise)
 */
export function getColorsForPlayerCount(count) {
  if (count === 2) return ['pink', 'blue'];
  if (count === 3) return ['pink', 'purple', 'blue'];
  return ['pink', 'purple', 'blue', 'yellow'];
}

// Token progress step constants:
export const STEP_HOME_YARD = -1;
export const STEP_START = 0;
export const STEP_HOME_ENTRY = 50; // Last outer-track square before home column
export const STEP_HOME_COL_START = 51;
export const STEP_HOME_COL_END = 55;
export const STEP_FINISHED = 56; // Center finish triangle

/**
 * 52-square clockwise outer track (0-indexed [row, col] on a 15x15 grid).
 * Index 0 = Pink start, 13 = Purple start, 26 = Blue start, 39 = Yellow start.
 */
export const TRACK = [
  // 0..4 — Pink side going UP (col 6)
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  // 5..10 — Left arm bottom going LEFT (row 8)
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  // 11..12 — Left edge turn UP (col 0)
  [7, 0], [6, 0],
  // 13..17 — Purple side going RIGHT (row 6)
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  // 18..23 — Top arm left going UP (col 6)
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  // 24..25 — Top edge turn RIGHT (row 0)
  [0, 7], [0, 8],
  // 26..30 — Blue side going DOWN (col 8)
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  // 31..36 — Right arm top going RIGHT (row 6)
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  // 37..38 — Right edge turn DOWN (col 14)
  [7, 14], [8, 14],
  // 39..43 — Yellow side going LEFT (row 8)
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  // 44..49 — Bottom arm right going DOWN (col 8)
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  // 50..51 — Bottom edge turn LEFT (row 14)
  [14, 7], [14, 6],
];

export const START_INDEX = {
  pink: 0,
  purple: 13,
  blue: 26,
  yellow: 39,
};

// 8 safe squares: 4 start squares + 4 star squares
export const STAR_TRACK_INDICES = new Set([8, 21, 34, 47]);
export const SAFE_TRACK_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

// 5-square colored home column for each color (steps 51..55)
export const HOME_PATHS = {
  pink: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
  purple: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  blue: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  yellow: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
};

/**
 * Convert a color + step (-1..56) to board coordinates.
 * Returns:
 *   { type: 'yard' }
 *   { type: 'track', trackIndex, row, col }
 *   { type: 'home', row, col }
 *   { type: 'finished' }
 */
export function stepToPosition(color, step) {
  if (step === STEP_HOME_YARD) {
    return { type: 'yard' };
  }
  if (step >= STEP_START && step <= STEP_HOME_ENTRY) {
    const trackIndex = (START_INDEX[color] + step) % TRACK.length;
    const [row, col] = TRACK[trackIndex];
    return { type: 'track', trackIndex, row, col };
  }
  if (step >= STEP_HOME_COL_START && step <= STEP_HOME_COL_END) {
    const homeIdx = step - STEP_HOME_COL_START;
    const [row, col] = HOME_PATHS[color][homeIdx];
    return { type: 'home', row, col };
  }
  return { type: 'finished' };
}

/** Create fresh starting tokens map for active colors */
export function createInitialTokens(colors) {
  const tokens = {};
  for (const color of colors) {
    tokens[color] = [STEP_HOME_YARD, STEP_HOME_YARD, STEP_HOME_YARD, STEP_HOME_YARD];
  }
  return tokens;
}

/** Check whether a specific token can move with the rolled dice value */
export function canTokenMove(step, diceValue) {
  if (diceValue < 1 || diceValue > 6) return false;
  if (step === STEP_FINISHED) return false;
  if (step === STEP_HOME_YARD) return diceValue === 6;
  return step + diceValue <= STEP_FINISHED;
}

/** Return array of token indices (0..3) eligible to move */
export function getMovableTokens(tokensForColor, diceValue) {
  if (!Array.isArray(tokensForColor)) return [];
  const movable = [];
  for (let i = 0; i < 4; i++) {
    if (canTokenMove(tokensForColor[i], diceValue)) {
      movable.push(i);
    }
  }
  return movable;
}

/** Count finished and active tokens for a color */
export function countTokenProgress(tokensForColor) {
  const list = Array.isArray(tokensForColor) ? tokensForColor : [];
  let finished = 0;
  let inYard = 0;
  for (const s of list) {
    if (s === STEP_FINISHED) finished++;
    else if (s === STEP_HOME_YARD) inYard++;
  }
  return { finished, inYard, remaining: 4 - finished };
}

/** True when all 4 tokens of a color reached STEP_FINISHED */
export function hasColorWon(tokensForColor) {
  return Array.isArray(tokensForColor) && tokensForColor.length === 4 && tokensForColor.every((s) => s === STEP_FINISHED);
}

/**
 * Compute next game state after a player moves a token.
 * Does not mutate input objects.
 *
 * Returns:
 * {
 *   ok: boolean,
 *   reason?: string,
 *   tokens: object,
 *   captured: Array<{ color, tokenIndex }>,
 *   enteredHome: boolean,
 *   won: boolean,
 *   extraTurn: boolean,
 *   nextStep: number,
 * }
 */
export function computeMoveResult({ tokens, activeColor, tokenIndex, diceValue }) {
  const currentTokens = tokens?.[activeColor];
  if (!Array.isArray(currentTokens) || tokenIndex < 0 || tokenIndex > 3) {
    return { ok: false, reason: 'Invalid token.' };
  }

  const currentStep = currentTokens[tokenIndex];
  if (!canTokenMove(currentStep, diceValue)) {
    return { ok: false, reason: 'This token cannot move with that roll.' };
  }

  // Deep clone token arrays safely
  const nextTokens = {};
  for (const [col, arr] of Object.entries(tokens)) {
    nextTokens[col] = [...arr];
  }

  const nextStep = currentStep === STEP_HOME_YARD ? STEP_START : currentStep + diceValue;
  nextTokens[activeColor][tokenIndex] = nextStep;

  const captured = [];
  const dest = stepToPosition(activeColor, nextStep);

  // Capture opponent tokens if destination is an unprotected outer-track square
  if (dest.type === 'track' && !SAFE_TRACK_INDICES.has(dest.trackIndex)) {
    for (const [otherColor, otherArr] of Object.entries(nextTokens)) {
      if (otherColor === activeColor) continue;
      for (let i = 0; i < otherArr.length; i++) {
        const otherPos = stepToPosition(otherColor, otherArr[i]);
        if (otherPos.type === 'track' && otherPos.trackIndex === dest.trackIndex) {
          nextTokens[otherColor][i] = STEP_HOME_YARD;
          captured.push({ color: otherColor, tokenIndex: i });
        }
      }
    }
  }

  const enteredHome = nextStep === STEP_FINISHED;
  const won = hasColorWon(nextTokens[activeColor]);
  const extraTurn = !won && (diceValue === 6 || captured.length > 0 || enteredHome);

  return {
    ok: true,
    tokens: nextTokens,
    captured,
    enteredHome,
    won,
    extraTurn,
    nextStep,
  };
}

/** Generate a cryptographically stronger 1..6 roll when available */
export function rollFairDie() {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    let value;
    do {
      crypto.getRandomValues(arr);
      value = arr[0];
    } while (value >= 4294967292); // Avoid modulo bias
    return (value % 6) + 1;
  }
  return Math.floor(Math.random() * 6) + 1;
}

/** Generate a readable 6-character room code without confusing O/0/I/1 */
export function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    const idx = Math.floor(Math.random() * chars.length);
    code += chars[idx];
  }
  return code;
}
