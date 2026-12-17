import { getAll, put, putMany, remove, replaceAll } from "./db.js";
import { enhanceClothing, makeManualCutout, recognizeClothing } from "./enhance.js";
import { requiredSlotsFor, SLOT_CATEGORIES, SLOT_LABELS, slotForItem } from "./outfit-logic.mjs";
import { scoreColorHarmony } from "./color-harmony.mjs";
import { recentWearRecords, wearCountByItem, wearPenalty } from "./wear-logic.mjs";

const CATEGORIES = ["T-Shirts", "Shirts", "Long-Sleeve Shirts", "Hoodies", "Sweaters", "Jackets", "Coats", "Jeans", "Pants", "Shorts", "Sneakers", "Boots", "Other Shoes", "Hats", "Accessories"];
const STYLES = ["Casual", "Streetwear", "Formal", "Athletic", "Minimalist", "School"];
const SEASONS = ["All season", "Spring", "Summer", "Fall", "Winter"];
const TEMPERATURES = ["Hot", "Warm", "Cool", "Cold", "Freezing"];
const NAV = [
  ["home", "Home", "⌂"],
  ["wardrobe", "My wardrobe", "▦"],
  ["generator", "Outfit generator", "✳"],
  ["saved", "Saved outfits", "♡"],
  ["planner", "Weekly planner", "▤"],
];
const state = {
  page: "home",
  items: [],
  outfits: [],
  plans: [],
  activeOutfit: null,
  activeStyle: "Casual",
  activeSeason: currentSeason(),
  activeTemperature: currentSeason() === "Winter" ? "Cold" : currentSeason() === "Summer" ? "Warm" : "Cool",
  locked: new Set(),
  seenOutfits: new Set(),
  pendingPlanDate: "",
  pendingPlanOutfitId: "",
  ratings: [],
  search: "",
  category: "All",
  favoritesOnly: false,
  weekOffset: 0,
  dark: localStorage.getItem("threadz-dark") === "true",
  modal: null,
  bulk: null,
  pendingFiles: [],
  installAvailable: false,
};
const imageURLs = new Map();
let installPrompt = null;
const $ = (selector, root = document) => root.querySelector(selector);
const app = $("#app");

function icon(name, size = 20) {
  const paths = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    arrow: '<path d="M5 12h14m-7-7 7 7-7 7"/>',
    camera: '<path d="M14 5h-4L8 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-4l-2-2Z"/><circle cx="12" cy="13" r="3"/>',
    sparkles: '<path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3Z"/><path d="m19 14 1.2 2.8L23 18l-2.8 1.2L19 22l-1.2-2.8L15 18l2.8-1.2L19 14ZM5 2l1 2 2 1-2 1-1 2-1-2-2-1 2-1 1-2Z"/>',
    close: '<path d="m18 6-12 12M6 6l12 12"/>',
    edit: '<path d="m16 4 4 4L8 20H4v-4L16 4Z"/><path d="m14 6 4 4"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m4 4v6m6-6v6"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/>',
    moon: '<path d="M20.8 13A9 9 0 0 1 11 3.2 9 9 0 1 0 20.8 13Z"/>',
    upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
    lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3"/>',
    unlock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
    rotate: '<path d="M3 12a9 9 0 0 1 15-6l2 2"/><path d="M20 3v5h-5M21 12a9 9 0 0 1-15 6l-2-2"/><path d="M4 21v-5h5"/>',
  };
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] ?? ""}</svg>`;
}

function replaceOutfitPiece(id) {
  if (!state.activeOutfit) return;
  const current = state.items.find((item) => item.id === id);
  if (!current) return;
  const slot = slotForItem(current);
  const alreadyUsed = new Set(state.activeOutfit.items);
  const alternatives = shuffle(state.items.filter((item) => !item.unavailable && SLOT_CATEGORIES[slot]?.includes(item.category) && !alreadyUsed.has(item.id)));
  if (!alternatives.length) {
    toast("Add another piece in this category to swap it in.", "error");
    return;
  }
  const lockedIds = state.activeOutfit.items.filter((itemId) => state.locked.has(itemId) && itemId !== id);
  const replacement = alternatives[0];
  state.activeOutfit.items = state.activeOutfit.items.map((itemId) => itemId === id ? replacement.id : itemId);
  state.locked = new Set([...lockedIds, ...(state.locked.has(id) ? [replacement.id] : [])]);
  render();
}

function esc(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function imageURL(blob) {
  if (!(blob instanceof Blob)) return "";
  if (!imageURLs.has(blob)) imageURLs.set(blob, URL.createObjectURL(blob));
  return imageURLs.get(blob);
}

function releaseImage(blob) {
  const url = imageURLs.get(blob);
  if (url) URL.revokeObjectURL(url);
  imageURLs.delete(blob);
}

function toast(message, kind = "success") {
  const node = document.createElement("div");
  node.className = `toast toast-${kind}`;
  node.textContent = message;
  $("#toasts").append(node);
  window.setTimeout(() => node.remove(), 3500);
}

function modal(content, className = "") {
  $("#modal-root")?.remove();
  const root = document.createElement("div");
  root.id = "modal-root";
  root.className = "modal-backdrop";
  root.innerHTML = `<section class="modal ${className}" role="dialog" aria-modal="true">${content}</section>`;
  root.addEventListener("click", (event) => {
    if (event.target === root && !root.querySelector(".bulk-modal")) closeModal();
  });
  document.body.append(root);
}

function closeModal() {
  $("#modal-root")?.remove();
  if (state.modal?.file && state.modal.originalURL) URL.revokeObjectURL(state.modal.originalURL);
  if (state.modal?.file && state.modal.enhancedURL) URL.revokeObjectURL(state.modal.enhancedURL);
  const isPhotoModal = state.modal?.kind === "photo";
  state.modal = null;
  const next = isPhotoModal ? state.pendingFiles.shift() : null;
  if (next) window.setTimeout(() => beginPhoto(next), 150);
}

function renderShell() {
  document.body.classList.toggle("dark-mode", state.dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", state.dark ? "#111B30" : "#F4F0E8");
  app.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <a class="brand" href="#" data-page="home" aria-label="THREADZ home"><span class="brand-mark">t</span><span>THREADZ<span class="brand-period">.</span></span></a>
        <p class="sidebar-label">YOUR SPACE</p>
        <nav class="side-nav">${NAV.map(([id, label, glyph]) => `
          <button class="nav-link ${state.page === id ? "active" : ""}" data-page="${id}">
            <span class="nav-glyph">${glyph}</span><span>${label}</span>
            ${id === "wardrobe" && state.items.length ? `<span class="nav-count">${state.items.length}</span>` : ""}
          </button>`).join("")}
        </nav>
        <div class="sidebar-bottom">
          <div class="sidebar-note"><span class="note-icon">✳</span><p><strong>Good style, less spend.</strong><br />Make more of what you own.</p></div>
          <button class="nav-link" data-page="settings"><span class="nav-glyph">⚙</span><span>Settings & backup</span></button>
          <button class="nav-link theme-toggle" data-action="toggle-theme"><span class="nav-glyph">${state.dark ? icon("sun", 18) : icon("moon", 18)}</span><span>${state.dark ? "Light mode" : "Dark mode"}</span></button>
          <p class="sidebar-footnote">MADE FOR YOUR EVERYDAY.</p>
        </div>
      </aside>
      <div class="main-shell">
        <header class="topbar">
          <span class="breadcrumb">YOUR PERSONAL STYLIST <span>·</span> <b>${esc((NAV.find(([id]) => id === state.page)?.[1] ?? (state.page === "settings" ? "Settings" : "THREADZ")).toUpperCase())}</b></span>
          <div class="topbar-right">
            <span class="local-pill"><span></span> YOUR CLOSET, YOURS ONLY</span>
            ${state.installAvailable ? `<button class="button button-soft install-button" data-action="install-app">Install THREADZ</button>` : ""}
            <button class="avatar-button" data-page="settings" aria-label="Open settings">T</button>
          </div>
        </header>
        <main class="page-content">${renderPage()}</main>
      </div>
    </div>
    <nav class="mobile-nav">${NAV.map(([id, label, glyph]) => `<button class="${state.page === id ? "active" : ""}" data-page="${id}"><span>${glyph}</span><small>${label === "My wardrobe" ? "Wardrobe" : label === "Outfit generator" ? "Style" : label === "Saved outfits" ? "Saved" : label === "Weekly planner" ? "Planner" : "Home"}</small></button>`).join("")}</nav>
    <input id="camera-input" class="visually-hidden" type="file" accept="image/*" capture="environment" />
    <input id="gallery-input" class="visually-hidden" type="file" accept="image/*" multiple />
    <input id="bulk-input" class="visually-hidden" type="file" accept="image/*" multiple />
    <input id="import-input" class="visually-hidden" type="file" accept="application/json,.json" />
    <div id="modal-root"></div>`;
}

function pageTitle(eyebrow, title, description, action = "") {
  return `<div class="page-heading"><div><p class="eyebrow">${esc(eyebrow)}</p><h1>${title}</h1><p class="page-description">${description}</p></div>${action}</div>`;
}

function emptyState(iconText, title, copy, button) {
  return `<div class="empty-state"><div class="empty-illustration">${iconText}</div><h3>${title}</h3><p>${copy}</p>${button}</div>`;
}

function itemCard(item, wearCounts) {
  const wearCount = wearCounts.get(item.id) ?? 0;
  return `<article class="item-card">
    <div class="item-photo-wrap"><button class="item-image-button" data-action="edit-item" data-id="${esc(item.id)}" aria-label="Edit ${esc(item.name)}">
      ${item.image ? `<img src="${imageURL(item.image)}" alt="${esc(item.name)}" loading="lazy" />` : `<span class="missing-image">Photo unavailable</span>`}
      <span class="item-image-category">${esc(item.category)}</span>
    </button><button class="style-item-overlay" data-action="style-item" data-id="${esc(item.id)}">${icon("sparkles", 14)} Style this</button></div>
    <div class="item-card-info"><div><h3>${esc(item.name)}</h3><p>${esc(item.color || "Color not set")} · ${esc(item.style || "Everyday")}${wearCount ? ` · Worn ${wearCount}×` : ""}${item.unavailable ? " · In laundry" : ""}</p></div>
      <div class="item-actions"><button class="icon-button ${item.favorite ? "is-favorite" : ""}" data-action="favorite-item" data-id="${esc(item.id)}" aria-label="${item.favorite ? "Remove favorite" : "Favorite item"}">${icon("heart", 17)}</button>
      <button class="icon-button ${item.unavailable ? "is-unavailable" : ""}" data-action="toggle-laundry" data-id="${esc(item.id)}" aria-label="${item.unavailable ? "Mark available" : "Mark in laundry"}" title="${item.unavailable ? "Mark available" : "Mark in laundry"}">🧺</button>
      <button class="icon-button" data-action="edit-item" data-id="${esc(item.id)}" aria-label="Edit item">${icon("edit", 16)}</button>
      <button class="icon-button delete-icon" data-action="delete-item" data-id="${esc(item.id)}" aria-label="Delete item">${icon("trash", 16)}</button></div></div>
  </article>`;
}

function renderHome() {
  const recent = [...state.items].sort((a, b) => b.createdAt - a.createdAt).slice(0, 4);
  const wearCounts = wearCountByItem(state.outfits);
  const categoriesCount = new Set(state.items.map((item) => item.category)).size;
  return `
    <section class="hero-panel">
      <div class="hero-copy"><span class="hero-kicker"><span class="pulse-dot"></span> A LITTLE MORE FROM YOUR CLOSET</span>
        <h1>Your closet.<br /><span>Endless possibilities.</span></h1>
        <p>Discover new ways to wear what you already own.</p>
        <button class="button button-dark hero-button" data-page="generator">Start styling ${icon("arrow", 17)}</button>
        <div class="hero-undertext"><span>✦</span> Your style. Your clothes. Always free.</div>
      </div>
      <div class="hero-art" aria-label="Style inspiration">
        <div class="art-sun"></div><div class="art-sticker">GET<br/>DRESSED<br/>YOUR WAY</div>
        <div class="art-word">wear<br/><i>again</i></div><div class="art-label">NO NEW CLOTHES REQUIRED.</div>
        <div class="art-scribble">✳</div>
      </div>
    </section>
    <section class="stat-row">
      <article class="stat-card"><span class="stat-icon">◈</span><div><strong>${state.items.length}</strong><span>pieces in your closet</span></div></article>
      <article class="stat-card"><span class="stat-icon">✳</span><div><strong>${state.outfits.length}</strong><span>saved outfit${state.outfits.length === 1 ? "" : "s"}</span></div></article>
      <article class="stat-card"><span class="stat-icon">▦</span><div><strong>${categoriesCount}</strong><span>category${categoriesCount === 1 ? "" : "ies"} covered</span></div></article>
      <button class="stat-card stat-action" data-action="surprise"><span class="stat-icon">↗</span><div><strong>Surprise me</strong><span>Meet your next outfit</span></div></button>
    </section>
    <section class="section-block">
      <div class="section-heading"><div><p class="eyebrow">HOW THREADZ WORKS</p><h2>Three steps. A whole new perspective.</h2></div></div>
      <div class="steps-grid">
        <article class="step-card"><span class="step-number">01</span><div class="step-icon">▧</div><h3>Build your wardrobe</h3><p>Snap a photo or upload what you own. Your closet stays right here on your device.</p></article>
        <article class="step-card"><span class="step-number">02</span><div class="step-icon">✧</div><h3>Find your combination</h3><p>Mix real pieces from your closet into fresh looks, tailored to your kind of day.</p></article>
        <article class="step-card"><span class="step-number">03</span><div class="step-icon">♡</div><h3>Wear it your way</h3><p>Save the looks you love and plan the week ahead. Your wardrobe, working harder.</p></article>
      </div>
    </section>
    <section class="section-block recent-block">
      <div class="section-heading"><div><p class="eyebrow">FRESH FROM YOUR CLOSET</p><h2>Recently added</h2></div><button class="text-button" data-page="wardrobe">See your wardrobe ${icon("arrow", 15)}</button></div>
      ${recent.length ? `<div class="item-grid">${recent.map((item) => itemCard(item, wearCounts)).join("")}</div>` : emptyState("◈", "Your story starts with one piece.", "Add a few favourites and we’ll help you see them in a new light.", addButtons())}
    </section>
    <section class="feature-banner"><div><span class="eyebrow">A LITTLE MAGIC, COMPLETELY LOCAL</span><h2>Good outfits don’t require<br/>a shopping trip.</h2><p>No subscriptions. No outfit caps. Just what you already own.</p></div><button class="button button-light" data-page="wardrobe">Meet your wardrobe ${icon("arrow", 17)}</button></section>`;
}

function addButtons() {
  return `<div class="empty-actions"><button class="button button-dark" data-action="open-gallery">${icon("upload", 16)} Add from library</button><button class="button button-soft" data-action="open-camera">${icon("camera", 16)} Take a photo</button></div>`;
}

function renderWardrobe() {
  const categories = ["All", ...CATEGORIES];
  const wearCounts = wearCountByItem(state.outfits);
  const filtered = state.items.filter((item) => {
    const matchesText = `${item.name} ${item.category} ${item.color} ${item.secondaryColor ?? ""} ${item.style} ${item.description ?? ""}`.toLowerCase().includes(state.search.toLowerCase());
    return matchesText && (state.category === "All" || item.category === state.category) && (!state.favoritesOnly || item.favorite);
  });
  return `${pageTitle("YOUR PERSONAL COLLECTION", "The wardrobe.", "Every piece you own, ready to be worn again.", `<div class="heading-actions"><button class="button button-soft" data-action="open-camera">${icon("camera", 16)} Camera</button><button class="button button-soft" data-action="open-bulk">${icon("upload", 16)} Bulk upload</button><button class="button button-dark" data-action="open-gallery">${icon("plus", 17)} Add pieces</button></div>`)}
    <section class="wardrobe-toolbar">
      <label class="search-field">${icon("search", 18)}<input type="search" value="${esc(state.search)}" placeholder="Search your wardrobe…" aria-label="Search wardrobe" /></label>
      <button class="filter-toggle ${state.favoritesOnly ? "filter-active" : ""}" data-action="toggle-favorites-filter">${icon("heart", 16)} Favourites</button>
      <span class="result-count">${filtered.length} ${filtered.length === 1 ? "piece" : "pieces"}</span>
    </section>
    <div class="category-tabs">${categories.map((category) => `<button class="category-tab ${state.category === category ? "selected" : ""}" data-category="${esc(category)}">${esc(category)}${category === "All" ? `<span>${state.items.length}</span>` : `<span>${state.items.filter((item) => item.category === category).length}</span>`}</button>`).join("")}</div>
    ${filtered.length ? `<div class="item-grid wardrobe-grid">${filtered.map((item) => itemCard(item, wearCounts)).join("")}</div>` : state.items.length ? emptyState("⌕", "Nothing in this filter just yet.", "Try another search or category to find what you’re looking for.", `<button class="button button-soft" data-action="clear-filters">Clear filters</button>`) : emptyState("◈", "A wardrobe with room to grow.", "Add a photo of something you love wearing. We’ll take it from there.", addButtons())}`;
}

function renderOutfitPieces(outfit, options = {}) {
  const liveItems = outfit.items.map((id) => state.items.find((item) => item.id === id) ?? null);
  if (!liveItems.length) return `<div class="outfit-empty-piece">Add clothing to your wardrobe to fill this look.</div>`;
  return `<div class="outfit-pieces">${liveItems.map((item) => {
    if (!item) return `<article class="outfit-piece removed-piece"><div class="outfit-piece-image"><span>Piece removed<br/>from wardrobe</span></div></article>`;
    const isLocked = state.locked.has(item.id);
    return `<article class="outfit-piece ${isLocked ? "piece-locked" : ""}">
      <div class="outfit-piece-image"><img src="${imageURL(item.image)}" alt="${esc(item.name)}" /><span class="piece-category">${esc(SLOT_LABELS[slotForItem(item)] ?? item.category)}</span>
        ${options.interactive ? `<button class="piece-lock" data-action="toggle-lock" data-id="${esc(item.id)}" aria-label="${isLocked ? "Unlock" : "Lock"} ${esc(item.name)}">${icon(isLocked ? "lock" : "unlock", 15)}</button>` : ""}
      </div><div class="outfit-piece-foot"><span>${esc(item.name)}</span>${options.interactive ? `<button class="replace-button" data-action="replace-piece" data-id="${esc(item.id)}">Replace</button>` : ""}</div>
    </article>`;
  }).join("")}</div>`;
}

function renderGenerator() {
  const outfit = state.activeOutfit;
  const harmony = outfit ? scoreColorHarmony(outfit.items.map((id) => state.items.find((item) => item.id === id)).filter(Boolean)) : null;
  const styleChips = STYLES.map((style) => `<button class="style-chip ${state.activeStyle === style ? "selected" : ""}" data-style="${style}">${style}</button>`).join("");
  const seasonOptions = SEASONS.filter((season) => season !== "All season").map((season) => `<option ${state.activeSeason === season ? "selected" : ""}>${season}</option>`).join("");
  const temperatureOptions = TEMPERATURES.map((temperature) => `<option ${state.activeTemperature === temperature ? "selected" : ""}>${temperature}</option>`).join("");
  return `${pageTitle("THE OUTFIT STUDIO", "Get dressed, differently.", "A fresh combination, built from pieces you already own.", `<button class="button button-dark" data-action="generate">${icon("sparkles", 16)} Generate outfit</button>`)}
    <section class="generator-controls"><div class="generator-preferences"><div><span class="control-label">WHAT’S THE VIBE?</span><div class="style-chips">${styleChips}</div></div><label class="form-field"><span>Season</span><select data-preference="season">${seasonOptions}</select></label><label class="form-field"><span>Temperature</span><select data-preference="temperature">${temperatureOptions}</select></label></div><button class="surprise-button" data-action="surprise"><span>✷</span> Surprise me</button></section>
    ${outfit ? `<section class="generator-result"><div class="result-title"><div><span class="result-kicker">PUT TOGETHER FOR YOU</span><h2>${esc(outfit.style)} <span>look</span></h2></div><button class="icon-button result-heart ${outfit.favorite ? "is-favorite" : ""}" data-action="favorite-active-outfit" aria-label="Favorite outfit">${icon("heart", 20)}</button></div>
      ${renderOutfitPieces(outfit, { interactive: true })}
      ${harmony ? `<div class="color-harmony" aria-label="Color compatibility ${harmony.score} percent"><div><strong>Color match</strong><span>${esc(harmony.explanation)}</span></div><b>${harmony.score}%</b></div>` : `<p class="color-harmony-unavailable">Add color details to two or more pieces to see their color match.</p>`}
      <div class="result-footer"><span>${icon("sparkles", 15)} Made with ${outfit.items.length} pieces you own</span><div class="rating-actions"><button class="button button-soft ${ratingFor(outfit.items) === 1 ? "rated" : ""}" data-action="rate-outfit" data-rating="1" aria-label="Like this outfit">👍</button><button class="button button-soft ${ratingFor(outfit.items) === -1 ? "rated" : ""}" data-action="rate-outfit" data-rating="-1" aria-label="Dislike this outfit">👎</button><button class="button button-soft" data-action="save-outfit">${icon("heart", 16)} Save this look</button><button class="button button-dark" data-action="generate">${icon("rotate", 16)} Mix it up</button></div></div>
    </section>` : emptyState("✳", "Your next outfit is in there.", "Choose a vibe and generate a look from the clothes you already own.", `<button class="button button-dark" data-action="generate">${icon("sparkles", 16)} Make me an outfit</button>`)}
    <p class="generator-note">Every look is made from the real pieces in your wardrobe. No shopping links. No limits.</p>`;
}

function renderSaved() {
  const saved = [...state.outfits].sort((a, b) => b.createdAt - a.createdAt);
  const recent = recentWearRecords(state.outfits).slice(0, 8);
  return `${pageTitle("YOUR FAVOURITES", "Looks worth keeping.", `${saved.length} saved outfit${saved.length === 1 ? "" : "s"} · built with your own clothes`, `<button class="button button-dark" data-page="generator">${icon("sparkles", 16)} Make a new look</button>`)}
    ${state.pendingPlanDate ? `<div class="planner-selection-banner">Choose an outfit for ${new Date(`${state.pendingPlanDate}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}. <button class="text-button" data-action="cancel-plan-selection">Cancel</button></div>` : ""}
    ${recent.length ? `<section class="section-block recent-worn"><div class="section-heading"><div><p class="eyebrow">YOUR CLOSET ROTATION</p><h2>Recently worn</h2></div></div><div class="recent-worn-list">${recent.map(({ outfit, wear }) => `<article class="recent-worn-card"><div class="planned-images">${outfit.items.slice(0, 4).map((id) => state.items.find((item) => item.id === id)).filter(Boolean).map((item) => `<img src="${imageURL(item.image)}" alt="${esc(item.name)}" />`).join("")}</div><div><strong>${esc(outfit.name || `${outfit.style} outfit`)}</strong><span>${new Date(wear.wornAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span></div><button class="text-button" data-action="undo-worn" data-id="${esc(outfit.id)}" data-wear-id="${esc(wear.id)}">Undo</button></article>`).join("")}</div></section>` : ""}
    ${saved.length ? `<section class="saved-grid">${saved.map((outfit) => `<article class="saved-card"><div class="saved-card-heading"><div><span class="saved-style">${esc(outfit.style)}</span><h3>${esc(outfit.name || `${outfit.style} outfit`)}</h3></div><div class="saved-card-actions"><button class="icon-button" data-action="edit-outfit" data-id="${esc(outfit.id)}" aria-label="Customize outfit">${icon("sparkles", 16)}</button><button class="icon-button ${outfit.favorite ? "is-favorite" : ""}" data-action="favorite-saved" data-id="${esc(outfit.id)}" aria-label="Favorite outfit">${icon("heart", 17)}</button><button class="icon-button" data-action="rename-outfit" data-id="${esc(outfit.id)}" aria-label="Rename outfit">${icon("edit", 16)}</button><button class="icon-button" data-action="delete-outfit" data-id="${esc(outfit.id)}" aria-label="Delete outfit">${icon("trash", 16)}</button></div></div>${renderOutfitPieces(outfit)}<div class="saved-card-bottom"><span>${outfit.items.length} pieces</span>${state.pendingPlanDate ? `<button class="button button-dark" data-action="select-saved-outfit" data-id="${esc(outfit.id)}">Choose this look ${icon("arrow", 14)}</button>` : `<div class="saved-card-tools"><button class="text-button ${ratingFor(outfit.items) === 1 ? "rated" : ""}" data-action="rate-saved" data-id="${esc(outfit.id)}" data-rating="1" aria-label="Like this outfit">👍</button><button class="text-button ${ratingFor(outfit.items) === -1 ? "rated" : ""}" data-action="rate-saved" data-id="${esc(outfit.id)}" data-rating="-1" aria-label="Dislike this outfit">👎</button><button class="text-button" data-action="mark-worn" data-id="${esc(outfit.id)}">Mark as worn</button><button class="text-button" data-action="plan-outfit" data-id="${esc(outfit.id)}">Add to planner ${icon("arrow", 14)}</button></div>`}</div></article>`).join("")}</section>` : emptyState("♡", "The good ones deserve a spot.", "Save outfits from your outfit studio, then keep your favourites close at hand.", `<button class="button button-dark" data-page="generator">${icon("sparkles", 16)} Find a look</button>`)}`;
}

function mondayOf(date) {
  const day = new Date(date);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return day;
}

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function renderPlanner() {
  const monday = mondayOf(new Date());
  monday.setDate(monday.getDate() + state.weekOffset * 7);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const dates = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    return date;
  });
  const assigned = new Map(state.plans.map((plan) => [plan.id, plan]));
  const pendingOutfit = state.outfits.find((entry) => entry.id === state.pendingPlanOutfitId);
  return `${pageTitle("THE WEEK, IN OUTFITS", "A week well worn.", "Plan the looks you love, one day at a time.", `<button class="button button-dark" data-page="generator">${icon("sparkles", 16)} Find a new look</button>`)}
    ${pendingOutfit ? `<div class="planner-selection-banner">Choose a day for <strong>${esc(pendingOutfit.name || `${pendingOutfit.style} outfit`)}</strong>. <button class="text-button" data-action="cancel-plan-selection">Cancel</button></div>` : ""}
    <section class="planner-week-head"><div class="week-caption">${monday.toLocaleDateString(undefined, { month: "long", year: "numeric" })}<span>${monday.toLocaleDateString(undefined, { month: "short", day: "numeric" })} — ${sunday.toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span></div><div class="week-actions"><button class="icon-button" data-action="week-prev" aria-label="Previous week">‹</button><button class="button button-soft today-button" data-action="week-today">This week</button><button class="icon-button" data-action="week-next" aria-label="Next week">›</button></div></section>
    <section class="planner-grid">${dates.map((date) => {
      const key = dateKey(date);
      const plan = assigned.get(key);
      const outfit = plan && state.outfits.find((entry) => entry.id === plan.outfitId);
      return `<article class="planner-day ${key === dateKey(new Date()) ? "today" : ""}"><div class="day-heading"><span>${date.toLocaleDateString(undefined, { weekday: "short" }).toUpperCase()}</span><strong>${date.getDate()}</strong></div>
        ${outfit ? `<button class="planned-outfit" data-action="plan-day" data-date="${key}"><span class="planned-images">${outfit.items.slice(0, 6).map((id) => state.items.find((item) => item.id === id)).filter(Boolean).map((item) => `<img src="${imageURL(item.image)}" alt="${esc(item.name)}" />`).join("")}</span><strong>${esc(outfit.name || `${outfit.style} look`)}</strong><span>${esc(outfit.style)} · ${outfit.items.length} pieces</span></button><button class="remove-plan" data-action="remove-plan" data-date="${key}">Remove from day</button>` : `<button class="plan-empty ${pendingOutfit ? "pending-plan-day" : ""}" data-action="plan-day" data-date="${key}"><span>${pendingOutfit ? "Choose" : "+"}</span><span>${pendingOutfit ? "Add this look" : "Plan a look"}</span></button>`}
      </article>`;
    }).join("")}</section>
    <div class="planner-hint"><span>✳</span> ${pendingOutfit ? "Tap a day to add this saved outfit." : "Tap a day to choose from your saved outfits, or add a saved look to pick a day."}</div>`;
}

function renderSettings() {
  return `${pageTitle("YOUR THREADZ, YOUR WAY", "Settings & your data.", "Your closet lives in your browser. You’re always in control.", "")}
    <section class="settings-grid"><article class="settings-card"><div class="settings-icon">◈</div><span class="eyebrow">YOUR PRIVACY</span><h2>It stays yours.</h2><p>Your photos, clothing details, saved outfits and weekly planner are stored in IndexedDB on this browser. Nothing is uploaded or synced to an account.</p><div class="privacy-note"><span>◎</span> A different device or browser starts with a fresh closet. Export a backup below to take your wardrobe with you.</div></article>
      <article class="settings-card backup-card"><div class="settings-icon">⇄</div><span class="eyebrow">TAKE IT WITH YOU</span><h2>Your closet, backed up.</h2><p>Export a copy of your wardrobe, photos, saved looks and planner. Import that backup on this device to restore it.</p><div class="backup-actions"><button class="button button-dark" data-action="export-backup">${icon("download", 16)} Export backup</button><button class="button button-soft" data-action="import-backup">${icon("upload", 16)} Import backup</button></div><small>Importing replaces the wardrobe currently saved in this browser.</small></article>
      <article class="settings-card settings-stat"><div><span class="eyebrow">YOUR COLLECTION</span><h2>${state.items.length} pieces <span>·</span> ${state.outfits.length} saved looks</h2><p>Space is determined by the storage available in your browser. Add as much as your device can hold.</p></div><span class="large-wardrobe-mark">t.</span></article>
      <article class="settings-card model-note"><div class="settings-icon">✧</div><span class="eyebrow">PHOTO ENHANCEMENT</span><h2>AI, right on your device.</h2><p>Background removal runs in your browser using an open-source model. Its model files download from a third-party CDN the first time you use it; your photos stay on your device.</p><small>Processing needs a modern browser and an internet connection for the initial model download.</small></article>
    </section>`;
}

function renderPage() {
  if (state.page === "home") return renderHome();
  if (state.page === "wardrobe") return renderWardrobe();
  if (state.page === "generator") return renderGenerator();
  if (state.page === "saved") return renderSaved();
  if (state.page === "planner") return renderPlanner();
  return renderSettings();
}

function render() {
  const previousScroll = window.scrollY;
  renderShell();
  if (state.bulk) renderBulkModal();
  else if (state.modal) renderPhotoModal();
  window.scrollTo({ top: previousScroll, behavior: "auto" });
}

function navigate(page) {
  state.page = page;
  render();
}

function setModalPreview() {
  const modalState = state.modal;
  if (!modalState) return;
  const title = modalState.itemId ? "Edit this piece" : "Make it yours";
  const imageLabel = modalState.itemId ? "Save changes" : "Add to wardrobe";
  modal(`
    <div class="modal-top"><div><span class="eyebrow">YOUR WARDROBE, YOUR RULES</span><h2>${title}</h2></div><button class="icon-button" data-action="close-modal" aria-label="Close">${icon("close", 19)}</button></div>
    <div class="photo-comparison">
      <div class="photo-preview"><span class="preview-label">ORIGINAL</span><img src="${modalState.originalURL}" alt="Original clothing photo" /></div>
      <div class="photo-preview preview-after"><span class="preview-label">CLEANED UP</span>${modalState.enhancedURL ? `<img src="${modalState.enhancedURL}" alt="Background-removed clothing preview" />` : `<div class="processing-preview"><span class="loader"></span><strong>${esc(modalState.status || "Getting your preview ready…")}</strong><small>AI processing happens on your device</small></div>`}</div>
    </div>
    ${modalState.error ? `<div class="inline-error" role="status"><span>!</span><div><strong>AI enhancement couldn’t finish.</strong><br/>${esc(modalState.error)}<br/><small>Your original photo is safe. Retry, remove the background manually, or keep the original.</small></div></div>` : ""}
    ${modalState.recognitionError ? `<div class="inline-error" role="status"><span>!</span><div><strong>Clothing recognition couldn’t finish.</strong><br/>${esc(modalState.recognitionError)}<br/><small>You can still complete these details yourself.</small><button type="button" class="text-button" data-action="retry-recognition">Retry recognition</button></div></div>` : ""}
    ${modalState.recognitionStatus ? `<p class="recognition-status" role="status">${esc(modalState.recognitionStatus)}</p>` : ""}
    ${modalState.manual ? `<div class="manual-editor"><p>Tap the background color you want to remove. Works best on a plain wall or backdrop.</p><label>Removal strength <input id="manual-tolerance" type="range" min="15" max="120" value="52" /><span id="tolerance-value">52</span></label><div class="manual-canvas-wrap"><canvas id="manual-canvas"></canvas></div></div>` : ""}
    <form id="item-form" class="item-form">
      <label class="form-field"><span>Piece name</span><input name="name" maxlength="60" required placeholder="e.g. Black Hoodie" value="${esc(modalState.name || "")}" /></label>
      <div class="form-row"><label class="form-field"><span>Category</span><select name="category" required><option value="">Choose a category</option>${CATEGORIES.map((category) => `<option value="${esc(category)}" ${modalState.category === category ? "selected" : ""}>${esc(category)}</option>`).join("")}</select></label><label class="form-field"><span>Primary color</span><input name="color" maxlength="32" placeholder="e.g. Black" value="${esc(modalState.color || "")}" /></label></div>
      <div class="form-row"><label class="form-field"><span>Secondary color</span><input name="secondaryColor" maxlength="32" placeholder="Only if visible" value="${esc(modalState.secondaryColor || "")}" /></label><label class="form-field"><span>Style</span><select name="style"><option value="">Not sure</option>${["Everyday", ...STYLES].map((style) => `<option ${modalState.style === style ? "selected" : ""}>${style}</option>`).join("")}</select></label></div>
      <div class="form-row"><label class="form-field"><span>Season</span><select name="season"><option value="">Not sure</option>${SEASONS.map((season) => `<option ${modalState.season === season ? "selected" : ""}>${season}</option>`).join("")}</select></label><label class="form-field"><span>Description</span><input name="description" maxlength="180" placeholder="Visible details only" value="${esc(modalState.description || "")}" /></label></div>
      <div class="modal-actions"><button type="button" class="button button-soft" data-action="close-modal">Cancel</button>${modalState.error ? `<button type="button" class="button button-soft" data-action="retry-enhance">${icon("rotate", 15)} Retry AI</button><button type="button" class="button button-soft" data-action="manual-mode">Manual edit</button><button type="button" class="button button-soft" data-action="keep-original">Keep original</button>` : ""}
      <button class="button button-dark" type="submit" ${!modalState.enhancedBlob && !modalState.useOriginal ? "disabled" : ""}>${imageLabel} ${icon("arrow", 15)}</button></div>
    </form>`, "photo-modal");
  if (modalState.manual) drawManualCanvas(modalState);
}

function renderPhotoModal() {
  if (state.modal?.kind === "photo") setModalPreview();
}

function renderBulkModal() {
  const bulk = state.bulk;
  if (!bulk) return;
  if (bulk.phase === "processing") {
    const finished = bulk.entries.filter((entry) => entry.finished).length;
    modal(`<div class="bulk-progress-screen">
      <div class="bulk-progress-heading"><span class="eyebrow">YOUR NEW WARDROBE</span><h2>Getting your pieces ready.</h2><p>Each photo is enhanced and recognized on your device. You can review everything before saving.</p></div>
      <div class="bulk-progress-count"><strong>${finished}<span> / ${bulk.entries.length}</span></strong><span>photos processed</span></div>
      <div class="bulk-progress-track"><span style="width:${Math.round(finished / bulk.entries.length * 100)}%"></span></div>
      <div class="bulk-progress-list">${bulk.entries.map((entry, index) => {
        const hasError = Boolean(entry.enhancementError || entry.recognitionError);
        return `<div class="bulk-progress-row"><img src="${imageURL(entry.originalImage)}" alt="" /><div><strong>${esc(entry.name || `Photo ${index + 1}`)}</strong><span data-bulk-status="${index}">${esc(entry.status)}</span></div><b class="${entry.finished ? hasError ? "has-error" : "is-done" : ""}">${entry.finished ? hasError ? "Review" : "Ready" : "…"}</b></div>`;
      }).join("")}</div>
      <p class="bulk-progress-note">A problem with one photo won’t stop the others.</p>
    </div>`, "bulk-modal");
    return;
  }
  const entry = bulk.entries[bulk.index];
  if (!entry) return;
  const source = entry.showOriginal || !entry.enhancedImage ? entry.originalImage : entry.enhancedImage;
  const categoryOptions = CATEGORIES.map((category) => `<option value="${esc(category)}" ${entry.category === category ? "selected" : ""}>${esc(category)}</option>`).join("");
  const seasonOptions = ["", ...SEASONS].map((season) => `<option value="${esc(season)}" ${entry.season === season ? "selected" : ""}>${esc(season || "Not sure")}</option>`).join("");
  const styleOptions = ["", "Everyday", ...STYLES].map((style) => `<option value="${esc(style)}" ${entry.style === style ? "selected" : ""}>${esc(style || "Not sure")}</option>`).join("");
  const canSave = bulkCanSave(bulk);
  modal(`<div class="bulk-review">
    <div class="bulk-review-top"><div><span class="eyebrow">REVIEW BEFORE SAVING</span><h2>Your clothes, your call.</h2><p>Piece ${bulk.index + 1} of ${bulk.entries.length} · swipe to move between photos</p></div><button class="icon-button" data-action="close-bulk" aria-label="Close review">${icon("close", 19)}</button></div>
    <div class="bulk-review-progress" role="progressbar" aria-valuenow="${bulk.index + 1}" aria-valuemin="1" aria-valuemax="${bulk.entries.length}"><span style="width:${Math.round((bulk.index + 1) / bulk.entries.length * 100)}%"></span></div>
    <article class="bulk-review-card" id="bulk-review-card">
      <div class="bulk-review-images"><figure><span class="preview-label">ORIGINAL</span><img src="${imageURL(entry.originalImage)}" alt="Original clothing photo ${bulk.index + 1}" /></figure><figure class="${entry.showOriginal || !entry.enhancedImage ? "bulk-original-selected" : ""}"><span class="preview-label">${entry.showOriginal || !entry.enhancedImage ? "SELECTED ORIGINAL" : "AI ENHANCED"}</span><img src="${imageURL(source)}" alt="Clothing photo being saved" /></figure></div>
      ${entry.enhancementError ? `<div class="inline-error"><span>!</span><div><strong>Enhancement didn’t finish.</strong><br/>${esc(entry.enhancementError)}<div class="bulk-recovery-actions"><button type="button" class="text-button" data-action="retry-bulk-enhance">Retry enhancement</button><button type="button" class="text-button" data-action="use-bulk-original">Use original photo</button></div></div></div>` : `<div class="bulk-enhance-actions"><button type="button" class="text-button" data-action="use-bulk-original">Use original photo instead</button></div>`}
      ${entry.recognitionError ? `<div class="inline-error"><span>!</span><div><strong>Recognition didn’t finish.</strong><br/>${esc(entry.recognitionError)}</div></div>` : ""}
      <div class="bulk-review-fields">
        <label class="form-field"><span>Name</span><input data-bulk-field="name" maxlength="60" required value="${esc(entry.name)}" placeholder="e.g. Black Hoodie" /></label>
        <div class="form-row"><label class="form-field"><span>Category</span><select data-bulk-field="category" required><option value="">Choose category</option>${categoryOptions}</select></label><label class="form-field"><span>Primary color</span><input data-bulk-field="color" maxlength="32" value="${esc(entry.color)}" placeholder="Visible color" /></label></div>
        <div class="form-row"><label class="form-field"><span>Secondary color</span><input data-bulk-field="secondaryColor" maxlength="32" value="${esc(entry.secondaryColor)}" placeholder="If visible" /></label><label class="form-field"><span>Style</span><select data-bulk-field="style">${styleOptions}</select></label></div>
        <div class="form-row"><label class="form-field"><span>Season</span><select data-bulk-field="season">${seasonOptions}</select></label><label class="form-field"><span>Description</span><input data-bulk-field="description" maxlength="180" value="${esc(entry.description)}" placeholder="Visible details only" /></label></div>
      </div>
      <div class="bulk-review-actions"><button class="button button-soft" data-action="bulk-previous" ${bulk.index === 0 ? "disabled" : ""}>Previous</button><button class="button button-soft" data-action="bulk-next" ${bulk.index === bulk.entries.length - 1 ? "disabled" : ""}>Next</button><button class="button button-dark" data-action="save-bulk" ${canSave ? "" : "disabled"}>Save All (${bulk.entries.length}) ${icon("arrow", 15)}</button></div>
      ${canSave ? "" : `<p class="bulk-validation-note">Enter a name and choose a category for each photo. Failed enhancements need an original selected or another retry.</p>`}
    </article>
  </div>`, "bulk-modal");
}

function bulkCanSave(bulk = state.bulk) {
  return Boolean(bulk?.entries.length) && bulk.entries.every((item) =>
    item.name.trim() && CATEGORIES.includes(item.category) && (item.enhancedImage || item.showOriginal),
  );
}

function updateBulkSaveButton() {
  const button = $('[data-action="save-bulk"]');
  if (button) button.disabled = !bulkCanSave();
  const note = $(".bulk-validation-note");
  if (note && bulkCanSave()) note.remove();
}

async function startBulkUpload(files) {
  const entries = files.filter((file) => file.type.startsWith("image/")).map((file) => ({
    originalImage: file,
    enhancedImage: null,
    showOriginal: false,
    name: "",
    category: "",
    color: "",
    secondaryColor: "",
    style: "",
    season: "",
    description: "",
    status: "Waiting to process…",
    enhancementError: "",
    recognitionError: "",
    finished: false,
  }));
  if (!entries.length) {
    toast("Choose image files to upload.", "error");
    return;
  }
  state.modal = null;
  state.bulk = { entries, index: 0, phase: "processing" };
  render();
  await processBulkEntries(state.bulk);
}

async function processBulkEntries(bulk) {
  for (let index = 0; index < bulk.entries.length; index += 1) {
    if (state.bulk !== bulk) return;
    const entry = bulk.entries[index];
    entry.status = "Removing the background…";
    renderBulkModal();
    try {
      entry.enhancedImage = await enhanceClothing(entry.originalImage, (status) => {
        if (state.bulk === bulk) {
          entry.status = status;
          const label = $(`[data-bulk-status="${index}"]`);
          if (label) label.textContent = status;
        }
      });
    } catch (error) {
      entry.enhancementError = error instanceof Error ? error.message : "The background-removal model was unavailable.";
    }

    entry.status = "Recognizing clothing details…";
    const label = $(`[data-bulk-status="${index}"]`);
    if (label) label.textContent = entry.status;
    try {
      const result = await recognizeClothing(entry.originalImage, (status) => {
        if (state.bulk === bulk) {
          entry.status = status;
          const progressLabel = $(`[data-bulk-status="${index}"]`);
          if (progressLabel) progressLabel.textContent = status;
        }
      });
      entry.category = CATEGORIES.includes(result.category) ? result.category : "";
      entry.color = result.color ?? "";
      entry.secondaryColor = result.secondaryColor ?? "";
      entry.style = result.style ?? "";
      entry.season = result.season ?? "";
      entry.description = result.description ?? "";
      entry.name = result.category ? [entry.color, result.category].filter(Boolean).join(" ") : "";
    } catch (error) {
      entry.recognitionError = error instanceof Error ? error.message : "The recognition model was unavailable.";
    }
    entry.finished = true;
    entry.status = entry.enhancementError || entry.recognitionError ? "Ready for review — check this photo." : "Ready for review.";
    renderBulkModal();
  }
  if (state.bulk !== bulk) return;
  bulk.phase = "review";
  bulk.index = 0;
  renderBulkModal();
}

async function retryBulkEnhancement() {
  const bulk = state.bulk;
  const entry = bulk?.entries[bulk.index];
  if (!bulk || !entry) return;
  entry.enhancementError = "";
  entry.status = "Retrying background removal…";
  renderBulkModal();
  try {
    entry.enhancedImage = await enhanceClothing(entry.originalImage, (status) => {
      if (state.bulk === bulk) {
        entry.status = status;
        const label = $(".bulk-enhance-actions");
        if (label) label.textContent = status;
      }
    });
    entry.showOriginal = false;
    entry.status = "AI enhancement is ready.";
    renderBulkModal();
  } catch (error) {
    entry.enhancementError = error instanceof Error ? error.message : "The background-removal model was unavailable.";
    entry.status = "Enhancement failed; you can retry or use the original.";
    renderBulkModal();
  }
}

async function saveBulkItems() {
  const bulk = state.bulk;
  if (!bulkCanSave(bulk)) {
    toast("Complete the required fields and choose an image for every piece before saving.", "error");
    return;
  }
  const items = bulk.entries.map((entry) => ({
    id: crypto.randomUUID(),
    name: entry.name.trim(),
    category: entry.category,
    color: entry.color.trim(),
    secondaryColor: entry.secondaryColor.trim(),
    style: entry.style,
    season: entry.season,
    description: entry.description.trim(),
    image: entry.showOriginal ? entry.originalImage : entry.enhancedImage,
    originalImage: entry.originalImage,
    createdAt: Date.now(),
    favorite: false,
    unavailable: false,
  }));
  try {
    await putMany("items", items);
    state.bulk = null;
    await refreshData();
    state.page = "wardrobe";
    render();
    toast(`${items.length} clothing ${items.length === 1 ? "item" : "items"} added to your wardrobe.`);
  } catch (error) {
    toast(`Could not save your clothing: ${error.message}`, "error");
  }
}

function closeBulkReview() {
  if (!state.bulk || state.bulk.phase === "processing") return;
  for (const entry of state.bulk.entries) {
    releaseImage(entry.originalImage);
    if (entry.enhancedImage) releaseImage(entry.enhancedImage);
  }
  state.bulk = null;
  render();
}

async function drawManualCanvas(modalState) {
  const canvas = $("#manual-canvas");
  if (!canvas) return;
  try {
    const image = new Image();
    image.src = modalState.originalURL;
    await image.decode();
    if (state.modal !== modalState || !$("#manual-canvas")) return;
    const scale = Math.min(1, 720 / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  } catch (error) {
    toast(`Could not prepare the manual editor: ${error.message}`, "error");
  }
}

async function beginPhoto(file, existing = null) {
  if (!file || !file.type.startsWith("image/")) {
    toast("Choose an image file to add to your wardrobe.", "error");
    return;
  }
  if (existing?.originalImage) {
    state.modal = {
      kind: "photo",
      itemId: existing.id,
      originalImage: existing.originalImage,
      enhancedBlob: existing.image,
      name: existing.name,
      category: existing.category,
      color: existing.color,
      secondaryColor: existing.secondaryColor || "",
      style: existing.style,
      season: existing.season || "All season",
      description: existing.description || "",
      unavailable: Boolean(existing.unavailable),
      favorite: existing.favorite,
      originalURL: imageURL(existing.originalImage),
      enhancedURL: imageURL(existing.image),
      status: "",
    };
    render();
    return;
  }
  const originalURL = URL.createObjectURL(file);
  state.modal = { kind: "photo", file, originalImage: file, originalURL, enhancedURL: "", enhancedBlob: null, status: "Starting the AI model…", name: existing?.name ?? "", category: existing?.category ?? "", color: existing?.color ?? "", secondaryColor: existing?.secondaryColor ?? "", description: existing?.description ?? "", style: existing?.style ?? "", season: existing?.season ?? "", editedFields: new Set(), itemId: existing?.id, favorite: existing?.favorite ?? false };
  render();
  await runEnhancement();
}

async function runEnhancement() {
  const current = state.modal;
  if (!current?.file) return;
  current.error = "";
  current.status = "Loading the background-removal model…";
  renderPhotoModal();
  try {
    const blob = await enhanceClothing(current.file, (status) => {
      if (state.modal === current) {
        current.status = status;
        const label = $(".processing-preview strong");
        if (label) label.textContent = status;
      }
    });
    if (state.modal !== current) return;
    current.enhancedBlob = blob;
    current.enhancedURL = URL.createObjectURL(blob);
    current.useOriginal = false;
    current.manual = false;
    current.status = "";
    renderPhotoModal();
  } catch (error) {
    if (state.modal !== current) return;
    current.error = error instanceof Error ? error.message : "The AI model was unavailable.";
    current.status = "";
    renderPhotoModal();
  }
  if (state.modal === current && !current.recognized) await runRecognition(current);
}

async function runRecognition(current = state.modal) {
  if (!current?.file || current.recognizing || current.recognized) return;
  current.recognizing = true;
  current.recognitionError = "";
  current.recognitionStatus = "Loading the on-device clothing recognition model…";
  renderPhotoModal();
  try {
    const result = await recognizeClothing(current.file, (status) => {
      if (state.modal === current) {
        current.recognitionStatus = status;
        const label = $(".recognition-status");
        if (label) label.textContent = status;
      }
    });
    if (state.modal !== current) return;
    const suggestions = {
      category: result.category,
      color: result.color,
      secondaryColor: result.secondaryColor,
      style: result.style,
      season: result.season,
      description: result.description,
      name: result.category ? [result.color, result.category].filter(Boolean).join(" ") : "",
    };
    for (const [field, value] of Object.entries(suggestions)) {
      if (!current.editedFields.has(field)) current[field] = value;
    }
    current.recognized = true;
    current.recognitionStatus = result.category
      ? "Review the AI suggestions and correct anything that looks wrong."
      : "The image was unclear. Choose the details you can identify.";
  } catch (error) {
    if (state.modal !== current) return;
    current.recognitionError = error instanceof Error ? error.message : "The recognition model was unavailable.";
    current.recognitionStatus = "";
  } finally {
    current.recognizing = false;
    if (state.modal === current) renderPhotoModal();
  }
}

async function saveItem(form) {
  const current = state.modal;
  if (!current) return;
  const fields = new FormData(form);
  const image = current.enhancedBlob ?? (current.useOriginal ? current.originalImage : null);
  if (!image) {
    toast("Wait for the photo preview, or choose the original image.", "error");
    return;
  }
  const item = {
    id: current.itemId ?? crypto.randomUUID(),
    name: String(fields.get("name")).trim(),
    category: String(fields.get("category")),
    color: String(fields.get("color")).trim(),
    secondaryColor: String(fields.get("secondaryColor")).trim(),
    style: String(fields.get("style")),
    season: String(fields.get("season")),
    description: String(fields.get("description")).trim(),
    unavailable: current.unavailable ?? false,
    image,
    originalImage: current.originalImage,
    favorite: current.favorite ?? false,
    createdAt: current.itemId ? (state.items.find((entry) => entry.id === current.itemId)?.createdAt ?? Date.now()) : Date.now(),
    updatedAt: Date.now(),
  };
  try {
    await put("items", item);
    await refreshData();
    closeModal();
    render();
    toast(current.itemId ? "Your piece has been updated." : "Added to your wardrobe.");
  } catch (error) {
    toast(`Could not save this piece: ${error.message}`, "error");
  }
}

async function refreshData() {
  const [items, outfits, plans, ratings] = await Promise.all([
    getAll("items"), getAll("outfits"), getAll("planner"), getAll("ratings"),
  ]);
  for (const item of state.items) {
    releaseImage(item.image);
    releaseImage(item.originalImage);
  }
  const legacyCategories = { Shoes: "Other Shoes" };
  [state.items, state.outfits, state.plans, state.ratings] = [
    items.map((item) => ({ ...item, category: legacyCategories[item.category] ?? item.category, season: item.season === "Autumn" ? "Fall" : item.season, description: item.description ?? "", secondaryColor: item.secondaryColor ?? "", unavailable: Boolean(item.unavailable) })),
    outfits,
    plans,
    ratings,
  ];
  for (const outfit of state.outfits) state.seenOutfits.add([...outfit.items].sort().join("|"));
}

function comboKey(items) {
  return [...items].sort().join("|");
}

function ratingFor(items) {
  return state.ratings.find((rating) => rating.id === comboKey(items))?.value ?? 0;
}

function plannedOutfit(outfitId, date) {
  return put("planner", { id: date, date, outfitId })
    .then(async () => {
      state.plans = await getAll("planner");
      state.pendingPlanDate = "";
      state.pendingPlanOutfitId = "";
      state.page = "planner";
      closeModal();
      render();
      toast("Your outfit is on the planner.");
    })
    .catch((error) => toast(`Could not plan this outfit: ${error.message}`, "error"));
}

function shuffle(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

function generateOutfit({ anchor = null } = {}) {
  const available = state.items.filter((item) => !item.unavailable);
  const requiredSlots = requiredSlotsFor(
    state.activeTemperature,
    available.some((item) => slotForItem(item) === "accessories"),
  );
  const anchorItem = anchor ? available.find((item) => item.id === anchor) : null;
  if (anchor && !anchorItem) {
    toast("This piece is unavailable while it’s in the laundry.", "error");
    return false;
  }
  const anchorSlot = slotForItem(anchorItem);
  if (anchorItem && !anchorSlot) {
    toast("This clothing category cannot be used in an outfit yet.", "error");
    return false;
  }
  if (anchorSlot && !requiredSlots.includes(anchorSlot)) {
    requiredSlots.push(anchorSlot);
    requiredSlots.sort((left, right) => Object.keys(SLOT_CATEGORIES).indexOf(left) - Object.keys(SLOT_CATEGORIES).indexOf(right));
  }
  const slots = requiredSlots.map((slot) => {
    const categoryChoices = available.filter((item) => SLOT_CATEGORIES[slot].includes(item.category));
    if (anchorItem && slotForItem(anchorItem) === slot) return [anchorItem];
    const lockedItem = categoryChoices.find((item) => state.locked.has(item.id));
    if (lockedItem) return [lockedItem];
    return categoryChoices;
  });
  const missing = requiredSlots.filter((slot, index) => !slots[index].length);
  if (missing.length) {
    toast(`Add ${missing.map((slot) => SLOT_LABELS[slot].toLowerCase()).join(", ")} to your wardrobe for a ${state.activeTemperature.toLowerCase()} ${state.activeSeason.toLowerCase()} outfit.`, "error");
    return false;
  }
  const colorFamily = (item) => {
    const colorName = (item?.color ?? "").toLowerCase().match(/\b(black|white|grey|gray|cream|beige|tan|brown|navy|denim|blue|red|pink|green|olive|yellow|orange|purple|burgundy)\b/)?.[0] ?? "";
    return ["black", "white", "grey", "gray", "cream", "beige", "tan", "brown", "navy", "denim"].includes(colorName) ? "neutral" : colorName;
  };
  const score = (item, slot, picked) => {
    let value = item.style === state.activeStyle ? 4 : -0.5;
    value += item.season === "All season" || item.season === state.activeSeason ? 2 : -1;
    if (slot === "base" && state.activeTemperature === "Cold" || slot === "base" && state.activeTemperature === "Freezing") {
      value += item.category === "Long-Sleeve Shirts" ? 3 : item.category === "T-Shirts" ? -1 : 0;
    }
    if (slot === "base" && ["Hot", "Warm"].includes(state.activeTemperature)) value += item.category === "T-Shirts" ? 1 : 0;
    const color = colorFamily(item);
    for (const other of picked) {
      const otherColor = colorFamily(other);
      if (color && otherColor) value += color === otherColor ? 1.5 : color === "neutral" || otherColor === "neutral" ? 1 : -0.5;
    }
    const itemRatings = state.ratings.filter((rating) => rating.value === 1 && rating.items.includes(item.id)).length
      - state.ratings.filter((rating) => rating.value === -1 && rating.items.includes(item.id)).length;
    return value + itemRatings * 0.4 - wearPenalty(item.id, state.outfits) * 0.45 + (Math.random() * 0.8);
  };
  let chosen = null;
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const picked = [];
    for (let index = 0; index < slots.length; index += 1) {
      const ranked = slots[index]
        .map((item) => ({ item, score: score(item, requiredSlots[index], picked) }))
        .sort((a, b) => b.score - a.score);
      picked.push(ranked[Math.floor(Math.random() * Math.min(3, ranked.length))].item);
    }
    const ids = picked.map((item) => item.id);
    const key = comboKey(ids);
    if (!state.seenOutfits.has(key) || attempt === 79) {
      chosen = { ids, key };
      break;
    }
  }
  if (!chosen) return false;
  state.seenOutfits.add(chosen.key);
  state.locked = new Set(chosen.ids.filter((id) => state.locked.has(id)));
  state.activeOutfit = { id: crypto.randomUUID(), name: "", style: state.activeStyle, season: state.activeSeason, temperature: state.activeTemperature, items: chosen.ids, createdAt: Date.now(), favorite: false };
  state.page = "generator";
  render();
  return true;
}

function currentSeason() {
  const month = new Date().getMonth();
  if (month >= 2 && month <= 4) return "Spring";
  if (month >= 5 && month <= 7) return "Summer";
  if (month >= 8 && month <= 10) return "Fall";
  return "Winter";
}

async function saveOutfit() {
  if (!state.activeOutfit) return;
  const name = window.prompt("Give this look a name:", state.activeOutfit.name || `${state.activeOutfit.style} outfit`);
  if (name === null) return;
  const outfit = { ...state.activeOutfit, name: name.trim() || `${state.activeStyle} outfit`, createdAt: Date.now() };
  try {
    await put("outfits", outfit);
    state.outfits = await getAll("outfits");
    render();
    toast("Look saved to your favourites.");
  } catch (error) {
    toast(`Could not save this look: ${error.message}`, "error");
  }
}

async function favoriteActiveOutfit() {
  if (!state.activeOutfit) return;
  const saved = state.outfits.find((entry) => entry.id === state.activeOutfit.id);
  if (saved) {
    const favorite = !saved.favorite;
    await put("outfits", { ...saved, favorite });
    state.activeOutfit = { ...state.activeOutfit, favorite };
    state.outfits = await getAll("outfits");
    render();
    toast(favorite ? "Look added to your favourites." : "Look removed from your favourites.");
    return;
  }
  const outfit = {
    ...state.activeOutfit,
    name: state.activeOutfit.name || `${state.activeOutfit.style} outfit`,
    favorite: true,
    createdAt: Date.now(),
  };
  await put("outfits", outfit);
  state.activeOutfit = outfit;
  state.outfits = await getAll("outfits");
  render();
  toast("Look saved to your favourites.");
}

async function saveRating(items, value) {
  const record = { id: comboKey(items), items: [...items], value, updatedAt: Date.now() };
  await put("ratings", record);
  state.ratings = await getAll("ratings");
  render();
  toast(value === 1 ? "Thanks — I’ll look for more combinations like this." : "Got it — I’ll avoid this combination.");
}

async function updateOutfit(id, changes) {
  const outfit = state.outfits.find((entry) => entry.id === id);
  if (!outfit) return;
  await put("outfits", { ...outfit, ...changes });
  state.outfits = await getAll("outfits");
  render();
}

async function markOutfitWorn(id) {
  const outfit = state.outfits.find((entry) => entry.id === id);
  if (!outfit) return;
  const wear = { id: crypto.randomUUID(), wornAt: new Date().toISOString(), items: [...outfit.items] };
  await updateOutfit(id, { wearHistory: [...(outfit.wearHistory ?? []), wear] });
  toast("Outfit marked as worn.");
}

async function undoWear(id, wearId) {
  const outfit = state.outfits.find((entry) => entry.id === id);
  if (!outfit) return;
  const wearHistory = (outfit.wearHistory ?? []).filter((wear) => wear.id !== wearId);
  await updateOutfit(id, { wearHistory });
  toast("Wear history entry removed.");
}

function dataURLToBlob(dataUrl) {
  const [header, encoded] = dataUrl.split(",");
  const type = header.match(/data:(.*?);base64/)?.[1];
  if (!type || !encoded) throw new Error("This backup contains an invalid photo.");
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type });
}

function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error ?? new Error("Could not read a photo for backup."));
    reader.readAsDataURL(blob);
  });
}

async function exportBackup() {
  const collections = { items: state.items, outfits: state.outfits, planner: state.plans, ratings: state.ratings };
  const exported = {};
  for (const [store, records] of Object.entries(collections)) {
    exported[store] = await Promise.all(records.map(async (record) => {
      const copy = { ...record };
      for (const field of ["image", "originalImage"]) {
        if (copy[field] instanceof Blob) copy[field] = await blobToDataURL(copy[field]);
      }
      return copy;
    }));
  }
  const blob = new Blob([JSON.stringify({ app: "THREADZ", version: 2, exportedAt: new Date().toISOString(), ...exported })], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `threadz-backup-${dateKey(new Date())}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast("Your wardrobe backup is ready.");
}

async function importBackup(file) {
  const parsed = JSON.parse(await file.text());
  if (parsed.app !== "THREADZ" || ![parsed.items, parsed.outfits, parsed.planner].every(Array.isArray)) {
    throw new Error("This doesn’t look like a THREADZ wardrobe backup.");
  }
  const data = {
    items: parsed.items.map((item) => {
      const category = item.category === "Shoes" ? "Other Shoes" : item.category;
      if (!item.id || !item.name || !CATEGORIES.includes(category) || typeof item.image !== "string") {
        throw new Error("The backup contains an invalid clothing item.");
      }
      return { ...item, category, season: item.season === "Autumn" ? "Fall" : item.season, image: dataURLToBlob(item.image), originalImage: typeof item.originalImage === "string" ? dataURLToBlob(item.originalImage) : dataURLToBlob(item.image) };
    }),
    outfits: parsed.outfits.map((outfit) => {
      if (!outfit.id || !Array.isArray(outfit.items)) throw new Error("The backup contains an invalid outfit.");
      return outfit;
    }),
    planner: parsed.planner.map((plan) => {
      if (!plan.id || !plan.outfitId) throw new Error("The backup contains an invalid planner entry.");
      return plan;
    }),
    ratings: (parsed.ratings ?? []).map((rating) => {
      if (!rating.id || !Array.isArray(rating.items) || ![-1, 1].includes(rating.value)) {
        throw new Error("The backup contains an invalid outfit rating.");
      }
      return rating;
    }),
  };
  await replaceAll(data);
  await refreshData();
  state.seenOutfits.clear();
  state.pendingPlanDate = "";
  state.pendingPlanOutfitId = "";
  state.activeOutfit = null;
  render();
  toast("Your backup has been restored.");
}

async function handleClick(event) {
  const pageButton = event.target.closest("[data-page]");
  if (pageButton) {
    const page = pageButton.dataset.page;
    if (page) {
      if (pageButton.closest("#modal-root")) closeModal();
      navigate(page);
    }
    return;
  }
  const categoryButton = event.target.closest("[data-category]");
  if (categoryButton) {
    state.category = categoryButton.dataset.category;
    render();
    return;
  }
  const styleButton = event.target.closest("[data-style]");
  if (styleButton) {
    state.activeStyle = styleButton.dataset.style;
    render();
    return;
  }
  const actionButton = event.target.closest("[data-action]");
  if (!actionButton) return;
  const { action, id } = actionButton.dataset;
  try {
    switch (action) {
      case "toggle-theme":
        state.dark = !state.dark;
        localStorage.setItem("threadz-dark", String(state.dark));
        render();
        break;
      case "open-gallery":
        $("#gallery-input").click();
        break;
      case "open-bulk":
        $("#bulk-input").click();
        break;
      case "open-camera":
        $("#camera-input").click();
        break;
      case "close-modal":
        closeModal();
        break;
      case "generate":
      case "surprise":
        generateOutfit();
        break;
      case "favorite-item": {
        const item = state.items.find((entry) => entry.id === id);
        if (item) {
          await put("items", { ...item, favorite: !item.favorite });
          await refreshData();
          render();
        }
        break;
      }
      case "toggle-laundry": {
        const item = state.items.find((entry) => entry.id === id);
        if (item) {
          await put("items", { ...item, unavailable: !item.unavailable });
          await refreshData();
          render();
          toast(item.unavailable ? "Piece marked available." : "Piece moved to laundry.");
        }
        break;
      }
      case "edit-item": {
        const item = state.items.find((entry) => entry.id === id);
        if (item) await beginPhoto(item.originalImage, item);
        break;
      }
      case "style-item":
        generateOutfit({ anchor: id });
        break;
      case "delete-item":
        if (window.confirm("Remove this piece from your wardrobe?")) {
          await remove("items", id);
          await refreshData();
          render();
          toast("Piece removed from your wardrobe.");
        }
        break;
      case "toggle-favorites-filter":
        state.favoritesOnly = !state.favoritesOnly;
        render();
        break;
      case "clear-filters":
        state.search = "";
        state.category = "All";
        state.favoritesOnly = false;
        render();
        break;
      case "toggle-lock": {
        if (state.locked.has(id)) state.locked.delete(id);
        else state.locked.add(id);
        render();
        break;
      }
      case "replace-piece": {
        replaceOutfitPiece(id);
        break;
      }
      case "save-outfit":
        await saveOutfit();
        break;
      case "favorite-active-outfit":
        await favoriteActiveOutfit();
        break;
      case "favorite-saved": {
        const outfit = state.outfits.find((entry) => entry.id === id);
        if (outfit) await updateOutfit(id, { favorite: !outfit.favorite });
        break;
      }
      case "mark-worn":
        await markOutfitWorn(id);
        break;
      case "undo-worn":
        await undoWear(id, actionButton.dataset.wearId);
        break;
      case "rate-outfit":
        if (state.activeOutfit) await saveRating(state.activeOutfit.items, Number(actionButton.dataset.rating));
        break;
      case "rate-saved": {
        const outfit = state.outfits.find((entry) => entry.id === id);
        if (outfit) await saveRating(outfit.items, Number(actionButton.dataset.rating));
        break;
      }
      case "rename-outfit": {
        const outfit = state.outfits.find((entry) => entry.id === id);
        if (!outfit) break;
        const name = window.prompt("Rename this look:", outfit.name || `${outfit.style} outfit`);
        if (name !== null) await updateOutfit(id, { name: name.trim() || `${outfit.style} outfit` });
        break;
      }
      case "edit-outfit": {
        const outfit = state.outfits.find((entry) => entry.id === id);
        if (outfit) {
          state.activeOutfit = { ...outfit, items: [...outfit.items] };
          state.activeStyle = outfit.style;
          state.locked = new Set();
          navigate("generator");
        }
        break;
      }
      case "delete-outfit":
        if (window.confirm("Delete this saved outfit?")) {
          await remove("outfits", id);
          await refreshData();
          render();
          toast("Saved outfit deleted.");
        }
        break;
      case "plan-outfit":
        state.pendingPlanOutfitId = id;
        state.pendingPlanDate = "";
        state.weekOffset = 0;
        navigate("planner");
        break;
      case "plan-day": {
        const date = actionButton.dataset.date;
        if (state.pendingPlanOutfitId) {
          await plannedOutfit(state.pendingPlanOutfitId, date);
        } else {
          state.pendingPlanDate = date;
          state.page = "saved";
          render();
        }
        break;
      }
      case "select-saved-outfit":
        if (state.pendingPlanDate) await plannedOutfit(id, state.pendingPlanDate);
        break;
      case "cancel-plan-selection":
        state.pendingPlanDate = "";
        state.pendingPlanOutfitId = "";
        navigate("planner");
        break;
      case "remove-plan":
        await remove("planner", actionButton.dataset.date);
        state.plans = await getAll("planner");
        render();
        toast("Look removed from your planner.");
        break;
      case "week-prev":
        state.weekOffset -= 1;
        render();
        break;
      case "week-next":
        state.weekOffset += 1;
        render();
        break;
      case "week-today":
        state.weekOffset = 0;
        render();
        break;
      case "export-backup":
        await exportBackup();
        break;
      case "import-backup":
        $("#import-input").click();
        break;
      case "retry-enhance":
        await runEnhancement();
        break;
      case "bulk-previous":
        if (state.bulk && state.bulk.index > 0) {
          state.bulk.index -= 1;
          renderBulkModal();
        }
        break;
      case "bulk-next":
        if (state.bulk && state.bulk.index < state.bulk.entries.length - 1) {
          state.bulk.index += 1;
          renderBulkModal();
        }
        break;
      case "retry-bulk-enhance":
        await retryBulkEnhancement();
        break;
      case "use-bulk-original":
        if (state.bulk) {
          state.bulk.entries[state.bulk.index].showOriginal = true;
          renderBulkModal();
        }
        break;
      case "save-bulk":
        await saveBulkItems();
        break;
      case "close-bulk":
        closeBulkReview();
        break;
      case "install-app":
        if (installPrompt) {
          await installPrompt.prompt();
          const choice = await installPrompt.userChoice;
          if (choice.outcome === "accepted") toast("THREADZ is ready on your home screen.");
          installPrompt = null;
          state.installAvailable = false;
          render();
        }
        break;
      case "retry-recognition":
        if (state.modal) {
          state.modal.recognized = false;
          state.modal.recognitionError = "";
          await runRecognition(state.modal);
        }
        break;
      case "keep-original":
        if (state.modal) {
          state.modal.useOriginal = true;
          state.modal.enhancedBlob = null;
          state.modal.enhancedURL = "";
          state.modal.error = "";
          state.modal.manual = false;
          renderPhotoModal();
        }
        break;
      case "manual-mode":
        if (state.modal) {
          state.modal.manual = !state.modal.manual;
          renderPhotoModal();
        }
        break;
      default:
        break;
    }
  } catch (error) {
    toast(`Something went wrong: ${error.message}`, "error");
  }
}

document.body.addEventListener("click", handleClick);

document.body.addEventListener("input", (event) => {
  if (event.target.matches('input[type="search"]')) {
    state.search = event.target.value;
    const position = event.target.selectionStart;
    render();
    const search = $('input[type="search"]');
    search?.focus();
    search?.setSelectionRange(position, position);
  }
  if (event.target.matches("#manual-tolerance")) {
    $("#tolerance-value").textContent = event.target.value;
  }
  if (event.target.matches("[data-bulk-field]") && state.bulk?.phase === "review") {
    const entry = state.bulk.entries[state.bulk.index];
    entry[event.target.dataset.bulkField] = event.target.value;
    updateBulkSaveButton();
  }
  if (event.target.form?.id === "item-form" && state.modal) {
    const fields = new FormData(event.target.form);
    if (event.target.name) state.modal.editedFields.add(event.target.name);
    state.modal.name = String(fields.get("name") ?? "");
    state.modal.category = String(fields.get("category") ?? "");
    state.modal.color = String(fields.get("color") ?? "");
    state.modal.secondaryColor = String(fields.get("secondaryColor") ?? "");
    state.modal.style = String(fields.get("style") ?? "");
    state.modal.season = String(fields.get("season") ?? "");
    state.modal.description = String(fields.get("description") ?? "");
  }
});

document.body.addEventListener("change", (event) => {
  if (event.target.matches("[data-preference='season']")) state.activeSeason = event.target.value;
  if (event.target.matches("[data-preference='temperature']")) state.activeTemperature = event.target.value;
  if (event.target.matches("[data-bulk-field]") && state.bulk?.phase === "review") {
    const entry = state.bulk.entries[state.bulk.index];
    entry[event.target.dataset.bulkField] = event.target.value;
    updateBulkSaveButton();
  }
  if (event.target.form?.id === "item-form" && state.modal) {
    const fields = new FormData(event.target.form);
    if (event.target.name) state.modal.editedFields.add(event.target.name);
    state.modal.name = String(fields.get("name") ?? "");
    state.modal.category = String(fields.get("category") ?? "");
    state.modal.color = String(fields.get("color") ?? "");
    state.modal.secondaryColor = String(fields.get("secondaryColor") ?? "");
    state.modal.style = String(fields.get("style") ?? "");
    state.modal.season = String(fields.get("season") ?? "");
    state.modal.description = String(fields.get("description") ?? "");
  }
  if (event.target.matches("#gallery-input, #camera-input")) {
    const files = [...event.target.files];
    event.target.value = "";
    if (!files.length) return;
    if (files.length > 1) startBulkUpload(files);
    else beginPhoto(files[0]);
  }
  if (event.target.matches("#bulk-input")) {
    const files = [...event.target.files];
    event.target.value = "";
    if (files.length) startBulkUpload(files);
  }
  if (event.target.matches("#import-input")) {
    const [file] = event.target.files;
    event.target.value = "";
    if (file) importBackup(file).catch((error) => toast(`Could not import this backup: ${error.message}`, "error"));
  }
});

document.body.addEventListener("submit", (event) => {
  if (event.target.matches("#item-form")) {
    event.preventDefault();
    saveItem(event.target);
  }
});

document.body.addEventListener("click", async (event) => {
  const canvas = event.target.closest("#manual-canvas");
  if (!canvas || !state.modal?.manual) return;
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width;
  const y = (event.clientY - rect.top) / rect.height;
  const modalState = state.modal;
  const tolerance = Number($("#manual-tolerance")?.value ?? 52);
  try {
    modalState.status = "Removing the selected background color…";
    toast("Removing the selected background color…", "success");
    const blob = await makeManualCutout(modalState.originalImage, x, y, tolerance);
    if (state.modal !== modalState) return;
    modalState.enhancedBlob = blob;
    modalState.enhancedURL = URL.createObjectURL(blob);
    modalState.manual = false;
    modalState.error = "";
    modalState.useOriginal = false;
    renderPhotoModal();
    toast("Manual background removal is ready.");
  } catch (error) {
    toast(`Manual background removal failed: ${error.message}`, "error");
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && state.modal) closeModal();
});

document.body.addEventListener("touchstart", (event) => {
  if (state.bulk?.phase === "review" && event.target.closest("#bulk-review-card")) {
    state.bulk.touchStartX = event.changedTouches[0].clientX;
  }
}, { passive: true });

document.body.addEventListener("touchend", (event) => {
  const bulk = state.bulk;
  if (!bulk || bulk.phase !== "review" || bulk.touchStartX === undefined) return;
  const distance = event.changedTouches[0].clientX - bulk.touchStartX;
  delete bulk.touchStartX;
  if (Math.abs(distance) < 55) return;
  bulk.index = Math.max(0, Math.min(bulk.entries.length - 1, bulk.index + (distance < 0 ? 1 : -1)));
  renderBulkModal();
}, { passive: true });

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  state.installAvailable = true;
  if (app) render();
});

window.addEventListener("appinstalled", () => {
  installPrompt = null;
  state.installAvailable = false;
  if (app) render();
  toast("THREADZ was added to your home screen.");
});

async function start() {
  if (!window.indexedDB) {
    app.innerHTML = `<main class="fatal-error"><h1>THREADZ needs browser storage.</h1><p>Open this page in a modern browser with IndexedDB enabled to save your wardrobe.</p></main>`;
    return;
  }
  try {
    await refreshData();
    render();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js", { scope: "./" })
        .catch((error) => {
          console.error("THREADZ service worker registration failed:", error);
          toast("Offline app support couldn’t be enabled. Check the browser console for details.", "error");
        });
    }
  } catch (error) {
    app.innerHTML = `<main class="fatal-error"><h1>Your wardrobe couldn’t open.</h1><p>${esc(error.message)}</p><button class="button button-dark" onclick="location.reload()">Try again</button></main>`;
  }
}

start();