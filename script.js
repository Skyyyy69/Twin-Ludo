/* =========================================================
   TWIN'S LUDO — Main UI Controller & Real-Time Game Loop
   Connects ludo.js (rules) and firebase.js (multiplayer).
   ========================================================= */

import {
  ALL_COLORS,
  COLOR_LABELS,
  HOME_PATHS,
  STAR_TRACK_INDICES,
  START_INDEX,
  STEP_HOME_YARD,
  TRACK,
  computeMoveResult,
  countTokenProgress,
  getMovableTokens,
  rollFairDie,
  stepToPosition,
} from './ludo.js';

import {
  createRoom,
  isFirebaseConfigured,
  joinRoom,
  leaveRoom,
  rematchGame,
  returnToLobby,
  sendChatMessage,
  startGame,
  submitGameUpdate,
  subscribeToChat,
  subscribeToRoom,
  watchConnection,
} from './firebase.js';

/* ==================== APP STATE ==================== */
const state = {
  uid: null,
  roomCode: null,
  roomData: null,
  maxPlayers: 2,
  selectedAvatar: localStorage.getItem('twins_ludo_avatar') || '🦋',
  playerName: localStorage.getItem('twins_ludo_name') || '',
  soundEnabled: localStorage.getItem('twins_ludo_sound') !== 'off',
  chatOpen: false,
  lastChatCount: 0,
  lastDiceSeq: -1,
  lastEventTs: 0,
  isBusy: false,
  unsubRoom: null,
  unsubChat: null,
  unsubConn: null,
};

/* ==================== DOM HELPERS ==================== */
const $ = (id) => document.getElementById(id);

const els = {
  // Screens
  screenHome: $('screen-home'),
  screenLobby: $('screen-lobby'),
  screenGame: $('screen-game'),

  // Notifications
  connBanner: $('connection-banner'),
  toast: $('toast'),

  // Home
  avatarBtn: $('avatar-btn'),
  selectedAvatar: $('selected-avatar'),
  avatarPicker: $('avatar-picker'),
  nameInput: $('player-name-input'),
  btnPlayOnline: $('btn-play-online'),
  btnOpenCreate: $('btn-open-create'),
  btnOpenJoin: $('btn-open-join'),
  panelCreate: $('panel-create'),
  panelJoin: $('panel-join'),
  btnCreateRoom: $('btn-create-room'),
  roomCodeInput: $('room-code-input'),
  btnJoinRoom: $('btn-join-room'),

  // Lobby
  btnLeaveLobby: $('btn-leave-lobby'),
  lobbyCountBadge: $('lobby-count-badge'),
  lobbyRoomCode: $('lobby-room-code'),
  btnCopyCode: $('btn-copy-code'),
  btnShareRoom: $('btn-share-room'),
  lobbyPlayersList: $('lobby-players-list'),
  lobbyStatusText: $('lobby-status-text'),
  btnStartGame: $('btn-start-game'),

  // Game
  btnExitGame: $('btn-exit-game'),
  gameRoomCode: $('game-room-code'),
  btnCopyGameCode: $('btn-copy-game-code'),
  btnSoundToggle: $('btn-sound-toggle'),
  btnOpenChat: $('btn-open-chat'),
  chatUnreadDot: $('chat-unread-dot'),
  turnColorDot: $('turn-color-dot'),
  turnPlayerName: $('turn-player-name'),
  turnHint: $('turn-hint'),
  yourTurnPill: $('your-turn-pill'),
  eventRibbon: $('event-ribbon'),
  gamePlayersStrip: $('game-players-strip'),
  ludoBoard: $('ludo-board'),
  dice: $('dice'),
  diceResultLabel: $('dice-result-label'),
  btnRollDice: $('btn-roll-dice'),

  // Chat
  chatBackdrop: $('chat-backdrop'),
  chatDrawer: $('chat-drawer'),
  btnCloseChat: $('btn-close-chat'),
  chatMessages: $('chat-messages'),
  chatForm: $('chat-form'),
  chatInput: $('chat-input'),

  // Modals
  modalWinner: $('modal-winner'),
  confettiLayer: $('confetti-layer'),
  winnerAvatar: $('winner-avatar'),
  winnerTitle: $('winner-title'),
  winnerSubtitle: $('winner-subtitle'),
  winnerRankings: $('winner-rankings'),
  btnRematch: $('btn-rematch'),
  btnReturnLobby: $('btn-return-lobby'),
  modalExit: $('modal-exit'),
  btnCancelExit: $('btn-cancel-exit'),
  btnConfirmExit: $('btn-confirm-exit'),
};

// Board cell cache for fast updates
const cellMap = new Map(); // "r,c" -> HTMLElement
const yardSlotMap = new Map(); // "color-i" -> HTMLElement

/* ==================== AUDIO (WEB AUDIO API) ==================== */
let audioCtx = null;

function playTone(freq, duration = 0.08, type = 'sine', gainVal = 0.08) {
  if (!state.soundEnabled) return;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.value = gainVal;
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
    osc.stop(audioCtx.currentTime + duration);
  } catch {
    // Ignore audio errors on restricted browsers
  }
}

function playSound(kind) {
  if (kind === 'dice') {
    playTone(320, 0.05, 'triangle', 0.06);
    setTimeout(() => playTone(440, 0.05, 'triangle', 0.06), 70);
    setTimeout(() => playTone(560, 0.06, 'triangle', 0.07), 140);
  } else if (kind === 'move') {
    playTone(520, 0.07, 'sine', 0.08);
  } else if (kind === 'six') {
    playTone(587, 0.09, 'sine', 0.09);
    setTimeout(() => playTone(784, 0.14, 'sine', 0.09), 90);
  } else if (kind === 'capture') {
    playTone(260, 0.12, 'sawtooth', 0.06);
    setTimeout(() => playTone(190, 0.16, 'sawtooth', 0.05), 90);
  } else if (kind === 'home') {
    playTone(523, 0.1, 'sine', 0.09);
    setTimeout(() => playTone(659, 0.1, 'sine', 0.09), 90);
    setTimeout(() => playTone(784, 0.18, 'sine', 0.1), 180);
  } else if (kind === 'win') {
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => playTone(f, 0.22, 'triangle', 0.1), i * 110);
    });
  }
}

function vibrate(ms = 25) {
  if (navigator.vibrate) navigator.vibrate(ms);
}

/* ==================== UI HELPERS ==================== */
let toastTimer = null;
function showToast(msg, ms = 3000) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, ms);
}

function showScreen(name) {
  els.screenHome.classList.toggle('active', name === 'home');
  els.screenLobby.classList.toggle('active', name === 'lobby');
  els.screenGame.classList.toggle('active', name === 'game');
}

function updateSoundIcon() {
  els.btnSoundToggle.textContent = state.soundEnabled ? '🔊' : '🔇';
}

function saveProfile() {
  state.playerName = els.nameInput.value.trim().slice(0, 16);
  localStorage.setItem('twins_ludo_name', state.playerName);
  localStorage.setItem('twins_ludo_avatar', state.selectedAvatar);
}

function requireName() {
  saveProfile();
  if (!state.playerName) {
    els.nameInput.focus();
    showToast('Please enter your nickname first! 💗');
    return false;
  }
  return true;
}

function openSubPanel(panelId) {
  els.panelCreate.classList.toggle('hidden', panelId !== 'panel-create');
  els.panelJoin.classList.toggle('hidden', panelId !== 'panel-join');
}

function setDiceFace(value) {
  const safeVal = value >= 1 && value <= 6 ? value : 1;
  els.dice.className = `dice face-${safeVal}`;
  els.dice.setAttribute('aria-label', `Dice showing ${safeVal}`);
}

function animateDiceRoll(finalValue) {
  els.dice.classList.remove('rolling');
  void els.dice.offsetWidth; // Restart CSS animation
  els.dice.classList.add('rolling');
  playSound('dice');
  setTimeout(() => {
    els.dice.classList.remove('rolling');
    setDiceFace(finalValue);
  }, 480);
}

function getPlayerList(room) {
  return Object.values(room?.players || {}).sort((a, b) => a.seatOrder - b.seatOrder);
}

function getPlayerByUid(room, uid) {
  return room?.players?.[uid] || null;
}

/* ==================== BUILD 15x15 BOARD ONCE ==================== */
function buildBoardDOM() {
  els.ludoBoard.innerHTML = '';
  cellMap.clear();
  yardSlotMap.clear();

  // Helper to create track / home-path cell
  const makeCell = (r, c, extraClasses = []) => {
    const key = `${r},${c}`;
    if (cellMap.has(key)) return cellMap.get(key);
    const cell = document.createElement('div');
    cell.className = 'cell';
    extraClasses.forEach((cls) => cell.classList.add(cls));
    cell.style.gridRow = String(r + 1);
    cell.style.gridColumn = String(c + 1);
    els.ludoBoard.appendChild(cell);
    cellMap.set(key, cell);
    return cell;
  };

  // 4 corner home yards (6x6 each)
  for (const color of ALL_COLORS) {
    const yard = document.createElement('div');
    yard.className = `yard ${color}`;
    const inner = document.createElement('div');
    inner.className = 'yard-inner';
    for (let i = 0; i < 4; i++) {
      const slot = document.createElement('div');
      slot.className = 'yard-slot';
      inner.appendChild(slot);
      yardSlotMap.set(`${color}-${i}`, slot);
    }
    yard.appendChild(inner);
    els.ludoBoard.appendChild(yard);
  }

  // Center finish triangle (3x3)
  const center = document.createElement('div');
  center.className = 'center-home';
  const badge = document.createElement('div');
  badge.className = 'center-home-badge';
  badge.textContent = '💗';
  center.appendChild(badge);
  els.ludoBoard.appendChild(center);

  // 52 outer track cells
  const startByIdx = {};
  for (const [color, idx] of Object.entries(START_INDEX)) {
    startByIdx[idx] = color;
  }

  TRACK.forEach(([r, c], idx) => {
    const classes = [];
    if (startByIdx[idx]) {
      classes.push(`start-${startByIdx[idx]}`, 'safe-star');
    } else if (STAR_TRACK_INDICES.has(idx)) {
      classes.push('safe-star');
    }
    makeCell(r, c, classes);
  });

  // 4 colored home-column stretches
  for (const color of ALL_COLORS) {
    HOME_PATHS[color].forEach(([r, c]) => {
      makeCell(r, c, [`home-${color}`]);
    });
  }
}

/* ==================== RENDER LOBBY ==================== */
function renderLobby(room) {
  const meta = room.meta || {};
  const players = getPlayerList(room);
  const maxPlayers = meta.maxPlayers || 4;
  const isHost = meta.hostId === state.uid;

  els.lobbyRoomCode.textContent = meta.code || state.roomCode;
  els.lobbyCountBadge.textContent = `${players.length} / ${maxPlayers}`;

  els.lobbyPlayersList.innerHTML = '';
  players.forEach((p) => {
    const row = document.createElement('div');
    row.className = `lobby-player-row ${p.color || 'purple'}`;
    const isThisHost = p.uid === meta.hostId;
    row.innerHTML = `
      <div class="lp-avatar">${escapeHtml(p.avatar || '🦋')}</div>
      <div class="lp-info">
        <div class="lp-name">${escapeHtml(p.name)}${p.uid === state.uid ? ' (You)' : ''}</div>
        <div class="lp-meta">${COLOR_LABELS[p.color] || 'Joining'} • ${p.online ? 'Online' : 'Offline'}</div>
      </div>
      ${isThisHost ? '<span class="lp-tag">HOST</span>' : ''}
    `;
    els.lobbyPlayersList.appendChild(row);
  });

  if (isHost) {
    els.btnStartGame.classList.remove('hidden');
    els.btnStartGame.disabled = players.length < 2;
    els.lobbyStatusText.textContent =
      players.length < 2
        ? 'Share the room code! Need at least 2 players to start.'
        : 'Ready! Tap Start Game when everyone is in.';
  } else {
    els.btnStartGame.classList.add('hidden');
    els.lobbyStatusText.textContent = 'Waiting for the host to start the game…';
  }
}

/* ==================== RENDER GAME ==================== */
function renderGame(room) {
  const meta = room.meta || {};
  const game = room.game;
  if (!game) return;

  els.gameRoomCode.textContent = meta.code || state.roomCode;

  const players = getPlayerList(room);
  const currentPlayer = getPlayerByUid(room, game.currentTurnUid);
  const myPlayer = getPlayerByUid(room, state.uid);
  const isMyTurn = meta.status === 'playing' && game.currentTurnUid === state.uid;
  const activeColor = currentPlayer?.color || 'pink';

  // Turn banner
  els.turnColorDot.className = `color-dot ${activeColor}`;
  els.turnPlayerName.textContent = currentPlayer
    ? `${currentPlayer.avatar || ''} ${currentPlayer.name} (${COLOR_LABELS[activeColor]})`
    : 'Player Turn';
  els.yourTurnPill.classList.toggle('hidden', !isMyTurn);

  if (meta.status === 'finished') {
    els.turnHint.textContent = 'Game over!';
  } else if (game.phase === 'roll') {
    els.turnHint.textContent = isMyTurn ? 'Tap Roll Dice!' : 'Rolling dice…';
  } else {
    els.turnHint.textContent = isMyTurn
      ? `Rolled ${game.diceValue} — tap a glowing token!`
      : `Rolled ${game.diceValue} — choosing a token…`;
  }

  // Dice sync + animation on new roll
  if (game.diceSeq !== state.lastDiceSeq && game.diceValue >= 1) {
    state.lastDiceSeq = game.diceSeq;
    animateDiceRoll(game.diceValue);
  } else if (game.diceValue >= 1) {
    setDiceFace(game.diceValue);
  } else {
    setDiceFace(1);
  }

  els.diceResultLabel.textContent =
    game.diceValue >= 1 ? `Last roll: ${game.diceValue}` : 'Tap to roll';
  els.btnRollDice.disabled = !(isMyTurn && game.phase === 'roll' && !state.isBusy);

  // Event ribbon
  if (game.lastEvent && game.lastEvent.text && game.lastEvent.ts !== state.lastEventTs) {
    state.lastEventTs = game.lastEvent.ts;
    els.eventRibbon.textContent = game.lastEvent.text;
    els.eventRibbon.classList.remove('hidden');

    if (game.lastEvent.type === 'capture') playSound('capture');
    else if (game.lastEvent.type === 'home') playSound('home');
    else if (game.lastEvent.type === 'six') playSound('six');
    else if (game.lastEvent.type === 'win') playSound('win');
  }

  // Player strip
  els.gamePlayersStrip.innerHTML = '';
  players.forEach((p) => {
    const prog = countTokenProgress(game.tokens?.[p.color]);
    const chip = document.createElement('div');
    chip.className = 'player-chip';
    if (p.uid === game.currentTurnUid && meta.status === 'playing') {
      chip.classList.add('active-turn');
    }
    if (!p.online) chip.classList.add('offline');
    chip.innerHTML = `
      <span class="pc-avatar">${escapeHtml(p.avatar || '🦋')}</span>
      <div class="pc-meta">
        <div class="pc-name">${escapeHtml(p.name)}</div>
        <div class="pc-score">Home ${prog.finished}/4</div>
      </div>
      <span class="pc-dot ${p.color}"></span>
    `;
    els.gamePlayersStrip.appendChild(chip);
  });

  // Compute eligible tokens for local player
  const movableSet = new Set();
  if (isMyTurn && game.phase === 'move' && myPlayer) {
    const list = getMovableTokens(game.tokens?.[myPlayer.color], game.diceValue);
    list.forEach((idx) => movableSet.add(`${myPlayer.color}-${idx}`));
  }

  // Clear previous tokens from board
  els.ludoBoard.querySelectorAll('.token').forEach((el) => el.remove());
  cellMap.forEach((cell) => {
    cell.classList.remove('stack-2', 'stack-3', 'stack-4');
  });

  // Place tokens on yards and cells
  const cellCounts = new Map();
  const activeColors = Object.keys(game.tokens || {});

  for (const color of activeColors) {
    const arr = game.tokens[color] || [];
    arr.forEach((step, tokenIdx) => {
      const pos = stepToPosition(color, step);
      if (pos.type === 'finished') return; // Safely inside center triangle

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `token ${color}`;
      btn.setAttribute('aria-label', `${COLOR_LABELS[color]} token ${tokenIdx + 1}`);

      const isEligible = movableSet.has(`${color}-${tokenIdx}`);
      if (isEligible) {
        btn.classList.add('eligible');
        btn.addEventListener('click', () => handleTokenTap(color, tokenIdx));
      }

      if (pos.type === 'yard') {
        const slot = yardSlotMap.get(`${color}-${tokenIdx}`);
        if (slot) slot.appendChild(btn);
      } else {
        const key = `${pos.row},${pos.col}`;
        const cell = cellMap.get(key);
        if (cell) {
          cell.appendChild(btn);
          const count = (cellCounts.get(key) || 0) + 1;
          cellCounts.set(key, count);
        }
      }
    });
  }

  // Apply neat stacking classes for shared squares
  cellCounts.forEach((count, key) => {
    const cell = cellMap.get(key);
    if (!cell || count < 2) return;
    cell.classList.add(`stack-${Math.min(count, 4)}`);
  });
}

/* ==================== RENDER WINNER MODAL ==================== */
function renderWinner(room) {
  const meta = room.meta || {};
  const game = room.game || {};
  const isHost = meta.hostId === state.uid;
  const winner = getPlayerByUid(room, meta.winnerId);

  els.winnerAvatar.textContent = winner?.avatar || '👑';
  els.winnerTitle.textContent =
    winner?.uid === state.uid ? 'You Won! 🎉' : `${winner?.name || 'Someone'} Won!`;
  els.winnerSubtitle.textContent =
    winner ? `All 4 ${COLOR_LABELS[winner.color]} tokens reached home!` : 'What a great match!';

  // Rankings sorted by finished tokens
  const players = getPlayerList(room)
    .map((p) => ({
      ...p,
      finished: countTokenProgress(game.tokens?.[p.color]).finished,
    }))
    .sort((a, b) => b.finished - a.finished);

  els.winnerRankings.innerHTML = '';
  players.forEach((p, idx) => {
    const row = document.createElement('div');
    row.className = 'rank-row';
    const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : '💗';
    row.innerHTML = `
      <span>${medal} ${escapeHtml(p.avatar || '')} ${escapeHtml(p.name)}</span>
      <span>${p.finished}/4 home</span>
    `;
    els.winnerRankings.appendChild(row);
  });

  els.btnRematch.classList.toggle('hidden', !isHost);
  els.btnReturnLobby.classList.toggle('hidden', !isHost);

  buildConfetti();
  els.modalWinner.classList.remove('hidden');
}

function buildConfetti() {
  els.confettiLayer.innerHTML = '';
  const colors = ['#ff4d94', '#a855f7', '#3b82f6', '#fbbf24', '#f472b6', '#c084fc'];
  for (let i = 0; i < 32; i++) {
    const piece = document.createElement('span');
    piece.className = 'confetti-piece';
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = colors[i % colors.length];
    piece.style.animationDuration = `${2.2 + Math.random() * 2}s`;
    piece.style.animationDelay = `${Math.random() * 1.4}s`;
    els.confettiLayer.appendChild(piece);
  }
}

/* ==================== GAME ACTIONS ==================== */
async function handleRollDice() {
  const room = state.roomData;
  const game = room?.game;
  if (!room || !game || state.isBusy) return;
  if (room.meta?.status !== 'playing' || game.currentTurnUid !== state.uid || game.phase !== 'roll') {
    return;
  }

  state.isBusy = true;
  els.btnRollDice.disabled = true;
  vibrate(30);

  try {
    const myPlayer = getPlayerByUid(room, state.uid);
    const rolled = rollFairDie();
    const nextSeq = (game.diceSeq || 0) + 1;
    const prevSixes = game.consecutiveSixes || 0;
    const newSixes = rolled === 6 ? prevSixes + 1 : 0;
    const turnOrder = game.turnOrder || [];
    const nextIndex = (game.currentPlayerIndex + 1) % turnOrder.length;
    const nextUid = turnOrder[nextIndex];
    const nextPlayer = getPlayerByUid(room, nextUid);

    // Classic rule: 3 consecutive 6s forfeit turn
    if (newSixes >= 3) {
      await submitGameUpdate(state.roomCode, {
        diceValue: rolled,
        diceSeq: nextSeq,
        consecutiveSixes: 0,
        phase: 'roll',
        currentPlayerIndex: nextIndex,
        currentTurnUid: nextUid,
        lastEvent: {
          type: 'skip',
          text: `${myPlayer.name} rolled three 6s! Turn passes to ${nextPlayer?.name || 'next player'}.`,
          ts: Date.now(),
        },
      });
      return;
    }

    const movable = getMovableTokens(game.tokens?.[myPlayer.color], rolled);

    if (movable.length === 0) {
      // No legal moves: pass turn cleanly (rolling 6 with no legal moves still passes)
      await submitGameUpdate(state.roomCode, {
        diceValue: rolled,
        diceSeq: nextSeq,
        consecutiveSixes: 0,
        phase: 'roll',
        currentPlayerIndex: nextIndex,
        currentTurnUid: nextUid,
        lastEvent: {
          type: 'skip',
          text: `${myPlayer.name} rolled ${rolled} — no move available. ${nextPlayer?.name || 'Next'}'s turn!`,
          ts: Date.now(),
        },
      });
    } else {
      await submitGameUpdate(state.roomCode, {
        diceValue: rolled,
        diceSeq: nextSeq,
        consecutiveSixes: newSixes,
        phase: 'move
