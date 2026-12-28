/**
 * A page that is only pretended, as far as Preact and Focus need one. Nothing is laid out on it: it knows what stands
 * where, what is listened to, and what has the keyboard.
 */

/** Where something lies in its window. */
export interface Place {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** An element, or a piece of text, which has only `data`. */
export class TestElement extends EventTarget {
  readonly localName: string;
  readonly attributes = new Map<string, string>();
  readonly style = { setProperty: () => undefined };
  data: unknown = '';
  scrollTop = 0;
  /** Nothing is laid out, so nothing has a height. */
  readonly clientHeight = 0;
  readonly offsetHeight = 0;
  /** Whether a part that folds is unfolded. */
  open = false;
  /** Where the caret stands in a field. */
  selectionEnd = 0;
  /** A test says it, because nothing is laid out. */
  place: Place = { left: 0, top: 0, right: 0, bottom: 0 };
  /** Who is told when `resizeTo` gives it another size. */
  readonly sizeWatchers = new Set<ResizeObserver>();
  parentNode: TestElement | null = null;
  children: TestElement[] = [];
  // Preact looks whether these are there, to know what an event is called.
  readonly onclick = null;
  readonly onbeforeinput = null;
  readonly oninput = null;
  readonly onsubmit = null;
  readonly onchange = null;
  readonly onfocus = null;
  readonly onblur = null;
  readonly ontoggle = null;
  private readonly page: TestPage;
  private words = '';
  /** Who hears of an event anywhere in this element before the others do. */
  private readonly hearFirst = new Map<string, Array<(event: Event) => void>>();

  constructor(localName: string, page: TestPage) {
    super();
    this.localName = localName;
    this.page = page;
  }

  override addEventListener(type: string, listener: (event: Event) => void, isFirst = false): void {
    if (isFirst) this.hearFirst.set(type, [...(this.hearFirst.get(type) ?? []), listener]);
    else super.addEventListener(type, listener);
  }

  /** As in a browser, whatever is around an element hears of an event first and can keep it from the rest. */
  override dispatchEvent(event: Event): boolean {
    Object.defineProperty(event, 'target', { value: this, configurable: true });
    for (const element of this.fromOutside) element.hearFirst.get(event.type)?.forEach((listener) => listener.call(element, event));
    return event.cancelBubble ? !event.defaultPrevented : super.dispatchEvent(event);
  }

  /** What it is in, the outermost first, and itself. */
  private get fromOutside(): TestElement[] {
    return [...(this.parentNode?.fromOutside ?? []), this];
  }

  get value(): string {
    return this.words;
  }

  /** As in a browser, the caret goes to the end of what is new. */
  set value(words: string) {
    if (words !== this.words) this.selectionEnd = words.length;
    this.words = words;
  }

  /** The page it is on, which need not be the one that made it. */
  get ownerDocument(): TestPage {
    return this.parentNode?.ownerDocument ?? this.page;
  }

  get textContent(): string {
    return `${this.data}${this.children.map(({ textContent }) => textContent).join('')}`;
  }

  get nextSibling(): TestElement | null {
    const siblings = this.parentNode?.children ?? [];
    return siblings[siblings.indexOf(this) + 1] ?? null;
  }

  /** What a label is for. */
  get control(): TestElement | null {
    return this.querySelector('input');
  }

  /** The form that a field is in. */
  get form(): TestElement | null {
    return this.closest('form');
  }

  requestSubmit(): void {
    this.dispatchEvent(new Event('submit'));
  }

  /** Nothing is laid out, so how far down it stands is counted in elements. */
  get offsetTop(): number {
    return this.ownerDocument.body.everything.indexOf(this);
  }

  insertBefore(child: TestElement, next: TestElement | null): TestElement {
    child.parentNode?.removeChild(child);
    this.children.splice(next ? this.children.indexOf(next) : this.children.length, 0, child);
    child.parentNode = this;
    return child;
  }

  /** As in a browser, the keyboard is nowhere once what had it is gone. */
  removeChild(child: TestElement): void {
    const page = this.ownerDocument;
    if (child.contains(page.activeElement)) page.activeElement = page.body;
    this.children = this.children.filter((other) => other !== child);
    child.parentNode = null;
  }

  getBoundingClientRect(): Place {
    return this.place;
  }

  resizeTo(place: Place): void {
    this.place = place;
    this.sizeWatchers.forEach(({ tell }) => tell());
  }

  setAttribute(name: string, value: unknown): void {
    this.attributes.set(name, String(value));
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  scrollIntoView(): void {}

  setSelectionRange(_start: number, end: number): void {
    this.selectionEnd = end;
  }

  /** As in a browser, nothing happens when it has the keyboard already. */
  focus(): void {
    const page = this.ownerDocument;
    const before = page.activeElement;
    if (before === this) return;
    page.activeElement = this;
    before.dispatchEvent(new Event('blur'));
    this.dispatchEvent(new Event('focus'));
  }

  blur(): void {
    const page = this.ownerDocument;
    if (page.activeElement !== this) return;
    page.activeElement = page.body;
    this.dispatchEvent(new Event('blur'));
  }

  contains(other: TestElement | null): boolean {
    return other !== null && (other === this || this.contains(other.parentNode));
  }

  /** For a tag, a class, an id or an attribute: `form`, `.focus-sheet`, `#focus-put-away`, `[data-keyboard]`, `[aria-pressed="true"]`, or several. */
  matches(selector: string): boolean {
    if (selector.includes(', ')) return selector.split(', ').some((one) => this.matches(one));
    const [, kind, name = '', value] = /^([.#[]?)([\w-]+)(?:="?(\w+)"?)?\]?$/.exec(selector) ?? [];
    if (kind === '') return this.localName === name;
    if (kind === '#') return this.attributes.get('id') === name;
    if (kind === '.') return (this.attributes.get('class') ?? '').split(' ').includes(name);
    return value === undefined ? this.attributes.has(name) : this.attributes.get(name) === value;
  }

  closest(selector: string): TestElement | null {
    return this.matches(selector) ? this : (this.parentNode?.closest(selector) ?? null);
  }

  /** Everything in it, from top to bottom. */
  get everything(): TestElement[] {
    return this.children.flatMap((child) => [child, ...child.everything]);
  }

  querySelector(selector: string): TestElement | null {
    const [outer = '', ...inner] = selector.split(' ');
    for (const element of this.everything.filter((element) => element.matches(outer))) {
      const found = inner.length === 0 ? element : element.querySelector(inner.join(' '));
      if (found) return found;
    }
    return null;
  }
}

export class ResizeObserver {
  readonly tell: () => void;
  private readonly watched = new Set<TestElement>();

  constructor(tell: () => void) {
    this.tell = tell;
  }

  observe(element: TestElement): void {
    this.watched.add(element);
    element.sizeWatchers.add(this);
  }

  disconnect(): void {
    this.watched.forEach(({ sizeWatchers }) => sizeWatchers.delete(this));
    this.watched.clear();
  }
}

export class TestPage extends EventTarget {
  hidden = false;
  readonly body = new TestElement('body', this);
  activeElement = this.body;

  createElementNS(_: string, name: string): TestElement {
    return new TestElement(name, this);
  }

  querySelector(selector: string): TestElement | null {
    return this.body.querySelector(selector);
  }

  createTextNode(data: string): TestElement {
    return Object.assign(new TestElement('', this), { data });
  }

  hide(): void {
    this.hidden = true;
    this.dispatchEvent(new Event('visibilitychange'));
  }

  show(): void {
    this.hidden = false;
    this.dispatchEvent(new Event('visibilitychange'));
  }

  /** Says whether the key is still free for the app around Focus. */
  pressKey(key: string): boolean {
    return this.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { key }));
  }
}
