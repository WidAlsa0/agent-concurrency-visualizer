const PRODUCER_X = 170;
const BUFFER_X = 400;
const CONSUMER_X = 630;
const TOP = 50;       // the area for agents starts here
const HEIGHT = 240;   // and is this tall
const MIDDLE = TOP + HEIGHT / 2;
const BOTTOM = 370;   // just below the visible area
const BALL_RADIUS = 5;
const PIECES = 8;     // how many pieces a shredded item breaks into

const stage = document.getElementById("stage");

// ---------- Where things go ----------

function agentPosition(state, name) {
  const role = state.agents[name].role;
  const team = Object.keys(state.agents).filter((other) => state.agents[other].role === role);
  const space = HEIGHT / team.length;
  return {
    x: role === "producer" ? PRODUCER_X : CONSUMER_X,
    y: TOP + (team.indexOf(name) + 0.5) * space,
    inward: role === "producer" ? 1 : -1,  // the direction of the buffer
    paddleHeight: Math.min(36, space * 0.7),
  };
}

// Slot 0 is the front of the line, so it goes on the right, by the consumers.
// Extra items continue to the left of the slots, and everything shrinks if it gets crowded.
function slotPosition(state, index) {
  const items = state.buffer.length;
  const slots = state.limited ? state.capacity : Math.max(8, items);
  const width = Math.min(46, 160 / (Math.max(slots, items) - slots / 2));
  const rightEdge = BUFFER_X + (width * slots) / 2;
  return { x: rightEdge - (index + 0.5) * width, y: MIDDLE, width: width };
}

// Finds the place of every item: beside an agent, or in a slot.
function itemPositions(state) {
  const positions = {};
  for (const [name, agent] of Object.entries(state.agents)) {
    if (agent.item) {
      const { x, y, inward } = agentPosition(state, name);
      positions[agent.item] = { x: x + inward * 22, y: y, exists: agent.status !== "making" };
    }
  }
  state.buffer.forEach((item, index) => {
    const { x, y, width } = slotPosition(state, index);
    positions[item] = { x: x, y: y, exists: true, space: width };
  });
  return positions;
}

// ---------- Drawing one event ----------

// Makes one SVG shape and puts it inside `parent`.
function addShape(parent, tag, attributes, text = "") {
  const shape = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) {
    shape.setAttribute(name, value);
  }
  shape.textContent = text;
  parent.append(shape);
  return shape;
}

// Draws everything for one event, and returns the shapes that `animate` will move.
function drawScene(before, after, event) {
  stage.replaceChildren();  // remove the old picture
  const rate = drawWords(after);
  drawSlots(after);
  return {
    state: after,
    rate: rate,
    paddles: drawPaddles(after),
    balls: drawBalls(before, after),
    pieces: event.type === "done" ? drawPieces(before, event) : [],
  };
}

function drawWords(state) {
  const items = state.buffer.length;
  const count = state.limited ? `${items} of ${state.capacity}` : `${items}, no limit`;
  const buffer = state.closed ? `BUFFER, CLOSED (${count})` : `BUFFER (${count})`;
  addShape(stage, "text", { x: PRODUCER_X, y: 24, class: "heading" }, "PRODUCERS");
  addShape(stage, "text", { x: BUFFER_X, y: 24, class: "heading" }, buffer);
  addShape(stage, "text", { x: CONSUMER_X, y: 24, class: "heading" }, "CONSUMERS");

  drawCount(-108, "produced", state.made);
  drawCount(-36, "completed", state.done);
  drawCount(36, "failed", state.failed);
  return drawCount(108, "throughput", "");  // `animate` fills this one in
}

function drawCount(offset, label, value) {
  addShape(stage, "text", { x: BUFFER_X + offset, y: 336, class: "count-label" }, label);
  return addShape(stage, "text", { x: BUFFER_X + offset, y: 322, class: "count" }, value);
}

// Draws [ ] around each slot. Without a limit, there are no slots.
function drawSlots(state) {
  if (!state.limited) return;
  const top = MIDDLE - 11;
  const bottom = MIDDLE + 11;
  for (let i = 0; i < state.capacity; i++) {
    const { x, width } = slotPosition(state, i);
    const left = x - width / 2 + 2;
    const right = x + width / 2 - 2;
    addShape(stage, "path", {
      d: `M ${left + 4} ${top} H ${left} V ${bottom} H ${left + 4}
          M ${right - 4} ${top} H ${right} V ${bottom} H ${right - 4}`,
      class: "slot",
    });
  }
}

function drawPaddles(state) {
  return Object.entries(state.agents).map(([name, agent]) => {
    const { x, y, inward, paddleHeight } = agentPosition(state, name);
    addShape(stage, "text", { x: x - inward * 16, y: y + 4, class: agent.role }, name);
    const idle = addShape(stage, "text", { x: x - inward * 16, y: y + 19, class: `${agent.role} idle` });
    if (agent.status === "crashed") {
      return { halves: drawBrokenPaddle(x, y, paddleHeight), name: name, agent: agent, idle: idle };
    }
    const shape = addShape(stage, "rect", {
      x: x - 5, y: y - paddleHeight / 2, width: 10, height: paddleHeight, rx: 2,
      class: agent.status === "failed" ? "hollow" : "paddle",
    });
    return { shape: shape, name: name, agent: agent, idle: idle };
  });
}

// Two halves with jagged ends. `animate` pushes them apart.
function drawBrokenPaddle(x, y, height) {
  const half = height / 2;
  return [
    { shape: addShape(stage, "path", { d: `M -5 ${-half} h 10 V -1 l -3 -3 l -3 4 l -4 -4 z` }), x: x, y: y, side: -1 },
    { shape: addShape(stage, "path", { d: `M -5 ${half} h 10 V -1 l -3 -3 l -3 4 l -4 -4 z` }), x: x, y: y, side: 1 },
  ];
}

// Each ball remembers where it was before the event and where it is after it.
function drawBalls(before, after) {
  const from = itemPositions(before);
  const to = itemPositions(after);
  const balls = [];

  for (const item of Object.keys({ ...from, ...to })) {
    const exists = to[item] ? to[item].exists : from[item].exists;
    if (!exists) continue;  // still being made
    const shape = addShape(stage, "g", {});
    const space = to[item]?.space ?? 46;  // less in a crowded buffer
    addShape(shape, "circle", { r: Math.min(BALL_RADIUS, space * 0.4) });
    if (space >= 30) addShape(shape, "text", { y: 21, class: "item-name" }, item);
    balls.push({ shape: shape, item: item, from: from[item] ?? to[item], to: to[item] });
  }
  return balls;
}

// Small squares, stacked where the finished item was.
function drawPieces(before, event) {
  const { x, y } = itemPositions(before)[event.item];
  const pieces = [];
  for (let i = 0; i < PIECES; i++) {
    const shape = addShape(stage, "rect", { x: -1.5, y: -1.5, width: 3, height: 3 });
    pieces.push({ shape: shape, x: x, y: y, angle: (i / PIECES) * 2 * Math.PI });
  }
  return pieces;
}

// ---------- Moving things, once per frame ----------

function moveTo(shape, x, y) {
  shape.setAttribute("transform", `translate(${x}, ${y})`);
}

function animate(scene, moment) {
  scene.rate.textContent = `${throughput(scene.state, moment.runTime).toFixed(1)}/s`;

  // Stuck agents wait forever, so they keep shaking after the run has ended.
  const shakeTime = moment.event.type === "stuck" ? performance.now() / 1000 : moment.screenTime;

  for (const { shape, halves, name, agent, idle } of scene.paddles) {
    if (halves) {
      idle.textContent = "crashed";
      halves.forEach((half) => breakApart(half, moment));
      continue;
    }
    idle.textContent = `idle ${idleTime(agent, moment.runTime).toFixed(1)}s`;
    const shake = agent.status === "waiting" ? 3 * Math.sin(shakeTime * 12) : 0;
    moveTo(shape, 0, shake);
    shape.setAttribute("opacity", paddleOpacity(name, agent, moment));
  }

  for (const ball of scene.balls) {
    placeBall(ball, moment);
  }

  for (const { shape, x, y, angle } of scene.pieces) {
    const distance = 3 + 14 * moment.progress;
    moveTo(shape, x + Math.cos(angle) * distance, y + Math.sin(angle) * distance);
    shape.setAttribute("opacity", 1 - moment.progress);
  }
}

// The halves of a crashed paddle move and tilt away from each other.
function breakApart({ shape, x, y, side }, { event, progress }) {
  const amount = event.type === "crashed" ? progress : 1;
  shape.setAttribute("transform", `translate(${x + 3 * side * amount}, ${y + 4 * side * amount}) rotate(${15 * side * amount})`);
}

function placeBall({ shape, item, from, to }, { event, progress }) {
  // The item has left the state, so this event finished it.
  if (!to) {
    if (event.type === "failed") {
      moveTo(shape, from.x - 60 * progress, from.y + (BOTTOM - from.y) * progress ** 2);
    } else {
      shape.setAttribute("opacity", 0);  // done: the pieces take its place
    }
    return;
  }

  let x = from.x + (to.x - from.x) * progress;
  let y = from.y + (to.y - from.y) * progress;

  if (event.type === "attempt_failed" && event.item === item) {
    const bounce = Math.sin(progress * Math.PI);  // 0, up to 1, back to 0
    x -= 36 * bounce;
    y -= 12 * bounce;
  }
  moveTo(shape, x, y);
}

// Faint when a job starts, solid by the time it ends.
function paddleOpacity(name, agent, moment) {
  if (agent.status === "stopped") {
    return moment.event.agent === name ? 1 - moment.progress : 0;
  }
  if (agent.status !== "making" && agent.status !== "working") {
    return 1;
  }
  const length = agent.endTime - agent.startTime;
  const progress = length > 0 ? (moment.runTime - agent.startTime) / length : 1;
  return 0.2 + 0.8 * Math.min(1, progress);
}
