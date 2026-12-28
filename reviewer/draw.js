const WRITER_X = 170;
const BUFFER_X = 400;
const REVIEWER_X = 630;
const TOP = 50;       // the area for agents starts here
const HEIGHT = 240;   // and is this tall
const BUFFER_Y = { drafts: 112, revisions: 232 };
const BOTTOM = 370;   // just below the visible area
const FADED = 0.22;   // for everything else, while you read a rejection
const PIECES = 8;     // how many pieces an approved draft breaks into

const stage = document.getElementById("stage");

// ---------- Where things go ----------

function agentPosition(state, name) {
  const role = state.agents[name].role;
  const team = Object.keys(state.agents).filter((other) => state.agents[other].role === role);
  const space = HEIGHT / team.length;
  return {
    x: role === "writer" ? WRITER_X : REVIEWER_X,
    y: TOP + (team.indexOf(name) + 0.5) * space,
    inward: role === "writer" ? 1 : -1,  // the direction of the buffers
    paddleHeight: Math.min(36, space * 0.7),
  };
}

function slotWidth(capacity) {
  return Math.min(96, 250 / capacity);
}

// Slot 0 is the front of the line: on the right for drafts, and on the left for revisions.
function slotPosition(state, buffer, index) {
  const { capacity } = state.buffers[buffer];
  const width = slotWidth(capacity);
  const fromMiddle = ((capacity - 1) / 2 - index) * width;
  return { x: BUFFER_X + (buffer === "drafts" ? fromMiddle : -fromMiddle), y: BUFFER_Y[buffer] };
}

// Finds the place of every draft: beside an agent, or in a slot.
function ballPositions(state) {
  const positions = {};
  for (const [name, agent] of Object.entries(state.agents)) {
    if (agent.item) {
      const { x, y, inward } = agentPosition(state, name);
      positions[agent.item] = { x: x + inward * 22, y: y, side: inward, space: 84 };
    }
  }
  for (const [buffer, { items, capacity }] of Object.entries(state.buffers)) {
    items.forEach((item, index) => {
      positions[item] = { ...slotPosition(state, buffer, index), side: 0, space: slotWidth(capacity) };
    });
  }
  return positions;
}

// ---------- Drawing ----------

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

// Draws the whole picture for one moment. We do this again for every frame.
function draw(before, after, moment) {
  stage.replaceChildren();  // remove the old picture
  const fade = moment.holding ? FADED : 1;
  drawWords(after, moment, fade);
  drawSlots(after, "drafts", fade);
  drawSlots(after, "revisions", fade);
  for (const name of Object.keys(after.agents)) {
    drawAgent(after, name, moment, fade);
  }
  drawBalls(before, after, moment, fade);
  if (moment.event.type === "approved") drawPieces(before, moment);
}

function drawWords(state, moment, fade) {
  const heading = (x, y, text) => addShape(stage, "text", { x: x, y: y, class: "heading", opacity: fade }, text);
  heading(WRITER_X, 24, "WRITERS");
  heading(REVIEWER_X, 24, "REVIEWERS");
  for (const [buffer, { items, capacity }] of Object.entries(state.buffers)) {
    heading(BUFFER_X, BUFFER_Y[buffer] - 26, `${buffer.toUpperCase()} (${items.length} of ${capacity})`);
  }

  const perSecond = moment.runTime > 0 ? state.approved / moment.runTime : 0;
  const counts = [
    ["approved", state.approved],
    ["sent back", state.sentBack],
    ["dropped", state.dropped],
    state.cost === null ? ["throughput", `${perSecond.toFixed(1)}/s`] : ["cost", `$${state.cost.toFixed(4)}`],
  ];
  counts.forEach(([label, value], index) => {
    const x = BUFFER_X - 108 + 72 * index;
    addShape(stage, "text", { x: x, y: 322, class: "count", opacity: fade }, value);
    addShape(stage, "text", { x: x, y: 336, class: "count-label", opacity: fade }, label);
  });
}

// Draws [ ] around each slot.
function drawSlots(state, buffer, fade) {
  const { capacity } = state.buffers[buffer];
  for (let i = 0; i < capacity; i++) {
    const { x, y } = slotPosition(state, buffer, i);
    const left = x - slotWidth(capacity) / 2 + 3;
    const right = x + slotWidth(capacity) / 2 - 3;
    addShape(stage, "path", {
      d: `M ${left + 4} ${y - 11} H ${left} V ${y + 11} H ${left + 4}
          M ${right - 4} ${y - 11} H ${right} V ${y + 11} H ${right - 4}`,
      class: "slot", opacity: fade,
    });
  }
}

function drawAgent(state, name, moment, fade) {
  const agent = state.agents[name];
  const { x, y, inward, paddleHeight } = agentPosition(state, name);
  // The reviewer who just rejected something stays solid while you read.
  const strength = moment.holding && moment.event.agent === name ? 1 : fade;
  const shake = agent.status === "waiting" && !moment.holding ? 3 * Math.sin(moment.screenTime * 12) : 0;
  const side = inward > 0 ? "producer" : "consumer";  // these classes align the text

  addShape(stage, "rect", {
    x: x - 5, y: y - paddleHeight / 2 + shake, width: 10, height: paddleHeight, rx: 2,
    opacity: strength * paddleOpacity(name, agent, moment),
  });
  addShape(stage, "text", { x: x - inward * 16, y: y + 4, class: side, opacity: strength }, name);
  addShape(stage, "text", {
    x: x - inward * 16, y: y + 19, class: `${side} idle`, style: `opacity: ${0.6 * strength}`,
  }, `idle ${idleTime(agent, moment.runTime).toFixed(1)}s`);
}

// Faint when a job starts, solid by the time it ends.
function paddleOpacity(name, agent, moment) {
  if (agent.status === "stopped") {
    return moment.event.agent === name ? 1 - moment.progress : 0;
  }
  if (agent.status !== "working") return 1;
  const length = agent.endTime - agent.startTime;
  const progress = length > 0 ? (moment.runTime - agent.startTime) / length : 1;
  return 0.2 + 0.8 * Math.min(1, progress);
}

function drawBalls(before, after, moment, fade) {
  const from = ballPositions(before);
  const to = ballPositions(after);
  const { event, progress } = moment;

  for (const [item, end] of Object.entries(to)) {
    const start = from[item] ?? end;
    const flying = progress < 1 && (start.x !== end.x || start.y !== end.y);
    drawBall(item, after.papers[item], {
      x: start.x + (end.x - start.x) * progress,
      y: start.y + (end.y - start.y) * progress,
      side: flying ? 0 : end.side,
      space: end.space,
      opacity: item === event.item ? 1 : fade,
    });
  }

  // A dropped draft has left the state, but it still has to fall off the screen.
  if (event.type === "dropped" && progress < 1) {
    const { x, y } = from[event.item];
    drawBall(event.item, after.papers[event.item], {
      x: x - 60 * progress, y: y + (BOTTOM - y) * progress ** 2, side: 0, space: 84, opacity: 1,
    });
  }
}

// A draft that is still being written has a faint name, but no ball yet.
function drawBall(item, paper, { x, y, side, space, opacity }) {
  const unwritten = paper.status === "new";
  // `data-item` is how a click finds out which draft it hit.
  const group = addShape(stage, "g", {
    transform: `translate(${x}, ${y})`, class: "ball", "data-item": item,
    opacity: unwritten ? 0.45 * opacity : opacity,
  });
  if (!unwritten) {
    const rejected = paper.status === "rejected";
    addShape(group, "circle", rejected ? { r: 4.5, class: "rejected-ball" } : { r: 5 });
  }
  addShape(group, "text", {
    x: side * -6, y: unwritten ? 5 : 21, class: "item-name",
    style: `text-anchor: ${{ "1": "start", "0": "middle", "-1": "end" }[side]}; font-size: ${nameSize(item, space)}px`,
  }, item);
  addShape(group, "circle", { r: 16, class: "click-area" });  // easier to hit than the ball
}

// Makes a long name smaller if its slot is narrow. A letter is 0.4 times as wide as it is tall.
function nameSize(name, space) {
  return Math.min(14, (space - 4) / (name.length * 0.4));
}

function drawPieces(before, { event, progress }) {
  const { x, y } = ballPositions(before)[event.item];
  const distance = 3 + 14 * progress;
  for (let i = 0; i < PIECES; i++) {
    const angle = (i / PIECES) * 2 * Math.PI;
    addShape(stage, "rect", {
      x: x + Math.cos(angle) * distance - 1.5, y: y + Math.sin(angle) * distance - 1.5,
      width: 3, height: 3, opacity: 1 - progress,
    });
  }
}
