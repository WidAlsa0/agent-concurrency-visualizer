// What the panel offers. `key` is the name used by ReviewSettings in run_review.py.
const CHOICES = [
  { key: "writers", label: "Writers", min: 1, max: 5, step: 1 },
  { key: "reviewers", label: "Reviewers", min: 1, max: 5, step: 1 },
  { key: "drafts_capacity", label: "Draft slots", min: 1, max: 3, step: 1 },
  { key: "revisions_capacity", label: "Revision slots", min: 1, max: 3, step: 1 },
  { key: "terms", label: "Terms", min: 1, max: 12, step: 1 },
  { key: "rejection_rate", label: "Rejection rate", min: 0, max: 1, step: 0.1 },
  { key: "max_reviews", label: "Max reviews", min: 1, max: 5, step: 1 },
];

// `current` is the settings of the run on screen.
// `showRun` is called with the events of each new run.
function setUpSettings(current, showRun) {
  const find = (id) => document.getElementById(id);
  const runButton = find("run");
  const shuffleButton = find("shuffle");
  const wanted = { ...current };  // what the panel says, until Run is pressed

  const updates = CHOICES.map((choice) => addChoice(find("choices"), choice, wanted, refresh));

  function refresh() {
    updates.forEach((update) => update());
    const changed = CHOICES.some(({ key }) => wanted[key] !== current[key]);
    runButton.classList.toggle("changed", changed);
  }
  refresh();

  find("gear").addEventListener("click", () => {
    const panel = find("settings");
    panel.hidden = !panel.hidden;
    find("gear").setAttribute("aria-expanded", !panel.hidden);
  });

  // Python runs in a worker: we send it settings, and it sends back events.
  const worker = new Worker("python-worker.js", { type: "module" });

  function run() {
    runButton.disabled = shuffleButton.disabled = true;
    worker.postMessage(wanted);
  }

  function problem(message) {
    find("problem").textContent = `Python problem: ${message}`;
    runButton.textContent = "Run";
  }

  worker.addEventListener("message", ({ data }) => {
    if (data.type === "error") {
      problem(data.message);
      return;
    }
    if (data.type === "events") {
      Object.assign(current, data.events[0].settings);
      refresh();
      showRun(data.events);
    }
    runButton.textContent = "Run";
    runButton.disabled = shuffleButton.disabled = false;
  });
  worker.addEventListener("error", () => problem("could not load it. Are you online?"));

  runButton.addEventListener("click", run);
  shuffleButton.addEventListener("click", () => {
    wanted.seed = Math.floor(Math.random() * 1000000);
    run();
  });
}

// Builds one row: a label, a minus button, the value and a plus button.
function addChoice(parent, { key, label, min, max, step }, wanted, refresh) {
  const row = document.createElement("div");
  row.className = "choice";
  row.innerHTML = `
    <span>${label}</span>
    <button aria-label="Less: ${label}">-</button>
    <output></output>
    <button aria-label="More: ${label}">+</button>`;
  parent.append(row);

  const [minus, plus] = row.querySelectorAll("button");
  const value = row.querySelector("output");

  function change(amount) {
    const next = Math.min(max, Math.max(min, wanted[key] + amount));
    wanted[key] = Math.round(next * 10) / 10;  // avoids 0.30000000000000004
    refresh();
  }
  minus.addEventListener("click", () => change(-step));
  plus.addEventListener("click", () => change(step));

  // Shows the value, and turns off a button that can't go further.
  return () => {
    value.textContent = key === "rejection_rate" ? `${Math.round(wanted[key] * 100)}%` : wanted[key];
    minus.disabled = wanted[key] <= min;
    plus.disabled = wanted[key] >= max;
  };
}
