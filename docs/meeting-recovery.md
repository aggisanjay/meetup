# Collaboration rollout

The landing page uses a layered room illustration with pointer parallax and a reduced-motion mode. Authenticated meetings still use Clerk, Socket.IO, PostgreSQL and Yjs.

## Deployment

Install both lockfiles with `npm ci`. Keep the existing Clerk keys, database URL, allowed origins and client base URL. The existing database initializer adds captions, a combined chat and speech view, two search indexes and the recap cache. Provision them first if the runtime cannot perform DDL. Set `NODE_ENV=production` on the deployed backend. Test identities only work in test mode.

- **Recovery** reconnects with a fresh Clerk token, rejoins the room, waits for the server-confirmed membership, requests state-vector deltas and replays pending operations. Committed operations are acknowledged after a single database round trip. Keep a meeting on one Socket.IO process. Cross-process room coordination and shared Yjs caches are outside this change.
- **Captions** are off by default. Each speaker can activate CC for their own microphone with consent. A supporting browser and secure context are required. The browser may process speech remotely. Final lines are shared and stored with meeting chat, without audio files. Captions pause on mute or a lost connection. Review retention requirements before rollout.
- **Meeting history** opens after leaving or ending a call. Minutes include decisions, proposed owners, dates and a follow-up. PostgreSQL full-text search ranks up to twelve transcript excerpts across authorized rooms. Search supports quoted terms and OR. A session with no chat or captions has no material for a recap.
- **AI minutes** are optional. Set `MEETING_AI_URL` to a trusted OpenAI-compatible chat completions URL that accepts JSON mode. Set `MEETING_AI_MODEL` and, where required, `MEETING_AI_KEY` on the server only. This allows transcript excerpts to leave the service. Without a provider, extracted highlights are shown. Ended-room recaps are cached by line count. The model sees at most the most recent 250 lines within a 40,000-character budget.
- **Media** uses direct WebRTC by default. Configure `VITE_ICE_SERVERS` with your ICE servers. To use an SFU across the deployment, provision LiveKit, set `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` on the server, set `VITE_MEDIA_MODE=livekit` on the client and rebuild for all participants together. Short-lived tokens are scoped to a meeting. Screen sharing replaces the camera track, so a camera track must be available.
- **JavaScript runner** is user-triggered. A temporary worker lives in a sandboxed opaque-origin iframe with a restrictive network policy, a two-second timeout and limited output. It is for short browser snippets. It offers no hardware resource isolation or server execution.

## Verification

Use an isolated test database. The integration and load scripts insert test rows. The load script writes a report in docs.

```sh
cd server
node --test tests/minutes.test.js
NODE_ENV=test node --test tests/concurrency.test.js
node tests/load-simulation.js
cd ../client
npm run build
```

For release testing, join with two accounts. Disconnect one tab during editing, change the other document and reconnect. Confirm convergence and viewer permissions. Test camera recovery, sharing, caption consent and meeting search with both members and a non-member. Repeat the load run against a staging database in the same region as production and record p95. Local timings do not establish the hosted target.
