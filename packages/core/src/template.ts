export type Params = Record<string, string | number>;

export type Interpolation = 'single' | 'double';

const PATTERN: Record<Interpolation, RegExp> = {
  single: /\{(\w+)\}/g,
  double: /\{\{\s*(\w+)\s*\}\}/g,
};

/** Fills `{name}` (or `{{name}}` with `style: 'double'`). A missing value stays visible and is reported. */
export function interpolate(template: string, params: Params | undefined, onMissing?: (param: string) => void, style: Interpolation = 'single'): string {
  return template.replace(PATTERN[style], (match, name: string) => {
    const value = params?.[name];
    if (value === undefined) {
      onMissing?.(name);
      return match;
    }
    return String(value);
  });
}

export type TemplateSegment = { type: 'text'; value: string } | { type: 'slot'; name: string };

/** Splits "시작하면 {terms}과 {privacy}…" so slots can be rendered as links in any word order. */
export function splitTemplate(template: string): TemplateSegment[] {
  const segments: TemplateSegment[] = [];
  const re = /\{(\w+)\}/g;
  let last = 0;
  for (let m = re.exec(template); m; m = re.exec(template)) {
    if (m.index > last) segments.push({ type: 'text', value: template.slice(last, m.index) });
    segments.push({ type: 'slot', name: m[1] as string });
    last = m.index + m[0].length;
  }
  if (last < template.length) segments.push({ type: 'text', value: template.slice(last) });
  return segments;
}

