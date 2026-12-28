// How long each event lasts on screen, in seconds. The run clock stops meanwhile.
const EVENT_SECONDS = {
  put: 0.6,       // ball flies to a buffer
  get: 0.6,       // ball flies to an agent
  approved: 0.7,  // ball breaks apart
  rejected: 5,    // everything stands still, so there is time to read
  dropped: 0.8,   // ball drops off the screen
  stopped: 0.2,   // paddle fades out
};
const TOO_LONG_SECONDS = 2.5;  // for a draft that our own code rejected, which has a short note

function eventSeconds(event, previous) {
  // Asking the AI always costs something, so if the cost didn't change, our code said no.
  const wasFree = event.cost !== undefined && event.cost === previous?.cost;
  if (event.type === "rejected" && wasFree) return TOO_LONG_SECONDS;
  return EVENT_SECONDS[event.type] ?? 0;
}

// Gives every event a start and an end on screen.
function buildTimeline(events) {
  let screenTime = 0;
  let runTime = events[0].time;

  return events.map((event, index) => {
    screenTime += event.time - runTime;  // the run clock moves
    runTime = event.time;
    const start = screenTime;
    screenTime += eventSeconds(event, events[index - 1]);  // the run clock stands still
    return { event: event, count: index + 1, start: start, end: screenTime };
  });
}

// Works out what is happening at one moment of screen time.
// Several events can share a start, so `stopAt` can say which one to stop at.
function momentAt(timeline, screenTime, stopAt = null) {
  const current = timeline.findLast(
    (entry) => entry.start <= screenTime && (stopAt === null || entry.count <= stopAt)
  );
  const moving = screenTime < current.end;

  return {
    event: current.event,
    count: current.count,
    progress: moving ? (screenTime - current.start) / (current.end - current.start) : 1,
    runTime: current.event.time + (moving ? 0 : screenTime - current.end),
    screenTime: screenTime,
    holding: moving && current.event.type === "rejected",
    timeLeft: Math.max(0, current.end - screenTime),
  };
}
