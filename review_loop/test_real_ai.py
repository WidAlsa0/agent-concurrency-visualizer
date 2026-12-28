"""Tests the real agents against a stand-in for the API, so nothing is charged."""
import asyncio
import json

import find_simulation
import httpx2
import pytest
from anthropic import AsyncAnthropic

from real_ai import MAX_NOTE_WORDS, MODEL, Meter, RealAI, TooManyCalls, UnusableAnswer, length_problem, shorten
from run_real import CostLog, most_calls, run_real
from run_review import ReviewSettings
from test_review import check_log

GOOD = "A lock lets only one worker in at a time."
TOO_LONG = "word " * 31


class StandIn:
    """Answers like the API would, using functions we choose, and remembers each request."""

    def __init__(self, write=lambda question: GOOD, review=lambda question: (True, "Clear."), stop="end_turn"):
        self.write, self.review, self.stop = write, review, stop
        self.requests = []
        self.client = AsyncAnthropic(
            api_key="not-a-real-key", max_retries=0,
            http_client=httpx2.AsyncClient(transport=httpx2.MockTransport(self.answer)),
        )

    async def answer(self, request):
        body = json.loads(request.content)
        self.requests.append(body)
        await asyncio.sleep(0.001 * (len(self.requests) % 3))  # so answers don't come back in order
        question = body["messages"][0]["content"]
        if "Sentence:" in question:
            approved, note = self.review(question)
            result = {"approved": approved, "note": note}
        else:
            result = {"sentence": self.write(question)}
        return httpx2.Response(200, json={
            "id": "msg_1", "type": "message", "role": "assistant", "model": MODEL,
            "content": [{"type": "thinking", "thinking": "", "signature": "x"},
                        {"type": "text", "text": json.dumps(result)}],
            "stop_reason": self.stop, "stop_sequence": None,
            "usage": {"input_tokens": 200, "output_tokens": 100},
        })


def record(api, settings=ReviewSettings()):
    meter = Meter(most_calls(settings))
    log = CostLog(meter)
    asyncio.run(run_real(settings, api.client, log, meter))
    check_log(log.events, settings)  # the same rules as for the fake agents
    return log.events, meter


def count(events, kind):
    return sum(event["type"] == kind for event in events)


@pytest.mark.parametrize("text, is_fine", [
    (GOOD, True),
    ("word " * 25, True),
    ("word " * 26, False),
    ("One sentence. And another.", False),
    ("It takes 0.5 seconds to open.", True),
    ("", False),
])
def test_length(text, is_fine):
    assert (length_problem(text) is None) == is_fine


def test_long_note_is_shortened():
    assert shorten("Use simpler words.") == "Use simpler words."
    assert len(shorten("word " * 40).split()) == MAX_NOTE_WORDS


def test_everything_approved():
    api = StandIn()
    events, meter = record(api)
    assert count(events, "approved") == 6
    assert meter.calls == len(api.requests) == 12
    assert events[-1]["cost"] == pytest.approx(12 * (200 * 0.10 + 100 * 0.50) / 1_000_000)


def test_request():
    api = StandIn()
    record(api)
    for body in api.requests:
        assert body["model"] == MODEL
        assert body["max_tokens"] == 2000
        assert body["output_config"]["effort"] == "low"
        assert body["output_config"]["format"]["type"] == "json_schema"
        assert "tools" not in body


def test_rewrite_gets_the_old_sentence_and_the_note():
    def write(question):
        return "A lock is a turn." if "rejected" in question else GOOD

    api = StandIn(write, review=lambda question: ("turn" in question, "Say whose turn it is."))
    events, meter = record(api)
    assert count(events, "rejected") == count(events, "approved") == 6
    rewrites = [r["messages"][0]["content"] for r in api.requests if "rejected" in r["messages"][0]["content"]]
    assert len(rewrites) == 6
    assert all(GOOD in question and "Say whose turn it is." in question for question in rewrites)


def test_long_drafts_are_rejected_for_free():
    api = StandIn(write=lambda question: TOO_LONG)
    events, meter = record(api)
    assert count(events, "dropped") == 6
    assert meter.calls == 18  # 6 terms x 3 drafts, and no paid reviews
    assert events[-1]["type"] == "stopped"


def test_never_approved_uses_every_call_but_no_more():
    settings = ReviewSettings()
    events, meter = record(StandIn(review=lambda question: (False, "No.")), settings)
    assert count(events, "dropped") == 6
    assert meter.calls == most_calls(settings) == 36


def test_call_limit():
    async def two_calls():
        ai = RealAI(StandIn().client, Meter(max_calls=1))
        await ai.write("lock", None)
        await ai.write("lock", None)
    with pytest.raises(TooManyCalls):
        asyncio.run(two_calls())


def test_unusable_answer_stops_the_run_but_is_paid_for():
    meter = Meter(10)
    ai = RealAI(StandIn(stop="refusal").client, meter)
    with pytest.raises(UnusableAnswer):
        asyncio.run(ai.write("lock", None))
    assert meter.cost > 0


def test_key_is_not_in_the_recording():
    events, meter = record(StandIn())
    assert "not-a-real-key" not in json.dumps(events)
