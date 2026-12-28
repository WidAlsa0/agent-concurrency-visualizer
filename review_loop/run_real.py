"""Runs the review loop with real AI agents. This costs money, so it asks first."""
import asyncio
import os
from datetime import datetime
from getpass import getpass

import find_simulation
from anthropic import AsyncAnthropic
from event_log import EventLog
from real_ai import MAX_TOKENS, MODEL, OUTPUT_PRICE, Meter, RealAI
from run_review import ReviewSettings, run


class CostLog(EventLog):
    """Also writes down the model, and the cost so far, for the page."""

    def __init__(self, meter, **options):
        super().__init__(**options)
        self.meter = meter

    def record(self, type, **details):
        if type == "run_started":
            details["model"] = MODEL
        super().record(type, **details, cost=round(self.meter.cost, 6))


def most_calls(settings):
    return settings.terms * settings.max_reviews * 2  # each trip is one write and one review


async def run_real(settings, client, log, meter):
    await run(settings, log, ai_class=lambda name, settings: RealAI(client, meter))


def main():
    settings = ReviewSettings()
    meter = Meter(most_calls(settings))
    most_cost = meter.max_calls * MAX_TOKENS * OUTPUT_PRICE
    print(f"This makes at most {meter.max_calls} paid calls to {MODEL}, for about ${most_cost:.2f} at most.")
    if input("Type yes to go on: ").strip().lower() != "yes":
        print("Stopped. Nothing was charged.")
        return

    # The key is only kept in memory while this runs. Never write it in a file.
    key = os.environ.get("ANTHROPIC_API_KEY") or getpass("Paste your API key (it stays hidden): ").strip()
    client = AsyncAnthropic(api_key=key, timeout=60)
    log = CostLog(meter, show=True)
    name = "failed_run"
    try:
        asyncio.run(run_real(settings, client, log, meter))
        name = "real_run"
    except* Exception as problems:
        print("\nThe run stopped early:")
        for problem in problems.exceptions:
            print(f"  {type(problem).__name__}: {problem}")
    finally:
        path = f"{name}_{datetime.now():%Y-%m-%d_%H%M%S}.jsonl"
        log.save(path)
        print(f"\n{meter.calls} calls, ${meter.cost:.4f}. Saved {len(log.events)} events to {path}")


if __name__ == "__main__":
    main()
