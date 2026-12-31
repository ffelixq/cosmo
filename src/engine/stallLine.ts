/**
 * One stall and its line, moving forward through time.
 *
 * Nothing changes between events, so we never tick second by second. We jump
 * straight to the next moment someone finishes being served. This technique is
 * called discrete-event simulation. All times here are in minutes.
 */

export interface Customer {
  /** Minutes needed at each stage, decided before joining. null = skips that stage. */
  serviceMinutes: (number | null)[];
  /** Called when a stage starts serving them. `after` is whoever they had to wait for. */
  onServe?: (stage: number, at: number, after?: Customer) => void;
  onFinish?: (result: { waited: number; finishedAt: number }) => void;
}

interface Waiting {
  customer: Customer;
  since: number;
  /** Minutes already waited at earlier stages. */
  waitedBefore: number;
}

interface BeingServed {
  customer: Customer;
  doneAt: number;
  waited: number;
}

interface StageState {
  staff: number;
  waiting: Waiting[];
  serving: BeingServed[];
}

export class StallLine {
  private stages: StageState[];
  private now = -Infinity;

  constructor(staffPerStage: number[]) {
    if (!staffPerStage.every((n) => n >= 1)) throw new Error("Every stage needs at least 1 staff.");
    this.stages = staffPerStage.map((staff) => ({ staff, waiting: [], serving: [] }));
  }

  /** Everyone at the stall, in line or being served. */
  get people(): number {
    return this.stages.reduce((n, s) => n + s.waiting.length + s.serving.length, 0);
  }

  /** What a newcomer can see at each stage: how many are in line, and if all staff are busy. */
  get visibleLines(): { waiting: number; allBusy: boolean }[] {
    return this.stages.map((s) => ({
      waiting: s.waiting.length,
      allBusy: s.serving.length >= s.staff,
    }));
  }

  /** Move the clock to `time`, finishing everyone who is done by then. */
  advanceTo(time: number): void {
    for (;;) {
      let nextStage = -1;
      let nextIndex = -1;
      let nextDone = Infinity;
      this.stages.forEach((stage, s) => {
        stage.serving.forEach((b, i) => {
          if (b.doneAt < nextDone) {
            nextDone = b.doneAt;
            nextStage = s;
            nextIndex = i;
          }
        });
      });
      if (nextStage === -1 || nextDone > time) break;
      this.now = nextDone;
      this.finish(nextStage, nextIndex);
    }
    this.now = Math.max(this.now, time);
  }

  /** Add a customer to the back of the line at `time`. */
  join(customer: Customer, time: number): void {
    this.advanceTo(time);
    this.enter(0, customer, 0);
  }

  /** Let everyone still here finish. */
  drain(): void {
    this.advanceTo(Infinity);
  }

  /**
   * "What if I joined right now?" Freeze the stall, put one extra person at the
   * back of a copy of the line, and play the copy forward until they have food.
   * The real line is not affected.
   */
  probe(serviceMinutes: (number | null)[], time: number): { wait: number; total: number } {
    if (![time, ...serviceMinutes].every((x) => x === null || Number.isFinite(x))) {
      throw new Error("Times must be ordinary numbers.");
    }
    this.advanceTo(time);
    const copy = this.copy();
    let answer: { wait: number; total: number } | undefined;
    copy.join(
      {
        serviceMinutes,
        onFinish: (r) => {
          answer = { wait: r.waited, total: r.finishedAt - time };
        },
      },
      time,
    );
    while (!answer) copy.advanceTo(copy.nextFinish());
    return answer;
  }

  private nextFinish(): number {
    let next = Infinity;
    for (const stage of this.stages) for (const b of stage.serving) next = Math.min(next, b.doneAt);
    return next;
  }

  private copy(): StallLine {
    const copy = new StallLine([]);
    // Strip onFinish so that playing the copy forward never reports for real customers.
    const silent = (c: Customer): Customer => ({ serviceMinutes: c.serviceMinutes });
    copy.stages = this.stages.map((s) => ({
      staff: s.staff,
      waiting: s.waiting.map((w) => ({ ...w, customer: silent(w.customer) })),
      serving: s.serving.map((b) => ({ ...b, customer: silent(b.customer) })),
    }));
    copy.now = this.now;
    return copy;
  }

  /** Send a customer to a stage: straight to a free staff member, or into the line. */
  private enter(stageIndex: number, customer: Customer, waited: number): void {
    const stage = this.stages[stageIndex];
    if (!stage) {
      customer.onFinish?.({ waited, finishedAt: this.now });
      return;
    }
    if (customer.serviceMinutes[stageIndex] == null) {
      this.enter(stageIndex + 1, customer, waited);
      return;
    }
    if (stage.serving.length < stage.staff) this.serve(stageIndex, customer, waited);
    else stage.waiting.push({ customer, since: this.now, waitedBefore: waited });
  }

  private serve(stageIndex: number, customer: Customer, waited: number, after?: Customer): void {
    customer.onServe?.(stageIndex, this.now, after);
    const minutes = customer.serviceMinutes[stageIndex] ?? 0;
    this.stages[stageIndex]!.serving.push({ customer, doneAt: this.now + minutes, waited });
  }

  /** One customer is done at a stage: call the next in line, then move them on. */
  private finish(stageIndex: number, servingIndex: number): void {
    const stage = this.stages[stageIndex]!;
    const [done] = stage.serving.splice(servingIndex, 1);
    const next = stage.waiting.shift();
    if (next) {
      this.serve(stageIndex, next.customer, next.waitedBefore + (this.now - next.since), done!.customer);
    }
    this.enter(stageIndex + 1, done!.customer, done!.waited);
  }
}
