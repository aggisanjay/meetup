import { useEffect, useRef, useState } from "react";
import { socket } from "../config/socket";
import toast from "react-hot-toast";

export default function Captions({ roomId, active }) {
  const [enabled, setEnabled] = useState(false);
  const [line, setLine] = useState("");
  const timer = useRef(0);
  useEffect(() => {
    function show({ speaker, text }) {
      setLine(speaker + " · " + text);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setLine(""), 6000);
    }
    socket.on("caption", show);
    return () => {
      socket.off("caption", show);
      clearTimeout(timer.current);
    };
  }, []);
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  useEffect(() => {
    if (!active || !enabled || !Speech) return;
    const rec = new Speech();
    rec.continuous = true;
    rec.lang = navigator.language;
    let live = true;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal && live && socket.connected) {
          socket
            .timeout(8000)
            .emit(
              "caption",
              { roomId, text: e.results[i][0].transcript },
              (error, ok) => {
                if (error || !ok) toast.error("Caption could not be saved.");
              },
            );
        }
      }
    };
    rec.onerror = (e) => {
      if (live && e.error !== "no-speech") {
        setEnabled(false);
        toast.error("Speech recognition unavailable");
      }
    };
    rec.onend = () => {
      if (live) setEnabled(false);
    };
    try {
      rec.start();
    } catch {
      toast.error("Could not start captions");
    }
    return () => {
      live = false;
      rec.abort();
    };
  }, [enabled, active, roomId, Speech]);
  return (
    <>
      <button
        type="button"
        className="text-xs border border-indigo-200 px-2 py-2 rounded-xl"
        disabled={!Speech || !active}
        title={
          Speech
            ? "Caption my microphone"
            : "Speech recognition unavailable in this browser"
        }
        onClick={() => {
          if (
            enabled ||
            window.confirm(
              "Caption your microphone? Your browser may process audio remotely. Final text is shared with participants and saved in meeting history. The configured AI provider may process it for minutes. Get consent before starting.",
            )
          )
            setEnabled(!enabled);
        }}
      >
        {enabled && active ? "Stop captions" : "CC"}
      </button>
      {line && (
        <div
          aria-live="polite"
          className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 bg-slate-950 text-white rounded-xl px-5 py-3 max-h-32 overflow-auto"
        >
          {line}
        </div>
      )}
    </>
  );
}
