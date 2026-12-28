/** What can stand in one of Apple's property lists. */
export type Value = string | number | boolean | Value[] | { [key: string]: Value };

const escaped = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function element(value: Value): string {
  if (typeof value === 'string') return `<string>${escaped(value)}</string>`;
  if (typeof value === 'number') return `<integer>${value}</integer>`;
  if (typeof value === 'boolean') return value ? '<true/>' : '<false/>';
  if (Array.isArray(value)) return `<array>${value.map(element).join('')}</array>`;
  return `<dict>${Object.entries(value).map(([key, inner]) => `<key>${escaped(key)}</key>${element(inner)}`).join('')}</dict>`;
}

/** A property list as XML. The Mac and the iPhone read it as well as their own, shorter form. */
export function propertyList(value: Value): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">${element(value)}</plist>
`;
}
