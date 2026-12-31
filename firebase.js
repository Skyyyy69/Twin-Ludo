/* =========================================================
   TWIN'S LUDO — Firebase Realtime Database & Auth Wrapper
   Uses Firebase v10 modular SDK directly from Google CDN.
   No build tools or paid services required (Spark plan).
   ========================================================= */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth,
  signInAnonymously,
  onAuthStateChanged,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getDatabase,
  ref,
  get,
  set,
  update,
  push,
  remove,
  onValue,
  onDisconnect,
  serverTimestamp,
  query,
  limitToLast,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';

import {
  createInitialTokens,
  generateRoomCode,
  getColorsForPlayerCount,
} from './ludo.js';

/* ---------------------------------------------------------
   PASTE YOUR FIREBASE CONFIG BELOW (from Project Settings)
   --------------------------------------------------------- */
const firebaseConfig = {
  apiKey: 'AIzaSyD0prm7ME3yeBkSb9RMDqR9iSD3RK4E4dY',
  authDomain: 'twin-ludo.firebaseapp.com',
  databaseURL: 'https://twin-ludo-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'twin-ludo',
  storageBucket: 'twin-ludo.firebasestorage.app',
  messagingSenderId: '34745950566',
  appId: '1:34745950566:web:56cc2470e6bf617f9f68a7',
};

export function isFirebaseConfigured() {
  return (
    firebaseConfig.apiKey &&
    !firebaseConfig.apiKey.startsWith('YOUR_') &&
    firebaseConfig.databaseURL &&
    !firebaseConfig.databaseURL.includes('YOUR_PROJECT_ID')
  );
}

let app = null;
let auth = null;
let db = null;
let presenceRef = null;
let connectedUnsub = null;

function ensureInitialized() {
  if (!isFirebaseConfigured()) {
    throw new Error(
      'Firebase is not configured yet. Open firebase.js and paste your Firebase config (see README.md).'
    );
  }
  if (!app) {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getDatabase(app);
  }
}

/** Sign in anonymously and return the current user's UID */
export async function ensureSignedIn() {
  ensureInitialized();
  if (auth.currentUser) return auth.currentUser.uid;

  return new Promise((resolve, reject) => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user) {
        unsub();
        resolve(user.uid);
      } else {
        try {
          const cred = await signInAnonymously(auth);
          unsub();
          resolve(cred.user.uid);
        } catch (err) {
          unsub();
          reject(err);
        }
      }
    });
  });
}

/** Monitor Realtime Database connection state (.info/connected) */
export function watchConnection(onChange) {
  if (!db) return () => {};
  if (connectedUnsub) connectedUnsub();

  const connRef = ref(db, '.info/connected');
  connectedUnsub = onValue(connRef, (snap) => {
    const isConnected = snap.val() === true;
    if (isConnected && presenceRef) {
      onDisconnect(presenceRef).update({
        online: false,
        lastSeen: serverTimestamp(),
      });
      update(presenceRef, {
        online: true,
        lastSeen: serverTimestamp(),
      }).catch(() => {});
    }
    onChange(isConnected);
  });

  return () => {
    if (connectedUnsub) {
      connectedUnsub();
      connectedUnsub = null;
    }
  };
}

/** Attach automatic presence tracking for this player inside a room */
export function attachPresence(code, uid) {
  if (!db || !code || !uid) return;
  presenceRef = ref(db, `rooms/${code}/players/${uid}`);
  onDisconnect(presenceRef).update({
    online: false,
    lastSeen: serverTimestamp(),
  });
  update(presenceRef, {
    online: true,
    lastSeen: serverTimestamp(),
  }).catch(() => {});
}

export function clearPresence() {
  if (presenceRef) {
    onDisconnect(presenceRef).cancel().catch(() => {});
    presenceRef = null;
  }
}

/** Create a new private room with a unique 6-char code */
export async function createRoom({ name, avatar, maxPlayers = 4 }) {
  const uid = await ensureSignedIn();
  const safeMax = [2, 3, 4].includes(Number(maxPlayers)) ? Number(maxPlayers) : 4;

  let code = '';
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = generateRoomCode();
    const snap = await get(ref(db, `rooms/${candidate}/meta`));
    if (!snap.exists()) {
      code = candidate;
      break;
    }
  }
  if (!code) {
    throw new Error('Could not generate a unique room code. Please try again.');
  }

  const cleanName = (name || 'Player 1').trim().slice(0, 16) || 'Player 1';
  const cleanAvatar = avatar || '🦋';

  await set(ref(db, `rooms/${code}`), {
    meta: {
      code,
      hostId: uid,
      status: 'waiting',
      maxPlayers: safeMax,
      createdAt: serverTimestamp(),
      winnerId: null,
    },
    players: {
      [uid]: {
        uid,
        name: cleanName,
        avatar: cleanAvatar,
        color: 'pink',
        seatOrder: 0,
        online: true,
        lastSeen: serverTimestamp(),
      },
    },
  });

  attachPresence(code, uid);
  return { code, uid };
}

/** Join an existing room (or rejoin cleanly if already a member) */
export async function joinRoom({ code, name, avatar }) {
  const uid = await ensureSignedIn();
  const cleanCode = (code || '').trim().toUpperCase();
  if (cleanCode.length !== 6) {
    throw new Error('Please enter a valid 6-character room code.');
  }

  const roomSnap = await get(ref(db, `rooms/${cleanCode}`));
  if (!roomSnap.exists()) {
    throw new Error(`Room "${cleanCode}" was not found.`);
  }

  const room = roomSnap.val();
  const meta = room.meta || {};
  const players = room.players || {};
  const cleanName = (name || 'Player').trim().slice(0, 16) || 'Player';
  const cleanAvatar = avatar || '🐰';

  // Rejoin existing seat even if game is already in progress
  if (players[uid]) {
    await update(ref(db, `rooms/${cleanCode}/players/${uid}`), {
      online: true,
      lastSeen: serverTimestamp(),
      ...(meta.status === 'waiting' ? { name: cleanName, avatar: cleanAvatar } : {}),
    });
    attachPresence(cleanCode, uid);
    return { code: cleanCode, uid, rejoined: true };
  }

  // New player checks
  if (meta.status !== 'waiting') {
    throw new Error('This game has already started. Ask the host for a new room.');
  }

  const currentCount = Object.keys(players).length;
  const maxPlayers = meta.maxPlayers || 4;
  if (currentCount >= maxPlayers) {
    throw new Error(`Room "${cleanCode}" is already full (${maxPlayers}/${maxPlayers}).`);
  }

  const usedOrders = new Set(Object.values(players).map((p) => p.seatOrder));
  let seatOrder = 0;
  while (usedOrders.has(seatOrder) && seatOrder < 4) seatOrder++;

  const previewColors = getColorsForPlayerCount(maxPlayers);
  const color = previewColors[seatOrder] || 'yellow';

  await set(ref(db, `rooms/${cleanCode}/players/${uid}`), {
    uid,
    name: cleanName,
    avatar: cleanAvatar,
    color,
    seatOrder,
    online: true,
    lastSeen: serverTimestamp(),
  });

  attachPresence(cleanCode, uid);
  return { code: cleanCode, uid, rejoined: false };
}

/** Host starts the game and assigns fair balanced colors for 2, 3, or 4 players */
export async function startGame(code, playersMap) {
  const sorted = Object.values(playersMap || {}).sort((a, b) => a.seatOrder - b.seatOrder);
  if (sorted.length < 2) {
    throw new Error('At least 2 players are needed to start.');
  }

  const colors = getColorsForPlayerCount(sorted.length);
  const updates = {};

  sorted.forEach((player, idx) => {
    updates[`rooms/${code}/players/${player.uid}/color`] = colors[idx];
    updates[`rooms/${code}/players/${player.uid}/seatOrder`] = idx;
  });

  const turnOrder = sorted.map((p) => p.uid);
  const tokens = createInitialTokens(colors);

  updates[`rooms/${code}/game`] = {
    turnOrder,
    currentPlayerIndex: 0,
    currentTurnUid: turnOrder[0],
    phase: 'roll',
    diceValue: 0,
    diceSeq: 0,
    consecutiveSixes: 0,
    tokens,
    lastEvent: {
      type: 'start',
      text: `${sorted[0].name} goes first! Roll the dice.`,
      ts: serverTimestamp(),
    },
  };

  updates[`rooms/${code}/meta/status`] = 'playing';
  updates[`rooms/${code}/meta/winnerId`] = null;

  await update(ref(db), updates);
}

/** Host triggers a rematch while keeping everyone in the room */
export async function rematchGame(code, playersMap) {
  await startGame(code, playersMap);
}

/** Host sends everyone back to the waiting lobby */
export async function returnToLobby(code) {
  const updates = {
    [`rooms/${code}/meta/status`]: 'waiting',
    [`rooms/${code}/meta/winnerId`]: null,
    [`rooms/${code}/game`]: null,
  };
  await update(ref(db), updates);
}

/** Push dice roll result & next phase/turn update */
export async function submitGameUpdate(code, gamePatch, metaPatch = null) {
  const updates = {};
  for (const [k, v] of Object.entries(gamePatch)) {
    updates[`rooms/${code}/game/${k}`] = v;
  }
  if (metaPatch) {
    for (const [k, v] of Object.entries(metaPatch)) {
      updates[`rooms/${code}/meta/${k}`] = v;
    }
  }
  await update(ref(db), updates);
}

/** Leave room cleanly */
export async function leaveRoom(code, uid, meta) {
  clearPresence();
  if (!db || !code || !uid) return;

  try {
    if (meta && meta.status === 'waiting') {
      await remove(ref(db, `rooms/${code}/players/${uid}`));
    } else {
      await update(ref(db, `rooms/${code}/players/${uid}`), {
        online: false,
        lastSeen: serverTimestamp(),
      });
    }
  } catch {
    // Best-effort cleanup when offline
  }
}

/** Subscribe to real-time room updates */
export function subscribeToRoom(code, onUpdate, onError) {
  const roomRef = ref(db, `rooms/${code}`);
  return onValue(
    roomRef,
    (snap) => {
      onUpdate(snap.exists() ? snap.val() : null);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

/** Subscribe to latest 60 chat messages in the room */
export function subscribeToChat(code, onMessages) {
  const chatQuery = query(ref(db, `rooms/${code}/chat`), limitToLast(60));
  return onValue(chatQuery, (snap) => {
    const val = snap.val();
    if (!val) {
      onMessages([]);
      return;
    }
    const list = Object.values(val).sort((a, b) => (a.ts || 0) - (b.ts || 0));
    onMessages(list);
  });
}

/** Send a real-time chat message */
export async function sendChatMessage(code, { uid, name, color, text }) {
  const clean = (text || '').trim().slice(0, 140);
  if (!clean) return;
  await push(ref(db, `rooms/${code}/chat`), {
    uid,
    name: (name || 'Player').slice(0, 16),
    color: color || 'purple',
    text: clean,
    ts: serverTimestamp(),
  });
}
