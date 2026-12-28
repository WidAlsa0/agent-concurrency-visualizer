// Notes on each event when that agent's next event happens.
// For write_started and review_started, that is when the job ends.
function addEndTimes(events) {
  const nextTime = {};
  for (const event of [...events].reverse()) {
    event.endTime = nextTime[event.agent] ?? Infinity;
    nextTime[event.agent] = event.time;
  }
}

// Works out what the situation was after the first `count` events.
function buildState(events, count) {
  const state = {
    agents: {},
    buffers: {},      // "drafts" and "revisions", each with its items and capacity
    papers: {},       // for each term: the latest text, who wrote it, and its review
    lastReview: null, // the term that was reviewed last
    approved: 0, sentBack: 0, dropped: 0,
    cost: null,       // dollars so far, or null for fake agents
  };
  for (const event of events.slice(0, count)) {
    applyEvent(state, event);
  }
  return state;
}

// Changes the state to include one more event.
function applyEvent(state, event) {
  const agent = state.agents[event.agent];
  const paper = state.papers[event.item];
  if (agent) trackIdleTime(agent, event);
  if (event.cost !== undefined) state.cost = event.cost;

  switch (event.type) {
    case "run_started":
      state.buffers.drafts = { items: [], capacity: event.settings.drafts_capacity };
      state.buffers.revisions = { items: [], capacity: event.settings.revisions_capacity };
      addAgents(state, "writer", "W", event.settings.writers);
      addAgents(state, "reviewer", "R", event.settings.reviewers);
      break;
    case "write_started":
      startJob(agent, event);
      if (event.draft === 1) state.papers[event.item] = { status: "new" };
      state.papers[event.item].writer = event.agent;
      break;
    case "written":
      agent.status = "ready";
      state.papers[event.item] = { status: "written", writer: event.agent, author: event.agent, draft: event.draft, text: event.text };
      break;
    case "wait":
      agent.status = "waiting";
      break;
    case "put":
      state.buffers[event.buffer].items.push(event.item);
      agent.status = "ready";
      agent.item = null;
      if (event.buffer === "revisions") state.sentBack += 1;
      break;
    case "get":
      const front = state.buffers[event.buffer].items.shift();
      if (front !== event.item) {
        throw new Error(`Event ${event.seq}: the log says ${event.item} left, but ${front} was at the front`);
      }
      agent.status = "ready";
      agent.item = event.item;
      break;
    case "review_started":
      startJob(agent, event);
      break;
    case "approved":
    case "rejected":
      agent.status = "ready";
      Object.assign(paper, { status: event.type, reviewer: event.agent, note: event.note });
      state.lastReview = event.item;
      if (event.type === "approved") {
        agent.item = null;
        state.approved += 1;
      }
      break;
    case "dropped":
      agent.item = null;
      state.dropped += 1;
      break;
    case "closed":
      break;
    case "stopped":
      agent.status = "stopped";
      break;
    default:
      throw new Error(`Event ${event.seq} has an unknown type: ${event.type}`);
  }

  if (event.buffer && event.depth !== state.buffers[event.buffer].items.length) {
    throw new Error(`Event ${event.seq}: the log and the page disagree about the ${event.buffer} buffer`);
  }
}

function startJob(agent, event) {
  agent.status = "working";
  agent.item = event.item;
  agent.startTime = event.time;
  agent.endTime = event.endTime;
}

// A wait lasts from an agent's first "wait" until it does anything else.
function trackIdleTime(agent, event) {
  if (event.type === "wait") {
    agent.waitingSince ??= event.time;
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

function addAgents(state, role, letter, howMany) {
  for (let n = 1; n <= howMany; n++) {
    state.agents[`${letter}${n}`] = { role: role, status: "ready", item: null, idle: 0, waitingSince: null };
  }
}
