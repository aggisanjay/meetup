import express from "express";
import { sql } from "../config/db.js";
import { protect } from "../middleware/auth.js";
import { summarize } from "../services/minutes.js";
import { AccessToken } from "livekit-server-sdk";

const router = express.Router();
router.get("/history/search", protect, async (req, res) => {
  const uid = req.user.id;
  const q = String(req.query.q || "")
    .trim()
    .slice(0, 250);
  if (!q) return res.status(400).json({ error: "Enter search terms" });
  const rows = await sql`
 SELECT l.*, m.meeting_id AS room, m.title FROM meeting_lines l JOIN meetings m ON m.id=l.meeting_id,
 websearch_to_tsquery('english', ${q}) query
 WHERE (m.host_id=${uid} OR EXISTS (SELECT 1 FROM meeting_members WHERE meeting_id=m.id AND user_id=${uid}))
 AND to_tsvector('english',l.text) @@ query
 ORDER BY ts_rank_cd(to_tsvector('english',l.text), query) DESC, l.at DESC LIMIT 12`;
  res.json({ rows, minutes: await summarize(rows, q) });
});
async function member(req, res, next) {
  const uid = req.user.id;
  const [meeting] =
    await sql`SELECT id,meeting_id,status FROM meetings m WHERE meeting_id=${req.params.room}
 AND (m.host_id=${uid} OR EXISTS (SELECT 1 FROM meeting_members WHERE meeting_id=m.id AND user_id=${uid}))`;
  if (!meeting) return res.sendStatus(403);
  req.meeting = meeting;
  next();
}
router.post("/:room/media", protect, member, async (req, res) => {
  const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
  if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET)
    return res.sendStatus(503);
  if (req.meeting.status === "ended") return res.sendStatus(409);
  const token = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
    identity: req.user.id,
    name: req.user.name,
    ttl: "10m",
  });
  token.addGrant({
    roomJoin: true,
    room: req.meeting.meeting_id,
    canPublish: true,
    canSubscribe: true,
    canPublishData: false,
  });
  res
    .set("Cache-Control", "no-store")
    .json({ token: await token.toJwt(), url: LIVEKIT_URL });
});
router.get("/:room/recap", protect, member, async (req, res) => {
  const id = req.meeting.id;
  const rows =
    await sql`SELECT * FROM meeting_lines WHERE meeting_id=${id} ORDER BY at,ref`;
  const [cache] =
    await sql`SELECT * FROM meeting_recaps WHERE meeting_id=${id} AND line_count=${rows.length}`;
  const minutes = cache?.minutes || (await summarize(rows));
  if (!cache && rows.length && req.meeting.status === "ended") {
    await sql`INSERT INTO meeting_recaps(meeting_id,line_count,minutes) VALUES(${id},${rows.length},${JSON.stringify(minutes)}::jsonb)
 ON CONFLICT(meeting_id) DO UPDATE SET line_count=excluded.line_count,minutes=excluded.minutes`;
  }
  res.json({ rows, minutes });
});
export default router;
