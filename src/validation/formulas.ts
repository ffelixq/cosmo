/**
 * Exact answers from queueing theory, for lines simple enough to have one.
 *
 * They give the average wait in line (not counting being served) after the line
 * has been running for a long time. In the names, "M" means random (exponential),
 * "D" means always the same, and the last part is the number of servers.
 *
 * arrivalRate = customers per minute. serviceRate = customers one server can
 * finish per minute. All of them need arrivals to be slower than the servers.
 */

/** Random arrivals, random serving times, `servers` servers sharing one line (Erlang C). */
export function waitMMc(arrivalRate: number, serviceRate: number, servers: number): number {
  const capacity = servers * serviceRate;
  if (arrivalRate >= capacity) return Infinity; // The line would grow forever.
  const offered = arrivalRate / serviceRate; // Average number of busy servers.
  // Build up offered^n / n! one step at a time.
  let term = 1;
  let sum = 0;
  for (let n = 0; n < servers; n++) {
    sum += term;
    term *= offered / (n + 1);
  }
  const allBusy = term / (1 - arrivalRate / capacity);
  const chanceOfWaiting = allBusy / (sum + allBusy);
  return chanceOfWaiting / (capacity - arrivalRate);
}

/** Random arrivals, random serving times, one server. */
export function waitMM1(arrivalRate: number, serviceRate: number): number {
  const load = arrivalRate / serviceRate;
  return load < 1 ? load / (serviceRate - arrivalRate) : Infinity;
}

/** Random arrivals, every customer takes the same time, one server. Half the M/M/1 wait. */
export function waitMD1(arrivalRate: number, serviceRate: number): number {
  return waitMM1(arrivalRate, serviceRate) / 2;
}

/**
 * One server and a known list of customers (Lindley's rule): you wait as long as
 * the person before you waited, plus their serving time, minus your head start gap.
 */
export function waitsOneServer(arrivals: number[], serviceMinutes: number[]): number[] {
  const waits: number[] = [];
  arrivals.forEach((time, i) => {
    if (i === 0) waits.push(0);
    else waits.push(Math.max(0, waits[i - 1]! + serviceMinutes[i - 1]! - (time - arrivals[i - 1]!)));
  });
  return waits;
}
