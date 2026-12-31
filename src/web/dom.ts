/** Small helpers for building the page. Text always goes in as text, never as HTML. */

type Child = Node | string;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attributes: Record<string, string> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

export function svg(tag: string, attributes: Record<string, string | number>, text?: string): SVGElement {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

export function byId(id: string): HTMLElement {
  return document.getElementById(id)!;
}

export function button(label: string, onClick: () => void, className = ""): HTMLButtonElement {
  const node = el("button", { type: "button", class: className }, label);
  node.addEventListener("click", onClick);
  return node;
}

/** Make a dialog close from its Close button and from a tap outside it. */
export function setUpDialog(dialog: HTMLDialogElement): void {
  dialog.addEventListener("click", (e) => {
    const target = e.target as HTMLElement;
    if (target === dialog || target.closest("[data-close]")) dialog.close();
  });
}

/** A labelled input (or select) with a place for its error message. */
export function field(
  name: string,
  label: string,
  control: HTMLInputElement | HTMLSelectElement,
  onChange: (value: string) => void,
  hint?: string,
): HTMLElement {
  const id = `field-${name}`;
  control.id = id;
  control.dataset.field = name;
  const help = el("small", { id: `${id}-hint` }, hint ?? "");
  const error = el("small", { id: `${id}-error`, class: "error", "data-error-for": name });
  control.setAttribute("aria-describedby", hint ? `${help.id} ${error.id}` : error.id);
  control.addEventListener("input", () => onChange(control.value));
  const box = el("div", { class: "field" }, el("label", { for: id }, label), control);
  if (hint) box.append(help);
  box.append(error);
  return box;
}

export function input(type: "text" | "number" | "time", value: string | number, extra: Record<string, string> = {}) {
  return el("input", { type, value: String(value), autocomplete: "off", ...extra });
}

export function select(options: [value: string, label: string][], value: string): HTMLSelectElement {
  const node = el("select", {}, ...options.map(([v, text]) => el("option", { value: v }, text)));
  node.value = value;
  return node;
}

/** An empty box must become NaN, not 0, so that validation catches it. */
export function toNumber(text: string): number {
  return text.trim() === "" ? NaN : Number(text);
}

/** Show each message next to its field, and clear the rest. */
export function showErrors(errors: Map<string, string>): void {
  document.querySelectorAll<HTMLElement>("[data-error-for]").forEach((node) => {
    const message = errors.get(node.dataset.errorFor!) ?? "";
    if (node.textContent !== message) node.textContent = message;
  });
  document.querySelectorAll<HTMLElement>("[data-field]").forEach((control) => {
    control.setAttribute("aria-invalid", String(errors.has(control.dataset.field!)));
  });
}
