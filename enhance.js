const MODEL_MODULE =
  "https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.6.0/+esm";
const MODEL_ASSETS =
  "https://staticimgly.com/@imgly/background-removal-data/1.6.0/dist/";
const RECOGNITION_MODULE =
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/+esm";
const RECOGNITION_MODEL = "Xenova/clip-vit-base-patch32";

let removeBackgroundPromise;
let recognitionPromise;

export function getBackgroundRemoval(module) {
  const removeBackground = module.removeBackground ?? module.default;
  if (typeof removeBackground !== "function") {
    throw new Error(
      `The background-removal module has no callable removeBackground export (exports: ${Object.keys(module).join(", ")}).`,
    );
  }
  return removeBackground;
}

async function loadModel() {
  if (!removeBackgroundPromise) {
    removeBackgroundPromise = import(MODEL_MODULE)
      .then(getBackgroundRemoval)
      .catch((error) => {
        console.error("[THREADZ] Could not load the IMG.LY background-removal module.", error);
        removeBackgroundPromise = undefined;
        throw error;
      });
  }
  return removeBackgroundPromise;
}

function loadImage(blob) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(blob);
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read the processed clothing photo."));
    };
    image.src = url;
  });
}

export async function enhanceClothing(file, onProgress = () => {}) {
  onProgress("Loading the background-removal model…");
  const removeBackground = await loadModel();
  onProgress("Removing the background on your device…");
  let transparent;
  try {
    transparent = await removeBackground(file, {
      model: "isnet_quint8",
      device: "cpu",
      publicPath: MODEL_ASSETS,
      debug: true,
      progress: (key, current, total) => {
        if (total > 0) onProgress(`Loading AI model · ${Math.round((current / total) * 100)}%`);
        else if (key) onProgress("Preparing the AI model…");
      },
    });
  } catch (error) {
    console.error("[THREADZ] IMG.LY background removal failed while loading its model or running ONNX inference.", error);
    throw error;
  }
  const image = await loadImage(transparent);
  const source = document.createElement("canvas");
  source.width = image.naturalWidth;
  source.height = image.naturalHeight;
  const sourceContext = source.getContext("2d", { willReadFrequently: true });
  if (!sourceContext) throw new Error("This browser cannot prepare the enhanced photo.");
  sourceContext.drawImage(image, 0, 0);

  const { data, width, height } = sourceContext.getImageData(0, 0, source.width, source.height);
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > 12) {
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
  }
  if (right < left || bottom < top) throw new Error("The model could not find a clear foreground.");

  const output = document.createElement("canvas");
  output.width = 800;
  output.height = 800;
  const context = output.getContext("2d");
  if (!context) throw new Error("This browser cannot prepare the enhanced photo.");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, output.width, output.height);
  const padding = 72;
  const boundsWidth = right - left + 1;
  const boundsHeight = bottom - top + 1;
  const scale = Math.min(
    (output.width - padding * 2) / boundsWidth,
    (output.height - padding * 2) / boundsHeight,
  );
  const drawWidth = boundsWidth * scale;
  const drawHeight = boundsHeight * scale;
  context.drawImage(
    source,
    left,
    top,
    boundsWidth,
    boundsHeight,
    (output.width - drawWidth) / 2,
    (output.height - drawHeight) / 2,
    drawWidth,
    drawHeight,
  );
  return new Promise((resolve, reject) => {
    output.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not export the enhanced photo."))),
      "image/png",
    );
  });
}

async function loadRecognizer() {
  if (!recognitionPromise) {
    recognitionPromise = import(RECOGNITION_MODULE)
      .then(({ pipeline }) => pipeline("zero-shot-image-classification", RECOGNITION_MODEL))
      .catch((error) => {
        recognitionPromise = undefined;
        throw error;
      });
  }
  return recognitionPromise;
}

async function classify(classifier, imageURL, candidates, minimumScore = 0.12) {
  const results = await classifier(imageURL, candidates.map(({ prompt }) => prompt));
  const sorted = [...results].sort((a, b) => b.score - a.score);
  const best = sorted[0];
  const selected = candidates.find(({ prompt }) => prompt === best?.label);
  return selected && best.score >= minimumScore ? { ...selected, confidence: best.score } : null;
}

export async function recognizeClothing(file, onProgress = () => {}) {
  if (!file?.type?.startsWith("image/")) throw new Error("Choose an image file to recognize.");
  onProgress("Loading the on-device clothing recognition model…");
  const classifier = await loadRecognizer();
  const imageURL = URL.createObjectURL(file);
  try {
    onProgress("Recognizing clothing and visible colors…");
    const categories = [
      ["T-Shirts", "a t-shirt"],
      ["Shirts", "a collared shirt"],
      ["Long-Sleeve Shirts", "a long-sleeve shirt"],
      ["Hoodies", "a hoodie"],
      ["Sweaters", "a sweater"],
      ["Jackets", "a jacket"],
      ["Coats", "a coat"],
      ["Jeans", "a pair of jeans"],
      ["Pants", "a pair of pants"],
      ["Shorts", "a pair of shorts"],
      ["Sneakers", "a pair of sneakers"],
      ["Boots", "a pair of boots"],
      ["Other Shoes", "a pair of shoes"],
      ["Hats", "a hat"],
      ["Accessories", "a clothing accessory"],
    ].map(([category, description]) => ({ value: category, prompt: `a product photo of ${description}` }));
    categories.push({ value: "", prompt: "a photo of something that is not clothing" });
    const colors = [
      "Black", "White", "Gray", "Navy", "Blue", "Red", "Pink", "Green", "Olive",
      "Yellow", "Orange", "Purple", "Brown", "Tan", "Beige", "Cream",
    ].map((value) => ({ value, prompt: `a clothing item that is primarily ${value.toLowerCase()}` }));
    const styles = ["Casual", "Streetwear", "Formal", "Athletic", "Minimalist", "School"]
      .map((value) => ({ value, prompt: `a ${value.toLowerCase()} style clothing item` }));
    const seasons = ["Spring", "Summer", "Fall", "Winter"]
      .map((value) => ({ value, prompt: `clothing suitable for ${value.toLowerCase()}` }));

    const category = await classify(classifier, imageURL, categories, 0.18);
    const primaryColor = await classify(classifier, imageURL, colors, 0.2);
    const style = await classify(classifier, imageURL, styles, 0.24);
    const season = await classify(classifier, imageURL, seasons, 0.3);
    const secondaryColor = primaryColor
      ? await classify(classifier, imageURL, colors.filter(({ value }) => value !== primaryColor.value), 0.25)
      : null;
    const name = category?.value;
    const color = primaryColor?.value ?? "";
    const description = [
      name,
      color && `${color.toLowerCase()} in color`,
      secondaryColor?.confidence >= 0.25 && `${secondaryColor.value.toLowerCase()} details`,
      style?.confidence >= 0.24 && `${style.value.toLowerCase()} style`,
    ].filter(Boolean).join(" ");
    return {
      name: name ?? "",
      category: category?.value ?? "",
      color,
      secondaryColor: secondaryColor?.confidence >= 0.25 ? secondaryColor.value : "",
      style: style?.confidence >= 0.24 ? style.value : "",
      season: season?.confidence >= 0.3 ? season.value : "",
      description: description ? `${description}.` : "",
    };
  } catch (error) {
    throw new Error(`Clothing recognition failed: ${error instanceof Error ? error.message : "The model could not analyze this image."}`);
  } finally {
    URL.revokeObjectURL(imageURL);
  }
}

export async function makeManualCutout(file, x, y, tolerance) {
  const image = await loadImage(file);
  const maxSide = 960;
  const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser cannot edit the photo.");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const startX = Math.max(0, Math.min(canvas.width - 1, Math.round(x * (canvas.width - 1))));
  const startY = Math.max(0, Math.min(canvas.height - 1, Math.round(y * (canvas.height - 1))));
  const start = (startY * canvas.width + startX) * 4;
  const target = [pixels.data[start], pixels.data[start + 1], pixels.data[start + 2]];
  const limit = tolerance * tolerance * 3;
  const queue = new Int32Array(canvas.width * canvas.height);
  const visited = new Uint8Array(canvas.width * canvas.height);
  let head = 0;
  let tail = 0;
  const enqueue = (point) => {
    if (visited[point]) return;
    const offset = point * 4;
    const red = pixels.data[offset] - target[0];
    const green = pixels.data[offset + 1] - target[1];
    const blue = pixels.data[offset + 2] - target[2];
    if (red * red + green * green + blue * blue > limit) return;
    visited[point] = 1;
    pixels.data[offset + 3] = 0;
    queue[tail++] = point;
  };
  enqueue(startY * canvas.width + startX);

  while (head < tail) {
    const point = queue[head++];
    const px = point % canvas.width;
    const py = Math.floor(point / canvas.width);
    if (px > 0) enqueue(point - 1);
    if (px + 1 < canvas.width) enqueue(point + 1);
    if (py > 0) enqueue(point - canvas.width);
    if (py + 1 < canvas.height) enqueue(point + canvas.width);
  }

  const output = document.createElement("canvas");
  output.width = 800;
  output.height = 800;
  const out = output.getContext("2d");
  if (!out) throw new Error("This browser cannot prepare the cutout.");
  out.fillStyle = "#fff";
  out.fillRect(0, 0, 800, 800);
  const bounds = alphaBounds(pixels.data, canvas.width, canvas.height);
  if (!bounds) throw new Error("The manual selection removed the whole image.");
  const width = bounds.right - bounds.left + 1;
  const height = bounds.bottom - bounds.top + 1;
  const crop = document.createElement("canvas");
  crop.width = canvas.width;
  crop.height = canvas.height;
  crop.getContext("2d")?.putImageData(pixels, 0, 0);
  const fit = Math.min(656 / width, 656 / height);
  const drawWidth = width * fit;
  const drawHeight = height * fit;
  out.drawImage(
    crop,
    bounds.left,
    bounds.top,
    width,
    height,
    (800 - drawWidth) / 2,
    (800 - drawHeight) / 2,
    drawWidth,
    drawHeight,
  );
  return new Promise((resolve, reject) => {
    output.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not export the manual cutout."))),
      "image/png",
    );
  });
}

function alphaBounds(data, width, height) {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > 12) {
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }
  }
  return right < left ? null : { left, top, right, bottom };
}