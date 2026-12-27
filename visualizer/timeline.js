// How long each movement lasts on screen, in seconds.
// The run clock stops while one of these plays.
const MOVE_SECONDS = {
  put: 0.4,             // ball flies to the buffer
  get: 0.4,             // ball flies to a consumer
  attempt_failed: 0.4,  // ball bounces off the paddle
  done: 0.4,            // ball shreds
  failed: 0.8,          // ball drops off the screen
  crashed: 0.6,         // paddle breaks in two
  stopped: 0.3,         // paddle fades out
};

// Gives every event a start time on screen.
function buildTimeline(events) {
  const timeline = [];
  let screenTime = 0;
  let runTime = events[0].time;  // the show opens on the first event

  events.forEach((event, index) => {
    screenTime += event.time - runTime;  // the run clock moves
    runTime = event.time;

    const length = moveLength(event, events[index + 1]);
    const start = screenTime;
    screenTime += length;                // the run clock stands still
    timeline.push({ event: event, count: index + 1, start: start, end: screenTime });
  });
  return timeline;
}

function moveLength(event, next) {
  // After the last attempt the ball drops, so it shouldn't bounce first.
  if (event.type === "attempt_failed" && next && next.type === "failed" && next.agent === event.agent) {
    return 0;
  }
  return MOVE_SECONDS[event.type] ?? 0;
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
  };
}
