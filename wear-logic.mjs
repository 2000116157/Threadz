export function wearCountByItem(outfits) {
  const counts = new Map();
  for (const outfit of outfits) {
    for (const wear of outfit.wearHistory ?? []) {
      for (const itemId of wear.items ?? outfit.items) {
        counts.set(itemId, (counts.get(itemId) ?? 0) + 1);
      }
    }
  }
  return counts;
}

export function wearPenalty(itemId, outfits, now = Date.now()) {
  const count = wearCountByItem(outfits).get(itemId) ?? 0;
  const latest = outfits.flatMap((outfit) =>
    (outfit.wearHistory ?? [])
      .filter((wear) => (wear.items ?? outfit.items).includes(itemId))
      .map((wear) => Date.parse(wear.wornAt)),
  ).filter(Number.isFinite).sort((a, b) => b - a)[0];
  const daysSinceWorn = latest === undefined ? Infinity : (now - latest) / 86_400_000;
  const recency = daysSinceWorn <= 7 ? 3 : daysSinceWorn <= 30 ? 1.5 : 0;
  return recency + Math.min(count * 0.2, 1);
}

export function recentWearRecords(outfits) {
  return outfits.flatMap((outfit) =>
    (outfit.wearHistory ?? []).map((wear) => ({ outfit, wear })),
  ).sort((left, right) => Date.parse(right.wear.wornAt) - Date.parse(left.wear.wornAt));
}
