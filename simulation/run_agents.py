import asyncio
from dataclasses import asdict

from agents import Settings, consumer, producer
from bounded_queue import BoundedQueue
from event_log import EventLog


async def run(settings, log):
    log.record("run_started", settings=asdict(settings))
    queue = BoundedQueue(settings.capacity, log)

    async with asyncio.TaskGroup() as consumers:
        for n in range(1, settings.consumers + 1):
            consumers.create_task(consumer(f"C{n}", queue, settings, log))

        async with asyncio.TaskGroup() as producers:
            for n in range(1, settings.producers + 1):
                producers.create_task(producer(f"P{n}", queue, settings, log))

        await queue.close()  # reached only after every producer has finished


if __name__ == "__main__":
    log = EventLog(show=True)
    try:
        asyncio.run(run(Settings(), log))
    finally:
        log.save("run.jsonl")  # runs even if the run crashed
        print(f"\nSaved {len(log.events)} events to run.jsonl")
