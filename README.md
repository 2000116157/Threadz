# THREADZ

THREADZ is a responsive, static digital wardrobe and outfit planner. It works on GitHub Pages and saves clothing photos, wardrobe details, saved outfits, and planner entries in the browser's IndexedDB.

## Run it

Open `index.html` from a local web server, or publish the repository with GitHub Pages (Settings → Pages → deploy from the `main` branch). Camera capture and persistent storage work best on HTTPS or `localhost`; GitHub Pages is HTTPS.

No build step, account, subscription, or backend is required.

## What is included

- Add wardrobe photos from a camera or photo library, individually or in batches.
- Organize, search, favorite, edit, and remove clothing in seven categories.
- Preview AI background removal before saving. The app loads the browser-based `@imgly/background-removal` library from jsDelivr; its model assets are fetched from the library's public asset host the first time the feature is used. Your photos are processed locally and are not uploaded.
- If the AI model is unavailable, retry it, keep the original, or use the manual editor: click a background color and adjust the removal strength.
- Generate outfits from your own tops and bottoms, with optional shoes, jackets, and accessories. Style, season, color, and recent combinations affect suggestions. Lock pieces, replace one piece at a time, and save looks.
- Name and favorite saved outfits, and assign them to days in a weekly planner.
- Export and import a JSON backup containing your photos and wardrobe data.
- Switch between light and dark themes.

## Your data and licensing

Wardrobe data is kept in the current browser on the current device. It does not automatically sync between browsers or devices. Browser storage quotas vary; exports are useful before clearing site data or changing devices. Importing a backup replaces the current browser's THREADZ data.

Background removal is a real, client-side machine-learning inference—not a white-rectangle effect. The app needs an internet connection to load the model the first time. If that model cannot load or run, the manual color-selection editor remains available. The included `@imgly/background-removal` software is distributed under the AGPL license; review its terms before redistributing or deploying a modified version.