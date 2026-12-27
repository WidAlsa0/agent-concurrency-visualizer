import asyncio
import random
from dataclasses import dataclass

from bounded_queue import QueueClosed


@dataclass
class Settings:
    capacity: int = 2
    producers: int = 3
    consumers: int = 1
    items_per_producer: int = 5
    make_time: tuple = (0.2, 0.6)  # shortest and longest, in seconds
    work_time: tuple = (0.1, 0.2)
    failure_rate: float = 0.3      # 0.3 means 30% of attempts fail
    max_attempts: int = 3
    seed: int = 1
    round_times: bool = False      # to 0.1s, so agents often act at the same moment
    bug: str = ""                  # a name from broken_queues.py, or "" for none


class WorkFailed(Exception):
    """A planned failure: the fake agent's work didn't succeed."""


def pick_time(rng, limits, settings):
    seconds = rng.uniform(*limits)
    return round(seconds, 1) if settings.round_times else seconds


async def producer(name, queue, settings, log):
    rng = random.Random(f"{settings.seed}-{name}")
    for number in range(1, settings.items_per_producer + 1):
        item = f"{name}-{number}"
        log.record("make_started", agent=name, item=item)
        await asyncio.sleep(pick_time(rng, settings.make_time, settings))
        await queue.put(item, name)
    log.record("stopped", agent=name)


async def consumer(name, queue, settings, log):
    rng = random.Random(f"{settings.seed}-{name}")
    while True:
        try:
            item = await queue.get(name)
        except QueueClosed:
            log.record("stopped", agent=name)
            return
        if await work_with_retries(name, item, rng, settings, log):
            log.record("done", agent=name, item=item)
        else:
            log.record("failed", agent=name, item=item)


async def work_with_retries(name, item, rng, settings, log):
    for attempt in range(1, settings.max_attempts + 1):
        log.record("work_started", agent=name, item=item, attempt=attempt)
        try:
            await do_work(rng, settings)
            return True
        except WorkFailed:
            log.record("attempt_failed", agent=name, item=item, attempt=attempt)
    return False


async def do_work(rng, settings):
    await asyncio.sleep(pick_time(rng, settings.work_time, settings))
    if rng.random() < settings.failure_rate:
        raise WorkFailed
