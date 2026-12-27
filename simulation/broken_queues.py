"""Four queues with one real bug each. The rest of the program stays the same."""

import asyncio

from bounded_queue import BoundedQueue, QueueClosed


class IfInsteadOfWhile(BoundedQueue):
    """A consumer that wakes up doesn't check the buffer again."""

    async def get(self, agent):
        async with self.lock:
            if not self.buffer and not self.closed:  # should be "while"
                self.record("wait", agent, reason="empty")
                await self.not_empty.wait()
            if not self.buffer and self.closed:
                raise QueueClosed
            item = self.buffer.popleft()  # crashes if someone else got here first
            self.record("get", agent, item=item)
            self.not_full.notify()
        return item


class NoLock(BoundedQueue):
    """Nobody holds the lock between checking the buffer and changing it."""

    PAUSE = 0.05  # seconds between the check and the change, so others can get in

    async def put(self, item, agent):
        while len(self.buffer) >= self.capacity and not self.closed:
            self.record("wait", agent, item=item, reason="full")
            async with self.lock:  # wait() and notify() don't work without it
                await self.not_full.wait()
        if self.closed:
            raise QueueClosed
        await asyncio.sleep(self.PAUSE)
        self.buffer.append(item)
        self.record("put", agent, item=item)
        async with self.lock:
            self.not_empty.notify()

    async def get(self, agent):
        while not self.buffer and not self.closed:
            self.record("wait", agent, reason="empty")
            async with self.lock:
                await self.not_empty.wait()
        if not self.buffer:
            raise QueueClosed
        await asyncio.sleep(self.PAUSE)
        item = self.buffer.popleft()
        self.record("get", agent, item=item)
        async with self.lock:
            self.not_full.notify()
        return item


class NoClosingSignal(BoundedQueue):
    """The queue closes, but the agents who are asleep never hear about it."""

    async def close(self):
        async with self.lock:
            self.closed = True
            self.log.record("closed", depth=len(self.buffer))
            # missing: notify_all() on both conditions


class NoLimit(BoundedQueue):
    """Producers never wait, so the buffer can grow forever."""

    async def put(self, item, agent):
        async with self.lock:
            # missing: wait while the buffer is full
            self.buffer.append(item)
            self.record("put", agent, item=item)
            self.not_empty.notify()


BUGS = {
    "if": IfInsteadOfWhile,
    "no_lock": NoLock,
    "no_signal": NoClosingSignal,
    "no_limit": NoLimit,
}

# Settings that make each bug easy to see. Most bugs stay hidden with the wrong team.
SETUPS = {
    "if": dict(capacity=2, producers=2, consumers=2, items_per_producer=5, round_times=True, seed=1),
    "no_lock": dict(capacity=2, producers=3, consumers=1, items_per_producer=5, round_times=False, seed=27),
    "no_signal": dict(capacity=2, producers=2, consumers=3, items_per_producer=5, round_times=False, seed=1),
    "no_limit": dict(capacity=2, producers=3, consumers=1, items_per_producer=10, round_times=False, seed=1),
}


def make_queue(settings, log):
    queue_class = BUGS[settings.bug] if settings.bug else BoundedQueue
    return queue_class(settings.capacity, log)
