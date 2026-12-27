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

You can pause, step one event at a time, or drag the slider to any moment. The gear opens the settings. **Run** starts a new run with them, and **New luck** keeps the settings but changes the random timing and failures.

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

- Switches that break the queue on purpose, such as `if` instead of `while`, to show what goes wrong
- Real AI agents in place of the simulated ones
