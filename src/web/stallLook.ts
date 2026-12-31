/** The colour and drawing each stall carries everywhere on the site. */

/** Bright enough to tell apart, and all light enough for black text. */
const COLOURS = ["#ffd400", "#ff7a4d", "#ff9dc4", "#b9e34b", "#d9b3ff", "#ffb35c", "#6fdcae", "#ffe9b0"];
export const stallColour = (index: number) => COLOURS[index % COLOURS.length]!;

const LINE = 'stroke="#17130c" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"';

const DISHES = {
  chickenRice: `<ellipse cx="80" cy="82" rx="70" ry="22" fill="#fff" ${LINE}/><ellipse cx="80" cy="77" rx="54" ry="14" fill="#f1ece0"/><path d="M34 74c0-30 18-42 36-42s34 12 34 42z" fill="#fff6d8" ${LINE}/><path d="M52 52l3 4M66 44l4 3M78 54l3-4M62 62l4 2M88 62l-3 3" ${LINE}/><path d="M80 76c2-14 10-20 18-20l6 2 8-1 6 3 8 0c8 4 10 10 9 16z" fill="#e8a24c" ${LINE}/><path d="M97 57l-5 18M111 57l-4 18M125 60l-3 16" ${LINE}/><path d="M22 72c4-9 14-10 20-4-4 8-13 9-20 4z" fill="#58b947" ${LINE}/><circle cx="132" cy="70" r="7" fill="#e6321e" ${LINE}/>`,
  noodles: `<path d="M58 40L118 4M66 42L130 14" stroke="#17130c" stroke-width="5" stroke-linecap="round"/><path d="M18 50h124c0 34-22 52-62 52S18 84 18 50z" fill="#fff" ${LINE}/><path d="M26 66c10 8 98 8 108 0" fill="none" stroke="#e6321e" stroke-width="5"/><ellipse cx="80" cy="50" rx="62" ry="15" fill="#ffd97a" ${LINE}/><path d="M32 50c8-10 18 8 28-2s18 8 28-2 18 8 28-2M42 56c10-8 18 6 28-2s20 6 30-2" fill="none" stroke="#c97a10" stroke-width="3"/><path d="M96 40c10-6 24-2 24 7s-14 11-22 6z" fill="#fff" ${LINE}/><circle cx="109" cy="47" r="5" fill="#ff9d1c"/><path d="M44 42l12 2M58 38l9 5" stroke="#3b9b34" stroke-width="6" stroke-linecap="round"/>`,
  tray: `<rect x="10" y="36" width="140" height="62" rx="16" fill="#fff" ${LINE}/><path d="M80 40v54M80 67h66" ${LINE}/><path d="M20 84c0-26 12-36 26-36s26 10 26 36z" fill="#fff6d8" ${LINE}/><path d="M36 62l4 3M50 58l3 4M46 74l5 1" ${LINE}/><path d="M90 58c4-10 12-6 16-10s14 2 20-1 14 6 12 12z" fill="#58b947" ${LINE}/><circle cx="98" cy="82" r="8" fill="#d9541e" ${LINE}/><circle cx="116" cy="84" r="8" fill="#d9541e" ${LINE}/><circle cx="133" cy="81" r="8" fill="#d9541e" ${LINE}/>`,
  burger: `<path d="M28 52c0-26 24-38 50-38s50 12 50 38z" fill="#f0a43c" ${LINE}/><path d="M58 28l5 3M78 22l5 2M98 30l-5 3M70 38l5 2" stroke="#fff6d8" stroke-width="4" stroke-linecap="round"/><path d="M22 56c10-8 16 6 26 0s16 6 26 0 16 6 26 0 18 6 32 0l-4 12H26z" fill="#58b947" ${LINE}/><rect x="24" y="66" width="108" height="16" rx="8" fill="#7a3617" ${LINE}/><path d="M34 66h84l-22 14z" fill="#ffd400" ${LINE}/><path d="M28 84h100c0 12-8 18-18 18H46c-10 0-18-6-18-18z" fill="#f0a43c" ${LINE}/>`,
  drink: `<path d="M88 26L98 2h16" fill="none" stroke="#e6321e" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M48 28h64l-8 74H56z" fill="#fff" ${LINE}/><path d="M51 52h58l-5 47H56z" fill="#c97a3a"/><path d="M48 28h64l-8 74H56z" fill="none" ${LINE}/><rect x="42" y="20" width="76" height="12" rx="6" fill="#fff" ${LINE}/><path d="M64 60l11 3-3 11-11-3zM84 70l11-2 2 11-11 2z" fill="#fff" ${LINE}/>`,
  plate: `<ellipse cx="80" cy="66" rx="48" ry="34" fill="#fff" ${LINE}/><ellipse cx="80" cy="64" rx="32" ry="21" fill="#f1ece0" ${LINE}/><path d="M18 24v20c0 8 12 8 12 0V24M24 24v74M142 98V26c-12 6-13 28-10 40h10" fill="none" stroke="#17130c" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
};
export type Dish = keyof typeof DISHES;

const WORDS: [Dish, RegExp][] = [
  ["drink", /drink|juice|coffee|kopi|teh|\btea\b|bubble|dessert/i],
  ["noodles", /noodle|\bmee\b|\bmian\b|laksa|ramen|pasta|soup|\bban\b|pho/i],
  ["chickenRice", /chicken|duck|roast/i],
  ["burger", /western|burger|grill|fries/i],
  ["tray", /rice|nasi|halal|vegetarian|indian|malay|bento/i],
];

/** Pick a drawing from the stall's name. Anything we don't recognise gets a plate. */
export function dishFor(name: string): Dish {
  return WORDS.find(([, words]) => words.test(name))?.[0] ?? "plate";
}

const markup = (name: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="108" viewBox="0 0 160 108">${DISHES[dishFor(name)]}</svg>`;

/** The drawing as a picture, for the page and for the canvas. */
export function dishPicture(name: string): HTMLImageElement {
  const image = new Image(160, 108);
  image.alt = "";
  image.src = `data:image/svg+xml,${encodeURIComponent(markup(name))}`;
  return image;
}
