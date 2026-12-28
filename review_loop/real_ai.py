import re

from pydantic import BaseModel

MODEL = "claude-haiku-5-5"
INPUT_PRICE = 0.10 / 1_000_000   # dollars per token we send
OUTPUT_PRICE = 0.50 / 1_000_000  # dollars per token it writes, including its thinking
MAX_TOKENS = 2000                # the most it may write in one call
MAX_WORDS = 25
MAX_NOTE_WORDS = 15

WRITER = f"""You explain concurrency terms to beginners.
Explain the term in one plain sentence of about 18 words, and never more than {MAX_WORDS}."""

REVIEWER = f"""You review one-sentence explanations of concurrency terms.
Approve a sentence only if it is correct and someone who has never programmed would understand it.
In the note, say what to change, or why it is good, in at most {MAX_NOTE_WORDS} words."""


# The two shapes an answer can have.
class Explanation(BaseModel):
    sentence: str


class Review(BaseModel):
    approved: bool
    note: str


class TooManyCalls(Exception):
    pass


class UnusableAnswer(Exception):
    pass


class Meter:
    """Counts the calls and the cost of a whole run. All agents share one."""

    def __init__(self, max_calls):
        self.max_calls = max_calls
        self.calls = 0
        self.cost = 0.0

    def start_call(self):
        if self.calls == self.max_calls:
            raise TooManyCalls(f"the limit is {self.max_calls} calls")
        self.calls += 1

    def add_cost(self, usage):
        self.cost += usage.input_tokens * INPUT_PRICE + usage.output_tokens * OUTPUT_PRICE


def length_problem(text):
    """Returns a note if the text isn't one short sentence, or None if it's fine."""
    words = len(text.split())
    sentences = len(re.findall(r"[.!?](?=\s|$)", text))
    if words == 0:
        return "There is no sentence."
    if words > MAX_WORDS:
        return f"This has {words} words, and the limit is {MAX_WORDS}."
    if sentences > 1:
        return f"This has {sentences} sentences. Use only one."
    return None


def shorten(note):
    words = note.split()
    if len(words) <= MAX_NOTE_WORDS:
        return note
    return " ".join(words[:MAX_NOTE_WORDS]) + "..."


class RealAI:
    """Has the same two methods as FakeAI, but asks Claude."""

    def __init__(self, client, meter):
        self.client = client
        self.meter = meter

    async def write(self, term, old):
        question = f"Term: {term}"
        if old is not None:
            question += f"\nYour last sentence: {old.text}\nIt was rejected: {old.note}\nWrite a better one."
        answer = await self.ask(WRITER, question, Explanation)
        return answer.sentence

    async def review(self, draft):
        problem = length_problem(draft.text)
        if problem:
            return False, problem  # rejected by our own code, so this review is free
        answer = await self.ask(REVIEWER, f"Term: {draft.term}\nSentence: {draft.text}", Review)
        return answer.approved, shorten(answer.note)

    async def ask(self, instructions, question, shape):
        self.meter.start_call()
        response = await self.client.messages.parse(
            model=MODEL,
            max_tokens=MAX_TOKENS,
            system=instructions,
            messages=[{"role": "user", "content": question}],
            output_config={"effort": "low"},
            output_format=shape,
        )
        self.meter.add_cost(response.usage)
        if response.stop_reason != "end_turn" or response.parsed_output is None:
            raise UnusableAnswer(f"the AI stopped early: {response.stop_reason}")
        return response.parsed_output
