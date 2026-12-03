# Security Summary

**Reviewed Files**: 26
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Post-Match 64KB Payload Error | `src/App.tsx`, `src/game/combatEvents.ts`, `server/app.ts` | 402 | `POST /api/matches/submit` transmitted the entire verbose `CombatEvent[]` array (~240 bytes per event, 75–140KB across 3 rounds) in one JSON payload, triggering Express's `64kb` limit (`413`). | High | Fixed | Kept the `64kb` ceiling intact; compacted events into 10-number tuples (~30 bytes/event), streamed batches of <=120 tuples (~3.6KB/request) per round to `POST /api/matches/events` into SQLite `match_events`, sent only a ~400-byte match summary to `POST /api/matches/submit`, and added paginated history/event endpoints. |
| Ephemeral In-Memory Storage | `server/store.ts`, `.gitignore` | 31 | Accounts, profiles, match records, revoked tokens, and alerts resided only in process memory and vanished on server restart. | High | Fixed | Replaced in-memory maps with persistent SQLite (`node:sqlite`, WAL mode, parameterized `?` queries, `BEGIN IMMEDIATE` atomic transactions) at `data/shadow_clash.db` (gitignored), persisting accounts, profiles, matches, `match_events`, `revoked_tokens`, `security_alerts`, and `admin_audit_logs`. |
| Account Enumeration & Weak Registration | `server/app.ts`, `server/auth.ts` | 153 | Login skipped password hashing when an account was missing, risking username enumeration timing differences; registration allowed letter-only passwords. | Medium | Fixed | Added constant-time `verifyDummyPassword` timing protection and identical `401 Invalid username or password.` responses on login, plus 8–128 character registration password rules requiring at least 1 letter and 1 number. |
| Client-Trusted Match History | `src/game/engine.ts` | 191 | Match results, damage totals, and accuracy stats were saved in browser `localStorage` without server signing. | High | Fixed | Removed `localStorage` persistence; competitive matches issue a signed `matchToken`, reconstruct raw events on the server from `match_events`, reject phantom `DAMAGE_APPLIED` or >8 hits/sec cadence, and compute stats, winner, and XP strictly server-side. |
| Unprotected Developer Console & Admin Actions | `src/App.tsx`, `server/app.ts`, `src/components/DeveloperConsole.tsx` | 569 | Developer Console diagnostics lacked authentication, RBAC, and action audit trails. | High | Fixed | Gated Developer Console and `F9` behind an authenticated `admin` session (`requireAuth` + `requireAdmin`), separated admin sign-in/first-run claim, and recorded persistent `admin_audit_logs` on claims, logins, AI tuning/tests, alert clears, and player resets. |
| Missing Rate Limiting & Payload Guards | `server/app.ts`, `server/rateLimit.ts` | 86 | No request size caps, sliding rate limits, origin checks, or operator/prototype key filtering existed. | Medium | Fixed | Enforced `64kb` JSON payload limits, recursive blocking of `$` operator keys and `__proto__`/`constructor`/`prototype`, strict origin checks, security headers, and sliding-window rate limits with `429` + `Retry-After`. |
| Missing Database Rules Template | `firestore.rules` | 1 | No Firestore security rules file existed to protect player stats, matches, or admin configuration if cloud persistence is enabled. | Medium | Fixed | Added a deny-by-default `firestore.rules` ruleset enforcing owner-only profile reads, blocking client-side score/role/leaderboard writes, and restricting audit/config collections to admins. *(Note: Firebase Firestore is not currently provisioned in this workspace; runtime persistence uses SQLite in `server/store.ts`.)* |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `src/services/apiClient.ts`, `server/auth.ts` | No API keys, signing secrets, or admin passcodes appear in `src/`; `SESSION_SIGNING_SECRET` and `ADMIN_PASSCODE` are read strictly on the server via `process.env`. |
| Session Handling | `src/services/apiClient.ts`, `server/auth.ts` | Bearer tokens use HMAC-SHA256 signatures, 8-hour expirations, SQLite-persisted `jti` revocation on logout, and are stored only in JS memory (never `localStorage` or `sessionStorage`). |
| Gameplay & Score Integrity | `server/matchVerifier.ts` | Validates unique `eventId`s, monotonic timestamps, per-move `MOVE_DATA` damage caps (`<= 1.35x`), hit-cadence bounds (`<=8` clean hits/1.0s), grounded `adaptationLevel`, KO/timer round endings, and recomputes stats, winner, and XP strictly server-side. |
| XSS & DOM Sinks | `src/components/*.tsx` | Confirmed zero `innerHTML`, `outerHTML`, `eval`, or `dangerouslySetInnerHTML` usage; React text bindings safely escape usernames and server messages. |

---

## PoC Verification

### 1. Oversized Post-Match 64KB Error & Compact Streaming Fix
#### Summary
| Field | Value |
|---|---|
| Issue Type | Request Payload Limit Exceeded (`413`) on Multi-Round Match Submission |
| Impact | High |
| Affected File | `src/App.tsx`, `src/game/combatEvents.ts:89`, `server/app.ts:402` |
| Test Scenario | A full 3-round match generating 450 combat events (>95KB verbose JSON) submits after final knockout. |

#### How It Was Fixed
Instead of raising the `64kb` server limit, `toCompactEventTuple` strips duplicated `matchId`, `defenderId`, and prose strings into 10-number tuples. Unsent tuples stream in <=120-event chunks (~3.6KB each) to `POST /api/matches/events` per round and at match end, persisted in SQLite `match_events`. `POST /api/matches/submit` receives only a ~400-byte match summary.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Naive verbose 450-event payload (>95KB) sent directly to `POST /api/matches/submit` | Blocked by `express.json({ limit: '64kb' })` (`413`) |
| 2 | Compacted batches (120 tuples, <8KB each) stream to `POST /api/matches/events` (`server/app.ts:402`) | Damage bounds checked per event and inserted into SQLite (`201`) |
| 3 | Compact ~400-byte summary triggers `POST /api/matches/submit` (`server/app.ts:478`) | **Handled Safely** — server loads all 450 events from SQLite, verifies outcomes, and awards XP (`201`) |

#### Conclusion
**Fix Verified** - Multi-round matches exceeding 400 events complete reliably far below the 64KB cap while preserving strict payload limits.

---

### 2. Client-Side Match Score Forgery, Cadence Abuse & Replay
#### Summary
| Field | Value |
|---|---|
| Issue Type | Client-Side Stat Forgery, Inhuman Hit Cadence & Token Replay |
| Impact | High |
| Affected File | `server/matchVerifier.ts:80`, `server/app.ts:478` |
| Test Scenario | Player submits tampered `light_punch` damage (`9999`), 10 hits within `0.5s`, cross-player `matchToken`, or replays a spent token. |

#### How It Was Fixed
Matches use single-use, player-bound HMAC `matchToken` sessions. `verifyAndComputeMatchRecord` checks `MOVE_DATA` damage limits (`<= 1.35x`), requires valid `ATTACK_STARTED` links for every `DAMAGE_APPLIED`, rejects >8 clean hits inside 1.0s, and consumes tokens inside an atomic SQLite transaction.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Tampered `damage: 9999` or 10-hit `0.5s` burst reaches `verifyAndComputeMatchRecord` | Tamper detected; alert persisted and returns `422` |
| 2 | Replaying the same `matchToken` hits `store.consumePendingMatch` | **Handled Safely** (`409` rejected) |
| 3 | Reading another player's `GET /api/player/matches/:matchId/events` | **Handled Safely** (`403` blocked & logged) |

#### Conclusion
**Fix Verified** - Forged damage, burst tampering, cross-player access, and replays are blocked and persisted as security alerts.

---

### 3. Developer Console RBAC, Role Escalation & Audit Persistence
#### Summary
| Field | Value |
|---|---|
| Issue Type | Privilege Escalation & Admin Action Accountability |
| Impact | High |
| Affected File | `server/app.ts:153`, `server/auth.ts`, `server/store.ts:882` |
| Test Scenario | Visitor registers with `{ role: "admin" }`, accesses `/api/admin/overview`, claims admin once, and closes/reloads the SQLite store. |

#### How It Was Fixed
Registration always assigns `'player'`. All `/api/admin/*` endpoints enforce `requireAuth` + `requireAdmin`. Admin claims, logins, AI tuning, comparison runs, and player resets write immutable audit entries to `admin_audit_logs` in SQLite.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Self-registration payload passes `role: 'admin'` | Ignored; account created with `'player'` role (`201`) |
| 2 | Player token calls `GET /api/admin/overview` or `POST /api/admin/ai-comparison` | Blocked by `requireAdmin` (`403`) |
| 3 | Server store closes and reopens `data/shadow_clash.db` | **Handled Safely** — profiles, leaderboard, matches, paginated events, revoked tokens, and audit logs survive reload |

#### Conclusion
**Fix Verified** - Admin endpoints stay locked to verified admins and all account, match, and audit state persists across restarts.

---

## Remaining Risks & Deployment Checklist

- **Honest Scope & Remaining Risks**:
  - While authentication, RBAC, rate limiting, SQLite persistence, and server-side event verification are enforced, no web application is completely immune to abuse.
  - Runtime persistence uses a local SQLite database file (`data/shadow_clash.db`) suitable for single-instance hosting; multi-instance horizontal scaling would require a hosted relational database (Cloud SQL/PostgreSQL) or provisioned Firestore with `firestore.rules` deployed.
  - Single-player 3D combat physics executes on the client browser; server verification enforces `MOVE_DATA` damage caps, hit-cadence bounds, timestamp monotonicity, KO/timer thresholds, and single-use tokens rather than mirroring full 3D collision boxes on the server.
- **Before Sharing or Deploying**:
  1. Set strong `SESSION_SIGNING_SECRET` and `ADMIN_PASSCODE` values in your production environment variables (or claim the one-time admin password immediately on first launch).
  2. Never commit `.env` or `data/shadow_clash.db` to source control.
  3. Serve exclusively over HTTPS in production and configure `APP_URL` to restrict allowed origins.
