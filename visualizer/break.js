// The four bugs in the Break panel. `key` is the name used in broken_queues.py.
const BUGS = [
  {
    key: "if", label: "if, not while",
    hint: "A woken consumer doesn't look again. Watch for one that takes from an empty buffer.",
  },
  {
    key: "no_lock", label: "No lock",
    hint: "Agents check the buffer, pause, then act. Watch for more items than slots.",
  },
  {
    key: "no_signal", label: "No closing signal",
    hint: "The buffer closes, but nobody wakes the sleepers. Watch who is left at the end.",
  },
  {
    key: "no_limit", label: "No buffer limit",
    hint: "Producers never wait. Watch the line grow, and imagine they never stop.",
  },
];

// `runWith` changes some settings and starts a new run.
// Returns the functions that settings.js uses to keep this panel up to date.
function setUpBreakPanel(runWith) {
  const find = (id) => document.getElementById(id);
  const list = find("bugs");
  const fix = find("fix");
  const buttons = {};
  let setups = null;  // from Python: the settings that make each bug easy to see
  let bug = "";       // the bug in the run on screen, or "" for none
  let message = "Loading...";

  for (const { key, label } of BUGS) {
    const button = document.createElement("button");
    button.textContent = label;
    button.addEventListener("click", () => runWith({ ...setups[key], bug: key }));
    fix.before(button);
    buttons[key] = button;
  }

  // Fix keeps the same settings and the same luck. Only the queue changes.
  fix.addEventListener("click", () => runWith({ bug: "" }));

  find("break").addEventListener("click", () => {
    list.hidden = !list.hidden;
    refresh();
  });

  function refresh() {
    for (const [key, button] of Object.entries(buttons)) {
      button.disabled = setups === null;
      button.classList.toggle("changed", key === bug);
      button.setAttribute("aria-pressed", key === bug);
    }
    fix.disabled = bug === "";

    // While the list is closed, the Break button shows that a bug is still on.
    const open = !list.hidden;
    find("break").classList.toggle("changed", !open && bug !== "");
    find("break").setAttribute("aria-expanded", open);

    const chosen = BUGS.find(({ key }) => key === bug);
    if (chosen) {
      find("bug-note").textContent = open ? chosen.hint : chosen.label;
    } else {
      find("bug-note").textContent = open ? message : "";
    }
    find("bug-note").classList.toggle("closed", !open);
  }
  refresh();

  return {
    ready(newSetups) { setups = newSetups; message = ""; refresh(); },
    showBug(newBug) { bug = newBug; refresh(); },
    problem(text) { message = text; refresh(); },
  };
}
