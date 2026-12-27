import asyncio
import random
from collections import deque

import pytest

import run_agents
from agents import Settings
from bounded_queue import BoundedQueue, QueueClosed
from event_log import EventLog


def random_settings(seed):
    rng = random.Random(seed)
    return Settings(
        capacity=rng.randint(1, 4),
        producers=rng.randint(1, 4),
        consumers=rng.randint(1, 4),
        make_time=(0, 0.001),
        work_time=(0, 0.001),
        failure_rate=rng.choice([0, 0.3, 0.7, 1]),
        seed=seed,
    )


def run_and_check(seed, time_limit=5):
    settings = random_settings(seed)
    log = EventLog()
    asyncio.run(asyncio.wait_for(run_agents.run(settings, log), time_limit))
    check_log(log.events, settings)


def check_log(events, settings):
    buffer = deque()  # our own copy, rebuilt from the log
    put, taken, ended, stopped = [], [], [], []
    attempts = {}

    for event in events:
        kind, item = event["type"], event.get("item")
        if kind == "put":
            buffer.append(item)
            put.append(item)
        elif kind == "get":
            assert buffer, f"{item} was taken from an empty buffer"
            assert buffer.popleft() == item, "items came out in the wrong order"
            taken.append(item)
        elif kind == "work_started":
            attempts.setdefault(item, []).append(event["attempt"])
        elif kind in ("done", "failed"):
            ended.append(item)
        elif kind == "stopped":
            stopped.append(event["agent"])

        if "depth" in event:
            assert event["depth"] == len(buffer), "recorded depth is wrong"
        assert len(buffer) <= settings.capacity, "buffer went over capacity"

    expected = sorted(
        f"P{p}-{n}"
        for p in range(1, settings.producers + 1)
        for n in range(1, settings.items_per_producer + 1)
    )
    assert sorted(put) == expected, "an item was not put in exactly once"
    assert sorted(taken) == expected, "an item was lost or taken twice"
    assert sorted(ended) == expected, "an item did not end exactly once"

    for item, numbers in attempts.items():
        assert numbers == list(range(1, len(numbers) + 1)), f"{item} repeated an attempt"
        assert len(numbers) <= settings.max_attempts, f"{item} had too many attempts"

    assert len(set(stopped)) == settings.producers + settings.consumers


# The real queue must pass every time.

@pytest.mark.parametrize("seed", range(300))
def test_nothing_lost_or_taken_twice(seed):
    run_and_check(seed)


def test_put_after_close_is_refused():
    async def scenario():
        queue = BoundedQueue(1, EventLog())
        await queue.close()
        with pytest.raises(QueueClosed):
            await queue.put("late item", "P1")

    asyncio.run(scenario())


def test_close_wakes_a_waiting_producer():
    async def scenario():
        queue = BoundedQueue(1, EventLog())
        await queue.put("first", "P1")
        waiting = asyncio.create_task(queue.put("second", "P2"))
        await asyncio.sleep(0.01)  # give P2 time to find the buffer full
        await queue.close()
        with pytest.raises(QueueClosed):
            await asyncio.wait_for(waiting, 1)

    asyncio.run(scenario())


# Broken queues must be noticed. Otherwise the tests above prove little.

class IfInsteadOfWhile(BoundedQueue):
    async def get(self, agent):
        async with self.lock:
            if not self.buffer and not self.closed:  # should be "while"
                self.record("wait", agent, reason="empty")
                await self.not_empty.wait()
            if not self.buffer and self.closed:
                raise QueueClosed
            item = self.buffer.popleft()
            self.record("get", agent, item=item)
            self.not_full.notify()
        return item


class NoWakeUpOnClose(BoundedQueue):
    async def close(self):
        async with self.lock:
            self.closed = True  # nobody is notified
            self.log.record("closed", depth=len(self.buffer))


class IgnoresCapacity(BoundedQueue):
    async def put(self, item, agent):
        async with self.lock:
            self.buffer.append(item)  # never checks for space
            self.record("put", agent, item=item)
            self.not_empty.notify()


@pytest.mark.parametrize(
    "broken_queue, expected_error",
    [
        (IfInsteadOfWhile, ExceptionGroup),  # a consumer crashes
        (NoWakeUpOnClose, TimeoutError),     # the run never finishes
        (IgnoresCapacity, AssertionError),   # check_log complains
    ],
)
def test_broken_queue_is_noticed(broken_queue, expected_error, monkeypatch):
    monkeypatch.setattr(run_agents, "BoundedQueue", broken_queue)
    with pytest.raises(expected_error):
        for seed in range(300):
            run_and_check(seed, time_limit=3)
