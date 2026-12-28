import find_simulation
from dataclasses import dataclass

from bounded_queue import QueueClosed


@dataclass
class Draft:
    term: str
    number: int      # 1 for the first draft, 2 for the first rewrite
    author: str
    text: str
    note: str = ""   # what the reviewer wants changed


async def writer(name, ai, loop, log):
    while True:
        try:
            term, old = await loop.next_job(name)
        except QueueClosed:
            log.record("stopped", agent=name)
            return
        number = old.number + 1 if old else 1
        log.record("write_started", agent=name, item=term, draft=number)
        text = await ai.write(term, old)
        log.record("written", agent=name, item=term, draft=number, text=text)
        await loop.drafts.put(Draft(term, number, name, text), name)


async def reviewer(name, ai, loop, settings, log):
    while True:
        try:
            draft = await loop.drafts.get(name)
        except QueueClosed:
            log.record("stopped", agent=name)
            return
        about = {"agent": name, "item": draft.term, "draft": draft.number}
        log.record("review_started", **about)
        approved, draft.note = await ai.review(draft)
        log.record("approved" if approved else "rejected", **about, note=draft.note)

        if approved:
            await loop.settle()
        elif draft.number == settings.max_reviews:
            log.record("dropped", **about)
            await loop.settle()
        else:
            await loop.revisions.put(draft, name)
