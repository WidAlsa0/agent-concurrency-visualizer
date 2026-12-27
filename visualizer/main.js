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

// Says what happened in a plain sentence. `state` is how things are after the event.
function describe({ type, agent, item, reason, attempt, error }, state) {
  switch (type) {
    case "run_started": return "The run starts";
    case "make_started": return `${agent} starts making ${item}`;
    case "wait": return `${agent} is waiting: the buffer is ${reason}`;
    case "put":
      return isOverfull(state) ? `${agent} puts ${item} in the buffer, past its limit` : `${agent} puts ${item} in the buffer`;
    case "get": return `${agent} takes ${item} from the buffer`;
    case "work_started":
      return attempt === 1 ? `${agent} starts working on ${item}` : `${agent} tries ${item} again`;
    case "attempt_failed": return `${agent}'s attempt at ${item} failed`;
    case "done": return `${agent} finished ${item}`;
    case "failed": return `${agent} gave up on ${item}`;
    case "closed": return "The buffer closes: no more items are coming";
    case "crashed":
      return error === "IndexError" ? `${agent} crashed: it took from an empty buffer` : `${agent} crashed: ${error}`;
    case "stuck": return `Stuck: nobody will ever wake ${waitingAgents(state)}`;
    case "stopped": return `${agent} is finished`;
  }
}

// The names of everyone who is waiting, such as "C2 and C3".
function waitingAgents(state) {
  const names = Object.keys(state.agents).filter((name) => state.agents[name].status === "waiting");
  return new Intl.ListFormat("en").format(names);
}

let show = null;  // the run on screen: its events, player and drawing

function showRun(events) {
  addEndTimes(events);
  const player = new Player(buildTimeline(events));
  slider.max = player.end;
  show = { events: events, player: player, count: 0, scene: null };
}

// Each control only tells the player what to do. The next frame shows the result.
find("play").addEventListener("click", () => show.player.playOrPause());
find("restart").addEventListener("click", () => show.player.restart());
find("back").addEventListener("click", () => show.player.back());
find("next").addEventListener("click", () => show.player.next());
slider.addEventListener("input", () => show.player.seek(Number(slider.value)));

let previousNow = null;

function frame(now) {
  const { events, player } = show;

  // Move our clock on, by at most 0.1s in case the tab was hidden.
  if (previousNow !== null) {
    const elapsed = Math.min(0.1, (now - previousNow) / 1000);
    player.advance(elapsed * Number(speed.value));
  }
  previousNow = now;

  const moment = player.moment();
  if (moment.count !== show.count) {
    const before = buildState(events, moment.count - 1);
    const after = buildState(events, moment.count);
    show.scene = drawScene(before, after, moment.event);
    show.count = moment.count;  // which event is drawn right now
  }
  animate(show.scene, moment);

  slider.value = player.screenTime;
  find("play").textContent = player.playing ? "Pause" : "Play";
  caption.textContent =
    `${moment.runTime.toFixed(2)}s: ${describe(moment.event, show.scene.state)} (${moment.count} of ${events.length})`;
  requestAnimationFrame(frame);
}

// Open with the saved run, so there is something to watch while Python loads.
async function start() {
  const events = await loadEvents("run.jsonl");
  showRun(events);
  requestAnimationFrame(frame);
  setUpSettings({ ...events[0].settings }, showRun);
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
