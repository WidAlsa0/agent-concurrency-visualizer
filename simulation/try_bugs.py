"""Counts how often each bug shows up, and whether the correct queue avoids it."""

from agents import Settings
from broken_queues import BUGS, SETUPS
from virtual_time import run_virtually

RUNS = 300  # one seed per run


def went_wrong(events, capacity):
    ending = events[-1]["type"]
    crashed = any(event["type"] == "crashed" for event in events)
    too_full = any(event.get("depth", 0) > capacity for event in events)
    return crashed or too_full or ending == "stuck"


def count(setup, bug):
    total = 0
    for seed in range(RUNS):
        settings = Settings(**{**setup, "seed": seed, "bug": bug})
        total += went_wrong(run_virtually(settings), settings.capacity)
    return total


if __name__ == "__main__":
    print(f"Runs that went wrong, out of {RUNS}")
    print("bug        broken  fixed")
    for bug in BUGS:
        print(f"{bug:9}  {count(SETUPS[bug], bug):6}  {count(SETUPS[bug], ''):5}")
