// Notes on each event when that agent's next event happens.
// For make_started and work_started, that is when the job ends.
// After a crash some jobs never end, so their time is Infinity.
function addEndTimes(events) {
  const nextTime = {};
  for (const event of [...events].reverse()) {
    event.endTime = nextTime[event.agent] ?? Infinity;
    nextTime[event.agent] = event.time;
  }
}

// Works out what the situation was after the first `count` events.
function buildState(events, count) {
  const state = { capacity: 0, limited: true, closed: false, buffer: [], agents: {}, made: 0, done: 0, failed: 0 };
  for (const event of events.slice(0, count)) {
    applyEvent(state, event);
  }
  return state;
}

// Changes the state to include one more event.
function applyEvent(state, event) {
  const agent = state.agents[event.agent];
  if (agent) trackIdleTime(agent, event);

  switch (event.type) {
    case "run_started":
      state.capacity = event.settings.capacity;
      state.limited = event.settings.bug !== "no_limit";
      addAgents(state, "producer", "P", event.settings.producers);
      addAgents(state, "consumer", "C", event.settings.consumers);
      break;
    case "make_started":
      agent.status = "making";
      agent.item = event.item;
      agent.startTime = event.time;
      agent.endTime = event.endTime;
      break;
    case "wait":
      if (agent.status === "making") state.made += 1;
      agent.status = "waiting";
      break;
    case "put":
      if (agent.status === "making") state.made += 1;
      state.buffer.push(event.item);
      agent.status = "ready";
      agent.item = null;
      break;
    case "get":
      const front = state.buffer.shift();
      if (front !== event.item) {
        throw new Error(`Event ${event.seq}: the log says ${event.item} left, but ${front} was at the front`);
      }
      agent.status = "ready";
      agent.item = event.item;
      break;
    case "work_started":
      agent.status = "working";
      agent.startTime = event.time;
      agent.endTime = event.endTime;
      break;
    case "attempt_failed":
      agent.status = "attempt failed";
      break;
    case "done":
      state.done += 1;
      agent.status = "ready";
      agent.item = null;
      break;
    case "failed":
      state.failed += 1;
      agent.status = "failed";
      agent.item = null;
      break;
    case "closed":
      state.closed = true;
      break;
    case "crashed":
      agent.status = "crashed";
      break;
    case "stuck":
      break;  // nobody changes: they all just keep waiting
    case "stopped":
      agent.status = "stopped";
      break;
    default:
      throw new Error(`Event ${event.seq} has an unknown type: ${event.type}`);
  }

  if (event.depth !== undefined && event.depth !== state.buffer.length) {
    throw new Error(
      `Event ${event.seq}: the log says depth ${event.depth}, but we have ${state.buffer.length}`
    );
  }
}

// A wait lasts from an agent's first "wait" until it does anything else.
function trackIdleTime(agent, event) {
  if (event.type === "wait") {
    agent.waitingSince ??= event.time;  // keep the first one if it waits twice
  } else if (agent.waitingSince !== null) {
    agent.idle += event.time - agent.waitingSince;
    agent.waitingSince = null;
  }
}

// Idle time so far, including a wait that isn't over yet.
function idleTime(agent, runTime) {
  const current = agent.waitingSince === null ? 0 : runTime - agent.waitingSince;
  return agent.idle + current;
}

// True when a bug let in more items than the buffer has room for.
function isOverfull(state) {
  return state.limited && state.buffer.length > state.capacity;
}

// Items finished per second so far.
function throughput(state, runTime) {
  return runTime > 0 ? state.done / runTime : 0;
}

function addAgents(state, role, letter, howMany) {
  for (let n = 1; n <= howMany; n++) {
    state.agents[`${letter}${n}`] = { role: role, status: "ready", item: null, idle: 0, waitingSince: null };
  }
}
