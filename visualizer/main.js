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

function describe(event) {
  const parts = [event.agent, event.type, event.item, event.reason];
  return parts.filter((part) => part !== undefined).join("  ");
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
      `Event ${moment.count} of ${events.length}, run clock ${moment.runTime.toFixed(2)}s: ${describe(moment.event)}`;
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
