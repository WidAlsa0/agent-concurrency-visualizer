import find_simulation
from bounded_queue import BoundedQueue


class LabeledLog:
    """Adds the buffer's name to each event, because there are two buffers now."""

    def __init__(self, log, buffer):
        self.log = log
        self.buffer = buffer

    def record(self, type, **details):
        if "item" in details:
            details["item"] = details["item"].term  # the log only needs the draft's name
        self.log.record(type, buffer=self.buffer, **details)


class RevisionsBuffer(BoundedQueue):
    async def get_if_any(self, agent):
        """Like get, but returns None instead of waiting."""
        async with self.lock:
            if not self.buffer:
                return None
            draft = self.buffer.popleft()
            self.record("get", agent, item=draft)
            self.not_full.notify()
            return draft


class ReviewLoop:
    """Drafts go from writers to reviewers. Rejected drafts come back as revisions."""

    def __init__(self, terms, settings, log):
        self.drafts = BoundedQueue(settings.drafts_capacity, LabeledLog(log, "drafts"))
        self.revisions = RevisionsBuffer(settings.revisions_capacity, LabeledLog(log, "revisions"))
        self.new_terms = list(terms)
        self.unsettled = len(terms)  # drafts not yet approved or dropped, wherever they are

    async def next_job(self, agent):
        """For a writer: returns (term, None) for a new draft, or (term, old draft) for a rewrite."""
        old = await self.revisions.get_if_any(agent)     # revisions first
        if old is None and self.new_terms:
            return self.new_terms.pop(0), None
        if old is None:
            old = await self.revisions.get(agent)        # nothing new left, so wait for a revision
        return old.term, old

    async def settle(self):
        """Call this once for each draft that is approved or dropped."""
        self.unsettled -= 1
        if self.unsettled == 0:
            await self.close()

    async def close(self):
        await self.drafts.close()
        await self.revisions.close()
