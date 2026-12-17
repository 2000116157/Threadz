# THREADZ

THREADZ is a responsive, static digital wardrobe and outfit planner. It works on GitHub Pages and saves clothing photos, wardrobe details, saved outfits, and planner entries in the browser's IndexedDB.

## Run it

Open `index.html` from a local web server, or publish the repository with GitHub Pages (Settings → Pages → deploy from the `main` branch). Camera capture and persistent storage work best on HTTPS or `localhost`; GitHub Pages is HTTPS.

No build step, account, subscription, or backend is required.

## What is included

- Add wardrobe photos from a camera or photo library, individually or in batches.
- Bulk-upload clothing photos for on-device background removal and recognition, then review and edit each result before saving all selected pieces.
- Organize, search, favorite, edit, and remove clothing in fifteen categories: T-Shirts, Shirts, Long-Sleeve Shirts, Hoodies, Sweaters, Jackets, Coats, Jeans, Pants, Shorts, Sneakers, Boots, Other Shoes, Hats, and Accessories.
- Preview AI background removal before saving. The app loads the browser-based `@imgly/background-removal` library and its quantized CPU model from public CDNs the first time the feature is used. The result is centered on white; your photos are processed locally and are not uploaded.
- Automatically suggest clothing category, visible colors, style, season, name, and a short description with a browser-based zero-shot vision model. Suggestions stay editable; uncertain details are left blank. The model downloads on first use and runs on-device.
- If background removal fails, retry it, keep the original, or use the manual editor: click a background color and adjust the removal strength. Recognition failures are shown separately and can also be retried.
- Generate layered outfits from your own clothes with season and temperature preferences, up to six clothing slots, locking, piece replacement, and outfit ratings. Pieces marked in the laundry are excluded, recently worn pieces are deprioritized, and generated looks show a deterministic color-harmony score when color data is available.
- Name and favorite saved outfits, rate recommendations, track and undo wear history, and assign outfits to planner days from either the calendar or Saved Outfits page.
- Install THREADZ as a Progressive Web App. The service worker caches the application shell for offline access to wardrobe data already stored in IndexedDB; AI model downloads still require an internet connection.
- Export and import a JSON backup containing your photos, wardrobe data, planner entries, and recommendation ratings. Existing version 1 backups remain importable.
- Switch between light and dark themes.

## Your data and licensing

Wardrobe data is kept in the current browser on the current device. It does not automatically sync between browsers or devices. Browser storage quotas vary; exports are useful before clearing site data or changing devices. Importing a backup replaces the current browser's THREADZ data.

Background removal and clothing recognition are real, client-side machine-learning inference—not simulated effects. An internet connection is needed to download their code and model assets the first time. The recognized details are suggestions from a general-purpose vision model and can be uncertain; correct them before saving. If background removal cannot load or run, the original and manual color-selection editor remain available. The included `@imgly/background-removal` software is distributed under the AGPL license; review its terms before redistributing or deploying a modified version. Recognition uses Transformers.js and the MIT-licensed `Xenova/clip-vit-base-patch32` model.