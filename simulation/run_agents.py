import asyncio
from dataclasses import asdict

from agents import Settings, consumer, producer
from broken_queues import make_queue
from event_log import EventLog


async def log_crash(role, name, queue, settings, log):
    """Runs one agent. If it crashes, that goes in the log before the error carries on."""
    try:
        await role(name, queue, settings, log)
    except Exception as error:
        log.record("crashed", agent=name, error=type(error).__name__)
        raise


async def run(settings, log):
    log.record("run_started", settings=asdict(settings))
    queue = make_queue(settings, log)

    async with asyncio.TaskGroup() as consumers:
        for n in range(1, settings.consumers + 1):
            consumers.create_task(log_crash(consumer, f"C{n}", queue, settings, log))

        async with asyncio.TaskGroup() as producers:
            for n in range(1, settings.producers + 1):
                producers.create_task(log_crash(producer, f"P{n}", queue, settings, log))

        await queue.close()  # reached only after every producer has finished


if __name__ == "__main__":
    log = EventLog(show=True)
    try:
        asyncio.run(run(Settings(), log))
    finally:
        log.save("run.jsonl")  # runs even if the run crashed
        print(f"\nSaved {len(log.events)} events to run.jsonl")
