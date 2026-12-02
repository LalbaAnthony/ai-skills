// Color parsing, classification and WCAG contrast, shared by scan.mjs and contrast.mjs.
//
// Colors are { r, g, b, a }: channels from 0 to 255 (not rounded), alpha from 0 to 1. Supported syntaxes:
// hex (#rgb, #rgba, #rrggbb, #rrggbbaa), rgb() and rgba(), hsl() and hsla(), oklch(), in comma or space
// syntax, plus the names black, white and transparent. Anything else, such as var(--x), parses to null.

const HEX_PATTERN = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FUNCTION_PATTERN = /^(rgba?|hsla?|oklch)\(\s*([^()]*)\)$/i;
const NAMED_COLORS = new Map([
  ['black', { r: 0, g: 0, b: 0, a: 1 }],
  ['white', { r: 255, g: 255, b: 255, a: 1 }],
  ['transparent', { r: 0, g: 0, b: 0, a: 0 }],
]);

// Finds hex and functional colors in a line of code. `&#8212;` is an HTML entity, not a color, hence the
// lookbehind on `&`.
const COLOR_IN_TEXT_PATTERN = /(?<![&\w-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])|(?<![\w-])(?:rgba?|hsla?|oklch)\([^()]*\)/g;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function parseHex(digits) {
  const expanded = digits.length <= 4 ? [...digits].map((digit) => digit + digit).join('') : digits;
  const channel = (index) => Number.parseInt(expanded.slice(index, index + 2), 16);
  return {
    r: channel(0),
    g: channel(2),
    b: channel(4),
    a: expanded.length === 8 ? channel(6) / 255 : 1,
  };
}

// Splits the arguments of a color function into its components and its optional alpha, for both the legacy
// comma syntax (`rgb(1, 2, 3, .5)`) and the space syntax (`rgb(1 2 3 / 50%)`).
function splitArguments(body) {
  const [main, slashAlpha, extra] = body.split('/');
  if (extra !== undefined) {
    return null;
  }
  const parts = main.includes(',') ? main.split(',') : main.trim().split(/\s+/);
  const components = parts.map((part) => part.trim()).filter((part) => part !== '');
  if (slashAlpha !== undefined) {
    if (components.length !== 3) {
      return null;
    }
    return { components, alpha: slashAlpha.trim() };
  }
  if (components.length === 4) {
    return { components: components.slice(0, 3), alpha: components[3] };
  }
  if (components.length === 3) {
    return { components, alpha: undefined };
  }
  return null;
}

function parseNumber(text) {
  if (!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(text)) {
    return null;
  }
  return Number(text);
}

// A number, or a percentage scaled so that 100% equals `percentScale`.
function parseNumberOrPercent(text, percentScale) {
  if (text.endsWith('%')) {
    const value = parseNumber(text.slice(0, -1));
    return value === null ? null : (value / 100) * percentScale;
  }
  return parseNumber(text);
}

function parseAlpha(text) {
  if (text === undefined) {
    return 1;
  }
  const value = parseNumberOrPercent(text, 1);
  return value === null ? null : clamp(value, 0, 1);
}

function parseHue(text) {
  if (text === 'none') {
    return 0;
  }
  const match = /^([-+]?(?:\d+\.?\d*|\.\d+))(deg|turn|rad|grad)?$/i.exec(text);
  if (!match) {
    return null;
  }
  const value = Number(match[1]);
  const unit = (match[2] ?? 'deg').toLowerCase();
  const degrees = { deg: value, turn: value * 360, rad: (value * 180) / Math.PI, grad: value * 0.9 }[unit];
  return ((degrees % 360) + 360) % 360;
}

function hslToRgb(h, s, l) {
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const sector = h / 60;
  const x = chroma * (1 - Math.abs((sector % 2) - 1));
  const [r1, g1, b1] =
    sector < 1 ? [chroma, x, 0] : sector < 2 ? [x, chroma, 0] : sector < 3 ? [0, chroma, x] : sector < 4 ? [0, x, chroma] : sector < 5 ? [x, 0, chroma] : [chroma, 0, x];
  const m = l - chroma / 2;
  return { r: (r1 + m) * 255, g: (g1 + m) * 255, b: (b1 + m) * 255 };
}

function linearToSrgb(value) {
  const encoded = value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
  return clamp(encoded, 0, 1) * 255;
}

// OKLCH to sRGB, through OKLab and linear sRGB (Björn Ottosson's matrices). Out-of-gamut channels are
// clipped.
function oklchToRgb(lightness, chroma, hue) {
  const radians = (hue * Math.PI) / 180;
  const a = chroma * Math.cos(radians);
  const b = chroma * Math.sin(radians);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return {
    r: linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    g: linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    b: linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  };
}

function parseFunction(name, body) {
  const parsed = splitArguments(body);
  if (!parsed) {
    return null;
  }
  const alpha = parseAlpha(parsed.alpha);
  if (alpha === null) {
    return null;
  }
  const [first, second, third] = parsed.components;
  if (name.startsWith('rgb')) {
    const channels = [first, second, third].map((part) => parseNumberOrPercent(part, 255));
    if (channels.includes(null)) {
      return null;
    }
    const [r, g, b] = channels.map((value) => clamp(value, 0, 255));
    return { r, g, b, a: alpha };
  }
  if (name.startsWith('hsl')) {
    const hue = parseHue(first);
    const saturation = parseNumberOrPercent(second.endsWith('%') ? second : `${second}%`, 1);
    const lightness = parseNumberOrPercent(third.endsWith('%') ? third : `${third}%`, 1);
    if (hue === null || saturation === null || lightness === null) {
      return null;
    }
    return { ...hslToRgb(hue, clamp(saturation, 0, 1), clamp(lightness, 0, 1)), a: alpha };
  }
  const lightness = parseNumberOrPercent(first, 1);
  const chroma = parseNumberOrPercent(second, 0.4);
  const hue = parseHue(third);
  if (lightness === null || chroma === null || hue === null) {
    return null;
  }
  return { ...oklchToRgb(clamp(lightness, 0, 1), Math.max(0, chroma), hue), a: alpha };
}

export function parseColor(input) {
  const text = input.trim().toLowerCase();
  if (NAMED_COLORS.has(text)) {
    return { ...NAMED_COLORS.get(text) };
  }
  const hex = HEX_PATTERN.exec(text);
  if (hex) {
    return parseHex(hex[1]);
  }
  const call = FUNCTION_PATTERN.exec(text);
  if (call) {
    return parseFunction(call[1], call[2]);
  }
  return null;
}

// Every parsable color written in a line, with its source text and position.
export function findColors(line) {
  const found = [];
  for (const match of line.matchAll(COLOR_IN_TEXT_PATTERN)) {
    const color = parseColor(match[0]);
    if (color) {
      found.push({ value: match[0], index: match.index, color });
    }
  }
  return found;
}

// Hue in degrees (0 to 360), saturation and lightness from 0 to 1.
export function toHsl({ r, g, b }) {
  const [red, green, blue] = [r / 255, g / 255, b / 255];
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const delta = max - min;
  if (delta === 0) {
    return { h: 0, s: 0, l: lightness };
  }
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  let hue;
  if (max === red) {
    hue = ((green - blue) / delta) % 6;
  } else if (max === green) {
    hue = (blue - red) / delta + 2;
  } else {
    hue = (red - green) / delta + 4;
  }
  return { h: (hue * 60 + 360) % 360, s: clamp(saturation, 0, 1), l: lightness };
}

export function isPureGray({ r, g, b }) {
  const [red, green, blue] = [r, g, b].map(Math.round);
  return red === green && green === blue && red !== 0 && red !== 255;
}

// A color that reads as a hue rather than as a neutral.
export function isChromatic(color) {
  const { s, l } = toHsl(color);
  return s >= 0.3 && l >= 0.15 && l <= 0.9;
}

// Indigo, violet, purple and fuchsia. Tailwind's indigo-500 sits at 239°, blue-600 at 221°.
export function isPurpleFamily(color) {
  const { h, s, l } = toHsl(color);
  return s >= 0.3 && l >= 0.15 && l <= 0.85 && h >= 235 && h <= 295;
}

// Second-wave palettes (X1, X2 of SKILL.md).
export function classifySecondWave(color) {
  const { h, s, l } = toHsl(color);
  const classes = [];
  if (h >= 30 && h <= 60 && s >= 0.15 && s <= 0.65 && l >= 0.88 && l <= 0.97) {
    classes.push('cream');
  }
  if (h >= 8 && h <= 25 && s >= 0.45 && s <= 0.8 && l >= 0.45 && l <= 0.68) {
    classes.push('terracotta');
  }
  if (l <= 0.08 && color.a === 1) {
    classes.push('near-black');
  }
  if (h >= 65 && h <= 150 && s >= 0.7 && l >= 0.45 && l <= 0.65) {
    classes.push('acid-green');
  }
  if (h >= 4 && h <= 20 && s >= 0.75 && l >= 0.45 && l <= 0.62) {
    classes.push('vermilion');
  }
  return classes;
}

function channelLuminance(channel) {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance({ r, g, b }) {
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

// Alpha compositing of a color over an opaque background.
export function composite(foreground, background) {
  const { a } = foreground;
  return {
    r: foreground.r * a + background.r * (1 - a),
    g: foreground.g * a + background.g * (1 - a),
    b: foreground.b * a + background.b * (1 - a),
    a: 1,
  };
}

// WCAG 2 contrast ratio, from 1 to 21. A translucent foreground is composited over the background, which
// must be opaque.
export function contrastRatio(foreground, background) {
  if (background.a !== 1) {
    throw new Error('the background must be opaque');
  }
  const visible = foreground.a === 1 ? foreground : composite(foreground, background);
  const [lighter, darker] = [relativeLuminance(visible), relativeLuminance(background)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}
