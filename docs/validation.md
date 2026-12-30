# How we checked the simulation

This page is written by `npm run validate`. Do not edit it by hand.

## The short version

We ran our engine on 9 checks where the answer is published or can be worked out another way.
5 match, 0 close, 3 differ, and 1 can't be compared fairly.
We did not adjust anything to get closer to a published number.

## What this proves, and what it does not

- It shows whether the queue logic is correct. The textbook formulas have exact answers, so a bug would show up there.
- It does **not** show that our estimates are right for a real canteen. We have no measured waits from one.
- The published waits below come from other people's simulations. They are not measured waits. Agreeing with them only means two models agree.
- To test real accuracy, someone would need to time real queues and compare them with our estimates.

## How the verdicts work

The program decides each verdict with these rules. A check gets the verdict of its worst row.

- **Match**: within 2% of the expected number. A paper's whole-second figures also match if we are within half a second, because of rounding.
- **Close**: within 10%.
- **Differs**: more than 10% away.
- **Not comparable**: customers arrive at least as fast as they can be served, so there is no steady average to compare.

## How the runs work

- Textbook and 7 to 11 window rows: 20 separate runs of 500,000 customers each. We throw away the first 10% of each run, because the line starts empty.
- 4 to 6 window rows: 20 separate runs that start with no line, with nothing thrown away.
- Dining hall rows: 200 simulated lunches each, grouped into 20 batches.
- The 95% range shows how much our average could move through luck alone. It does not cover wrong assumptions.
- The starting seed is 1, so running it again gives the same numbers.

## Results

### One server, random serving times (M/M/1)

Verdict: **Match**. Our simulation is within 1.0% of the exact answer at every load tested.

| Case | Ours (minutes) | 95% range | Exact formula | Verdict |
| --- | --- | --- | --- | --- |
| Servers busy 50% of the time | 1.00 | 0.99 to 1.00 | 1.00 | Match |
| Servers busy 80% of the time | 4.01 | 3.98 to 4.05 | 4.00 | Match |
| Servers busy 90% of the time | 9.09 | 8.96 to 9.23 | 9.00 | Match |

Source: Standard queueing theory formula

### One server, equal serving times (M/D/1)

Verdict: **Match**. Our simulation is within 0.5% of the exact answer at every load tested.

| Case | Ours (minutes) | 95% range | Exact formula | Verdict |
| --- | --- | --- | --- | --- |
| Servers busy 50% of the time | 0.50 | 0.50 to 0.50 | 0.50 | Match |
| Servers busy 80% of the time | 2.00 | 1.98 to 2.01 | 2.00 | Match |
| Servers busy 90% of the time | 4.52 | 4.47 to 4.58 | 4.50 | Match |

Source: Standard queueing theory formula

### Three servers sharing one line (M/M/3, Erlang C)

Verdict: **Match**. Our simulation is within 0.8% of the exact answer at every load tested.

| Case | Ours (minutes) | 95% range | Exact formula | Verdict |
| --- | --- | --- | --- | --- |
| Servers busy 50% of the time | 0.16 | 0.16 to 0.16 | 0.16 | Match |
| Servers busy 80% of the time | 1.08 | 1.07 to 1.09 | 1.08 | Match |
| Servers busy 90% of the time | 2.75 | 2.70 to 2.80 | 2.72 | Match |

Source: Standard queueing theory formula

### University canteen, 7 to 11 windows, against the exact formula

Verdict: **Match**. Using the paper's inputs, we are within 1.1% of the exact answer.

| Case | Ours (seconds) | 95% range | Exact formula | Verdict |
| --- | --- | --- | --- | --- |
| 7 windows | 17.52 | 17.24 to 17.79 | 17.32 | Match |
| 8 windows | 4.53 | 4.49 to 4.57 | 4.50 | Match |
| 9 windows | 1.63 | 1.61 to 1.65 | 1.62 | Match |
| 10 windows | 0.63 | 0.62 to 0.64 | 0.63 | Match |
| 11 windows | 0.25 | 0.24 to 0.25 | 0.25 | Match |

Source: [Inputs from Jiao, Wang, Song & Du (2022), ITM Web of Conferences 47, 02052. Answer from the Erlang C formula.](https://www.itm-conferences.org/articles/itmconf/pdf/2022/07/itmconf_cccar2022_02052.pdf)

### The same canteen, against the paper's own simulation

Verdict: **Differs**. We disagree with the paper on 4 of 5 rows. The paper itself is away from the exact formula on 4 of 5 rows, after allowing for its rounding.

| Case | Ours (seconds) | 95% range | Paper's simulation | Verdict | Note |
| --- | --- | --- | --- | --- | --- |
| 7 windows | 17.52 | 17.24 to 17.79 | 15 | Differs | The exact formula gives 17.32 s. |
| 8 windows | 4.53 | 4.49 to 4.57 | 9 | Differs | The exact formula gives 4.50 s. |
| 9 windows | 1.63 | 1.61 to 1.65 | 5 | Differs | The exact formula gives 1.62 s. |
| 10 windows | 0.63 | 0.62 to 0.64 | 1 | Match | The exact formula gives 0.63 s. |
| 11 windows | 0.25 | 0.24 to 0.25 | 1 | Differs | The exact formula gives 0.25 s. |

Source: [Jiao, Wang, Song & Du (2022), ITM Web of Conferences 47, 02052](https://www.itm-conferences.org/articles/itmconf/pdf/2022/07/itmconf_cccar2022_02052.pdf)

### The same canteen with too few windows (4 to 6)

Verdict: **Not comparable**. People arrive faster than these windows can serve, so the line never settles and the average wait depends on how long you simulate. The paper does not say how long it simulated, so no fair comparison is possible.

| Case | Ours (seconds) | 95% range | Paper's simulation | Verdict |
| --- | --- | --- | --- | --- |
| 4 windows, first 60 minutes | 1006 | 961 to 1051 | 1376 | Not comparable |
| 4 windows, first 120 minutes | 2051 | 1962 to 2140 | 1376 | Not comparable |
| 5 windows, first 60 minutes | 448 | 411 to 485 | 669 | Not comparable |
| 5 windows, first 120 minutes | 932 | 862 to 1002 | 669 | Not comparable |
| 6 windows, first 60 minutes | 106 | 81.48 to 130 | 313 | Not comparable |
| 6 windows, first 120 minutes | 214 | 163 to 266 | 313 | Not comparable |

Source: [Jiao, Wang, Song & Du (2022), ITM Web of Conferences 47, 02052](https://www.itm-conferences.org/articles/itmconf/pdf/2022/07/itmconf_cccar2022_02052.pdf)

### Campus dining hall with card machines and cooks

Verdict: **Differs**. Results across 6 scenarios. Match: 3. Close: 2. Differs: 1. The paper has two floors but does not say how the cooks are split, so we assume all cooks share one line. Scenario S3 only moves students between floors, so we cannot model it.

| Case | Ours (minutes) | 95% range | Paper's simulation | Verdict |
| --- | --- | --- | --- | --- |
| Baseline | 14.18 | 13.97 to 14.38 | 14.429 | Match |
| S1: only 50% use a card machine | 14.14 | 13.93 to 14.35 | 14.378 | Match |
| S2: 5 card machines | 14.15 | 13.95 to 14.36 | 14.4 | Match |
| S4: 14 cooks | 4.26 | 4.11 to 4.41 | 4.3502 | Close |
| S5: arrivals spread evenly | 0.79 | 0.74 to 0.85 | 1.0487 | Differs |
| S6: 5 card machines and 14 cooks | 4.10 | 3.96 to 4.24 | 4.1922 | Close |

Source: [Usluer (2025), Ege Academic Review 25(2), 351-360](https://doi.org/10.21121/eab.20250207)

### 28 real customers replayed one by one

Verdict: **Match**. Our engine is compared with a separate one-line calculation on the same recorded times. The waits are worked out from those times. They are not measured waits. We add rice and payment together and leave out the time spent picking dishes.

| Case | Ours (minutes) | 95% range | Separate calculation | Verdict |
| --- | --- | --- | --- | --- |
| Average wait | 0.16 | not random | 0.16 | Match |
| Longest wait | 1.50 | not random | 1.50 | Match |

Source: [Recorded times from Ahmad, Ng, Airdzaman, Ang & Suliano (2020), IJITEE 9(7)](https://www.ijitee.org/wp-content/uploads/papers/v9i7/G5701059720.pdf)

### The same cafeteria, against the paper's own simulation

Verdict: **Differs**. Not reproduced. The 28 customers needed 31.5 minutes of work, spread over about an hour, so long lines are not expected. The paper's figure comes from a different model with its own assumed times and extra dish stations. The paper does not explain how the worker is shared or whether picking dishes counts as waiting.

| Case | Ours (minutes) | 95% range | Paper's simulation | Verdict |
| --- | --- | --- | --- | --- |
| Average wait | 0.16 | not random | 5.2557 | Differs |

Source: [Ahmad, Ng, Airdzaman, Ang & Suliano (2020), IJITEE 9(7)](https://www.ijitee.org/wp-content/uploads/papers/v9i7/G5701059720.pdf)

## Why some results differ

- **Jiao et al.** We use the paper's arrival and serving speeds. Our numbers agree with the exact formula for those speeds, and most of the paper's do not. The paper does not say how long it simulated. A short run could explain the gap, but we can't confirm that.
- **Usluer.** The paper has two floors and does not say how it splits the cooks. We put all the cooks behind one line. The paper reports a total across its lines, which may not be averaged the same way as ours. We report the average total wait per customer. When arrivals are spread evenly, the cooks are busy about 98% of the time, so small differences between models change the wait a lot.
- **Ahmad et al.** We could not reproduce the paper's simulated wait from its own recorded customers. The paper leaves out details we would need to rebuild its model. Its recorded times also disagree with themselves for customer 20, where the clock shows a 4 minute gap and the gap column says 2. We use the clock times. Using the 2 minute gap instead gives the same waits.
