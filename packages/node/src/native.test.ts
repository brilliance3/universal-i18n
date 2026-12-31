import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadApp, type AppConfig } from './config';
import { androidValuesDirs, generatedFiles, runCheck } from './check';

const feat = { ui: true, payment: false, legal: false };

/** Info.plist of a Capacitor app: two permission prompts, display name, bundle name and keys nobody reads. */
const INFO_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
\t<key>CFBundleDevelopmentRegion</key>
\t<string>en</string>
\t<key>CFBundleDisplayName</key>
\t<string>Tilt Maze</string>
\t<key>CFBundleIdentifier</key>
\t<string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
\t<key>CFBundleName</key>
\t<string>$(PRODUCT_NAME)</string>
\t<key>NSMotionUsageDescription</key>
\t<string>Tilt your phone to roll the marble.</string>
\t<key>NSUserTrackingUsageDescription</key>
\t<string>Used to show ads that fit you.</string>
</dict>
</plist>
`;

const pbxproj = (regions: string[], strings = true) => `// !$*UTF8*$!
{
\tobjects = {
${strings ? '\t\tAA /* InfoPlist.strings */ = {isa = PBXVariantGroup; children = (); name = InfoPlist.strings; sourceTree = "<group>"; };\n' : ''}\t\tBB /* Project object */ = {
\t\t\tknownRegions = (
${regions.map((r) => `\t\t\t\t${r.includes('-') ? `"${r}"` : r},`).join('\n')}
\t\t\t\tBase,
\t\t\t);
\t\t};
\t};
}
`;

const IOS = {
  CFBundleDisplayName: { ko: '틸트 미로', en: 'Tilt Maze', 'zh-Hant': '傾斜迷宮' },
  CFBundleName: { ko: '틸트 미로', en: 'Tilt Maze', 'zh-Hant': '傾斜迷宮' },
  NSMotionUsageDescription: { ko: '휴대폰을 기울여 구슬을 굴려요.', en: 'Tilt your phone to roll the marble.', 'zh-Hant': '傾斜手機來滾動彈珠。' },
  NSUserTrackingUsageDescription: { ko: '"맞춤 광고"를 보여 줄 때 써요.', en: 'Used to show ads that fit you.', 'zh-Hant': '用於顯示適合你的廣告。' },
} as const;
type Tag = 'ko' | 'en' | 'zh-Hant';

/** A Capacitor strings.xml: app name plus values nobody reads in another language. */
const stringsXml = (appName: string) => `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">${appName}</string>
    <string name="title_activity_main">${appName}</string>
    <string name="package_name">com.example.tiltmaze</string>
</resources>
`;

function nativeApp(opts: { native?: Partial<NonNullable<AppConfig['nativeStrings']>>; generated?: AppConfig['generated']; drop?: Array<[Tag, keyof typeof IOS]> } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'ui18n-native-'));
  const write = (rel: string, data: unknown) => {
    mkdirSync(join(root, rel, '..'), { recursive: true });
    writeFileSync(join(root, rel), typeof data === 'string' ? data : JSON.stringify(data, null, 2));
  };
  write('universal-i18n.config.json', {
    registry: 'locales/registry.json',
    catalogs: 'locales/catalogs',
    nativeStrings: { dir: 'locales/native', ios: ['CFBundleDisplayName'], ...opts.native },
    generated: opts.generated,
  });
  write('locales/registry.json', {
    keySource: 'ko',
    translationSource: 'ko',
    fallbacks: ['en'],
    locales: [
      { tag: 'ko', tier: 'bundled', status: 'active', reviewStatus: 'source', packVersion: 0, features: { ...feat, payment: true, legal: true } },
      { tag: 'en', tier: 'bundled', status: 'active', reviewStatus: 'machine', packVersion: 0, features: feat },
      { tag: 'zh-Hant', tier: 'bundled', status: 'active', reviewStatus: 'machine', packVersion: 0, features: feat },
      { tag: 'ja', tier: 'remote', status: 'planned', reviewStatus: 'machine', packVersion: 0, features: feat },
    ],
  });
  for (const tag of ['ko', 'en', 'zh-Hant'] as const) {
    write(`locales/catalogs/${tag}/ui.json`, { start: tag });
    const ios: Record<string, string> = {};
    for (const [k, v] of Object.entries(IOS)) if (!opts.drop?.some(([t, d]) => t === tag && d === k)) ios[k] = v[tag];
    write(`locales/native/${tag}.json`, { ios, android: { app_name: IOS.CFBundleName[tag], title_activity_main: IOS.CFBundleName[tag] } });
  }
  write('ios/App/App/Info.plist', INFO_PLIST);
  write('android/app/src/main/res/values/strings.xml', stringsXml('Tilt Maze'));
  write('android/app/src/main/res/values-ko/strings.xml', stringsXml('틸트 미로'));
  write('android/app/src/main/res/values-b+zh+Hant/strings.xml', stringsXml('傾斜迷宮'));
  write('ios/App/App.xcodeproj/project.pbxproj', pbxproj(['en', 'ko', 'zh-Hant']));
  const load = () => loadApp(join(root, 'universal-i18n.config.json'));
  for (const f of generatedFiles(load())) write(f.path, f.content);
  return { root, write, load };
}

describe('native strings (existing nativeStrings check)', () => {
  it('requires the listed keys in every shipped language, release or not', () => {
    const { load, write } = nativeApp({ drop: [['zh-Hant', 'CFBundleDisplayName']] });
    expect(runCheck(load()).errors).toEqual(['locales/native/zh-Hant.json: ios.CFBundleDisplayName missing']);
    write('locales/native/en.json', { ios: { CFBundleDisplayName: ' ' } });
    expect(runCheck(load()).errors).toContain('locales/native/en.json: ios.CFBundleDisplayName missing');
  });

  it('a shipped language without a native strings file fails; a planned one does not need it', () => {
    const { load, root } = nativeApp();
    rmSync(join(root, 'locales/native/en.json'));
    expect(runCheck(load()).errors).toEqual(['locales/native/en.json missing (app name and permission prompts)']);
  });
});

describe('iOS InfoPlist.strings (Capacitor / native iOS)', () => {
  const generated = { iosInfoPlistStrings: 'ios/App/App' };

  it('generate writes <locale>.lproj/InfoPlist.strings for every shipped language from the native strings', () => {
    const { root } = nativeApp({ generated });
    const ko = readFileSync(join(root, 'ios/App/App/ko.lproj/InfoPlist.strings'), 'utf8');
    expect(ko).toBe(
      '/* Generated by universal-i18n generate from locales/native/ko.json. Do not edit. */\n' +
        '"CFBundleDisplayName" = "틸트 미로";\n' +
        '"CFBundleName" = "틸트 미로";\n' +
        '"NSMotionUsageDescription" = "휴대폰을 기울여 구슬을 굴려요.";\n' +
        '"NSUserTrackingUsageDescription" = "\\"맞춤 광고\\"를 보여 줄 때 써요.";\n',
    );
    expect(readFileSync(join(root, 'ios/App/App/zh-Hant.lproj/InfoPlist.strings'), 'utf8')).toContain('"CFBundleName" = "傾斜迷宮";');
    expect(() => readFileSync(join(root, 'ios/App/App/ja.lproj/InfoPlist.strings'))).toThrow();
  });

  it('a hand-edited InfoPlist.strings fails the check', () => {
    const { load, write } = nativeApp({ generated });
    write('ios/App/App/en.lproj/InfoPlist.strings', '"CFBundleName" = "App";\n');
    expect(runCheck(load()).errors).toEqual(['ios/App/App/en.lproj/InfoPlist.strings is out of date: run universal-i18n generate']);
  });

  it('check --release: every user-visible Info.plist key (NS…UsageDescription, app names) has text in every shipped language', () => {
    const { load } = nativeApp({ generated, native: { iosInfoPlist: 'ios/App/App/Info.plist' }, drop: [['ko', 'NSUserTrackingUsageDescription'], ['en', 'CFBundleName']] });
    expect(runCheck(load()).errors).toEqual([]);
    expect(runCheck(load(), { release: true }).errors).toEqual([
      'ios/App/App/Info.plist: CFBundleName has no en text (locales/native/en.json ios.CFBundleName)',
      'ios/App/App/Info.plist: NSUserTrackingUsageDescription has no ko text (locales/native/ko.json ios.NSUserTrackingUsageDescription)',
    ]);
  });

  it('check --release passes when every key has text; keys nobody sees (CFBundleIdentifier) are not required', () => {
    const { load } = nativeApp({ generated, native: { iosInfoPlist: 'ios/App/App/Info.plist', iosProject: 'ios/App/App.xcodeproj/project.pbxproj' } });
    expect(runCheck(load(), { release: true })).toEqual({ errors: [], notes: [] });
  });

  it('check --release: Info.plist is checked but no InfoPlist.strings are generated, so the texts never reach the app', () => {
    const { load } = nativeApp({ native: { iosInfoPlist: 'ios/App/App/Info.plist' } });
    expect(runCheck(load(), { release: true }).errors).toEqual([
      'ios/App/App/Info.plist: set generated.iosInfoPlistStrings (the folder holding Info.plist) so the native strings reach the app as <locale>.lproj/InfoPlist.strings',
    ]);
  });

  it('check --release: the Xcode project must contain InfoPlist.strings and list every shipped language in knownRegions', () => {
    const { load, write } = nativeApp({ generated, native: { iosProject: 'ios/App/App.xcodeproj/project.pbxproj' } });
    write('ios/App/App.xcodeproj/project.pbxproj', pbxproj(['en'], false));
    expect(runCheck(load(), { release: true }).errors).toEqual([
      'ios/App/App.xcodeproj/project.pbxproj: InfoPlist.strings is not in the Xcode project, so iOS never reads it (Xcode: add the .lproj files to the App target, then Localize)',
      'ios/App/App.xcodeproj/project.pbxproj: knownRegions lacks ko, zh-Hant',
    ]);
    expect(runCheck(load()).errors).toEqual([]);
  });
});

describe('Android strings.xml per language (check --release)', () => {
  const res = 'android/app/src/main/res';

  it('every shipped language has its user-visible values; values/ counts for androidDefaultLocale', () => {
    const { load } = nativeApp({ native: { android: ['app_name'], androidRes: res, androidDefaultLocale: 'en' } });
    expect(runCheck(load(), { release: true })).toEqual({ errors: [], notes: [] });
  });

  it('a shipped language without its folder or value fails, release only', () => {
    const { load, write, root } = nativeApp({ native: { android: ['app_name', 'title_activity_main'], androidRes: res, androidDefaultLocale: 'en' } });
    rmSync(join(root, res, 'values-b+zh+Hant'), { recursive: true });
    write(`${res}/values-ko/strings.xml`, `<resources>\n  <string name="app_name">틸트 미로</string>\n  <string name="title_activity_main"></string>\n</resources>\n`);
    expect(runCheck(load()).errors).toEqual([]);
    expect(runCheck(load(), { release: true }).errors).toEqual([
      `${res}/values-ko/strings.xml: title_activity_main has no ko text`,
      `${res}: no strings.xml for zh-Hant (values-b+zh+Hant/ or values-zh-rTW/…): app_name, title_activity_main fall back to another language`,
    ]);
  });

  it('without androidDefaultLocale every shipped language needs its own folder', () => {
    const { load } = nativeApp({ native: { android: ['app_name'], androidRes: res } });
    expect(runCheck(load(), { release: true }).errors).toEqual([
      `${res}: no strings.xml for en (values-en/): app_name fall back to another language (or set nativeStrings.androidDefaultLocale to the language of values/)`,
    ]);
  });

  it('accepts the other qualifier spellings Android reads (values-zh-rTW for zh-Hant, values-iw for he)', () => {
    const { load, root, write } = nativeApp({ native: { android: ['app_name'], androidRes: res, androidDefaultLocale: 'en' } });
    rmSync(join(root, res, 'values-b+zh+Hant'), { recursive: true });
    write(`${res}/values-zh-rTW/strings.xml`, stringsXml('傾斜迷宮'));
    expect(runCheck(load(), { release: true }).errors).toEqual([]);
  });

  it('maps BCP 47 tags to the folders Android reads, the recommended one first', () => {
    expect(androidValuesDirs('ko')).toEqual(['values-ko', 'values-b+ko']);
    expect(androidValuesDirs('pt-BR')).toEqual(['values-pt-rBR', 'values-b+pt+BR']);
    expect(androidValuesDirs('zh-Hans')).toEqual(['values-b+zh+Hans', 'values-zh-rCN', 'values-zh-rSG']);
    expect(androidValuesDirs('zh-Hant')).toEqual(['values-b+zh+Hant', 'values-zh-rTW', 'values-zh-rHK', 'values-zh-rMO']);
    expect(androidValuesDirs('he')).toEqual(['values-he', 'values-b+he', 'values-iw', 'values-b+iw']);
    expect(androidValuesDirs('id')).toEqual(['values-id', 'values-b+id', 'values-in', 'values-b+in']);
  });

  it('checks app_name when nativeStrings.android lists nothing', () => {
    const { load, write } = nativeApp({ native: { androidRes: res, androidDefaultLocale: 'en' } });
    write(`${res}/values-ko/strings.xml`, '<resources/>\n');
    expect(runCheck(load(), { release: true }).errors).toEqual([`${res}/values-ko/strings.xml: app_name has no ko text`]);
  });
});
