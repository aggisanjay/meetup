import { useState, useEffect } from "react";
import api from "../config/api";

export default function Recap({ room, onOpen, embedded = false }) {
  const [data, setData] = useState(null),
    [q, setQ] = useState(""),
    [state, setState] = useState("");
  const [url, setUrl] = useState("");
  useEffect(() => {
    setUrl(room ? "/api/meetings/" + encodeURIComponent(room) + "/recap" : "");
  }, [room]);
  useEffect(() => {
    if (!url) return;
    const abort = new AbortController();
    setState("Preparing highlights…");
    setData(null);
    api
      .get(url, { signal: abort.signal })
      .then((r) => {
        setData(r.data);
        setState(
          r.data.rows.length ? "" : "No captions or chat messages found.",
        );
      })
      .catch(() => {
        if (!abort.signal.aborted) setState("Could not load this transcript.");
      });
    return () => abort.abort();
  }, [url]);
  const m = data?.minutes;
  return (
    <section className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-5 mb-6 text-slate-800 text-sm overflow-auto">
      <h2 className="font-semibold text-base mb-3">
        {embedded ? "Meeting minutes" : "Search your meetings"}
      </h2>
      {!embedded && (
        <form
          className="flex gap-2 mb-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (q.trim())
              setUrl("/api/meetings/history/search?q=" + encodeURIComponent(q));
          }}
        >
          <input
            aria-label="Search transcript"
            className="min-w-0 bg-white border border-indigo-100 p-3 rounded-xl grow"
            placeholder="Try launch OR deadline"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <button className="rounded-xl px-4 bg-indigo-600 text-white">
            Search
          </button>
        </form>
      )}
      {state}
      {!!data?.rows.length && (
        <>
          <p className="text-xs uppercase tracking-wider text-indigo-700 my-3">
            {m.mode}
          </p>
          <p>{m.summary}</p>
          <h3 className="font-semibold mt-3">Decisions</h3>
          {m.decisions.length
            ? m.decisions.map((x, i) => <p key={i}>{x}</p>)
            : "None identified"}
          <h3 className="font-semibold mt-3">Action items</h3>
          {m.tasks.length
            ? m.tasks.map((t, i) => (
                <p key={i}>
                  <b>{t.owner || "Unassigned"}</b> · {t.task} ·{" "}
                  {t.due || "No deadline"}
                </p>
              ))
            : "None identified"}
          <p className="my-3">
            <b>Suggested follow-up</b> · {m.followUp}
          </p>
          <details open={!embedded}>
            <summary className="cursor-pointer font-medium">
              Transcript & sources ({data.rows.length})
            </summary>
            <div className="max-h-52 overflow-auto">
              {data.rows.map((r) => (
                <p className="border-t border-indigo-100 py-2" key={r.ref}>
                  {r.room && (
                    <button
                      className="text-indigo-700 underline"
                      onClick={() => onOpen(r.room)}
                    >
                      {r.title}
                    </button>
                  )}{" "}
                  {new Date(r.at).toLocaleString()} · {r.source} ·{" "}
                  <b>{r.speaker}</b> {r.text}
                </p>
              ))}
            </div>
          </details>
        </>
      )}
    </section>
  );
}
