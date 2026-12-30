/** Numbers copied from the three papers. Nothing here is our own or adjusted. */

export const JIAO = {
  source: "Jiao, Wang, Song & Du (2022), ITM Web of Conferences 47, 02052",
  url: "https://www.itm-conferences.org/articles/itmconf/pdf/2022/07/itmconf_cccar2022_02052.pdf",
  arrivalsPerMinute: 19.3,
  servedPerMinutePerWindow: 3.1,
  /** Simulated average wait in whole seconds, by number of windows. */
  waitSeconds: [
    { windows: 4, seconds: 1376 },
    { windows: 5, seconds: 669 },
    { windows: 6, seconds: 313 },
    { windows: 7, seconds: 15 },
    { windows: 8, seconds: 9 },
    { windows: 9, seconds: 5 },
    { windows: 10, seconds: 1 },
    { windows: 11, seconds: 1 },
  ],
};

export const USLUER = {
  source: "Usluer (2025), Ege Academic Review 25(2), 351-360",
  url: "https://doi.org/10.21121/eab.20250207",
  /** Customers arriving in each hour from 11:00. */
  arrivalsPerHour: [1500, 1200, 600],
  cardSeconds: { kind: "triangular", min: 9, mode: 15, max: 17 },
  foodSeconds: { kind: "triangular", min: 30, mode: 40, max: 45 },
  /** Average total wait in minutes. S3 (moving students between floors) is left out on purpose. */
  scenarios: [
    { label: "Baseline", cardShare: 0.8, machines: 4, cooks: 12, even: false, minutes: 14.429 },
    { label: "S1: only 50% use a card machine", cardShare: 0.5, machines: 4, cooks: 12, even: false, minutes: 14.378 },
    { label: "S2: 5 card machines", cardShare: 0.8, machines: 5, cooks: 12, even: false, minutes: 14.4 },
    { label: "S4: 14 cooks", cardShare: 0.8, machines: 4, cooks: 14, even: false, minutes: 4.3502 },
    { label: "S5: arrivals spread evenly", cardShare: 0.8, machines: 4, cooks: 12, even: true, minutes: 1.0487 },
    { label: "S6: 5 card machines and 14 cooks", cardShare: 0.8, machines: 5, cooks: 14, even: false, minutes: 4.1922 },
  ],
} as const;

export const AHMAD = {
  source: "Ahmad, Ng, Airdzaman, Ang & Suliano (2020), IJITEE 9(7)",
  url: "https://www.ijitee.org/wp-content/uploads/papers/v9i7/G5701059720.pdf",
  /** 28 real customers, timed by the authors. Arrivals are minutes after 12:00. */
  arrivals: [0, 3, 4, 5, 8, 9, 11, 14, 17, 18, 21, 22, 28, 31, 35, 37, 38, 39, 42, 46, 48, 50, 52, 53, 54, 57, 59, 60],
  riceMinutes: [0.25, 0.25, 0.5, 1, 0.5, 0.5, 0.5, 0.25, 0.25, 1, 0.5, 0.5, 0.25, 0.5, 0.25, 1, 1, 1, 0.25, 0.5, 0.5, 0.5, 0.5, 1, 1, 0.25, 0.5, 1],
  payMinutes: [0.25, 0.25, 1, 1, 0.25, 0.5, 0.5, 0.25, 0.25, 0.5, 0.25, 0.5, 0.25, 0.5, 0.25, 0.5, 1, 1, 0.25, 0.5, 0.5, 0.5, 0.5, 1, 1, 0.25, 1, 1],
  /** Average wait from the authors' own simulation, not from the 28 customers. */
  simulatedWaitMinutes: 5.2557,
};
