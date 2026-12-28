import asyncio
from dataclasses import asdict, dataclass

import find_simulation
from event_log import EventLog
from fake_ai import FakeAI
from review_agents import reviewer, writer
from two_buffers import ReviewLoop
from virtual_time import Stuck, VirtualTimeLoop

TERMS = [
    "deadlock", "backpressure", "livelock", "semaphore", "race condition", "lock",
    "bounded buffer", "critical section", "starvation", "bottleneck", "atomic step", "event loop",
]


@dataclass
class ReviewSettings:
    drafts_capacity: int = 2
    revisions_capacity: int = 2
    writers: int = 3
    reviewers: int = 1
    terms: int = 6                  # how many of TERMS to use
    write_time: tuple = (2.0, 4.0)  # shortest and longest, in seconds
    review_time: tuple = (1.0, 2.0)
    rejection_rate: float = 0.4     # 0.4 means 40% of reviews reject the draft
    max_reviews: int = 3
    seed: int = 1


async def run(settings, log, loop_class=ReviewLoop, ai_class=FakeAI):
    terms = TERMS[:settings.terms]
    log.record("run_started", settings=asdict(settings), terms=terms)
    loop = loop_class(terms, settings, log)

    async with asyncio.TaskGroup() as agents:
        for n in range(1, settings.writers + 1):
            name = f"W{n}"
            agents.create_task(writer(name, ai_class(name, settings), loop, log))
        for n in range(1, settings.reviewers + 1):
            name = f"R{n}"
            agents.create_task(reviewer(name, ai_class(name, settings), loop, settings, log))


class OutOfTime(Exception):
    """The agents are still busy, but the run has gone on for too long."""


class LimitedLoop(VirtualTimeLoop):
    """Also stops a run that would go on forever."""
    time_limit = 600  # seconds of run time

    def select(self, timeout):
        if self.now > self.time_limit:
            self.time_limit = float("inf")  # only raise once, so the agents can be cleaned up
            raise OutOfTime
        return super().select(timeout)


def run_virtually(settings, loop_class=ReviewLoop):
    """Returns the events of one run, even a broken one, without really sleeping."""
    with asyncio.Runner(loop_factory=LimitedLoop) as runner:
        log = EventLog(clock=runner.get_loop().time)
        try:
            runner.run(run(settings, log, loop_class))
        except Stuck:
            log.record("stuck")
        except OutOfTime:
            log.record("out_of_time")
        except ExceptionGroup:
            log.record("crashed")
    return log.events


if __name__ == "__main__":
    log = EventLog(show=True)
    try:
        asyncio.run(run(ReviewSettings(), log))
    finally:
        log.save("review_run.jsonl")
        print(f"\nSaved {len(log.events)} events to review_run.jsonl")
