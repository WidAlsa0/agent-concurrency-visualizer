const find = (id) => document.getElementById(id);
const slider = find("position");
const speed = find("speed");
const caption = find("caption");

async function loadEvents(path) {
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Could not load ${path} (${response.status})`);
  }
  const text = await response.text();
  return text.trim().split("\n").map((line) => JSON.parse(line));
}

// Says what happened in a plain sentence.
function describe({ type, agent, item, buffer, reason, draft }) {
  switch (type) {
    case "run_started": return "The run starts";
    case "write_started": return draft === 1 ? `${agent} starts writing about ${item}` : `${agent} starts rewriting ${item}`;
    case "written": return `${agent} finished draft ${draft} of ${item}`;
    case "wait": return `${agent} is waiting: the ${buffer} buffer is ${reason}`;
    case "put": return `${agent} puts ${item} in the ${buffer} buffer`;
    case "get": return `${agent} takes ${item} from the ${buffer} buffer`;
    case "review_started": return `${agent} starts reviewing ${item}`;
    case "approved": return `${agent} approves ${item}`;
    case "rejected": return `${agent} rejects ${item}`;
    case "dropped": return `${agent} drops ${item}: it was rejected ${draft} times`;
    case "closed": return `Every draft is settled, so the ${buffer} buffer closes`;
    case "stopped": return `${agent} is finished`;
  }
}

let show = null;    // the run on screen: its events and its player
let chosen = null;  // the term whose ball was clicked, or null

function showRun(events) {
  addEndTimes(events);
  const player = new Player(buildTimeline(events));
  slider.max = player.end;
  show = { events: events, player: player, count: 0, before: null, after: null };
  chosen = null;
}

// The two runs you can switch between: a recording of real AI agents, and the latest fake run.
const runs = {};

function showSource(source) {
  showRun(runs[source]);
  for (const button of document.querySelectorAll("#source button")) {
    const shown = button.dataset.source === source;
    button.classList.toggle("shown", shown);
    button.setAttribute("aria-pressed", shown);
  }
  // Settings only work for fake agents, because a recording can't change.
  find("gear").classList.toggle("unused", source === "real");
  if (source === "real") {
    find("settings").hidden = true;
    find("gear").setAttribute("aria-expanded", false);
  }
}
find("source").addEventListener("click", ({ target }) => {
  if (target.dataset.source && show) showSource(target.dataset.source);
});

// Every control goes back to following the reviews, then tells the player what to do.
function control(id, eventName, action) {
  find(id).addEventListener(eventName, () => {
    chosen = null;
    action(show.player);
  });
}
control("play", "click", (player) => player.playOrPause());
control("restart", "click", (player) => player.restart());
control("back", "click", (player) => player.back());
control("position", "input", (player) => player.seek(Number(slider.value)));
control("next", "click", (player) => {
  const moment = player.moment();
  if (moment.holding) player.screenTime += moment.timeLeft;  // no need to wait
  player.next();
});

// Clicking a ball pauses the run and shows that draft.
// The picture is redrawn all the time, so we listen on the whole stage, not on each ball.
stage.addEventListener("pointerdown", (event) => {
  const ball = event.target.closest(".ball");
  if (!ball) return;
  chosen = ball.dataset.item;
  show.player.playing = false;
});

// How far to move on. A pause for reading takes the same time at any speed, except Fast skips it.
function timeToMove(elapsed, moment) {
  const isFast = Number(speed.value) >= 2;
  if (!moment.holding) return elapsed * Number(speed.value);
  return isFast ? moment.timeLeft + 0.001 : elapsed;
}

let previousNow = null;

function frame(now) {
  const { events, player } = show;

  // Move our clock on, by at most 0.1s in case the tab was hidden.
  if (previousNow !== null) {
    const elapsed = Math.min(0.1, (now - previousNow) / 1000);
    player.advance(timeToMove(elapsed, player.moment()));
  }
  previousNow = now;

  const moment = player.moment();
  if (moment.count !== show.count) {
    show.before = buildState(events, moment.count - 1);
    show.after = buildState(events, moment.count);
    show.count = moment.count;
  }
  draw(show.before, show.after, moment);
  showDraft(show.after, chosen, moment);

  slider.value = player.screenTime;
  find("play").textContent = player.playing ? "Pause" : "Play";
  caption.textContent =
    `${moment.runTime.toFixed(2)}s: ${describe(moment.event)} (${moment.count} of ${events.length})`;
  requestAnimationFrame(frame);
}

// Open with the recording. The fake run is a saved one, until the viewer presses Run.
async function start() {
  runs.real = await loadEvents("real_run.jsonl");
  runs.fake = await loadEvents("run.jsonl");
  showSource("real");
  requestAnimationFrame(frame);
  setUpSettings({ ...runs.fake[0].settings }, (events) => {
    runs.fake = events;
    showSource("fake");
  });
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
