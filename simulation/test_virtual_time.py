import pytest

import run_agents
from agents import Settings
from test_queue import NoWakeUpOnClose, check_log, random_settings
from virtual_time import Stuck, run_virtually


@pytest.mark.parametrize("seed", range(300))
def test_virtual_runs_follow_the_same_rules(seed):
    settings = random_settings(seed)
    check_log(run_virtually(settings), settings)


def test_same_settings_give_the_same_run():
    assert run_virtually(Settings()) == run_virtually(Settings())


def test_a_stuck_run_is_noticed(monkeypatch):
    monkeypatch.setattr(run_agents, "BoundedQueue", NoWakeUpOnClose)
    with pytest.raises(Stuck):
        for seed in range(300):
            run_virtually(random_settings(seed))
