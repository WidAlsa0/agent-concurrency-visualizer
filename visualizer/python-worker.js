// Runs the real Python code from the simulation folder, away from the page,
// so the animation never freezes while Python loads or works.
import { loadPyodide } from "https://cdn.jsdelivr.net/npm/pyodide@314.0.8/pyodide.mjs";

const FILES = ["bounded_queue.py", "broken_queues.py", "agents.py", "event_log.py", "run_agents.py", "virtual_time.py"];

async function preparePython() {
  const python = await loadPyodide();
  for (const file of FILES) {
    const response = await fetch(`../simulation/${file}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`could not load simulation/${file}`);
    python.FS.writeFile(file, await response.text());
  }
  // Pyodide has an event loop of its own. We set it aside so ours can run.
  python.runPython(`
import asyncio, json, os, sys
asyncio._set_running_loop(None)
sys.path.insert(0, os.getcwd())
from broken_queues import SETUPS
from virtual_time import run_from_json
`);
  return python;
}

const ready = preparePython();
ready.then(
  (python) => postMessage({ type: "ready", setups: JSON.parse(python.runPython("json.dumps(SETUPS)")) }),
  (error) => postMessage({ type: "error", message: error.message })
);

// The page sends settings, and we send back the events of a new run.
onmessage = async (message) => {
  try {
    const runFromJson = (await ready).globals.get("run_from_json");
    postMessage({ type: "events", events: JSON.parse(runFromJson(JSON.stringify(message.data))) });
  } catch (error) {
    postMessage({ type: "error", message: error.message });
  }
};
