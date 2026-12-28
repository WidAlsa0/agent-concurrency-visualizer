"""Breaks one rule at a time, and counts how many runs never finish the work."""
from broken_loops import ClosesWhenEmpty, NewDraftsFirst
from run_review import ReviewSettings, run_virtually
from two_buffers import ReviewLoop

RUNS = 300  # one seed per run


def count(loop_class=ReviewLoop, **settings):
    total = 0
    for seed in range(RUNS):
        events = run_virtually(ReviewSettings(terms=12, seed=seed, **settings), loop_class)
        total += events[-1]["type"] in ("stuck", "crashed", "out_of_time")
    return total


if __name__ == "__main__":
    never_approves = {"rejection_rate": 1.0}
    no_maximum = {"rejection_rate": 1.0, "max_reviews": 1_000_000}

    print(f"Runs that never finished the work, out of {RUNS}")
    print("rule                     broken   kept")
    print(f"revisions first          {count(NewDraftsFirst):6} {count():6}")
    print(f"count unsettled drafts   {count(ClosesWhenEmpty):6} {count():6}")
    print(f"at most 3 reviews        {count(**no_maximum):6} {count(**never_approves):6}")
