export const SLOT_CATEGORIES = {
  base: ["T-Shirts", "Shirts", "Long-Sleeve Shirts"],
  middle: ["Hoodies", "Sweaters"],
  outer: ["Jackets", "Coats"],
  bottoms: ["Jeans", "Pants", "Shorts"],
  shoes: ["Sneakers", "Boots", "Other Shoes"],
  accessories: ["Hats", "Accessories"],
};

export const SLOT_LABELS = {
  base: "Base layer",
  middle: "Middle layer",
  outer: "Outerwear",
  bottoms: "Bottoms",
  shoes: "Shoes",
  accessories: "Accessories",
};

export function slotForItem(item) {
  return Object.entries(SLOT_CATEGORIES).find(([, categories]) => categories.includes(item?.category))?.[0] ?? "";
}

export function requiredSlotsFor(temperature, hasAccessories = false) {
  const slots = ["base"];
  if (["Cool", "Cold", "Freezing"].includes(temperature)) slots.push("middle");
  if (["Cold", "Freezing"].includes(temperature)) slots.push("outer");
  slots.push("bottoms", "shoes");
  if (temperature === "Freezing" && hasAccessories) slots.push("accessories");
  return slots;
}
