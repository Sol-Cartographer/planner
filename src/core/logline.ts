/**
 * Log lines as plain words.
 *
 * The log repeats task titles and whatever else the person typed. Written as they are, a title
 * holding `[[Rent]]` or `#home` would add a backlink to that note and a tag to the vault's tag
 * list for every line logged, and the log would crowd out the person's own links and tags.
 */

/** `[[Note]]`, `[[Note|shown]]` and the same with `!` in front, which embeds the note. */
const WIKILINK = /!?\[\[([^[\]|]*)(?:\|([^[\]]*))?\]\]/g;

/** `[text](url)`, and `![text](url)`, which embeds a picture. */
const MARKDOWN_LINK = /!?\[([^[\]]*)\]\([^()]*\)/g;

/**
 * A `#` that Obsidian would read as the start of a tag: at the start or after a space, with a tag
 * of more than digits behind it (`#42` is a number, not a tag). A tag runs until whitespace or one
 * of the punctuation marks Obsidian ends it at; letters of any script, digits, `_`, `-` and `/` carry on.
 */
const TAG_START = /(^|\s)#(?=\d*[^\d\s -⁯⸀-⹿'!"#$%&()*+,.:;<=>?@^`{|}~[\]\\])/g;

const WHITESPACE_RUN = /\s+/g;

/** The words a wikilink shows: its alias when it has one, otherwise the note's name. */
function shownWords(_link: string, note: string, alias: string | undefined): string {
  return alias === undefined || alias.trim() === '' ? note : alias;
}

/** The text with every link replaced by its words. Repeated, because taking one link out can leave another: `[[[[a]]]]`. */
function withoutLinks(text: string): string {
  const plainer = text.replace(WIKILINK, shownWords).replace(MARKDOWN_LINK, '$1');
  return plainer === text ? text : withoutLinks(plainer);
}

/** The text on one line, with every link replaced by the words it shows. */
export function plainWords(text: string): string {
  return withoutLinks(text).replace(WHITESPACE_RUN, ' ').trim();
}

/** A log line as plain words, so the log never makes a link, an embed or a tag in the vault. */
export function plainLogLine(text: string): string {
  return plainWords(text).replace(TAG_START, '$1\\#');
}
