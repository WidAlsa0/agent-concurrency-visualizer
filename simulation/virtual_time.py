import asyncio
import json

from agents import Settings
from event_log import EventLog
import run_agents


class Stuck(Exception):
    """Every agent is waiting and none is due to wake, so nothing can ever happen again."""


class VirtualTimeLoop(asyncio.BaseEventLoop):
    """An event loop that jumps to the next wake-up instead of sleeping."""

    def __init__(self):
        super().__init__()
        self.now = 0.0
        self._selector = self  # asyncio calls select() on this to sleep

    def time(self):
        return self.now

    def select(self, timeout):
        # asyncio calls this when it wants to sleep until the next wake-up.
        if timeout is None:
            raise Stuck("every agent is waiting, and none is due to wake")
        self.now += max(0, timeout)
        return []

    def _process_events(self, events):
        pass  # these are for network traffic, and we have none


def run_virtually(settings):
    """Returns the events of one run, even if the run crashed or got stuck."""
    with asyncio.Runner(loop_factory=VirtualTimeLoop) as runner:
        log = EventLog(clock=runner.get_loop().time)
        try:
            runner.run(run_agents.run(settings, log))
        except Stuck:
            log.record("stuck")
        except ExceptionGroup:
            pass  # an agent crashed, and the log already says so
    return log.events


def run_from_json(text):
    """For the web page: takes settings as text, and returns the events as text."""
    return json.dumps(run_virtually(Settings(**json.loads(text))))
