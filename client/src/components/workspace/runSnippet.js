// No same-origin permission. The worker inherits the frame's restrictive network policy.
function collect() {
  const result = [],
    send = postMessage.bind(self);
  for (const type of ["log", "error", "info", "warn"])
    console[type] = (...args) => {
      if (result.length < 80)
        result.push({
          type,
          text: args
            .map((x) => (typeof x === "object" ? JSON.stringify(x) : String(x)))
            .join(" ")
            .slice(0, 1500),
        });
    };
  self.onmessage = ({ data }) => {
    try {
      Function('"use strict";\n' + data)();
    } catch (e) {
      console.error(e.message);
    }
    send(
      result.length
        ? result
        : [{ type: "info", text: "Finished with no output." }],
    );
  };
}
function isolate() {
  window.onmessage = ({ data, source }) => {
    if (source !== parent) return;
    const url = URL.createObjectURL(
      new Blob([data.worker], { type: "text/javascript" }),
    );
    const worker = new Worker(url);
    function done(logs) {
      worker.terminate();
      URL.revokeObjectURL(url);
      parent.postMessage(logs, "*");
    }
    worker.onmessage = (e) => done(e.data);
    worker.onerror = () => done([{ type: "error", text: "Execution failed." }]);
    worker.postMessage(data.code);
    setTimeout(
      () => done([{ type: "error", text: "Execution timed out." }]),
      2000,
    );
  };
}
export function runSnippet(code) {
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.hidden = true;
    frame.setAttribute("sandbox", "allow-scripts");
    frame.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'"><script>(${isolate.toString()})()</script>`;
    const timeout = setTimeout(
      () => finish([{ type: "error", text: "Execution timed out." }]),
      3100,
    );
    function finish(rows) {
      clearTimeout(timeout);
      window.removeEventListener("message", receive);
      frame.remove();
      resolve(rows);
    }
    function receive(e) {
      if (e.source !== frame.contentWindow || !Array.isArray(e.data)) return;
      finish(
        e.data
          .slice(0, 80)
          .map((row) => ({
            type: ["error", "info", "log"].includes(row?.type)
              ? row.type
              : "log",
            text: typeof row?.text === "string" ? row.text.slice(0, 1500) : "",
          })),
      );
    }
    window.addEventListener("message", receive);
    frame.onload = () =>
      frame.contentWindow.postMessage(
        { code, worker: "(" + collect.toString() + ")()" },
        "*",
      );
    document.body.appendChild(frame);
  });
}
