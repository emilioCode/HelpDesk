import { defer, Observable } from 'rxjs';
import { finalize, tap } from 'rxjs/operators';

// Calls that are on their way and that somebody can wait for, until all of them (and the ones they led to) have ended.
export class Batch {
  private active = 0;
  private good = true;
  private waiting: ((good: boolean) => void)[] = [];

  get busy(): boolean { return this.active > 0; }

  begin(): void { this.active++; }
  fail(): void { this.good = false; }
  forget(): void { this.good = true; }
  end(): void {
    this.active--;
    if (!this.busy) { this.waiting.splice(0).forEach(resolve => resolve(this.good)); }
  }

  /** When nothing is on its way: true if none of the calls failed. */
  settled(): Promise<boolean> {
    return this.busy ? new Promise(resolve => this.waiting.push(resolve)) : Promise.resolve(this.good);
  }
}

export class Tracker {
  /** How many calls have started since the beginning: tells whether something was sent. */
  started = 0;
  private all = new Batch();
  private followed = new Set<Batch>();

  get busy(): boolean { return this.all.busy; }
  settled(): Promise<boolean> { return this.all.settled(); }

  /** Only the calls that start from now on, whatever was on its way before; until `leave`. */
  follow(): Batch {
    const batch = new Batch();
    this.followed.add(batch);
    return batch;
  }
  leave(batch: Batch): void { this.followed.delete(batch); }

  /** The same call, counted from when it is sent until the screen has handled its answer. */
  track<T>(call: Observable<T>, accepted: (answer: T) => boolean = () => true): Observable<T> {
    return defer(() => {
      if (!this.busy) { this.all.forget(); }
      const batches = [this.all, ...this.followed];
      const fail = () => batches.forEach(batch => batch.fail());
      this.started++;
      batches.forEach(batch => batch.begin());
      return call.pipe(
        tap({ next: answer => { if (!accepted(answer)) { fail(); } }, error: fail }),
        finalize(() => batches.forEach(batch => batch.end()))
      );
    });
  }
}
