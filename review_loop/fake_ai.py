import asyncio
import random


class FakeAI:
    """Stands in for a real AI: it waits, then answers with sample text and a dice roll."""

    def __init__(self, name, settings):
        self.settings = settings
        self.rng = random.Random(f"{settings.seed}-{name}")

    async def write(self, term, old):
        await asyncio.sleep(self.rng.uniform(*self.settings.write_time))
        if old is None:
            return f"Sample text about {term}."
        return f"Sample text about {term}, rewritten because: {old.note}"

    async def review(self, draft):
        await asyncio.sleep(self.rng.uniform(*self.settings.review_time))
        if self.rng.random() < self.settings.rejection_rate:
            return False, "Sample note: use simpler words."
        return True, "Sample note: clear and correct."
