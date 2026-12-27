"""Prints how buffer size affects throughput and producer idle time."""

from statistics import mean

from agents import Settings
from virtual_time import run_virtually

BUFFER_SIZES = [1, 2, 4, 8]
TEAMS = [(2, 3), (2, 6), (1, 7), (2, 7)]  # producers, consumers
RUNS = 100  # one seed per run
ITEMS = 40  # split between the producers
MAKE_TIME = (0.2, 0.6)  # shortest and longest, in seconds
WORK_TIME = (0.5, 1.5)  # slower than the default, so consumers can be the bottleneck


def idle_time(events, agent):
    """Seconds the agent spent waiting."""
    total, since = 0, None
    for event in events:
        if event.get("agent") != agent:
            continue
        if event["type"] == "wait":
            since = event["time"] if since is None else since
        elif since is not None:
            total += event["time"] - since
            since = None
    return total


def measure(producers, consumers, capacity, seed):
    events = run_virtually(Settings(
        capacity=capacity, producers=producers, consumers=consumers,
        items_per_producer=ITEMS // producers, seed=seed,
        make_time=MAKE_TIME, work_time=WORK_TIME,
    ))
    completed = sum(event["type"] == "done" for event in events)
    idle = mean(idle_time(events, f"P{n}") for n in range(1, producers + 1))
    return completed / events[-1]["time"], idle


if __name__ == "__main__":
    print("producers  consumers  buffer  completed/s  producer idle (s)")
    for producers, consumers in TEAMS:
        for capacity in BUFFER_SIZES:
            runs = [measure(producers, consumers, capacity, seed) for seed in range(RUNS)]
            throughput, idle = (mean(values) for values in zip(*runs))
            print(f"{producers:9}  {consumers:9}  {capacity:6}  {throughput:11.2f}  {idle:17.2f}")
