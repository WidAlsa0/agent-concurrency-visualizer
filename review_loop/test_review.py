import random
from collections import deque

import pytest

from broken_loops import ClosesWhenEmpty, NewDraftsFirst
from run_review import TERMS, ReviewSettings, run_virtually
from two_buffers import ReviewLoop


def random_settings(seed):
    rng = random.Random(seed)
    # Half of the runs use fixed times, so agents often act at the same moment.
    same_time = rng.random() < 0.5
    return ReviewSettings(
        drafts_capacity=rng.randint(1, 3),
        revisions_capacity=rng.randint(1, 3),
        writers=rng.randint(1, 4),
        reviewers=rng.randint(1, 4),
        terms=rng.randint(1, len(TERMS)),
        write_time=(1, 1) if same_time else (0.5, 3),
        review_time=(1, 1) if same_time else (0.5, 3),
        rejection_rate=rng.choice([0, 0.3, 0.7, 1]),
        max_reviews=rng.randint(1, 4),
        seed=seed,
    )


def check_run(settings, loop_class=ReviewLoop):
    events = run_virtually(settings, loop_class)
    check_log(events, settings)


def check_log(events, settings):
    assert events[-1]["type"] == "stopped", f"the run ended with {events[-1]['type']}"

    buffers = {"drafts": deque(), "revisions": deque()}  # our own copies, rebuilt from the log
    capacity = {"drafts": settings.drafts_capacity, "revisions": settings.revisions_capacity}
    started, settled, stopped = [], [], []
    reviews = {}

    for event in events:
        kind, item = event["type"], event.get("item")
        if "buffer" in event:
            buffer = buffers[event["buffer"]]
            if kind == "put":
                buffer.append(item)
            elif kind == "get":
                assert buffer.popleft() == item, "drafts came out in the wrong order"
            assert event["depth"] == len(buffer), "recorded depth is wrong"
            assert len(buffer) <= capacity[event["buffer"]], "a buffer went over its limit"

        if kind == "write_started" and event["draft"] == 1:
            assert not buffers["revisions"], "a new draft started while a revision was waiting"
            started.append(item)
            in_circulation = len(started) - len(settled)
            assert in_circulation <= settings.drafts_capacity + settings.writers + settings.reviewers
        elif kind == "review_started":
            reviews.setdefault(item, []).append(event["draft"])
        elif kind in ("approved", "dropped"):
            settled.append(item)
        elif kind == "stopped":
            stopped.append(event["agent"])

    expected = sorted(TERMS[:settings.terms])
    assert sorted(started) == expected, "a term was not started exactly once"
    assert sorted(settled) == expected, "a draft was not settled exactly once"
    assert not buffers["drafts"] and not buffers["revisions"], "work was left behind"
    for item, numbers in reviews.items():
        assert numbers == list(range(1, len(numbers) + 1)), f"{item} skipped or repeated a draft"
        assert len(numbers) <= settings.max_reviews, f"{item} had too many reviews"
    assert len(stopped) == len(set(stopped)) == settings.writers + settings.reviewers


# The real loop must pass every time.

@pytest.mark.parametrize("seed", range(500))
def test_every_draft_is_settled_once(seed):
    check_run(random_settings(seed))


def test_a_reviewer_who_never_approves_still_finishes():
    settings = ReviewSettings(rejection_rate=1.0)
    events = run_virtually(settings)
    check_log(events, settings)
    kinds = [event["type"] for event in events]
    assert kinds.count("dropped") == settings.terms
    assert kinds.count("review_started") == settings.terms * settings.max_reviews


# Broken loops must be noticed. Otherwise the tests above prove little.

@pytest.mark.parametrize(
    "loop_class, expected_ending", [(NewDraftsFirst, "stuck"), (ClosesWhenEmpty, "crashed")]
)
def test_broken_loop_is_noticed(loop_class, expected_ending):
    endings = [run_virtually(ReviewSettings(terms=12, seed=seed), loop_class)[-1]["type"] for seed in range(50)]
    assert expected_ending in endings


def test_no_review_limit_never_finishes():
    settings = ReviewSettings(rejection_rate=1.0, max_reviews=1_000_000)
    assert run_virtually(settings)[-1]["type"] == "out_of_time"
