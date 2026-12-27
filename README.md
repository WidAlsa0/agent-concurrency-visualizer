# Agent Concurrency Visualizer

An interactive look at the **bounded buffer problem** (also called the producer-consumer problem), a classic problem in concurrency.

Producers make items and consumers use them, and both share a buffer with limited space. Producers must wait when it's full, consumers must wait when it's empty, and no item may be lost or taken twice. This project lets you watch that happen, one item at a time.

**[Try it live](https://widalsa0.github.io/agent-concurrency-visualizer/visualizer/)**

![Producers send items through a two-slot buffer to consumers](docs/demo.gif)

## What you're looking at

Producers on the left make items and put them in the buffer. Consumers on the right take items out and work on them.

| On screen | Meaning |
|---|---|
| Paddle fading from light to solid | The agent is busy |
| Paddle shaking | The agent is waiting, because the buffer is full or empty |
| Ball bouncing off a paddle | An attempt failed, and the agent tries again |
| Ball breaking apart | The item is completed |
| Ball dropping off the screen | The item failed for good |
| Paddle breaking in two | The agent crashed |

You can pause, step one event at a time, or drag the slider to any moment. The gear opens the settings. **Run** starts a new run with them, and **New luck** keeps the settings but changes the random timing and failures. **Break** switches on a real concurrency bug.

The agents are simulated for now: they wait for random amounts of time, and some of their attempts fail.

## How it works

1. **The queue** (`simulation/bounded_queue.py`) is a bounded buffer built with `asyncio`, one lock and two conditions. It doesn't use `asyncio.Queue`.
2. **Every change is logged** as an event. Queue events are recorded while the lock is held, so the log can't contradict what happened.
3. **The page replays the log.** It rebuilds the state at any moment by applying the events in order, so stepping backward works the same way as stepping forward.

New runs use the same Python code, running in the browser with [Pyodide](https://pyodide.org). There is no server. A custom event loop (`simulation/virtual_time.py`) jumps to the next wake-up instead of sleeping, so a run takes milliseconds and the same settings always give the same run.

## Does a bigger buffer help?

Average of 100 runs per row, with 40 items per run. To repeat the measurements, run `python compare_buffers.py` in the `simulation` folder.

| Producers | Consumers | Buffer | Completed per second | Idle time per producer |
|---|---|---|---|---|
| 2 | 3 | 1 | 1.98 | 9.2 s |
| 2 | 3 | 8 | 1.98 | 5.8 s |
| 2 | 6 | 1 | 3.43 | 1.2 s |
| 2 | 6 | 8 | 3.48 | 0.1 s |

With three consumers, a buffer eight times bigger let producers wait less but completed nothing sooner, because the consumers were the bottleneck. Doubling the consumers raised throughput by about 70%.

### The ideas behind it

**Backpressure.** When the buffer is full, producers have to wait. That wait is a signal traveling backward: the consumers can't keep up, so slow down. Without a limit, fast producers would keep adding items, and the backlog would grow until memory ran out or the oldest items were too late to be useful. In the visualizer, a shaking producer is backpressure at work.

**Finding a balance.** Nobody tells the agents how fast to go. Waiting does it for them:

- **Producers are faster:** the buffer fills up, and producers slow to the consumers' pace.
- **Consumers are faster:** the buffer empties, and consumers slow to the producers' pace.

Either way, over a long run both sides settle at the pace of the slower one. That side is the **bottleneck**, and speeding up the other side only makes it wait more.

**What the buffer is for.** Agents don't work at a steady pace. A buffer saves up extra items during a fast moment and uses them during a slow one, so a short delay on one side doesn't stop the other. It absorbs bursts, but it doesn't add speed.

**The cost of a bigger buffer.** If the consumers are the bottleneck, extra slots only mean that more items are waiting in line, and each one waits longer before anyone starts on it.

## Break it on purpose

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

## Run it yourself

You need Python 3.11 or newer. From the main folder:

```
python -m http.server 8000
```

Then open http://localhost:8000/visualizer/.

To run the tests:

```
cd simulation
pip install pytest
pytest
```

They check hundreds of random runs: nothing is lost or taken twice, the buffer never goes over its limit, and every run finishes. They also check that deliberately broken queues are caught.

## What's next

- Real AI agents in place of the simulated ones
