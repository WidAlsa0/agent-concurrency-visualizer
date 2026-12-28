# Agent Concurrency Visualizer

An interactive look at the bounded buffer problem utilizing AI agents as producers and consumers. What if workers in this classic concurrency problem have the ability to make decisions?

This visualizer gives you the space to interact with the classic concurrent environment where the movement of items is one way.

**[Try it here](https://widalsa0.github.io/agent-concurrency-visualizer/visualizer/)**

![Producers send items through a two-slot buffer to consumers](docs/demo.gif)

Additionally, a space to interact with a feedback loop environment that makes room for the added complexity of decision-making. In this version, we introduce producers as writer agents and consumers as reviewer agents. There, the agents are in conversation with one another in the hopes of creating a successful output.

**[Try it here](https://widalsa0.github.io/agent-concurrency-visualizer/reviewer/)**

![A reviewer rejects a draft about semaphores because of its jargon, and a writer takes it back to rewrite](docs/agents.gif)

## What you're looking at

Producers or writers are on the left, and consumers or reviewers are on the right. The buffers are in the middle: one in the classic version, and two in the agent version.

| On screen | Meaning | Version |
|---|---|---|
| Paddle fading from light to solid | The agent is busy | Classic, agent |
| Paddle shaking | The agent is waiting, because a buffer is full or empty | Classic, agent |
| Ball breaking apart | The item is completed, or the draft is approved | Classic, agent |
| Ball dropping off the screen | The item failed for good, or the draft was rejected too many times | Classic, agent |
| Ball bouncing off a paddle | An attempt failed, and the agent tries again | Classic |
| Paddle breaking in two | The agent crashed | Classic |
| Faint name without a ball | A first draft is still being written | Agent |
| Hollow ball | The draft was rejected and needs a rewrite | Agent |
| Everything fades except one ball | The run pauses so you can read why that draft was rejected | Agent |
| Box under the controls | The draft's text and the reviewer's note | Agent |

In both versions, you can pause, step one event at a time, or drag the slider to any moment. The gear opens the settings. **Run** starts a new run with them, and **New Luck** keeps the settings but changes the random timing and failures.

- **Classic only:** **Break** switches on a real concurrency bug.
- **Agent only:** click a ball to read its draft. Two buttons switch between **Real AI (recorded)** and **Fake agents (live)**. The settings only work for the fake agents.

## How it works

Both versions share the same foundation:

1. **The queue** (`simulation/bounded_queue.py`) is a bounded buffer built with `asyncio`, one lock and two conditions. It doesn't use `asyncio.Queue`. The agent version uses two of them: one for drafts and one for revisions.
2. **Every change is logged** as an event. Queue events are recorded while the lock is held, so the log can't contradict what happened.
3. **The page replays the log.** It rebuilds the state at any moment by applying the events in order, so stepping backward works the same way as stepping forward.

They differ in who does the work:

| | Classic agents | Fake writers and reviewers | Real AI agents |
|---|---|---|---|
| **How they work** | Wait for a random time, and sometimes fail | Wait for a random time, and reject drafts at random | Ask Claude Haiku 5.5 to write or review |
| **Where they run** | Live in your browser | Live in your browser | Recorded earlier with `review_loop/run_real.py` |

**Live runs** use the same Python code, running in the browser with [Pyodide](https://pyodide.org). There is no server. A custom event loop (`simulation/virtual_time.py`) jumps to the next wake-up instead of sleeping, so a run takes milliseconds.

**In real AI runs,** the AI only decides what to write and whether to approve. Python controls the buffers, the limits and when to stop. It also rejects any draft that isn't one sentence of at most 25 words, before the AI reviews it.

## Concurrency in the classic system

### The ideas behind it

**What the buffer is for.** Agents don't work at a steady pace. A buffer saves up extra items during a fast moment and uses them during a slow one, so a short delay on one side doesn't stop the other. It absorbs bursts, but it doesn't add speed.

**Backpressure.** When the buffer is full, producers have to wait. That wait is a signal traveling backward: the consumers can't keep up, so slow down. Without a limit, fast producers would keep adding items, and the backlog would grow until memory ran out or the oldest items were too late to be useful. In the visualizer, a shaking producer is backpressure at work.

**Finding a balance.** Nobody tells the agents how fast to go. Waiting does it for them:

- **Producers are faster:** the buffer fills up, and producers slow to the consumers' pace.
- **Consumers are faster:** the buffer empties, and consumers slow to the producers' pace.

Either way, over a long run both sides settle at the pace of the slower one. That side is the **bottleneck**, and speeding up the other side only makes it wait more.

**Does a bigger buffer help?** Here is the average of 100 runs per row, with 40 items per run. To repeat the measurements, run `python compare_buffers.py` in the `simulation` folder.

| Producers | Consumers | Buffer | Completed per second | Idle time per producer |
|---|---|---|---|---|
| 2 | 3 | 1 | 1.98 | 9.2 s |
| 2 | 3 | 8 | 1.98 | 5.8 s |
| 2 | 6 | 1 | 3.43 | 1.2 s |
| 2 | 6 | 8 | 3.48 | 0.1 s |

With three consumers, a buffer eight times bigger let producers wait less but completed nothing sooner, because the consumers were the bottleneck. Doubling the consumers raised throughput by about 70%. If the consumers are the bottleneck, extra slots only mean that more items are waiting in line, and each one waits longer before anyone starts on it.

### Break it on purpose

The **Break** button swaps in a queue with one real bug. **Fix** puts the correct queue back with the same settings and the same luck, so you can compare the two.

![A consumer's paddle breaks in two when it takes from an empty buffer, then Fix plays the same moment safely](docs/break.gif)

| Bug | What goes wrong |
|---|---|
| **`if`, not `while`** | A consumer wakes up and doesn't check the buffer again. Another consumer has already taken the item, so it takes from an empty buffer and crashes. |
| **No lock** | Two producers see the same free slot before either one uses it. Both add an item, and the buffer goes over its limit. |
| **No closing signal** | The buffer closes, but nobody wakes the consumers who are asleep. All the work is done, yet the program never ends. |
| **No buffer limit** | Producers never wait. Nothing crashes, but if they're faster than the consumers, the line keeps growing. |

The first two are the same mistake in two forms: **acting on something that was true earlier.** `while` makes an agent look again after waiting, and the lock keeps what it saw true until it acts.

**A bug can hide.** The wrong code can run hundreds of times without a problem, until the timing or the team is just right. That's why each button also picks a setup where its bug is likely to show. To count how often each one appears, run `python try_bugs.py` in the `simulation` folder.

## The added complexity of AI agents

In the classic version, items only move one way. When a reviewer can send work back, the path becomes a loop, and the same queue can fail in new ways, even with its lock and signals all correct.

| New bug | What goes wrong | The rule that prevents it |
|---|---|---|
| **Rework deadlock** | The buffers are full, and everyone is holding a draft with nowhere to put it. The reviewer who could free a slot is waiting too, so nobody ever moves again. | **Revisions first.** Writers finish rejected drafts before they start new ones. |
| **Stopping too early** | Both buffers look empty, so the program closes. But a reviewer is still holding a draft, and it may be rejected. | **Count unsettled drafts.** Stop only when every draft has been approved or dropped. |
| **Livelock** | The reviewer keeps rejecting, and the writers keep rewriting. Everyone is busy, but nothing gets finished. With real AI, every round costs money. | **At most 3 reviews.** After the third rejection, the draft is dropped. |

**Why not just use a bigger buffer?** It only delays the deadlock, because fast writers fill any buffer if they have enough work.

**Why "revisions first" works:** a new draft only starts when no revisions are waiting. That keeps the number of drafts going around below the number needed to fill both buffers and every agent's hands, so this deadlock can't happen.

To check each rule, I broke it on purpose in 300 simulated runs:

| Rule | Unfinished runs without it | With it |
|---|---|---|
| Revisions first | 176 | 0 |
| Count unsettled drafts | 130 | 0 |
| At most 3 reviews, with a reviewer who never approves | 300 | 0 |

To repeat this, run `python try_rules.py` in the `review_loop` folder.

## Run it yourself

You need Python 3.11 or newer. From the main folder:

```
python -m http.server 8000
```

Then open http://localhost:8000/visualizer/ for the classic version, or http://localhost:8000/reviewer/ for the agent version.

### Record your own AI run

The agent version opens with my recording. To make your own, you need a [Claude API key](https://platform.claude.com/keys/api-keys) with credits. **This costs money**, though my two runs cost less than a cent in total. The program shows the most it expects to spend and asks before it starts.

```
cd review_loop
pip install anthropic
python run_real.py
```

Paste your key when it asks. The program never saves it.

**Where the log is saved:** in the folder you ran the command from, with the date and time in its name. A new run never replaces an old one.

- `real_run_<date>_<time>.jsonl` is a finished run.
- `failed_run_<date>_<time>.jsonl` is a run that stopped early, because of an error or Ctrl+C.

**To watch your run:** copy the finished log into the `reviewer` folder, rename it to `real_run.jsonl` to replace mine, and refresh the page.

Live runs in the browser aren't saved. They disappear when you close or refresh the page.

### Run the tests

```
pip install pytest anthropic
cd simulation
pytest
cd ../review_loop
pytest
```

They check hundreds of random runs of both versions: nothing is lost or taken twice, no buffer goes over its limit, and every run finishes. They also check that deliberately broken queues and rules are caught. The AI tests are free, because a stand-in answers instead of the real AI.
