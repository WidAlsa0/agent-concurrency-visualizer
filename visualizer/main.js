const find = (id) => document.getElementById(id);
const slider = find("position");
const speed = find("speed");
const caption = find("caption");

async function loadEvents(path) {
  // "no-store" skips the browser's saved copy, so a refresh always shows the newest log.
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Could not load ${path} (${response.status})`);
  }
  const text = await response.text();
  return text.trim().split("\n").map((line) => JSON.parse(line));
}

// Says what happened in a plain sentence.
function describe({ type, agent, item, reason, attempt }) {
  switch (type) {
    case "run_started": return "The run starts";
    case "make_started": return `${agent} starts making ${item}`;
    case "wait": return `${agent} is waiting: the buffer is ${reason}`;
    case "put": return `${agent} puts ${item} in the buffer`;
    case "get": return `${agent} takes ${item} from the buffer`;
    case "work_started":
      return attempt === 1 ? `${agent} starts working on ${item}` : `${agent} tries ${item} again`;
    case "attempt_failed": return `${agent}'s attempt at ${item} failed`;
    case "done": return `${agent} finished ${item}`;
    case "failed": return `${agent} gave up on ${item}`;
    case "closed": return "The buffer closes: no more items are coming";
    case "stopped": return `${agent} is finished`;
  }
}

async function start() {
  const events = await loadEvents("run.jsonl");
  addEndTimes(events);
  const player = new Player(buildTimeline(events));
  slider.max = player.end;

  // Each control only tells the player what to do. The next frame shows the result.
  find("play").addEventListener("click", () => player.playOrPause());
  find("restart").addEventListener("click", () => player.restart());
  find("back").addEventListener("click", () => player.back());
  find("next").addEventListener("click", () => player.next());
  slider.addEventListener("input", () => player.seek(Number(slider.value)));

  let previousNow = null;
  let shownCount = 0;  // which event is drawn right now
  let scene = null;

  function frame(now) {
    // Move our clock on, by at most 0.1s in case the tab was hidden.
    if (previousNow !== null) {
      const elapsed = Math.min(0.1, (now - previousNow) / 1000);
      player.advance(elapsed * Number(speed.value));
    }
    previousNow = now;

    const moment = player.moment();
    if (moment.count !== shownCount) {
      const before = buildState(events, moment.count - 1);
      const after = buildState(events, moment.count);
      scene = drawScene(before, after, moment.event);
      shownCount = moment.count;
    }
    animate(scene, moment);

    slider.value = player.screenTime;
    find("play").textContent = player.playing ? "Pause" : "Play";
    caption.textContent =
      `${moment.runTime.toFixed(2)}s: ${describe(moment.event)} (${moment.count} of ${events.length})`;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

// Start with the viewer's own setting, then switch on each click.
let dark = matchMedia("(prefers-color-scheme: dark)").matches;
find("theme").addEventListener("click", () => {
  dark = !dark;
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
});

start().catch((error) => {
  caption.textContent = `Something went wrong: ${error.message}`;
});
