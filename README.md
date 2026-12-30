# Twin's Ludo 🎲💗

A mobile-first, real-time online multiplayer Ludo game built with **HTML5, CSS3, Vanilla JavaScript, Firebase Realtime Database, and Anonymous Auth** — hosted free on **GitHub Pages**.

## Seating Arrangement

- **2 Players:** Pink (bottom-left) vs. Blue (top-right) — diagonally opposite for fair play.
- **3 Players:** Pink, Purple, Blue.
- **4 Players:** Pink, Purple, Blue, Yellow (clockwise).

## Files in This Project

1. `index.html` — Home screen, waiting lobby, board screen, chat drawer, and winner modal.
2. `style.css` — Pink-purple glassmorphic theme, 15×15 board grid, animations, and mobile layout.
3. `ludo.js` — Pure Ludo rules engine (52-square track, safe squares, captures, exact finish).
4. `firebase.js` — Firebase Anonymous Auth, room creation/joining, live sync, presence, and chat.
5. `script.js` — UI controller, dice animation, sound effects, share links, and chat.
6. `README.md` — This setup, security, and testing guide.

---

## Step-by-Step Firebase Setup (From Your Phone)

### 1. Create a Firebase Project
1. Open Chrome on your phone and go to [Firebase Console](https://console.firebase.google.com/).
2. Sign in with your Google account and tap **Create a project**.
3. Name it `twins-ludo` (disable Google Analytics if you want a quicker setup) and tap **Create project**.

### 2. Enable Anonymous Authentication
1. In the left menu (tap the `☰` menu icon on mobile), go to **Build → Authentication**.
2. Tap **Get started**.
3. Open **Sign-in method → Anonymous**, turn the toggle **ON**, and tap **Save**.

### 3. Enable Realtime Database
1. Open **Build → Realtime Database**.
2. Tap **Create Database**.
3. Choose the nearest region (for example, `asia-southeast1` for India) and tap **Next**.
4. Select **Start in locked mode** and tap **Enable**. *(We'll add secure rules in step 5 below.)*

### 4. Copy Your Firebase Config
1. Tap the **⚙️ gear icon → Project settings**.
2. Scroll to **Your apps** and tap the **Web (`</>`)** icon.
3. Give it a nickname like `twins-ludo-web` (leave Firebase Hosting unchecked) and tap **Register app**.
4. Copy the values inside `firebaseConfig`:
   - `apiKey`
   - `authDomain`
   - `databaseURL` *(found at the top of Realtime Database → Data if missing from the snippet)*
   - `projectId`
   - `storageBucket`
   - `messagingSenderId`
   - `appId`
5. In GitHub, open **`firebase.js` → tap the pencil ✏️ icon**, replace the `YOUR_...` placeholders with your real values, and tap **Commit changes**.

### 5. Paste Secure Realtime Database Rules (Free Spark Plan)
In Firebase Console, go to **Realtime Database → Rules**, delete everything there, paste the JSON below, and tap **Publish**:

```json
{
  "rules": {
    "rooms": {
      "$roomCode": {
        ".read": "auth != null",

        "meta": {
          ".write": "auth != null && (
            (!data.exists() && newData.child('hostId').val() === auth.uid && newData.child('status').val() === 'waiting') ||
            (data.child('hostId').val() === auth.uid) ||
            (data.child('status').val() === 'playing' &&
             root.child('rooms').child($roomCode).child('game').child('currentTurnUid').val() === auth.uid &&
             newData.child('status').val() === 'finished' &&
             newData.child('winnerId').val() === auth.uid &&
             newData.child('hostId').val() === data.child('hostId').val() &&
             newData.child('code').val() === data.child('code').val())
          )",
          "code": {
            ".validate": "newData.isString() && newData.val().length === 6"
          },
          "status": {
            ".validate": "newData.val() === 'waiting' || newData.val() === 'playing' || newData.val() === 'finished'"
          },
          "maxPlayers": {
            ".validate": "newData.isNumber() && newData.val() >= 2 && newData.val() <= 4"
          }
        },

        "players": {
          "$uid": {
            ".write": "auth != null && (
              auth.uid === $uid ||
              root.child('rooms').child($roomCode).child('meta').child('hostId').val() === auth.uid
            )",
            "name": {
              ".validate": "newData.isString() && newData.val().length >= 1 && newData.val().length <= 16"
            },
            "color": {
              ".validate": "newData.val() === 'pink' || newData.val() === 'purple' || newData.val() === 'blue' || newData.val() === 'yellow'"
            },
            "seatOrder": {
              ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 3"
            }
          }
        },

        "game": {
          ".write": "auth != null && (
            root.child('rooms').child($roomCode).child('meta').child('hostId').val() === auth.uid ||
            (root.child('rooms').child($roomCode).child('meta').child('status').val() === 'playing' &&
             data.child('currentTurnUid').val() === auth.uid)
          )",
          "diceValue": {
            ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 6"
          },
          "phase": {
            ".validate": "newData.val() === 'roll' || newData.val() === 'move'"
          },
          "tokens": {
            "$color": {
              ".validate": "$color === 'pink' || $color === 'purple' || $color === 'blue' || $color === 'yellow'",
              "$idx": {
                ".validate": "newData.isNumber() && newData.val() >= -1 && newData.val() <= 56"
              }
            }
          }
        },

        "chat": {
          "$msgId": {
            ".write": "auth != null && !data.exists() && newData.child('uid').val() === auth.uid && root.child('rooms').child($roomCode).child('players').hasChild(auth.uid)",
            "text": {
              ".validate": "newData.isString() && newData.val().length >= 1 && newData.val().length <= 140"
            }
          }
        }
      }
    }
  }
}
```

### Important Security Note (Free Tier vs. Paid Server)
- These rules work **100% free** on Firebase's **Spark** plan and block unauthenticated writes, other-room tampering, out-of-turn writes, invalid dice ranges, invalid token bounds, and spoofed chat senders.
- **Limitation:** Because there is no trusted backend server on the Spark plan, a technically skilled attacker inspecting browser traffic could still craft a *legal-looking* dice value or move during their own turn. True cryptographic anti-cheat requires server-side validation via **Firebase Cloud Functions**, which requires enabling the **Blaze (pay-as-you-go)** billing plan (even though personal games stay inside its free monthly quota). For playing privately with your friend, these Spark rules are practical and free.

---

## Deploy Free on GitHub Pages (From Your Phone)

1. In your `twins-ludo` repo, tap **Settings → Pages**.
2. Under **Build and deployment → Source**, pick **Deploy from a branch**.
3. Choose branch **`main`** and folder **`/ (root)`**, then tap **Save**.
4. Wait 1–2 minutes and refresh. GitHub will show your live link:
   `https://YOUR_USERNAME.github.io/twins-ludo/`
5. Open that link in **Chrome on Android**, create a room, and share the link or 6-character code with your friend!

---

## Testing Checklist (Run After Adding Your Firebase Config)

Since live multiplayer requires your own Firebase credentials, test each item on two phones (or two separate browser profiles) after deploying:

- [ ] Create room generates a 6-character code and opens the Waiting Lobby.
- [ ] Joining with the code or invite link (`?room=XXXXXX`) adds the second player.
- [ ] 2-player start seats **Pink** vs **Blue** diagonally opposite.
- [ ] 3-player and 4-player rooms assign distinct colors and turn order.
- [ ] Dice roll animates and shows the exact same number on all phones.
- [ ] Moving a token syncs instantly across devices; non-active player's Roll button stays disabled.
- [ ] Rolling a **6** unlocks a token from home yard and grants a bonus turn.
- [ ] Landing on an opponent's unprotected token captures it back to home yard and grants a bonus turn.
- [ ] Tokens on star squares or colored start squares cannot be captured.
- [ ] Entering center finish requires the exact roll; 4 finished tokens triggers the Winner modal.
- [ ] Host can tap **Play Again** (rematch) or **Return to Lobby**.
- [ ] Real-time chat sends and receives messages instantly with unread dot indicator when closed.
- [ ] Turning airplane mode ON briefly shows the reconnecting banner, and turning it OFF reconnects smoothly.

## Troubleshooting

- **"Firebase is not configured yet"**: Replace every `YOUR_...` value inside `firebase.js` and commit.
- **"Permission denied"**: Double-check that Anonymous Auth is enabled and the exact Rules JSON above is published.
- **Old code showing after edits**: Hard-refresh Chrome or open the site in an Incognito tab after waiting 1 minute for GitHub Pages to rebuild.
