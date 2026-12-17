const COLORS = {
  black: { neutral: true },
  white: { neutral: true },
  grey: { neutral: true },
  gray: { neutral: true },
  silver: { neutral: true },
  cream: { neutral: true },
  ivory: { neutral: true },
  beige: { neutral: true },
  tan: { neutral: true },
  brown: { neutral: true },
  navy: { neutral: true },
  denim: { hue: 215 },
  red: { hue: 0 },
  burgundy: { hue: 345 },
  pink: { hue: 330 },
  orange: { hue: 30 },
  yellow: { hue: 55 },
  olive: { hue: 85 },
  green: { hue: 125 },
  teal: { hue: 175 },
  blue: { hue: 215 },
  purple: { hue: 275 },
};

function colorName(value = "") {
  const match = String(value).toLowerCase().match(
    /\b(black|white|grey|gray|silver|cream|ivory|beige|tan|brown|navy|denim|burgundy|red|pink|orange|yellow|olive|green|teal|blue|purple)\b/,
  );
  return match?.[0] ?? "";
}

function pairHarmony(first, second) {
  const left = COLORS[first];
  const right = COLORS[second];
  if (left.neutral && right.neutral) return { score: 90, reason: "balanced neutrals" };
  if (left.neutral || right.neutral) return { score: 88, reason: "a neutral grounds a stronger color" };

  const distance = Math.abs(left.hue - right.hue);
  const hueDistance = Math.min(distance, 360 - distance);
  if (hueDistance <= 30) return { score: 92, reason: "closely related tones" };
  if (hueDistance <= 60) return { score: 84, reason: "neighboring hues" };
  if (hueDistance >= 150) return { score: 90, reason: "complementary contrast" };
  if (hueDistance >= 105 && hueDistance <= 135) return { score: 82, reason: "balanced contrasting hues" };
  return { score: 58, reason: "stronger color contrast" };
}

export function scoreColorHarmony(items) {
  const garments = items
    .map((item) => ({
      name: item.name,
      colors: [colorName(item.color), colorName(item.secondaryColor)].filter(Boolean),
    }))
    .filter((item) => item.colors.length);
  if (garments.length < 2) return null;

  const pairs = [];
  for (let first = 0; first < garments.length; first += 1) {
    for (let second = first + 1; second < garments.length; second += 1) {
      const options = garments[first].colors.flatMap((left) =>
        garments[second].colors.map((right) => pairHarmony(left, right)),
      );
      pairs.push(options.sort((a, b) => b.score - a.score)[0]);
    }
  }
  const score = Math.round(pairs.reduce((total, pair) => total + pair.score, 0) / pairs.length);
  const counts = new Map();
  for (const pair of pairs) counts.set(pair.reason, (counts.get(pair.reason) ?? 0) + 1);
  const explanations = [...counts.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, 2)
    .map(([reason]) => reason);
  return { score, explanation: `Colors work together through ${explanations.join(" and ")}.` };
}
