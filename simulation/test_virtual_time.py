import pytest

from agents import Settings
from broken_queues import BUGS, SETUPS
from test_queue import check_log, random_settings
from virtual_time import run_virtually


@pytest.mark.parametrize("seed", range(300))
def test_virtual_runs_follow_the_same_rules(seed):
    settings = random_settings(seed)
    check_log(run_virtually(settings), settings)


def test_same_settings_give_the_same_run():
    assert run_virtually(Settings()) == run_virtually(Settings())


# Each bug must show up in the setup the page uses for it.

def run_setup(bug):
    return run_virtually(Settings(**SETUPS[bug], bug=bug))


def test_if_crashes_a_consumer():
    ending = run_setup("if")[-1]
    assert (ending["type"], ending["error"]) == ("crashed", "IndexError")


def test_no_signal_gets_stuck():
    assert run_setup("no_signal")[-1]["type"] == "stuck"


@pytest.mark.parametrize("bug", ["no_lock", "no_limit"])
def test_buffer_goes_over_capacity(bug):
    deepest = max(event.get("depth", 0) for event in run_setup(bug))
    assert deepest > SETUPS[bug]["capacity"]


# The Fix button uses the same setup with the correct queue.

@pytest.mark.parametrize("bug", BUGS)
@pytest.mark.parametrize("seed", range(50))
def test_fix_cures_it(bug, seed):
    settings = Settings(**{**SETUPS[bug], "seed": seed})
    check_log(run_virtually(settings), settings)
