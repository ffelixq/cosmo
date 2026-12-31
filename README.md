# Cosmo

**How long will I queue for lunch, and when should I go?**

Cosmo simulates a school canteen's lunch break and estimates the wait at each stall. Tell it when your class ends and when you must be back. It suggests a stall and a time to join the line, with a range such as "6 to 10 min".

Made for [Cosmo Hacks 2026](https://cosmohacks.devpost.com), theme: Tech for Student & Community Life.

**Try it:** https://ffelixq.github.io/cosmo/

There are two pages:

- **Which line?** is a menu board of waits. Drag the time and the shortest line moves to the top, or tell it your break times and it suggests a stall and a time to join.
- **Fix the rush** shows a whole school as dots, one per student. Drag the class times apart until everyone gets time to eat, and try to beat the computer. Tap a dot for that student's story, then rewind the day to see where their line began.

The sample canteen on the site is made up. You can replace it with your own stalls, staff and class times. It is a planning tool, not a prediction for any real school.

## How it works

There is no machine learning. That would need hundreds of real queue records, which we don't have. Cosmo plays out the lunch break step by step instead:

1. **Classes end.** Each student gets a slightly different walking time, so people arrive in a wave.
2. **Students pick a stall.** Popular stalls attract more people, and long lines put people off.
3. **The line moves.** Whenever a staff member finishes a customer, the next person steps up. The program jumps from one finish to the next, which is called *discrete-event simulation*.
4. **"What if I joined now?"** Every 2 minutes, the program copies each line, adds one extra person at the back, and plays the copy forward to see how long they wait.
5. **Repeat.** It simulates up to 200 lunches with different random timings. The range shown is where 8 in 10 of them landed.

The best time to go is the shortest typical wait that still leaves you time to eat, even on a slow day (the worst 1 in 10).

## How "Fix the rush" works

- **Same luck, one change.** Every student has their own fixed random numbers for walking, choosing and ordering. When you move a class, the day is replayed with the same luck, so any difference comes from your change.
- **Rewind.** You are served when the person before you finishes, and they were served when the person before *them* finished. The program follows those links back to someone who walked straight up. That is where the line began.
- **What would have helped.** It replays the day with one change at a time (each class moved by 5, 10 or 15 minutes, or one more person at the stall) and keeps only the changes that really work for that student.
- **The computer's plan.** It improves one class at a time until nothing gets better, starting from three different plans. This finds a good plan, not always the perfect one. It searches on one set of simulated days. You and the computer are then scored on days it has not seen.
- **Fictional people.** Aisyah, Wei Jie, Priya and Hui Min are made up. Their needs change the simulation: one usable stall, a longer route, leaving late and eating slowly.

The school day, the 45 minute break and the 15 minutes to eat are our assumptions. You can change them, or use the canteen you set up on the first page.

## Where the numbers come from

| Number | Value | Source |
|---|---|---|
| Time to be served | 30 to 45 s, usually 40 s | Usluer (2025) |
| Time to pay | 9 to 17 s, usually 15 s | Usluer (2025), timing for a card top-up machine, used as a stand-in |
| Stalls, staff, class sizes, walking times, how much lines put people off | See `src/engine/sampleCanteen.ts` | **Our assumptions** |

We did not collect any data ourselves.

## Can you trust it?

The queue logic matches the exact textbook answers to within 1.1%. Against other researchers' canteen simulations the results are mixed: five of six dining hall scenarios land within 10%, and some other published figures do not match. We report those too, and we did not adjust anything to fit.

This shows the queue logic is right. It does **not** show accuracy for a real canteen, because we have no measured waits to compare with. Full results: [docs/validation.md](docs/validation.md).

Known limits:

- The range covers day-to-day luck, not wrong inputs.
- Nobody gives up and leaves the line, and stalls never run out of food.
- People come one by one, not in groups of friends.

## Run it

You need Node.js 22 or newer.

```sh
npm install
npm run dev        # open the site
npm test           # run the tests
npm run validate   # redo the accuracy checks (about 40 seconds)
```

## Find your way around the code

| Folder | What it does |
|---|---|
| `src/engine/` | The simulation. Start with `stallLine.ts`, then `simulate.ts`. For the game: `day.ts`, `rewind.ts`, `plan.ts` |
| `src/validation/` | Accuracy checks against formulas and published studies |
| `src/play/` | The "Fix the rush" page. `story.ts` writes the sentences, `scene.ts` draws the canteen |
| `src/web/` | The "Which line?" page. `state.ts` and `answer.ts` hold the logic, `board.ts` draws the stalls, `main.ts` connects the page |
| `tests/` | Automated tests |

## How AI was used

Felix chose the problem and the direction. Claude (Anthropic) was used through Claude Code to research the published data, and to write the simulation, website, tests and documentation in this repository, following Felix's instructions. Commits are made under Felix's account.

## Sources

- Usluer, F. O. (2025). Solving Queue Problems in a Campus Dining Service with Discrete Event Simulation. *Ege Academic Review, 25*(2), 351-360. https://doi.org/10.21121/eab.20250207
- Jiao, S., Wang, X., Song, D., & Du, S. (2022). Simulation and optimization of university canteen service under the situation of epidemic prevention and control based on queuing theory. *ITM Web of Conferences, 47*, 02052. [PDF](https://www.itm-conferences.org/articles/itmconf/pdf/2022/07/itmconf_cccar2022_02052.pdf)
- Ahmad, S. A., Ng, K. W., Airdzaman, S. H., Ang, M. C., & Suliano, S. B. (2020). Improving Queuing System with Limited Resources using TRIZ and Arena Simulation. *IJITEE, 9*(7). https://doi.org/10.35940/ijitee.G5701.059720

## License

MIT
