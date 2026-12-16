const MODEL_MODULE =
  "https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.6.0/+esm";

let removeBackgroundPromise;

async function loadModel() {
  if (!removeBackgroundPromise) {
    removeBackgroundPromise = import(MODEL_MODULE).then((module) => {
      if (typeof module.default !== "function") {
        throw new Error("The background-removal model did not load correctly.");
      }
      return module.default;
    }).catch((error) => {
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
  const transparent = await removeBackground(file, {
    progress: (key, current, total) => {
      if (total > 0) onProgress(`Loading AI model · ${Math.round((current / total) * 100)}%`);
      else if (key) onProgress("Preparing the AI model…");
    },
  });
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