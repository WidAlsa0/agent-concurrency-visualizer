import json
import time


class EventLog:
    def __init__(self, show=False, clock=time.monotonic):
        self.events = []
        self.show = show
        self.clock = clock  # real time, unless we're given another clock
        self.start = clock()

    def record(self, type, **details):
        event = {
            "seq": len(self.events) + 1,
            "time": round(self.clock() - self.start, 3),
            "type": type,
            **details,
        }
        self.events.append(event)
        if self.show:
            extra = "  ".join(f"{key}={value}" for key, value in details.items())
            print(f"{event['seq']:3}  {event['time']:6.3f}s  {type:14}  {extra}")

    def save(self, path):
        with open(path, "w") as file:
            for event in self.events:
                file.write(json.dumps(event) + "\n")
