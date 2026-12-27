import asyncio
from collections import deque


class QueueClosed(Exception):
    """The queue is closed, so this put or get can't happen."""


class BoundedQueue:
    def __init__(self, capacity, log):
        if capacity < 1:
            raise ValueError("capacity must be at least 1")
        self.capacity = capacity
        self.log = log
        self.buffer = deque()
        self.closed = False
        self.lock = asyncio.Lock()
        self.not_full = asyncio.Condition(self.lock)   # producers wait here
        self.not_empty = asyncio.Condition(self.lock)  # consumers wait here

    async def put(self, item, agent):
        async with self.lock:
            while len(self.buffer) >= self.capacity and not self.closed:
                self.record("wait", agent, item=item, reason="full")
                await self.not_full.wait()
            if self.closed:
                raise QueueClosed
            self.buffer.append(item)
            self.record("put", agent, item=item)
            self.not_empty.notify()

    async def get(self, agent):
        async with self.lock:
            while not self.buffer and not self.closed:
                self.record("wait", agent, reason="empty")
                await self.not_empty.wait()
            if not self.buffer:  # closed, and nothing left to hand out
                raise QueueClosed
            item = self.buffer.popleft()
            self.record("get", agent, item=item)
            self.not_full.notify()
        return item

    async def close(self):
        async with self.lock:
            self.closed = True
            self.log.record("closed", depth=len(self.buffer))
            self.not_full.notify_all()
            self.not_empty.notify_all()

    def record(self, type, agent, **details):
        self.log.record(type, agent=agent, **details, depth=len(self.buffer))
