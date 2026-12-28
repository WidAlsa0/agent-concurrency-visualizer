// Runs the real Python code, away from the page, so the animation never freezes.
import { loadPyodide } from "https://cdn.jsdelivr.net/npm/pyodide@314.0.8/pyodide.mjs";

const FILES = {
  simulation: ["bounded_queue.py", "broken_queues.py", "agents.py", "event_log.py", "run_agents.py", "virtual_time.py"],
  review_loop: ["find_simulation.py", "two_buffers.py", "review_agents.py", "fake_ai.py", "run_review.py"],
};

async function preparePython() {
  const python = await loadPyodide();
  for (const [folder, files] of Object.entries(FILES)) {
    for (const file of files) {
      const response = await fetch(`../${folder}/${file}`, { cache: "no-store" });
      if (!response.ok) throw new Error(`could not load ${folder}/${file}`);
      python.FS.writeFile(file, await response.text());
    }
  }
  // Pyodide has an event loop of its own. We set it aside so ours can run.
  python.runPython(`
import asyncio, json, os, sys
asyncio._set_running_loop(None)
sys.path.insert(0, os.getcwd())
from run_review import ReviewSettings, run_virtually

def run_from_json(text):
    return json.dumps(run_virtually(ReviewSettings(**json.loads(text))))
`);
  return python;
}

const ready = preparePython();
ready.then(
  () => postMessage({ type: "ready" }),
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
