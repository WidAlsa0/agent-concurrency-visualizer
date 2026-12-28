"""The review loop with one rule broken at a time."""
from two_buffers import ReviewLoop


class NewDraftsFirst(ReviewLoop):
    async def next_job(self, agent):
        if self.new_terms:                       # the revisions can wait
            return self.new_terms.pop(0), None
        return await super().next_job(agent)


class ClosesWhenEmpty(ReviewLoop):
    async def settle(self):
        # Forgets that an agent may be holding a draft, which is in neither buffer.
        self.unsettled -= 1
        if not self.new_terms and not self.drafts.buffer and not self.revisions.buffer:
            await self.close()
