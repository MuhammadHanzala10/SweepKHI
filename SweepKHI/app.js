const STORAGE_KEY = "clean-karachi-reports-v1";
const KARACHI = [24.8607, 67.0011];
const GEMINI_MODEL = "gemini-helium";
const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";
const GEMINI_MAX_OUTPUT_TOKENS = 8192;
const GEMINI_TIMEOUT_MS = 45000;
const SAMPLE_REPORTS = [
  { id: "sample-1", description: "Garbage bags piling up beside the corner shop.", lat: 24.8618, lng: 67.0094, status: "Open", createdAt: "2026-04-04T08:30:00.000Z" },
  { id: "sample-2", description: "Mixed household waste near the park entrance.", lat: 24.8545, lng: 67.0027, status: "Claimed", createdAt: "2026-04-03T11:00:00.000Z" },
  { id: "sample-3", description: "Overflowing bin and litter beside the bus stop.", lat: 24.8682, lng: 66.9947, status: "Open", createdAt: "2026-04-02T09:15:00.000Z" },
  { id: "sample-4", description: "Small rubbish pile along the roadside.", lat: 24.8525, lng: 67.0151, status: "Cleaned", createdAt: "2026-04-01T10:00:00.000Z" }
];
const DEMO_POINTS = [
  { name: "Community water point (demo)", kind: "water", lat: 24.8647, lng: 67.0060 },
  { name: "Park water refill (demo)", kind: "water", lat: 24.8492, lng: 67.0050 },
  { name: "Shaded seating (demo)", kind: "shade", lat: 24.8574, lng: 66.9899 },
  { name: "Tree shade (demo)", kind: "shade", lat: 24.8692, lng: 67.0152 }
];

const form = document.getElementById("report-form");
const descriptionInput = document.getElementById("description");
const photoInput = document.getElementById("photo");
const locationLabel = document.getElementById("location-label");
const notice = document.getElementById("notice");
const reportList = document.getElementById("report-list");
const reportCount = document.getElementById("report-count");
const geminiKeyInput = document.getElementById("gemini-api-key");
const markers = L.layerGroup();
const reportMarkers = new Map();
let reports = loadReports();
let selectedLocation = null;
let selectedMarker = null;
let choosingMapLocation = false;
let heatWarningFromApi = false;
let weatherLoadError = null;
const recyclingChecks = new Map();
const claimingReports = new Set();
const confirmingDeletes = new Set();

const map = L.map("map").setView(KARACHI, 13);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);
markers.addTo(map);
addDemoPoints();
map.on("click", (event) => {
  setLocation(event.latlng.lat, event.latlng.lng, "Map pin");
  if (choosingMapLocation) {
    choosingMapLocation = false;
    document.querySelector(".report-panel").scrollIntoView({ behavior: "smooth", block: "start" });
  }
});
renderReports();
loadWeather();

document.getElementById("gps-button").addEventListener("click", locateByGps);
document.getElementById("reset-demo-button").addEventListener("click", () => {
  document.getElementById("reset-demo-confirmation").hidden = false;
});
document.getElementById("cancel-reset-demo").addEventListener("click", () => {
  document.getElementById("reset-demo-confirmation").hidden = true;
});
document.getElementById("confirm-reset-demo").addEventListener("click", () => {
  reports = SAMPLE_REPORTS.slice();
  claimingReports.clear();
  confirmingDeletes.clear();
  recyclingChecks.clear();
  const saved = saveReports();
  renderReports();
  document.getElementById("reset-demo-confirmation").hidden = true;
  if (saved) clearNotice();
});
document.getElementById("choose-map-button").addEventListener("click", () => {
  choosingMapLocation = true;
  document.querySelector(".map-panel").scrollIntoView({ behavior: "smooth", block: "center" });
});
document.getElementById("heat-toggle").addEventListener("change", (event) => {
  updateWeatherDisplay(event.target.checked);
});
form.addEventListener("submit", submitReport);

function loadReports() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === null) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(SAMPLE_REPORTS));
      return SAMPLE_REPORTS.slice();
    }
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) throw new Error("Saved reports are not a list.");
    return parsed;
  } catch (error) {
    showNotice("Could not read saved reports. Sample reports are shown for this visit only. " + error.message);
    return SAMPLE_REPORTS.slice();
  }
}

function saveReports() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(reports));
    return true;
  } catch (error) {
    showNotice("Could not save to this browser's storage. The reports will remain visible until you close this tab. " + error.message);
    return false;
  }
}

function renderReports() {
  const claimNames = new Map(Array.from(reportList.querySelectorAll("input[data-claim-name]"))
    .map((input) => [input.dataset.claimName, input.value]));
  const activeElement = document.activeElement;
  const focusedClaimId = activeElement instanceof HTMLInputElement && activeElement.hasAttribute("data-claim-name")
    ? activeElement.dataset.claimName : null;
  reportList.replaceChildren();
  reportCount.textContent = reports.length + (reports.length === 1 ? " report" : " reports");
  if (!reports.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "No reports yet. Be the first to pin a spot that needs attention.";
    reportList.append(empty);
  }
  reports.forEach((report) => reportList.append(createReportCard(report)));
  reportList.querySelectorAll("input[data-claim-name]").forEach((input) => {
    if (claimNames.has(input.dataset.claimName)) input.value = claimNames.get(input.dataset.claimName);
    if (input.dataset.claimName === focusedClaimId) input.focus();
  });
  renderMarkers();
}

function createReportCard(report) {
  const card = document.createElement("article");
  card.className = "report-card";
  if (report.photo) {
    const image = document.createElement("img");
    image.className = "report-photo";
    image.src = report.photo;
    image.alt = "Photo of reported garbage pile";
    card.append(image);
  } else {
    const placeholder = document.createElement("div");
    placeholder.className = "report-photo placeholder";
    placeholder.setAttribute("aria-label", "Sample report; no photo");
    placeholder.textContent = "✳";
    card.append(placeholder);
  }

  const content = document.createElement("div");
  content.className = "report-card-content";
  const top = document.createElement("div");
  top.className = "report-card-top";
  const status = document.createElement("span");
  status.className = "status status-" + report.status.toLowerCase();
  status.textContent = report.status === "Claimed" && report.claimedBy
    ? "Claimed by " + report.claimedBy : report.status;
  const focusButton = document.createElement("button");
  focusButton.className = "button small-button";
  focusButton.type = "button";
  focusButton.textContent = "View map";
  focusButton.addEventListener("click", () => {
    map.setView([report.lat, report.lng], 16);
    const marker = reportMarkers.get(report.id);
    if (marker) marker.openPopup();
    document.querySelector(".map-panel").scrollIntoView({ behavior: "smooth", block: "center" });
  });
  top.append(status, focusButton);

  const text = document.createElement("p");
  text.className = "report-description";
  text.textContent = report.description;
  const meta = document.createElement("div");
  meta.className = "report-meta";
  meta.textContent = report.createdAt ? new Date(report.createdAt).toLocaleDateString() : "Sample report";
  content.append(top, text, meta);

  const actions = document.createElement("div");
  actions.className = "report-actions";
  if (report.status !== "Cleaned") {
    if (report.status === "Open") {
      const claimButton = document.createElement("button");
      claimButton.className = "button small-button";
      claimButton.type = "button";
      claimButton.textContent = "Claim report";
      claimButton.addEventListener("click", () => {
        claimingReports.add(report.id);
        renderReports();
        const nameInput = reportList.querySelector('[data-claim-name="' + report.id + '"]');
        if (nameInput) nameInput.focus();
      });
      actions.append(claimButton);
    }
    if (report.status === "Claimed") {
      const doneButton = document.createElement("button");
      doneButton.className = "button small-button done";
      doneButton.type = "button";
      doneButton.textContent = "Mark cleaned";
      doneButton.addEventListener("click", () => updateStatus(report.id, "Cleaned"));
      actions.append(doneButton);
    }
    if (report.status === "Claimed") {
      const releaseButton = document.createElement("button");
      releaseButton.className = "button small-button";
      releaseButton.type = "button";
      releaseButton.textContent = "Release claim";
      releaseButton.addEventListener("click", () => updateStatus(report.id, "Open"));
      actions.append(releaseButton);
    }
  }
  const deleteButton = document.createElement("button");
  deleteButton.className = "button small-button delete-button";
  deleteButton.type = "button";
  deleteButton.textContent = "Delete";
  deleteButton.addEventListener("click", () => {
    confirmingDeletes.add(report.id);
    renderReports();
  });
  actions.append(deleteButton);
  if (report.photo) {
    const recyclingState = recyclingChecks.get(report.id);
    const recycleButton = document.createElement("button");
    recycleButton.className = "button small-button";
    recycleButton.type = "button";
    recycleButton.textContent = recyclingState && recyclingState.status === "loading"
      ? "Checking…" : "What can be recycled?";
    recycleButton.disabled = Boolean(recyclingState && recyclingState.status === "loading");
    recycleButton.addEventListener("click", () => analyzeRecyclables(report));
    actions.append(recycleButton);
  }
  if (actions.childElementCount) content.append(actions);
  if (claimingReports.has(report.id) && report.status === "Open") {
    const claimForm = document.createElement("form");
    claimForm.className = "claim-form";
    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.required = true;
    nameInput.maxLength = 40;
    nameInput.autocomplete = "given-name";
    nameInput.placeholder = "Volunteer first name";
    nameInput.setAttribute("aria-label", "Volunteer first name");
    nameInput.dataset.claimName = report.id;
    const confirmButton = document.createElement("button");
    confirmButton.className = "button small-button done";
    confirmButton.type = "submit";
    confirmButton.textContent = "Confirm claim";
    const cancelButton = document.createElement("button");
    cancelButton.className = "button small-button";
    cancelButton.type = "button";
    cancelButton.textContent = "Cancel";
    cancelButton.addEventListener("click", () => {
      claimingReports.delete(report.id);
      renderReports();
    });
    claimForm.addEventListener("submit", (event) => {
      event.preventDefault();
      const firstName = nameInput.value.trim();
      if (!firstName) {
        nameInput.focus();
        return;
      }
      claimingReports.delete(report.id);
      updateStatus(report.id, "Claimed", firstName);
    });
    claimForm.append(nameInput, confirmButton, cancelButton);
    content.append(claimForm);
  }
  if (confirmingDeletes.has(report.id)) {
    const confirmation = document.createElement("div");
    confirmation.className = "delete-confirm";
    const prompt = document.createElement("span");
    prompt.textContent = "Delete this report? This cannot be undone.";
    const confirmButton = document.createElement("button");
    confirmButton.className = "button small-button delete-button";
    confirmButton.type = "button";
    confirmButton.textContent = "Delete report";
    confirmButton.addEventListener("click", () => {
      confirmingDeletes.delete(report.id);
      reports = reports.filter((item) => item.id !== report.id);
      saveReports();
      renderReports();
    });
    const cancelButton = document.createElement("button");
    cancelButton.className = "button small-button";
    cancelButton.type = "button";
    cancelButton.textContent = "Cancel";
    cancelButton.addEventListener("click", () => {
      confirmingDeletes.delete(report.id);
      renderReports();
    });
    confirmation.append(prompt, confirmButton, cancelButton);
    content.append(confirmation);
  }

  card.append(content);
  if (report.photo) {
    const result = document.createElement("div");
    result.className = "recycling-result";
    result.hidden = true;
    result.setAttribute("role", "status");
    result.setAttribute("aria-live", "polite");
    const state = recyclingChecks.get(report.id);
    if (state) renderRecyclingState(result, state);
    card.append(result);
  }
  return card;
}

async function analyzeRecyclables(report) {
  const apiKey = geminiKeyInput.value.trim();
  if (!apiKey) {
    recyclingChecks.set(report.id, {
      status: "error",
      message: "Add your Gemini API key above to get recycling suggestions."
    });
    renderReports();
    geminiKeyInput.focus();
    return;
  }

  const previousCheck = recyclingChecks.get(report.id);
  if (previousCheck && previousCheck.status === "loading") return;

  const imageParts = report.photo.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
  if (!imageParts) {
    recyclingChecks.set(report.id, {
      status: "error",
      message: "This report photo could not be read. Try adding the photo again."
    });
    renderReports();
    return;
  }

  recyclingChecks.set(report.id, { status: "loading" });
  renderReports();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
  try {
    const response = await fetch(GEMINI_ENDPOINT, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        model: GEMINI_MODEL,
        store: false,
        generation_config: { max_output_tokens: GEMINI_MAX_OUTPUT_TOKENS },
        input: [
          {
            type: "text",
            text: "Look at this garbage-pile photo. List only items that appear recyclable. Give a brief disposal tip for each item (for example, empty and rinse containers, keep paper dry, or separate materials). If no recyclable item is clearly visible, say that. Do not claim an item is accepted by Karachi services; remind the reader to check local collection rules. Use a short numbered plain-text list."
          },
          { type: "image", data: imageParts[2], mime_type: imageParts[1] }
        ]
      })
    });

    if (!response.ok) {
      const responseText = await response.text();
      let responseData = null;
      try {
        responseData = JSON.parse(responseText);
      } catch {
        responseData = null;
      }
      const error = new Error("Gemini request failed.");
      error.status = response.status;
      error.apiCode = responseData && responseData.error && responseData.error.code;
      error.apiMessage = responseData && responseData.error && responseData.error.message;
      error.response = responseText.split(apiKey).join("[REDACTED]") || "(empty response)";
      throw error;
    }

    const data = await response.json();
    const tips = getInteractionText(data);
    if (!tips) throw new Error("Gemini returned no recycling tips.");
    recyclingChecks.set(report.id, { status: "success", message: tips });
  } catch (error) {
    const status = Number.isInteger(error.status) ? error.status : null;
    const errorResponse = (error.response || error.message || "No error details were returned.")
      .split(apiKey).join("[REDACTED]");
    console.error("Gemini API request failed", { status, errorResponse });

    const apiMessage = String(error.apiMessage || error.response || "").toLowerCase();
    const isTimeout = error.name === "AbortError" || status === 408 || status === 504;
    const isModelUnavailable = error.apiCode === "model_not_found" || status === 404
      || (status === 400 && apiMessage.includes("model")
        && (apiMessage.includes("not found") || apiMessage.includes("not available")
          || apiMessage.includes("not supported")));
    const isInvalidKey = status === 401 || status === 403 || error.apiCode === "authentication"
      || /api[_ ]key.{0,30}(invalid|not valid|expired)/i.test(apiMessage)
      || /invalid.{0,20}api[_ ]key/i.test(apiMessage);
    let message = "We couldn't get recycling tips just now. Check your connection and try again.";
    if (isTimeout) {
      message = "Gemini took too long to respond. Please try again.";
    } else if (isModelUnavailable) {
      message = "The Gemini model is currently unavailable. Please try again later.";
    } else if (isInvalidKey) {
      message = "That API key was rejected or lacks Gemini API access. Check the key and try again.";
    } else if (error.status === 429) {
      message = "Gemini is busy or the key has reached its limit. Wait a bit, then try again.";
    } else if (status === 400) {
      message = "Gemini rejected the request (HTTP 400). Check your API key and try again.";
    }
    recyclingChecks.set(report.id, { status: "error", message });
  } finally {
    clearTimeout(timeoutId);
    renderReports();
  }
}

function getInteractionText(data) {
  if (typeof data.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }
  const steps = Array.isArray(data.steps) ? data.steps : Array.isArray(data.output) ? data.output : [];
  return steps
    .filter((step) => step.type === "model_output")
    .flatMap((step) => Array.isArray(step.content) ? step.content : [])
    .filter((content) => content.type === "text" && typeof content.text === "string")
    .map((content) => content.text.trim())
    .filter(Boolean)
    .join("\n");
}

function renderRecyclingState(container, state) {
  container.hidden = false;
  container.classList.toggle("is-error", state.status === "error");
  const heading = document.createElement("strong");
  const message = document.createElement("p");
  if (state.status === "loading") {
    heading.textContent = "Checking this photo…";
    message.textContent = "Gemini is looking for recyclable items and practical disposal tips.";
  } else if (state.status === "success") {
    heading.textContent = "Possible recyclables and disposal tips";
    message.textContent = state.message;
  } else {
    heading.textContent = "Recycling guide unavailable";
    message.textContent = state.message;
  }
  container.replaceChildren(heading, message);
}

function renderMarkers() {
  markers.clearLayers();
  reportMarkers.clear();
  reports.forEach((report) => {
    const color = report.status === "Cleaned" ? "#25805c" : report.status === "Claimed" ? "#d28a22" : "#df6253";
    const marker = L.circleMarker([report.lat, report.lng], {
      radius: 9, color: "#fff", weight: 2, fillColor: color, fillOpacity: 1,
      bubblingMouseEvents: false
    });
    const title = document.createElement("strong");
    title.textContent = report.description;
    const state = document.createElement("div");
    state.className = "popup-status";
    state.textContent = "Status: " + (report.status === "Claimed" && report.claimedBy
      ? "Claimed by " + report.claimedBy : report.status);
    marker.bindPopup(() => {
      const popup = document.createElement("div");
      popup.append(title.cloneNode(true), state.cloneNode(true));
      return popup;
    });
    marker.addTo(markers);
    reportMarkers.set(report.id, marker);
  });
  if (selectedLocation) showSelectedMarker();
}

function updateStatus(id, status, claimedBy) {
  reports = reports.map((report) => {
    if (report.id !== id) return report;
    const updated = { ...report, status };
    if (claimedBy) updated.claimedBy = claimedBy;
    if (status === "Open") delete updated.claimedBy;
    return updated;
  });
  saveReports();
  renderReports();
}

function addDemoPoints() {
  DEMO_POINTS.forEach((point) => {
    const isWater = point.kind === "water";
    const marker = L.circleMarker([point.lat, point.lng], {
      radius: 7, color: "#fff", weight: 2,
      fillColor: isWater ? "#368fd0" : "#9064bf", fillOpacity: 1,
      bubblingMouseEvents: false
    });
    marker.bindTooltip(point.name);
    marker.addTo(map);
  });
}

function setLocation(lat, lng, source) {
  selectedLocation = { lat, lng };
  locationLabel.textContent = source + ": " + lat.toFixed(5) + ", " + lng.toFixed(5);
  showSelectedMarker();
  updateHeatSupport();
}

function showSelectedMarker() {
  if (selectedMarker) map.removeLayer(selectedMarker);
  selectedMarker = L.marker([selectedLocation.lat, selectedLocation.lng], { opacity: 0.8 })
    .bindTooltip("New report location")
    .addTo(map);
}

function locateByGps() {
  if (!navigator.geolocation) {
    showNotice("This browser does not support GPS location. Tap the map to choose a spot instead.");
    return;
  }
  const button = document.getElementById("gps-button");
  button.disabled = true;
  navigator.geolocation.getCurrentPosition(
    (position) => {
      setLocation(position.coords.latitude, position.coords.longitude, "GPS");
      map.setView([position.coords.latitude, position.coords.longitude], 16);
      choosingMapLocation = false;
      button.disabled = false;
      clearNotice();
    },
    (error) => {
      button.disabled = false;
      showNotice("Could not get your location: " + error.message + " You can still tap the map.");
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

async function submitReport(event) {
  event.preventDefault();
  const description = descriptionInput.value.trim();
  if (!description) {
    showNotice("Enter a short description of the garbage pile.");
    descriptionInput.focus();
    return;
  }
  if (!selectedLocation) {
    showNotice("Choose a location by tapping the map or using GPS.");
    return;
  }
  const photoFile = photoInput.files && photoInput.files[0];
  if (!photoFile) {
    showNotice("Choose a photo for your report.");
    return;
  }
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const photo = await resizePhoto(photoFile);
    const report = {
      id: createId(),
      description,
      photo,
      lat: selectedLocation.lat,
      lng: selectedLocation.lng,
      status: "Open",
      createdAt: new Date().toISOString()
    };
    reports.unshift(report);
    choosingMapLocation = false;
    const saved = saveReports();
    renderReports();
    form.reset();
    selectedLocation = null;
    if (selectedMarker) map.removeLayer(selectedMarker);
    selectedMarker = null;
    locationLabel.textContent = "Tap the map or use GPS";
    updateHeatSupport();
    if (saved) clearNotice();
    document.getElementById("reports").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) {
    showNotice("The report could not be created: " + error.message);
  } finally {
    button.disabled = false;
  }
}

function resizePhoto(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      reject(new Error("Please choose an image file."));
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, 800 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) {
        reject(new Error("This browser could not prepare the photo."));
        return;
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (!blob) {
          reject(new Error("This photo could not be resized."));
          return;
        }
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Could not read the resized photo."));
        reader.readAsDataURL(blob);
      }, "image/jpeg", 0.82);
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("The selected file could not be opened as an image."));
    };
    image.src = objectUrl;
  });
}

function createId() {
  return "report-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}

async function loadWeather() {
  const temperature = document.getElementById("temperature");
  const message = document.getElementById("weather-message");
  try {
    const url = "https://api.open-meteo.com/v1/forecast?latitude=24.8607&longitude=67.0011&current=temperature_2m&timezone=Asia%2FKarachi";
    const response = await fetch(url);
    if (!response.ok) throw new Error("Weather service returned HTTP " + response.status + ".");
    const data = await response.json();
    const value = data.current && data.current.temperature_2m;
    if (typeof value !== "number") throw new Error("Weather service did not return a temperature.");
    weatherLoadError = null;
    temperature.textContent = Math.round(value) + "°C";
    heatWarningFromApi = value >= 40;
    message.textContent = heatWarningFromApi ? "Heat warning: stay hydrated and seek shade." : "Current temperature · Karachi";
    updateWeatherDisplay(document.getElementById("heat-toggle").checked);
  } catch (error) {
    temperature.textContent = "Unavailable";
    weatherLoadError = "Could not load weather. " + error.message;
    message.textContent = weatherLoadError;
    if (document.getElementById("heat-toggle").checked) {
      updateWeatherDisplay(true);
    }
  }
}

function updateWeatherDisplay(demoEnabled) {
  const hot = heatWarningFromApi || demoEnabled;
  const card = document.querySelector(".weather-card");
  const warningWasActive = card.classList.contains("is-hot");
  card.classList.toggle("is-hot", hot);
  document.body.classList.toggle("heat-theme", hot);
  if (hot && !warningWasActive) {
    document.getElementById("weather-message").scrollIntoView({ behavior: "smooth", block: "center" });
  }
  updateHeatSupport();
  if (demoEnabled && !heatWarningFromApi) {
    document.getElementById("weather-message").textContent = "Demo heatwave: heat warning active.";
  } else if (heatWarningFromApi) {
    document.getElementById("weather-message").textContent = "Heat warning: stay hydrated and seek shade.";
  } else if (document.getElementById("temperature").textContent !== "Unavailable") {
    document.getElementById("weather-message").textContent = "Current temperature · Karachi";
  } else if (weatherLoadError) {
    document.getElementById("weather-message").textContent = weatherLoadError;
  }
}

function updateHeatSupport() {
  const support = document.getElementById("heat-support");
  const warningActive = heatWarningFromApi || document.getElementById("heat-toggle").checked;
  support.replaceChildren();
  support.hidden = !warningActive;
  if (!warningActive) return;

  const origin = selectedLocation || { lat: KARACHI[0], lng: KARACHI[1] };
  const nearest = (kind) => DEMO_POINTS
    .filter((point) => point.kind === kind)
    .map((point) => ({ point, distance: distanceKm(origin, point) }))
    .sort((a, b) => a.distance - b.distance)[0];
  const water = nearest("water");
  const shade = nearest("shade");
  const heading = document.createElement("strong");
  heading.textContent = "Nearby heat relief (demo data)";
  const waterLine = document.createElement("span");
  waterLine.textContent = water.point.name + " · " + formatDistance(water.distance);
  const shadeLine = document.createElement("span");
  shadeLine.textContent = shade.point.name + " · " + formatDistance(shade.distance);
  support.append(heading, waterLine, shadeLine);
}

function distanceKm(from, to) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const latDistance = radians(to.lat - from.lat);
  const lngDistance = radians(to.lng - from.lng);
  const a = Math.sin(latDistance / 2) ** 2
    + Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(lngDistance / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistance(distanceKm) {
  return distanceKm < 1 ? Math.round(distanceKm * 1000) + " m away" : distanceKm.toFixed(1) + " km away";
}

function showNotice(message) {
  notice.textContent = message;
  notice.hidden = false;
  notice.scrollIntoView({ behavior: "smooth", block: "center" });
}

function clearNotice() {
  notice.textContent = "";
  notice.hidden = true;
}
