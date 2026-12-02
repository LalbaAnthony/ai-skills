#!/usr/bin/env node
// Scan for the ui-design skill: finds candidates for the banned defaults and craft rules of SKILL.md in web
// source files (Tailwind classes, CSS values, typefaces, icon sets, motion, copy). A candidate is not a
// verdict: the agent confirms or dismisses each one against the code and the brief.
//
// Usage: node scripts/scan.mjs <path>...
//
// Paths are files or directories. Directories are walked recursively, skipping dependency, build and hidden
// directories, tests, stories, type declarations and minified files; a file named explicitly is always
// scanned when its type is supported. Lines marked with a `ui-design-allow:` comment are reported under
// `allowed`. Prints one JSON document on stdout, described in SKILL.md. Exits with 1 and a message on stderr
// on a usage error or a missing path; candidates never change the exit status.

import { lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { classifySecondWave, findColors, isChromatic, isPureGray, isPurpleFamily, parseColor } from './colors.mjs';

export const SCAN_VERSION = 1;
export const MAX_FILE_BYTES = 1024 * 1024;
const MAX_TEXT_LENGTH = 160;
const REPEATED_REVEAL_THRESHOLD = 3;

const STYLE_EXTENSIONS = new Set(['.css', '.scss', '.sass', '.less', '.styl', '.pcss', '.postcss']);
const MARKUP_EXTENSIONS = new Set(['.html', '.htm', '.vue', '.svelte', '.astro', '.jsx', '.tsx', '.mdx', '.php', '.twig', '.njk', '.hbs', '.handlebars', '.erb', '.liquid', '.cshtml', '.razor']);
const SCRIPT_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts']);
const SKIPPED_DIRECTORIES = new Set(['node_modules', 'bower_components', 'vendor', 'dist', 'build', 'out', 'coverage', 'storybook-static', '__tests__', '__mocks__']);
const SKIPPED_FILE_PATTERN = /\.(?:min|test|spec|stories|story)\.[^.]+$|\.d\.[mc]?ts$/i;

const USAGE = 'Usage: node scripts/scan.mjs <path>...';

const TW_CHROMATIC = 'red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const TW_COLOR_UTILITY = 'bg|text|border|ring|outline|fill|stroke|decoration|accent|caret|divide|placeholder';

// A Tailwind class, not part of a longer class name. Variant prefixes (`hover:`, `md:`) end with a colon and
// stay outside the match.
function tw(body) {
  return new RegExp(String.raw`(?<![\w-])(?:${body})(?![\w-])`, 'g');
}

const PATTERNS = {
  purpleClass: tw(String.raw`(?:${TW_COLOR_UTILITY})-(?:purple|violet|indigo)-\d{2,3}`),
  purpleGradientClass: tw(String.raw`(?:from|via|to)-(?:purple|violet|indigo|fuchsia)-\d{2,3}`),
  gradientFunction: /(?:linear|radial|conic)-gradient\(/i,
  shadowContext: /box-shadow|boxShadow|drop-shadow\(|--[\w-]*shadow[\w-]*\s*:/i,
  gradientText: /(?<![\w-])bg-clip-text(?![\w-])|(?:-webkit-)?background-clip\s*:\s*text|(?:Webkit)?BackgroundClip\s*:\s*['"`]text|backgroundClip\s*:\s*['"`]text|-webkit-text-fill-color\s*:\s*transparent|WebkitTextFillColor\s*:\s*['"`]transparent/g,
  coloredShadowClass: tw(String.raw`shadow-(?:${TW_CHROMATIC})-\d{2,3}`),
  leftBorderClass: tw(String.raw`border-[ls]-(?:2|4|8|\[\d+(?:\.\d+)?(?:px|rem)\])`),
  leftBorderCss: /border-(?:left|inline-start)(?:-width)?\s*:\s*(\d+(?:\.\d+)?)px/g,
  leftBorderJs: /borderLeft(?:Width)?\s*:\s*['"`]?(\d+(?:\.\d+)?)(?:px)?/g,
  uppercaseClass: tw('uppercase'),
  trackingClass: tw(String.raw`tracking-(?:wide|wider|widest|\[[^\]\s]+\])`),
  monoClass: tw('font-mono'),
  smallTextClass: tw(String.raw`text-(?:xs|2xs|\[(?:[89]|1[0-2])px\])`),
  leadingZeroCounter: /decimal-leading-zero/g,
  metaSeparator: /\s(?:·|•|&middot;|&bull;|&#183;|&#8226;)\s/,
  separatorAlone: /^(?:·|•|&middot;|&bull;|&#183;|&#8226;)$/,
  arrow: /→|&rarr;|&#8594;|\\u2192/g,
  pillBadgeText: /^(?:New|NEW|Beta|BETA|Alpha|ALPHA|Now in beta|Now with AI|(?:New|NEW):.*|Introducing\b.*|Announcing\b.*)$/,
  radiusClass: tw(String.raw`rounded-(?:[trblse]{1,2}-)?(?:2xl|3xl)`),
  defaultShadowClass: tw(String.raw`shadow-(?:lg|xl|2xl)`),
  defaultShadowColor: /rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0?\.1\s*\)|rgb\(\s*0\s+0\s+0\s*\/\s*(?:0?\.1|10%)\s*\)/g,
  glass: /(?<![\w-])backdrop-blur(?:-[\w[\].]+)?(?![\w-])|backdrop-filter\s*:\s*blur|backdropFilter\s*:\s*['"`]blur/g,
  slateClass: tw(String.raw`(?:${TW_COLOR_UTILITY}|from|via|to)-slate-\d{2,3}`),
  cardPadding: tw('p-6'),
  roundedClass: /(?<![\w-])rounded(?:-|(?![\w-]))/,
  borderOrShadowClass: /(?<![\w-])(?:border|shadow)(?:-|(?![\w-]))/,
  bloomClass: tw(String.raw`blur-(?:2xl|3xl|\[\d{2,}px\])`),
  blurFilter: /filter\s*:\s*blur\(\s*(\d+(?:\.\d+)?)px/g,
  meshName: /\b(?:aurora|mesh-gradient|bg-mesh|mesh-bg)\b/gi,
  textShadow: /text-shadow|textShadow/i,
  bounceClass: tw('animate-bounce'),
  bounceEasing: /\b(?:easeOutBack|easeInBack|easeInOutBack|easeOutBounce|easeInBounce|easeInOutBounce|easeOutElastic|easeInElastic|easeInOutElastic)\b|['"`](?:back|bounce|elastic)\.(?:in|out|inOut)\b/g,
  cubicBezier: /cubic-bezier\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/g,
  countUp: /react-countup|vue3?-count-to|countup\.js|\bCountUp\b|\buseCountUp\b|\bAnimatedNumber\b|number-flow|\bNumberFlow\b|\bodometer\b/g,
  reveal: /\b(?:fade-?in-?up|fadeInUp|fade-up|slide-?up|slideInUp|reveal-up)\b|data-aos=["']fade-up|initial=\{\{\s*opacity:\s*0\s*,\s*y:\s*\d/g,
  motion: /@keyframes|(?<![\w-])animation(?:-name)?\s*:|(?<![\w-])animate-(?!none(?![\w-]))[\w-]+|framer-motion|from\s+['"]motion(?:\/[\w-]+)?['"]|\bgsap\b|data-aos=|<motion\.|<Motion\b/,
  reducedMotion: /prefers-reduced-motion|(?<![\w-])motion-(?:reduce|safe):|useReducedMotion|reducedMotion/,
  emoji: /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F/gu,
  marketingCapitalized: /\b(?:Empower|Unlock|Transform|Elevate|Supercharge)(?:s|ed|ing)?\b/g,
  marketingPhrase: /\b(?:empower|unlock|transform|elevate|supercharge)(?:s|ed|ing)?\s+(?:your|the|every|our|how)\b|\b(?:seamless|effortless)(?:ly)?\b/gi,
  genericLabel: /^(?:Submit|SUBMIT|Get started|Get Started|GET STARTED|OK|Ok|Okay)$/,
  // String literals: 'OK' is also an HTTP status text in code.
  genericLabelString: /^(?:Submit|SUBMIT|Get started|Get Started|GET STARTED)$/,
  submitWithoutValue: /<input\b(?=[^>]*\btype\s*=\s*["']submit["'])(?![^>]*\bvalue\s*=)[^>]*>/gi,
  placeholderName: /\b(?:Jane|John)\s+(?:Doe|Smith)\b|\bAcme(?:\s+(?:Corp|Corporation|Inc))?\b/g,
  emDash: /—|&mdash;|&#8212;|\\u2014/g,
  centeredParagraph: /<p\b[^>]*(?:(?<![\w-])text-center(?![\w-])|text-align\s*:\s*center)/g,
  boldParagraph: /<(?:p|body)\b[^>]*(?<![\w-])font-(?:medium|semibold|bold|extrabold|black)(?![\w-])/g,
  looseHeadingTag: /<h[1-3]\b[^>]*(?<![\w-])leading-(?:normal|relaxed|loose)(?![\w-])/g,
  largeTextClass: tw(String.raw`text-(?:3xl|4xl|5xl|6xl|7xl|8xl|9xl)`),
  looseLeadingClass: tw(String.raw`leading-(?:normal|relaxed|loose)`),
  neutralClass: tw(String.raw`(?:${TW_COLOR_UTILITY}|from|via|to)-neutral-\d{2,3}`),
  blackTextClass: tw('text-black'),
  chromaticBackgroundClass: tw(String.raw`bg-(?:${TW_CHROMATIC})-\d{2,3}`),
  paddedControl: /<(?:button|Button|a|input|Badge|Chip|Tag)\b|(?<![\w-])(?:btn|badge|chip)(?![\w-])/,
  placeholderAttribute: /(?<![\w-]):?placeholder\s*=/,
  labelPresent: /<label\b|<Label\b|(?<![\w-]):?label\s*=|aria-label(?:ledby)?\s*=|\blabel\s*:\s*['"`]/,
  numericCell: /<td\b([^>]*)>\s*([-+−]?\s?[$€£¥]?\s?\d[\d\s,.\u00a0\u202f]*\s?(?:%|€|\$|£|k|K|M)?)\s*<\/td>/g,
  rightAligned: /text-right|text-end|tabular-nums|align\s*=\s*["']right|text-align\s*:\s*(?:right|end)|\bnum(?:eric|ber)?\b|\bamount\b/,
  newspaperColumns: /column-count\s*:\s*[2-9]|(?<![\w-])columns\s*:\s*[2-9]|(?<![\w-])columns-[2-9](?![\w-])/g,
  backgroundContext: /background|(?<![\w-])bg-|--[\w-]*(?:bg|background|surface|canvas|paper|base)[\w-]*\s*:/i,
  nearBlackClass: tw(String.raw`bg-(?:black|neutral-950|zinc-950|stone-950|gray-950|slate-950)`),
  acidGreenClass: tw(String.raw`(?:${TW_COLOR_UTILITY})-lime-(?:300|400|500)`),
  marker: /ui-design-allow:\s*([A-Z]\d{1,2}(?:\s*,\s*[A-Z]\d{1,2})*)(.*)$/,
};

const DEFAULT_FONTS = new Set(['inter', 'inter tight', 'inter display', 'inter variable', 'geist', 'geist sans', 'roboto', 'arial', 'system-ui', '-apple-system', 'blinkmacsystemfont', 'ui-sans-serif', 'segoe ui']);
const FALLBACK_FONTS = new Set(['space grotesk', 'dm sans', 'plus jakarta sans', 'manrope', 'outfit', 'poppins', 'montserrat', 'sora']);

const ICON_FAMILIES = [
  ['lucide', /['"](?:lucide(?:-react|-vue-next|-vue|-svelte|-angular|-preact|-static)?|@lucide\/[\w-]+)(?:\/[^'"]*)?['"]/],
  ['heroicons', /['"]@heroicons\//],
  ['tabler', /['"]@tabler\/icons/],
  ['phosphor', /['"](?:@phosphor-icons\/|phosphor-(?:react|vue|svelte))/],
  ['radix-icons', /['"]@radix-ui\/react-icons['"]/],
  ['font-awesome', /@fortawesome\/|font-?awesome/i],
  ['material', /@mui\/icons-material|material-symbols|material-icons/],
  ['iconify', /['"]@iconify(?:-icon)?\//],
  ['feather', /feather-icons|react-feather|vue-feather/],
  ['bootstrap-icons', /bootstrap-icons/],
  ['remix-icon', /remixicon/],
  ['ionicons', /ionicons/],
  ['mdi', /['"]@mdi\//],
];
const REACT_ICONS = /['"]react-icons\/(\w+)['"]/;
const IMPORT_CONTEXT = /\bimport\b|\brequire\(|@import|<link\b|<script\b|\bfrom\s+['"]/;

const SMALL_WORDS = new Set(['a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'nor', 'of', 'on', 'or', 'per', 'the', 'to', 'vs', 'via', 'with']);
const BARE_LINE_EXCLUDED = /[<>{}=;()'"`:$]/;
const CODE_KEYWORD = /^(?:import|export|return|const|let|var|function|class|if|else|for|while|case|default|break|continue|type|interface|from|await|async|throw|try|catch|finally|new|delete|typeof|@\w+)\b/;

const METRIC_PATTERNS = [
  /\b\d[\d,.]*\s?[kKmMbB]?\+\s*(?:users|customers|clients|teams|companies|businesses|developers|downloads|members|reviews|countries)\b/i,
  /\b\d{1,3}(?:[,.\s]\d{3})+\+?\s*(?:users|customers|clients|teams|companies|businesses|developers|downloads|members)\b/i,
  /\b[1-5](?:[.,]\d)?\s*(?:\/\s*5|out of 5|stars?)\b/i,
  /\b99(?:[.,]9+)?\s?%\s*(?:uptime|satisfaction|accuracy)\b/i,
  /\b\d+(?:[.,]\d+)?\s?x\s+(?:faster|more|better|cheaper)\b/i,
  /\b\d+(?:[.,]\d+)?\s?%\s+(?:faster|more|less|fewer|increase|reduction|growth|boost|better|cheaper)\b/i,
  /\btrusted by\b/i,
  /★{3,}|⭐{3,}/,
];

function fileKind(path) {
  const extension = extname(path).toLowerCase();
  if (STYLE_EXTENSIONS.has(extension)) {
    return 'style';
  }
  if (MARKUP_EXTENSIONS.has(extension)) {
    return 'markup';
  }
  if (SCRIPT_EXTENSIONS.has(extension)) {
    return 'script';
  }
  return null;
}

function allMatches(pattern, text) {
  return [...text.matchAll(pattern)].map((match) => match[0]);
}

// Stateless test: `search` ignores and restores `lastIndex`, which `test` advances on global patterns.
function has(pattern, text) {
  return text.search(pattern) !== -1;
}

// Lines that are only a comment, or inside a block comment. Code followed by a trailing comment is code.
function commentLines(lines) {
  const result = [];
  let closing = null;
  for (const line of lines) {
    const trimmed = line.trim();
    if (closing) {
      result.push(true);
      if (trimmed.includes(closing)) {
        closing = null;
      }
      continue;
    }
    const openers = [
      ['{/*', '*/'],
      ['/*', '*/'],
      ['<!--', '-->'],
      ['{{!--', '--}}'],
      ['{#', '#}'],
    ];
    const opener = openers.find(([start]) => trimmed.startsWith(start));
    if (opener) {
      result.push(true);
      if (!trimmed.slice(opener[0].length).includes(opener[1])) {
        closing = opener[1];
      }
    } else {
      result.push(trimmed.startsWith('//') || (/^\*(?:\s|\/|$)/.test(trimmed) && !trimmed.includes('{')));
    }
  }
  return result;
}

function parseMarker(line) {
  const match = PATTERNS.marker.exec(line);
  if (!match) {
    return null;
  }
  const ids = match[1].split(',').map((id) => id.trim());
  const reason = match[2].replace(/\s*(?:\*\/\}?|-->|--\}\}|#\}|\}\})\s*$/, '').trim();
  return { ids, reason };
}

// For each line, the rules a `ui-design-allow:` marker allows there: the marker's own line, and the next line
// of code when the marker sits on a comment line.
function allowMaps(lines, isComment) {
  const byLine = lines.map(() => new Map());
  const inFile = new Map();
  lines.forEach((line, index) => {
    const marker = parseMarker(line);
    if (!marker) {
      return;
    }
    const targets = [index];
    if (isComment[index]) {
      const next = lines.findIndex((candidate, position) => position > index && !isComment[position] && candidate.trim() !== '');
      if (next !== -1) {
        targets.push(next);
      }
    }
    for (const id of marker.ids) {
      inFile.set(id, marker.reason);
      for (const target of targets) {
        byLine[target].set(id, marker.reason);
      }
    }
  });
  return { byLine, inFile };
}

function stringLiterals(line) {
  return [...line.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((match) => match[2]);
}

// A string of class names or CSS values rather than words: at least half its tokens hold a dash, a colon,
// a bracket, a slash or a digit.
function isClassLike(text) {
  const tokens = text.trim().split(/\s+/);
  const styled = tokens.filter((token) => /[-:[\]/\d]/.test(token)).length;
  return styled * 2 >= tokens.length;
}

function isProse(text) {
  return /\s/.test(text.trim()) && /\p{L}/u.test(text) && !isClassLike(text);
}

// Text between tags on one line, and text that runs into a tag from the start or end of the line.
function textNodes(line) {
  const nodes = [...line.matchAll(/>([^<>]+)</g)].map((match) => match[1]);
  const lead = /^([^<>]+)</.exec(line);
  if (lead) {
    nodes.push(lead[1]);
  }
  const tail = />([^<>]+)$/.exec(line);
  if (tail) {
    nodes.push(tail[1]);
  }
  // A trailing semicolon marks code, unless it closes an HTML entity.
  return nodes.map((node) => node.trim()).filter((node) => node !== '' && !/[{}=]|&&|\|\||(?<!&#?\w+);$/.test(node));
}

function bareText(line) {
  const trimmed = line.trim();
  if (trimmed === '' || BARE_LINE_EXCLUDED.test(trimmed) || CODE_KEYWORD.test(trimmed) || !/\p{L}/u.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function isTitleCase(text) {
  const trimmed = text.trim();
  if (!/^\p{L}[\p{L}'’-]*(?:\s+\p{L}[\p{L}'’-]*){1,7}$/u.test(trimmed)) {
    return false;
  }
  const words = trimmed.split(/\s+/);
  const significant = words.slice(1).filter((word) => !SMALL_WORDS.has(word.toLowerCase()));
  if (significant.length === 0) {
    return false;
  }
  const capitalized = (word) => /^\p{Lu}/u.test(word);
  return capitalized(words[0]) && significant.every(capitalized) && significant.some((word) => /^\p{Lu}\p{Ll}/u.test(word));
}

function cleanFamily(family) {
  return family.replace(/^[\s'"`[{]+|[\s'"`\]}]+$/g, '').trim();
}

// Typefaces a line declares or loads: the first family of each font stack, and every family imported from a
// font service or package.
function fontFamilies(line) {
  const families = [];
  const stacks = [
    /(?<![\w-])font-family\s*:\s*([^;{}]+)/gi,
    /--font[\w-]*\s*:\s*([^;{}]+)/gi,
    /fontFamily\s*:\s*([^\n}]+)/g,
    /(?<![\w-])(?:sans|serif|mono|display|body|heading|headings|text|base|ui|brand)\s*:\s*\[([^\]\n]+)/g,
  ];
  for (const pattern of stacks) {
    for (const match of line.matchAll(pattern)) {
      families.push(cleanFamily(match[1].split(',')[0]));
    }
  }
  for (const match of line.matchAll(/import\s*\{([^}]*)\}\s*from\s*['"]next\/font\/google['"]/g)) {
    for (const name of match[1].split(',')) {
      const imported = name.trim().split(/\s+as\s+/)[0];
      if (imported) {
        families.push(imported.replace(/_/g, ' '));
      }
    }
  }
  for (const match of line.matchAll(/['"]@fontsource(?:-variable)?\/([\w-]+)/g)) {
    families.push(match[1].replace(/-/g, ' '));
  }
  if (/['"]geist\/font(?:\/[\w-]+)?['"]/.test(line)) {
    families.push('Geist');
  }
  for (const match of line.matchAll(/fonts\.googleapis\.com\/css2?\?([^'"\s)>]+)/g)) {
    for (const family of match[1].matchAll(/family=([^&:;]+)/g)) {
      families.push(decodeURIComponent(family[1].replace(/\+/g, ' ')));
    }
  }
  return families.filter((family) => family !== '');
}

function lineChecks(context) {
  const { line, kind, colors, copy, nodes, strings } = context;
  const found = [];
  const add = (rule, check, matches) => {
    const unique = [...new Set(matches)];
    if (unique.length > 0) {
      found.push({ rule, check, match: unique.join(', ') });
    }
  };
  const gradientLine = PATTERNS.gradientFunction.test(line);
  const shadowLine = PATTERNS.shadowContext.test(line);
  const purpleColors = colors.filter(({ color }) => isPurpleFamily(color)).map(({ value }) => value);

  // Color
  add('C1', 'purple-color', [...allMatches(PATTERNS.purpleClass, line), ...(gradientLine || shadowLine ? [] : purpleColors)]);
  add('C2', 'purple-gradient', [...allMatches(PATTERNS.purpleGradientClass, line), ...(gradientLine ? purpleColors : [])]);
  add('C3', 'gradient-text', allMatches(PATTERNS.gradientText, line));
  add('C4', 'colored-shadow', [
    ...allMatches(PATTERNS.coloredShadowClass, line),
    ...(shadowLine ? colors.filter(({ color }) => color.a > 0 && isChromatic(color)).map(({ value }) => value) : []),
  ]);
  add('C6', 'left-border-bar', [
    ...allMatches(PATTERNS.leftBorderClass, line),
    ...[...line.matchAll(PATTERNS.leftBorderCss), ...line.matchAll(PATTERNS.leftBorderJs)].filter((match) => Number(match[1]) >= 2).map((match) => match[0]),
  ]);

  // Typography
  const families = fontFamilies(line);
  add('T1', 'default-font', families.filter((family) => DEFAULT_FONTS.has(family.toLowerCase())));
  add('T2', 'fallback-font', families.filter((family) => FALLBACK_FONTS.has(family.toLowerCase())));
  const uppercase = allMatches(PATTERNS.uppercaseClass, line);
  const tracking = allMatches(PATTERNS.trackingClass, line);
  add('T4', 'eyebrow-label', uppercase.length > 0 && tracking.length > 0 ? [...uppercase, ...tracking] : []);
  add('T5', 'zero-padded-number', [
    ...nodes.filter((node) => /^0[1-9]\.?$/.test(node)),
    ...(kind === 'markup' ? strings.filter((value) => /^0[1-9]$/.test(value)) : []),
    ...allMatches(PATTERNS.leadingZeroCounter, line),
  ]);
  add('T6', 'meta-separator', [...copy, ...nodes].filter((text) => PATTERNS.metaSeparator.test(text) || PATTERNS.separatorAlone.test(text)));
  add('T6', 'arrow', allMatches(PATTERNS.arrow, line));
  const mono = allMatches(PATTERNS.monoClass, line);
  const small = [...allMatches(PATTERNS.smallTextClass, line), ...uppercase];
  add('T6', 'mono-label', mono.length > 0 && small.length > 0 ? [...mono, ...small] : []);

  // Layout
  add('L2', 'pill-badge', [...nodes, ...strings].filter((text) => text.length <= 40 && PATTERNS.pillBadgeText.test(text.trim())));

  // Surfaces and components
  add('S2', 'radius-signature', allMatches(PATTERNS.radiusClass, line));
  add('S3', 'default-shadow', [...allMatches(PATTERNS.defaultShadowClass, line), ...(shadowLine ? allMatches(PATTERNS.defaultShadowColor, line) : [])]);
  add('S5', 'glassmorphism', allMatches(PATTERNS.glass, line));
  const cardSignature = has(PATTERNS.cardPadding, line) && has(PATTERNS.roundedClass, line) && has(PATTERNS.borderOrShadowClass, line);
  add('S6', 'class-signature', [...allMatches(PATTERNS.slateClass, line), ...(cardSignature ? ['p-6 card'] : [])]);

  // Effects and motion
  add('M1', 'glow-or-bloom', [
    ...allMatches(PATTERNS.bloomClass, line),
    ...[...line.matchAll(PATTERNS.blurFilter)].filter((match) => Number(match[1]) >= 40).map((match) => match[0]),
    ...allMatches(PATTERNS.meshName, line),
    ...(PATTERNS.textShadow.test(line) ? colors.filter(({ color }) => color.a > 0 && isChromatic(color)).map(({ value }) => `text-shadow ${value}`) : []),
  ]);
  add('M3', 'bounce-easing', [
    ...allMatches(PATTERNS.bounceClass, line),
    ...allMatches(PATTERNS.bounceEasing, line),
    ...[...line.matchAll(PATTERNS.cubicBezier)].filter((match) => [match[2], match[4]].some((value) => Number(value) < 0 || Number(value) > 1)).map((match) => match[0]),
  ]);
  add('M3', 'count-up', allMatches(PATTERNS.countUp, line));

  // Icons
  add('I1', 'emoji', allMatches(PATTERNS.emoji, line));

  // Copy and data
  add('W1', 'marketing-verb', copy.flatMap((text) => [...allMatches(PATTERNS.marketingCapitalized, text), ...allMatches(PATTERNS.marketingPhrase, text)]));
  add('W3', 'generic-label', [
    ...nodes.filter((text) => PATTERNS.genericLabel.test(text)),
    ...strings.filter((text) => PATTERNS.genericLabelString.test(text.trim())),
    ...allMatches(PATTERNS.submitWithoutValue, line),
  ]);
  add('W4', 'invented-metric', copy.flatMap((text) => METRIC_PATTERNS.map((pattern) => pattern.exec(text)?.[0]).filter(Boolean)));
  add('W5', 'placeholder-name', allMatches(PATTERNS.placeholderName, line));
  add('W6', 'em-dash', [...copy, ...nodes].flatMap((text) => allMatches(PATTERNS.emDash, text)));

  // Second-wave trap
  add('X3', 'newspaper-columns', allMatches(PATTERNS.newspaperColumns, line));

  // Craft rules
  add('P1', 'centered-paragraph', allMatches(PATTERNS.centeredParagraph, line));
  add('P2', 'bold-body', allMatches(PATTERNS.boldParagraph, line));
  const looseLeading = allMatches(PATTERNS.looseLeadingClass, line);
  add('P3', 'loose-heading', [...allMatches(PATTERNS.looseHeadingTag, line), ...(has(PATTERNS.largeTextClass, line) && looseLeading.length > 0 ? looseLeading : [])]);
  add('P4', 'title-case', copy.filter(isTitleCase));
  add('P8', 'pure-gray', [...allMatches(PATTERNS.neutralClass, line), ...colors.filter(({ color }) => isPureGray(color)).map(({ value }) => value)]);
  const blackText = allMatches(PATTERNS.blackTextClass, line);
  const coloredBackground = allMatches(PATTERNS.chromaticBackgroundClass, line);
  add('P10', 'black-on-color', blackText.length > 0 && coloredBackground.length > 0 ? [...blackText, ...coloredBackground] : []);
  if (kind === 'markup' && PATTERNS.paddedControl.test(line)) {
    add('P13', 'tall-padding', tallPaddingClasses(line));
  }
  add('P19', 'unaligned-number', [...line.matchAll(PATTERNS.numericCell)].filter((match) => !PATTERNS.rightAligned.test(match[1])).map((match) => match[2].trim()));

  return found;
}

// Base (unprefixed) padding utilities of a control whose vertical padding is not smaller than its horizontal one.
function tallPaddingClasses(line) {
  const base = (name) => {
    const match = new RegExp(String.raw`(?<![\w:-])${name}-(\d+(?:\.\d+)?)(?![\w-])`).exec(line);
    return match ? { text: match[0], value: Number(match[1]) } : null;
  };
  const x = base('px');
  const y = base('py');
  const all = base('p');
  if (x && y) {
    return y.value > 0 && y.value >= x.value ? [`${y.text} ${x.text}`] : [];
  }
  if (all && !x && all.value > 0) {
    return [all.text];
  }
  return [];
}

function lineStarts(text) {
  const starts = [0];
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '\n') {
      starts.push(index + 1);
    }
  }
  return starts;
}

function lineAt(starts, index) {
  let low = 0;
  let high = starts.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (starts[middle] <= index) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }
  return low;
}

// The last compound of each selector of a list: `.nav > a.active, p` gives ['a.active', 'p'].
function lastCompounds(selector) {
  return selector
    .split(',')
    .map((part) => part.trim().split(/[\s>+~]+/).pop() ?? '')
    .filter((compound) => compound !== '');
}

function elementOf(compound) {
  return /^([a-zA-Z][\w-]*)/.exec(compound)?.[1].toLowerCase() ?? null;
}

function declarations(body, bodyIndex) {
  const result = new Map();
  for (const match of body.matchAll(/(?:^|[;{\s])([a-zA-Z-]+)\s*:\s*([^;]+)/g)) {
    const property = match[1].toLowerCase();
    if (!result.has(property)) {
      result.set(property, { value: match[2].trim(), index: bodyIndex + match.index + match[0].indexOf(match[1]) });
    }
  }
  return result;
}

function isSmallMonoSize(value) {
  return /^(?:(?:[89]|1[0-2])(?:\.\d+)?px|0?\.[5-7]\d*r?em)$/.test(value);
}

function isLooseLineHeight(value) {
  if (value === 'normal') {
    return true;
  }
  const unitless = /^(\d*\.?\d+)$/.exec(value);
  if (unitless) {
    return Number(unitless[1]) >= 1.4;
  }
  const percent = /^(\d*\.?\d+)%$/.exec(value);
  return percent ? Number(percent[1]) >= 140 : false;
}

function tallPaddingValue(value) {
  const parts = value.split(/\s+/);
  const parsed = parts.map((part) => /^(\d*\.?\d+)(px|rem|em)$/.exec(part));
  if (parts.length > 4 || parsed.some((part) => part === null)) {
    return false;
  }
  const units = new Set(parsed.map((part) => part[2]));
  const vertical = Number(parsed[0][1]);
  const horizontal = Number((parsed[1] ?? parsed[0])[1]);
  return units.size === 1 && vertical > 0 && vertical >= horizontal;
}

// Checks on declaration blocks: CSS rules, in stylesheets and in `<style>` elements, and CSS-in-JS objects.
function blockChecks(text, starts) {
  const found = [];
  const add = (rule, check, index, match) => found.push({ rule, check, line: lineAt(starts, index), match });
  for (const block of text.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    const rawSelector = block[1].replace(/\/\*[\s\S]*?\*\//g, '');
    const selector = rawSelector.slice(rawSelector.lastIndexOf(';') + 1).trim();
    const body = block[2];
    const bodyIndex = block.index + block[1].length + 1;
    const declared = declarations(body, bodyIndex);
    const compounds = lastCompounds(selector);
    const elements = compounds.map(elementOf);

    const transform = declared.get('text-transform');
    const spacing = declared.get('letter-spacing');
    if (transform?.value === 'uppercase' && spacing && !/^(?:0(?![.\d])|normal|-)/.test(spacing.value)) {
      add('T4', 'eyebrow-label', transform.index, 'text-transform: uppercase; letter-spacing');
    }
    const camelTransform = /textTransform\s*:\s*['"`]uppercase['"`]/.exec(body);
    if (camelTransform && /letterSpacing\s*:\s*(?!['"`]?(?:0(?![.\d])|normal|-))/.test(body)) {
      add('T4', 'eyebrow-label', bodyIndex + camelTransform.index, 'textTransform: uppercase; letterSpacing');
    }

    const family = declared.get('font-family');
    const size = declared.get('font-size');
    if (family && size && /mono|courier|consolas|menlo/i.test(family.value) && isSmallMonoSize(size.value)) {
      add('T6', 'mono-label', family.index, `font-family: ${family.value}; font-size: ${size.value}`);
    }

    const align = declared.get('text-align');
    if (align?.value === 'center' && elements.includes('p')) {
      add('P1', 'centered-paragraph', align.index, `${selector} { text-align: center }`);
    }

    const weight = declared.get('font-weight');
    if (weight && /^(?:[5-9]00|bold|bolder)$/.test(weight.value) && compounds.some((compound) => ['body', 'html', 'p', ':root'].includes(compound.toLowerCase()))) {
      add('P2', 'bold-body', weight.index, `${selector} { font-weight: ${weight.value} }`);
    }

    const lineHeight = declared.get('line-height');
    if (lineHeight && isLooseLineHeight(lineHeight.value) && elements.some((element) => ['h1', 'h2', 'h3'].includes(element))) {
      add('P3', 'loose-heading', lineHeight.index, `${selector} { line-height: ${lineHeight.value} }`);
    }

    const color = declared.get('color');
    const background = declared.get('background-color') ?? declared.get('background');
    const textColor = color ? parseColor(color.value) : null;
    if (textColor && textColor.a === 1 && textColor.r === 0 && textColor.g === 0 && textColor.b === 0 && background && findColors(background.value).some(({ color: value }) => isChromatic(value))) {
      add('P10', 'black-on-color', color.index, `color: ${color.value}; background: ${background.value}`);
    }

    const padding = declared.get('padding');
    if (padding && tallPaddingValue(padding.value) && /(?:^|[\s.#\-_,>+~:])(?:button|btn|badge|chip|tag|pill|input)(?:$|[\s.#\-_,>+~:[])/i.test(selector)) {
      add('P13', 'tall-padding', padding.index, `${selector} { padding: ${padding.value} }`);
    }
  }
  return found;
}

function iconFamily(line) {
  if (!IMPORT_CONTEXT.test(line)) {
    return null;
  }
  const reactIcons = REACT_ICONS.exec(line);
  if (reactIcons) {
    return `react-icons/${reactIcons[1]}`;
  }
  return ICON_FAMILIES.find(([, pattern]) => pattern.test(line))?.[0] ?? null;
}

function truncate(text) {
  const trimmed = text.trim();
  return trimmed.length > MAX_TEXT_LENGTH ? `${trimmed.slice(0, MAX_TEXT_LENGTH - 1)}…` : trimmed;
}

function scanFile(path, text, facts) {
  const kind = fileKind(path);
  const lines = text.split(/\r?\n/);
  const isComment = commentLines(lines);
  const { byLine, inFile } = allowMaps(lines, isComment);
  for (const [id, reason] of inFile) {
    if (!facts.fileAllows.has(id)) {
      facts.fileAllows.set(id, reason);
    }
  }
  const results = [];
  const seen = new Set();
  const record = (rule, check, lineIndex, match) => {
    const key = `${rule}|${check}|${lineIndex}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    const entry = { rule, check, file: path, line: lineIndex + 1, match, text: truncate(lines[lineIndex] ?? '') };
    const reason = byLine[lineIndex]?.get(rule);
    results.push(reason === undefined ? { entry } : { entry: { ...entry, reason }, allowed: true });
  };
  const firstOccurrence = (lineIndex, match) => ({ path, lineIndex, match, text: lines[lineIndex], reason: (rule) => byLine[lineIndex]?.get(rule) });

  let hasLabel = false;
  const placeholderLines = [];

  lines.forEach((line, index) => {
    if (isComment[index] || line.trim() === '') {
      return;
    }
    const strings = kind === 'style' ? [] : stringLiterals(line);
    const nodes = kind === 'markup' ? textNodes(line) : [];
    const bare = kind === 'markup' ? bareText(line) : null;
    const copy = [...nodes.filter((node) => /\p{L}/u.test(node)), ...(bare ? [bare] : []), ...strings.filter(isProse)];
    const colors = findColors(line);
    for (const { rule, check, match } of lineChecks({ line, kind, colors, copy, nodes, strings })) {
      record(rule, check, index, match);
    }

    if (PATTERNS.motion.test(line) && !facts.motion) {
      facts.motion = firstOccurrence(index, PATTERNS.motion.exec(line)[0]);
    }
    if (PATTERNS.reducedMotion.test(line)) {
      facts.reducedMotion = true;
    }
    for (const match of allMatches(PATTERNS.reveal, line)) {
      facts.reveals.push(firstOccurrence(index, match));
    }
    const family = iconFamily(line);
    if (family && !facts.iconFamilies.has(family)) {
      facts.iconFamilies.set(family, firstOccurrence(index, family));
    }
    const backgroundLine = PATTERNS.backgroundContext.test(line);
    for (const { value, color } of colors) {
      for (const secondWave of classifySecondWave(color)) {
        if ((secondWave === 'cream' || secondWave === 'near-black') && !backgroundLine) {
          continue;
        }
        if (!facts.secondWave.has(secondWave)) {
          facts.secondWave.set(secondWave, firstOccurrence(index, value));
        }
      }
    }
    for (const [secondWave, pattern] of [
      ['near-black', PATTERNS.nearBlackClass],
      ['acid-green', PATTERNS.acidGreenClass],
    ]) {
      const match = allMatches(pattern, line)[0];
      if (match && !facts.secondWave.has(secondWave)) {
        facts.secondWave.set(secondWave, firstOccurrence(index, match));
      }
    }
    if (PATTERNS.labelPresent.test(line)) {
      hasLabel = true;
    }
    if (kind === 'markup' && PATTERNS.placeholderAttribute.test(line)) {
      placeholderLines.push(index);
    }
  });

  if (!hasLabel) {
    for (const index of placeholderLines) {
      record('P16', 'placeholder-label', index, 'placeholder without a label in this file');
    }
  }

  const starts = lineStarts(text);
  for (const { rule, check, line, match } of blockChecks(text, starts)) {
    if (!isComment[line]) {
      record(rule, check, line, match);
    }
  }
  return results;
}

function globalChecks(facts) {
  const results = [];
  const record = (rule, check, occurrence, match) => {
    const entry = { rule, check, file: occurrence.path, line: occurrence.lineIndex + 1, match, text: truncate(occurrence.text ?? '') };
    const reason = occurrence.reason(rule) ?? facts.fileAllows.get(rule);
    results.push(reason === undefined ? { entry } : { entry: { ...entry, reason }, allowed: true });
  };
  if (facts.reveals.length >= REPEATED_REVEAL_THRESHOLD) {
    for (const occurrence of facts.reveals) {
      record('M3', 'repeated-reveal', occurrence, `${occurrence.match} (${facts.reveals.length} reveal animations)`);
    }
  }
  if (facts.motion && !facts.reducedMotion) {
    record('M4', 'reduced-motion', facts.motion, `${facts.motion.match} without any prefers-reduced-motion handling`);
  }
  const families = [...facts.iconFamilies.values()];
  if (families.length >= 2) {
    for (const occurrence of families) {
      record('I2', 'mixed-icon-sets', occurrence, `${occurrence.match} (${families.length} icon sets)`);
    }
  } else if (families.length === 1 && families[0].match === 'lucide') {
    record('I2', 'lucide-default', families[0], 'lucide');
  }
  const wave = facts.secondWave;
  if (wave.has('cream') && wave.has('terracotta')) {
    record('X1', 'warm-editorial', wave.get('cream'), `cream ${wave.get('cream').match} + terracotta ${wave.get('terracotta').match}`);
  }
  const signal = wave.get('acid-green') ?? wave.get('vermilion');
  if (wave.has('near-black') && signal) {
    record('X2', 'dark-signal', signal, `near-black ${wave.get('near-black').match} + accent ${signal.match}`);
  }
  return results;
}

function compareEntries(a, b) {
  return a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule) || a.check.localeCompare(b.check);
}

// Scans in-memory sources: [{ path, text }]. Paths are reported as given.
export function scanTexts(sources) {
  const facts = { fileAllows: new Map(), motion: null, reducedMotion: false, reveals: [], iconFamilies: new Map(), secondWave: new Map() };
  const results = [];
  let filesScanned = 0;
  for (const { path, text } of sources) {
    if (!fileKind(path)) {
      continue;
    }
    filesScanned += 1;
    results.push(...scanFile(path, text, facts));
  }
  results.push(...globalChecks(facts));
  const candidates = results.filter((result) => !result.allowed).map((result) => result.entry).sort(compareEntries);
  const allowed = results.filter((result) => result.allowed).map((result) => result.entry).sort(compareEntries);
  const summary = {};
  for (const { rule } of candidates) {
    summary[rule] = (summary[rule] ?? 0) + 1;
  }
  const sortedSummary = Object.fromEntries(Object.entries(summary).sort(([a], [b]) => a.localeCompare(b)));
  return { version: SCAN_VERSION, filesScanned, candidates, allowed, summary: sortedSummary };
}

function toPosix(path) {
  return path.split(sep).join('/');
}

function collectFiles(absolute, explicit, context) {
  const { files, warnings, display } = context;
  let stats;
  try {
    stats = lstatSync(absolute);
  } catch (error) {
    warnings.push(`${display(absolute)}: ${error.message}`);
    return;
  }
  if (stats.isSymbolicLink()) {
    if (!explicit) {
      return;
    }
    try {
      stats = statSync(absolute);
    } catch (error) {
      warnings.push(`${display(absolute)}: ${error.message}`);
      return;
    }
  }
  if (stats.isDirectory()) {
    let entries;
    try {
      entries = readdirSync(absolute, { withFileTypes: true });
    } catch (error) {
      warnings.push(`${display(absolute)}: ${error.message}`);
      return;
    }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (entry.isDirectory() && (entry.name.startsWith('.') || SKIPPED_DIRECTORIES.has(entry.name))) {
        continue;
      }
      if (entry.isFile() && SKIPPED_FILE_PATTERN.test(entry.name)) {
        continue;
      }
      collectFiles(resolve(absolute, entry.name), false, context);
    }
    return;
  }
  if (stats.isFile() && fileKind(absolute)) {
    files.push({ absolute, size: stats.size });
  } else if (explicit) {
    warnings.push(`${display(absolute)}: unsupported file type, not scanned`);
  }
}

// Scans files and directories on disk. Paths in the result are relative to `cwd`.
export function scanPaths(paths, cwd = process.cwd()) {
  const warnings = [];
  const files = [];
  const display = (absolute) => toPosix(relative(cwd, absolute)) || toPosix(absolute);
  for (const path of paths) {
    collectFiles(resolve(cwd, path), true, { files, warnings, display });
  }
  const unique = [...new Map(files.map((file) => [file.absolute, file])).values()];
  const sources = [];
  for (const { absolute, size } of unique) {
    const shown = display(absolute);
    if (size > MAX_FILE_BYTES) {
      warnings.push(`${shown}: larger than ${MAX_FILE_BYTES} bytes, not scanned`);
      continue;
    }
    try {
      sources.push({ path: shown, text: readFileSync(absolute, 'utf8') });
    } catch (error) {
      warnings.push(`${shown}: ${error.message}`);
    }
  }
  return { ...scanTexts(sources), warnings };
}

export function main(argv, cwd = process.cwd()) {
  if (argv.length === 1 && (argv[0] === '--help' || argv[0] === '-h')) {
    return { status: 0, stdout: `${USAGE}\n` };
  }
  const options = argv.filter((argument) => argument.startsWith('-'));
  if (options.length > 0) {
    return { status: 1, stderr: `scan: unknown option ${options[0]}\n${USAGE}\n` };
  }
  if (argv.length === 0) {
    return { status: 1, stderr: `scan: no path given\n${USAGE}\n` };
  }
  const missing = argv.filter((path) => {
    try {
      statSync(resolve(cwd, path));
      return false;
    } catch {
      return true;
    }
  });
  if (missing.length > 0) {
    return { status: 1, stderr: `scan: path not found: ${missing.join(', ')}\n` };
  }
  return { status: 0, stdout: `${JSON.stringify(scanPaths(argv, cwd), null, 2)}\n` };
}

function isMainModule() {
  if (!process.argv[1]) {
    return false;
  }
  const self = fileURLToPath(import.meta.url);
  const invoked = resolve(process.argv[1]);
  return process.platform === 'win32' ? self.toLowerCase() === invoked.toLowerCase() : self === invoked;
}

if (isMainModule()) {
  const result = main(process.argv.slice(2));
  if (result.stdout) {
    process.stdout.write(result.stdout);
  }
  if (result.stderr) {
    process.stderr.write(result.stderr);
  }
  process.exitCode = result.status;
}
