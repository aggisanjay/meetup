import test from "node:test";
import assert from "node:assert/strict";
import {extract,summarize} from "../services/minutes.js";

test("local fallback separates decisions, speaker commitments and missing owners",()=>{
 const rows = [
 {speaker:"Sam",text:"We agreed to release on Friday."},
 {speaker:"Priya",text:"I'll review the draft by Thursday."},
 {speaker:"Sam",text:"Action: Collect comments."}
 ];
 const recap = extract(rows);
 assert.equal(recap.decisions.length,1);
 assert.equal(recap.tasks.length,2);
 assert.equal(recap.tasks[0].owner,"Priya");
 assert.equal(recap.tasks[0].due,"Thursday");
 assert.equal(recap.tasks[1].owner,null);
});
test("unavailable generation does not lose meeting highlights", async t=>{
 const rows=[{speaker:"Riley",text:"We decided to try the first design."}];
 const before={...process.env};
 t.after(()=>{process.env=before});
 process.env.MEETING_AI_URL="http://localhost/test";
 process.env.MEETING_AI_MODEL="test";
 t.mock.method(global,"fetch",async()=>new Response("",{status:503}));
 assert.deepEqual(await summarize(rows),extract(rows));
});
test("valid structured model results are labeled as drafts",async t=>{
 const before={...process.env};
 t.after(()=>{process.env=before});
 process.env.MEETING_AI_URL="http://localhost/test";
 process.env.MEETING_AI_MODEL="test";
 t.mock.method(global,"fetch",async()=>Response.json({choices:[{message:{content:JSON.stringify({summary:"Draft",decisions:[],tasks:[],followUp:"Review"})}}]}));
 const result=await summarize([{speaker:"Riley",text:"Review the draft."}]);
 assert.match(result.mode,/AI draft/);
});
