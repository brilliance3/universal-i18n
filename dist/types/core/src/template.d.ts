export type Params = Record<string, string | number>;
export type Interpolation = 'single' | 'double';
/** Fills `{name}` (or `{{name}}` with `style: 'double'`). A missing value stays visible and is reported. */
export declare function interpolate(template: string, params: Params | undefined, onMissing?: (param: string) => void, style?: Interpolation): string;
export type TemplateSegment = {
    type: 'text';
    value: string;
} | {
    type: 'slot';
    name: string;
};
/** Splits "시작하면 {terms}과 {privacy}…" so slots can be rendered as links in any word order. */
export declare function splitTemplate(template: string): TemplateSegment[];
