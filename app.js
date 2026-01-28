const mapElement = document.getElementById("map");
const recordPanel = document.getElementById("recordPanel");
const activityInput = document.getElementById("activityInput");
const notesInput = document.getElementById("notesInput");
const entryCoords = document.getElementById("entryCoords");
const entryCount = document.getElementById("entryCount");
const boundaryStep = document.getElementById("boundaryStep");
const boundaryList = document.getElementById("boundaryList");
const boundaryHint = document.getElementById("boundaryHint");
const dataView = document.getElementById("dataView");
const boundarySubtitle = document.getElementById("boundarySubtitle");
const scanBoundaries = document.getElementById("scanBoundaries");
const startSession = document.getElementById("startSession");
const endSessionButton = document.getElementById("endSession");
const logList = document.getElementById("logList");
const saveEntry = document.getElementById("saveEntry");
const cancelEntry = document.getElementById("cancelEntry");
const cancelObservation = document.getElementById("cancelObservation");
const clearPoints = document.getElementById("clearPoints");
const backToBoundary = document.getElementById("backToBoundary");

const observations = [];
let pendingEntries = [];
let pendingLine = null;
let clusterCounter = 1;
const clusterLines = new Map();
let sessionActive = false;
let sessionId = null;
let sessionStartedAt = null;
let boundarySelected = false;
let boundaryLayer = null;
let boundaryName = null;
let boundaryGeojson = null;
const CACHE_KEY = "publicspace_app_cache_v1";

const map = L.map(mapElement, {
  zoomControl: true,
  attributionControl: true,
}).setView([1.34068, 103.962996], 17);

L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "&copy; OpenStreetMap contributors",
}).addTo(map);

const formatTime = (date) =>
  date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const formatDate = (date) =>
  date.toLocaleDateString([], { month: "short", day: "numeric" });

const formatDateTime = (date) =>
  date.toISOString().replace("T", " ").replace("Z", " UTC");

const updateSessionUI = () => {
  startSession.disabled = sessionActive || !boundarySelected;
  endSessionButton.disabled = !sessionActive;
  mapElement.classList.toggle("session-off", !sessionActive);
};

const saveCache = () => {
  const payload = {
    boundarySelected,
    boundaryName,
    boundaryGeojson,
    sessionActive,
    sessionId,
    sessionStartedAt: sessionStartedAt ? sessionStartedAt.toISOString() : null,
    clusterCounter,
    observations: observations.map((entry) => ({
      activity: entry.activity,
      notes: entry.notes,
      time: entry.time.toISOString(),
      lat: entry.lat,
      lng: entry.lng,
      clusterId: entry.clusterId,
      sessionId: entry.sessionId,
      location: entry.location,
    })),
    lastSaved: new Date().toISOString(),
  };
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch (error) {
    // Ignore quota or storage errors.
  }
};

const loadCache = () => {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (error) {
    return null;
  }
};

const resetBoundarySelection = () => {
  boundarySelected = false;
  boundaryName = null;
  boundaryGeojson = null;
  if (boundaryLayer) {
    map.removeLayer(boundaryLayer);
    boundaryLayer = null;
  }
  boundarySubtitle.textContent = "Select a survey boundary to begin data collection.";
  boundaryStep.classList.remove("hidden");
  boundaryStep.setAttribute("aria-hidden", "false");
  dataView.classList.add("hidden");
  dataView.setAttribute("aria-hidden", "true");
  updateSessionUI();
  saveCache();
};

const endLogSession = () => {
  if (!sessionActive) return;
  const sessionEndedAt = new Date();
  const rows = observations.filter((entry) => entry.sessionId === sessionId);
  const csv = toCsv(rows);
  const filename = `sutd_log_${sessionStartedAt
    .toISOString()
    .slice(0, 19)
    .replace(/[:T]/g, "-")}_${sessionEndedAt
    .toISOString()
    .slice(0, 19)
    .replace(/[:T]/g, "-")}.csv`;
  downloadCsv(csv, filename);
  sessionActive = false;
  pendingEntries.forEach((pending) => {
    if (pending.existingIndex === null && pending.marker) {
      pending.marker.remove();
    }
  });
  pendingEntries = [];
  clearRecordForm();
  refreshPendingLine();
  updateSheetSummary();
  updateSessionUI();
  resetBoundarySelection();
  saveCache();
};

const updateRecordPanelState = () => {
  const isActive = sessionActive && pendingEntries.length > 0;
  recordPanel.classList.toggle("inactive", !isActive);
};

const updateSheetSummary = () => {
  const count = pendingEntries.length;
  entryCount.textContent = `${count} point${count === 1 ? "" : "s"} selected`;
  if (count === 0) {
    entryCoords.textContent = "Point";
  } else if (count === 1) {
    const single = pendingEntries[0];
    entryCoords.textContent = `Point at ${single.lat.toFixed(5)}, ${single.lng.toFixed(5)}`;
  } else {
    entryCoords.textContent = "Multiple points ready";
  }
  updateRecordPanelState();
};

const openRecordPanel = () => {
  updateRecordPanelState();
  if (!activityInput.value) {
    activityInput.focus();
  }
};

const clearRecordForm = () => {
  activityInput.value = "";
  notesInput.value = "";
};

const renderLog = () => {
  logList.innerHTML = "";
  observations
    .slice()
    .reverse()
    .forEach((entry) => {
      const item = document.createElement("li");
      item.className = "log-card";
      item.innerHTML = `
        <div class="log-meta">
          <span>${formatDate(entry.time)} - ${formatTime(entry.time)}</span>
          <span>${entry.clusterId ? `${entry.clusterId} - ` : ""}${entry.location}</span>
        </div>
        <strong>${entry.activity}</strong>
        <span>${entry.notes || "No extra notes."}</span>
      `;
      logList.appendChild(item);
    });
  saveCache();
};

const createMarker = (lat, lng) => {
  const marker = L.circleMarker([lat, lng], {
    radius: 7,
    color: "#ffffff",
    weight: 2,
    fillColor: "#f15c4b",
    fillOpacity: 0.95,
  }).addTo(map);

  marker.on("click", () => {
    if (!sessionActive) return;
    const index = observations.findIndex((entry) => entry.marker === marker);
    if (index === -1) return;
    const entry = observations[index];
    entryCoords.textContent = `Selected: ${entry.location}`;
    activityInput.value = entry.activity;
    notesInput.value = entry.notes;
    pendingEntries = [];
    pendingEntries.push({
      marker,
      lat: entry.lat,
      lng: entry.lng,
      existingIndex: index,
    });
    updateSheetSummary();
    refreshPendingLine();
    openRecordPanel();
  });

  return marker;
};

const refreshPendingLine = () => {
  const latlngs = pendingEntries.map((entry) => [entry.lat, entry.lng]);
  if (pendingLine) {
    map.removeLayer(pendingLine);
    pendingLine = null;
  }
  if (latlngs.length >= 2) {
    pendingLine = L.polyline(latlngs, {
      color: "#f15c4b",
      weight: 2,
      dashArray: "6 6",
      opacity: 0.8,
    }).addTo(map);
  }
};

map.on("click", (event) => {
  if (!sessionActive || !boundarySelected) return;
  const { lat, lng } = event.latlng;
  const marker = createMarker(lat, lng);
  if (pendingEntries.length === 0) {
    activityInput.value = "";
    notesInput.value = "";
  }
  pendingEntries.push({ marker, lat, lng, existingIndex: null });
  updateSheetSummary();
  refreshPendingLine();
  openRecordPanel();
});

saveEntry.addEventListener("click", () => {
  if (!sessionActive || pendingEntries.length === 0) return;
  const activity = activityInput.value.trim();
  if (!activity) {
    activityInput.focus();
    activityInput.placeholder = "Please add a short activity description.";
    return;
  }
  const notes = notesInput.value.trim();
  const needsNewCluster = pendingEntries.some((pending) => pending.existingIndex === null);
  const clusterId = needsNewCluster
    ? `CL-${String(clusterCounter).padStart(4, "0")}`
    : null;
  if (needsNewCluster) {
    clusterCounter += 1;
  }
  const newLatLngs = [];
  pendingEntries.forEach((pending) => {
    if (pending.existingIndex !== null) {
      const entry = observations[pending.existingIndex];
      entry.activity = activity;
      entry.notes = notes;
      entry.time = new Date();
    } else {
      const entry = {
        marker: pending.marker,
        activity,
        notes,
        time: new Date(),
        lat: pending.lat,
        lng: pending.lng,
        clusterId,
        sessionId,
        location: `${pending.lat.toFixed(5)}, ${pending.lng.toFixed(5)}`,
      };
      observations.push(entry);
      newLatLngs.push([pending.lat, pending.lng]);
    }
  });
  if (clusterId && newLatLngs.length >= 2) {
    const line = L.polyline(newLatLngs, {
      color: "#c84639",
      weight: 3,
      opacity: 0.7,
    }).addTo(map);
    clusterLines.set(clusterId, line);
  }
  renderLog();
  clearRecordForm();
  pendingEntries = [];
  refreshPendingLine();
  updateSheetSummary();
  saveCache();
});

cancelEntry.addEventListener("click", () => {
  pendingEntries.forEach((pending) => {
    if (pending.existingIndex === null && pending.marker) {
      pending.marker.remove();
    }
  });
  pendingEntries = [];
  clearRecordForm();
  refreshPendingLine();
  updateSheetSummary();
  saveCache();
});

cancelObservation.addEventListener("click", () => {
  pendingEntries.forEach((pending) => {
    if (pending.existingIndex === null && pending.marker) {
      pending.marker.remove();
    }
  });
  pendingEntries = [];
  clearRecordForm();
  refreshPendingLine();
  updateSheetSummary();
  saveCache();
});

clearPoints.addEventListener("click", () => {
  observations.splice(0, observations.length);
  map.eachLayer((layer) => {
    if (layer instanceof L.CircleMarker) {
      map.removeLayer(layer);
    }
  });
  clusterLines.forEach((line) => map.removeLayer(line));
  clusterLines.clear();
  pendingEntries = [];
  refreshPendingLine();
  renderLog();
  updateSheetSummary();
  saveCache();
});

const toCsv = (rows) => {
  const headers = [
    "session_id",
    "cluster_id",
    "activity",
    "notes",
    "timestamp_utc",
    "lat",
    "lng",
  ];
  const escape = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const lines = [headers.join(",")];
  rows.forEach((row) => {
    lines.push(
      [
        row.sessionId,
        row.clusterId,
        row.activity,
        row.notes,
        row.time.toISOString(),
        row.lat,
        row.lng,
      ]
        .map(escape)
        .join(",")
    );
  });
  return lines.join("\n");
};

const downloadCsv = (content, filename) => {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(link.href);
};

const resetSessionState = () => {
  observations.splice(0, observations.length);
  map.eachLayer((layer) => {
    if (layer instanceof L.CircleMarker) {
      map.removeLayer(layer);
    }
  });
  clusterLines.forEach((line) => map.removeLayer(line));
  clusterLines.clear();
  pendingEntries = [];
  refreshPendingLine();
  renderLog();
  updateSheetSummary();
};

startSession.addEventListener("click", () => {
  if (sessionActive) return;
  if (!boundarySelected) return;
  resetSessionState();
  sessionActive = true;
  sessionStartedAt = new Date();
  sessionId = `SUTD-${sessionStartedAt.toISOString().slice(0, 10)}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;
  updateSessionUI();
  saveCache();
});

endSessionButton.addEventListener("click", () => {
  endLogSession();
});

const setBoundaryLayer = (geojson) => {
  if (boundaryLayer) {
    map.removeLayer(boundaryLayer);
  }
  boundaryLayer = L.geoJSON(geojson, {
    style: {
      color: "#f15c4b",
      weight: 2,
      fillColor: "#fbd3cd",
      fillOpacity: 0.2,
    },
  }).addTo(map);
  map.fitBounds(boundaryLayer.getBounds(), { padding: [30, 30] });
};

const selectBoundary = async (item) => {
  try {
    boundaryStep.classList.add("hidden");
    boundaryStep.setAttribute("aria-hidden", "true");
    dataView.classList.remove("hidden");
    dataView.setAttribute("aria-hidden", "false");
    boundaryHint.textContent = "";
    const response = await fetch(`geojson/${item.file}`);
    if (!response.ok) throw new Error("Boundary file not found.");
    const geojson = await response.json();
    boundarySelected = true;
    boundaryName = item.name;
    boundaryGeojson = geojson;
    setBoundaryLayer(geojson);
    boundarySubtitle.textContent = `Boundary: ${boundaryName}. Tap the map to place a person and log what they are doing right now.`;
    setTimeout(() => map.invalidateSize(), 0);
    updateSessionUI();
    saveCache();
  } catch (error) {
    boundarySelected = false;
    boundaryStep.classList.remove("hidden");
    boundaryStep.setAttribute("aria-hidden", "false");
    dataView.classList.add("hidden");
    dataView.setAttribute("aria-hidden", "true");
    boundaryHint.textContent = `Could not load ${item.file}. Check the geojson folder.`;
  }
};

const loadBoundaryList = async () => {
  boundaryHint.textContent = "Loading boundaries...";
  try {
    const response = await fetch("geojson/index.json");
    if (!response.ok) throw new Error("No boundary index found.");
    const items = await response.json();
    boundaryList.innerHTML = "";
    if (!Array.isArray(items) || items.length === 0) {
      boundaryHint.textContent =
        "No boundaries found. Add GeoJSON files to geojson/ and list them in geojson/index.json.";
      return;
    }
    items.forEach((item) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "boundary-button";
      button.innerHTML = `<strong>${item.name}</strong><span>${item.file}</span>`;
      button.addEventListener("click", () => selectBoundary(item));
      boundaryList.appendChild(button);
    });
    boundaryHint.textContent = "Choose a boundary to continue.";
  } catch (error) {
    boundaryHint.textContent =
      "Could not load geojson/index.json. Make sure you run from a local server or add the file.";
  }
};

const restoreFromCache = () => {
  const cached = loadCache();
  if (!cached) return;

  boundarySelected = Boolean(cached.boundarySelected);
  boundaryName = cached.boundaryName || null;
  boundaryGeojson = cached.boundaryGeojson || null;
  sessionActive = Boolean(cached.sessionActive);
  sessionId = cached.sessionId || null;
  sessionStartedAt = cached.sessionStartedAt ? new Date(cached.sessionStartedAt) : null;
  clusterCounter = cached.clusterCounter || 1;

  observations.splice(0, observations.length);
  if (Array.isArray(cached.observations)) {
    cached.observations.forEach((entry) => {
      const marker = createMarker(entry.lat, entry.lng);
      observations.push({
        marker,
        activity: entry.activity,
        notes: entry.notes,
        time: new Date(entry.time),
        lat: entry.lat,
        lng: entry.lng,
        clusterId: entry.clusterId || null,
        sessionId: entry.sessionId || null,
        location: entry.location,
      });
    });
  }

  clusterLines.forEach((line) => map.removeLayer(line));
  clusterLines.clear();
  const clusterGroups = new Map();
  observations.forEach((entry) => {
    if (!entry.clusterId) return;
    if (!clusterGroups.has(entry.clusterId)) {
      clusterGroups.set(entry.clusterId, []);
    }
    clusterGroups.get(entry.clusterId).push([entry.lat, entry.lng]);
  });
  clusterGroups.forEach((latlngs, clusterId) => {
    if (latlngs.length < 2) return;
    const line = L.polyline(latlngs, {
      color: "#c84639",
      weight: 3,
      opacity: 0.7,
    }).addTo(map);
    clusterLines.set(clusterId, line);
  });

  if (boundarySelected && boundaryGeojson) {
    setBoundaryLayer(boundaryGeojson);
    boundarySubtitle.textContent = `Boundary: ${boundaryName}. Tap the map to place a person and log what they are doing right now.`;
    boundaryStep.classList.add("hidden");
    boundaryStep.setAttribute("aria-hidden", "true");
    dataView.classList.remove("hidden");
    dataView.setAttribute("aria-hidden", "false");
    setTimeout(() => map.invalidateSize(), 0);
  } else {
    boundaryStep.classList.remove("hidden");
    boundaryStep.setAttribute("aria-hidden", "false");
    dataView.classList.add("hidden");
    dataView.setAttribute("aria-hidden", "true");
  }

  renderLog();
  updateSessionUI();
  updateSheetSummary();
};

updateSessionUI();
updateSheetSummary();
loadBoundaryList();
restoreFromCache();

scanBoundaries.addEventListener("click", () => {
  loadBoundaryList();
});

backToBoundary.addEventListener("click", () => {
  if (sessionActive) {
    const shouldEnd = window.confirm(
      "A log session is active. End the log and return to boundary selection?"
    );
    if (!shouldEnd) {
      return;
    }
    endLogSession();
    return;
  }
  resetBoundarySelection();
});

