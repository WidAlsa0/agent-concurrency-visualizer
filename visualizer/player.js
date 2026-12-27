// Keeps track of where we are in the show. It knows nothing about drawing.
class Player {
  constructor(timeline) {
    this.timeline = timeline;
    this.end = timeline[timeline.length - 1].end;
    this.screenTime = 0;
    this.playing = true;
    this.stopAt = null;  // when stepping: the number of the event to stop after
  }

  moment() {
    return momentAt(this.timeline, this.screenTime, this.stopAt);
  }

  // Called once per frame.
  advance(seconds) {
    if (!this.playing) return;
    const limit = this.stopAt === null ? this.end : this.timeline[this.stopAt - 1].end;
    this.screenTime = Math.min(limit, this.screenTime + seconds);
    if (this.screenTime === limit) this.playing = false;
  }

  playOrPause() {
    if (this.playing) {
      this.playing = false;
    } else if (this.screenTime === this.end) {
      this.restart();
    } else {
      this.stopAt = null;
      this.playing = true;
    }
  }

  restart() {
    this.screenTime = 0;
    this.stopAt = null;
    this.playing = true;
  }

  // Plays one event, then pauses. Finishes the current movement first.
  next() {
    const { count, progress } = this.moment();
    const target = progress < 1 ? count : count + 1;
    if (target > this.timeline.length) return;
    this.stopAt = target;
    this.playing = true;
  }

  // Jumps to how things were just before the current event.
  back() {
    const target = Math.max(1, this.moment().count - 1);
    this.stopAt = target;
    this.screenTime = this.timeline[target - 1].end;
    this.playing = false;
  }

  // Jumps to any moment and waits there.
  seek(screenTime) {
    this.screenTime = Math.min(this.end, screenTime);
    this.stopAt = null;
    this.playing = false;
  }
}
