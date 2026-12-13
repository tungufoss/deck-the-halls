// Four explicit review gates for community room geometry.
let activeReviewStep = 1;
let roomData = null;
let geometryDirty = false;
let geometrySaved = false;
let confirmedGeometrySteps = 0;

const reviewStepCopy = {
  1: ["1. Vertex indices", "Are the numbered vertices in roughly the right places?"],
  2: ["2. Measurements", "Do the measured distances look right?"],
  3: ["3. Socket connections", "Are the sockets in the right places, with the correct physical connections?"],
  4: ["4. Edge sets", "Click each edge and assign J₀, J₁, J₂, J₃ or preferred subset J₃′."],
};
const setTarget = { J0: "connection", J1: "required", J2: "avoid", J3: "optional", J3p: "optional" };
const setColor = { J0: "#1c3e64", J1: "#4b8b68", J2: "#bd4545", J3: "#9a8b62", J3p: "#10099f" };

function updateEdgeTotals() {
  if (!roomData) return;
  const groups = { J0: [], J1: [], J2: [], J3: [], J3p: [] };
  for (const edge of roomData.segments || []) {
    const set = edge.target === "connection" ? "J0" : edge.target === "required" ? "J1" : edge.target === "avoid" ? "J2" : "J3";
    groups[set].push(edge);
    if (set === "J3" && edge.preferred) groups.J3p.push(edge);
  }
  const rows = [
    ["J₀ · Connections", groups.J0], ["J₁ · Outer frame", groups.J1],
    ["J₂ · Moving sash", groups.J2], ["J₃ · Fixed internal", groups.J3],
    ["J₃′ · Preferred subset", groups.J3p],
    ["J₃ ∖ J₃′ · Other fixed internal", groups.J3.filter(edge => !edge.preferred)],
  ];
  $("edgeTotals").replaceChildren(...rows.map(([name, edges]) => {
    const row = document.createElement("tr");
    const label = document.createElement("td"); label.textContent = name;
    const count = document.createElement("td"); count.textContent = edges.length;
    const length = document.createElement("td");
    length.textContent = edges.reduce((sum, edge) => sum + Number(edge.length || 0), 0).toFixed(3) + " m";
    row.append(label, count, length);
    return row;
  }));
}

function updateSocketReview() {
  const box = $("socketReview");
  const outlets = roomData?.outlets || [];
  const segments = roomData?.segments || [];
  const vertices = new Map((roomData?.vertices || []).map(vertex => [vertex.id, vertex]));
  box.replaceChildren();
  const intro = document.createElement("p");
  intro.textContent = "Check each socket marker and the connection edges that meet it.";
  box.append(intro);
  const list = document.createElement("ul"); list.className = "socket-check-list";
  outlets.forEach((outlet, index) => {
    const name = outlet.name || "S" + (index + 1);
    const connected = segments.filter(edge => edge.target === "connection" && (edge.from === outlet.vertex || edge.to === outlet.vertex));
    const vertex = vertices.get(outlet.vertex);
    const item = document.createElement("li");
    const links = connected.length ? connected.map(edge => edge.id + " (" + edge.from + "–" + edge.to + ")").join(", ") : "no J₀ connection edge found";
    item.textContent = name + ": vertex " + (vertex?.label ?? outlet.vertex) + "; " + links;
    list.append(item);
  });
  box.append(list);
}

function updateMeasurementList() {
  const box = $("measurementList");
  const segments = roomData?.segments || [];
  box.replaceChildren();
  const details = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "All " + segments.length + " edge measurements";
  details.append(summary);
  const table = document.createElement("table"); table.className = "edge-totals";
  const head = document.createElement("thead");
  head.innerHTML = "<tr><th>Edge</th><th>Vertices</th><th>Length</th></tr>";
  table.append(head);
  const body = document.createElement("tbody");
  segments.forEach(edge => {
    const row = document.createElement("tr");
    const id = document.createElement("td"); id.textContent = edge.id;
    const ends = document.createElement("td"); ends.textContent = edge.from + "–" + edge.to;
    const length = document.createElement("td"); length.textContent = Number(edge.length || 0).toFixed(3) + " m";
    row.append(id, ends, length); body.append(row);
  });
  table.append(body); details.append(table); box.append(details);
}

function paintEdgeSets() {
  document.querySelectorAll("#graph line[data-edge-id]").forEach(line => {
    const edge = roomData?.segments?.find(item => item.id === line.dataset.edgeId);
    if (!edge) return;
    const set = edge.target === "connection" ? "J0" : edge.target === "required" ? "J1" : edge.target === "avoid" ? "J2" : "J3";
    line.dataset.set = set;
    line.dataset.preferred = String(!!edge.preferred);
    const normalColors = { connection: "#1c3e64", outer_frame: "#77787d", moving_sash: "#bd4545", internal_member: "#77787d" };
    line.setAttribute("stroke", activeReviewStep === 4 ? (edge.preferred ? setColor.J3p : setColor[set]) : (normalColors[line.dataset.role] || ["#1c3e64", "#77787d", "#bd4545", "#77787d"][Number(set.slice(-1))] || "#1c3e64"));
    line.setAttribute("stroke-width", activeReviewStep === 4 ? "38" : "26");
  });
}

function assignEdge(line) {
  const edge = roomData?.segments?.find(item => item.id === line.dataset.edgeId);
  if (!edge) return;
  const chosen = $("edgeSet").value;
  edge.target = setTarget[chosen];
  if (chosen === "J3p") edge.preferred = true;
  else delete edge.preferred;
  geometryDirty = true;
  geometrySaved = false;
  reviewed = null;
  $("approveGeometry").hidden = true;
  $("start").disabled = true;
  $("saveState").textContent = "Geometry has unsaved edge-set changes. Save the selected room JSON before continuing.";
  $("edgeSelectionStatus").textContent = edge.id + " (" + edge.from + "–" + edge.to + ") assigned to " + (chosen === "J3p" ? "J₃′" : chosen) + ".";
  paintEdgeSets();
  updateEdgeTotals();
}

function setGeometryStep(step) {
  activeReviewStep = step;
  $("geometryStepTitle").textContent = reviewStepCopy[step][0];
  $("geometryStepHelp").textContent = reviewStepCopy[step][1];
  document.querySelectorAll("[data-review-step]").forEach(button => {
    const index = Number(button.dataset.reviewStep);
    button.setAttribute("aria-current", index === step ? "step" : "false");
    button.disabled = index > confirmedGeometrySteps + 1;
  });
  $("socketReview").hidden = step !== 3;
  $("measurementList").hidden = step !== 2;
  $("edgeReview").hidden = step !== 4;
  $("geometryNext").textContent = step === 1 ? "Vertices look right, continue" : step === 2 ? "Measurements look right, continue" : step === 3 ? "Socket connections look right, continue" : "Save edge sets and geometry";
  $("geometryNext").hidden = false;
  $("approveGeometry").hidden = !(step === 4 && geometrySaved && !geometryDirty);
  $("annotateVertices").checked = step === 1;
  $("showMeasurements").checked = step === 2;
  document.querySelectorAll(".vertex-annotation").forEach(item => { item.style.display = step === 1 && $("annotateVertices").checked ? "" : "none"; });
  document.querySelectorAll(".measurement-label").forEach(item => { item.style.display = step === 2 && $("showMeasurements").checked ? "" : "none"; });
  $("graph").style.cursor = step === 4 ? "crosshair" : "zoom-in";
  if (step === 3) updateSocketReview();
  if (step === 2) updateMeasurementList();
  if (step === 4) updateEdgeTotals();
  paintEdgeSets();
}

async function saveGeometry() {
  if (!roomData) throw new Error("Load a community room JSON first.");
  $("geometryNext").disabled = true;
  try {
    await api("/api/save-room", { source: $("roomFile").value, json: JSON.stringify(roomData) });
    const config = await api("/api/config?source=" + encodeURIComponent($("roomFile").value));
    $("yaml").value = config.yaml; $("room").value = config.roomName; scenarios(config.scenarios);
    geometryDirty = false;
    geometrySaved = true;
    $("saveState").textContent = "Geometry saved to " + $("roomFile").value + ". You can continue to Configs.";
    reviewed = config.yaml;
    $("approveGeometry").hidden = false;
    syncProducts();
  } finally { $("geometryNext").disabled = false; }
}

$("geometryNext").onclick = async () => {
  try {
    if (activeReviewStep < 4) { confirmedGeometrySteps = activeReviewStep; setGeometryStep(activeReviewStep + 1); }
    else await saveGeometry();
  } catch (error) { $("reviewStatus").textContent = error.message; }
};
document.querySelectorAll("[data-review-step]").forEach(button => button.onclick = () => {
  const step = Number(button.dataset.reviewStep);
  if (step <= confirmedGeometrySteps + 1) setGeometryStep(step);
});
$("approveGeometry").onclick = () => {
  if (activeReviewStep !== 4 || !geometrySaved || geometryDirty) { $("saveState").textContent = "Save geometry changes before continuing."; return; }
  $("approveGeometry").hidden = true;
  $("budgetSection").hidden = false;
  document.querySelector('[data-step="run-configurations"]').setAttribute("aria-current", "step");
  document.querySelector('[data-step="configuration"]').removeAttribute("aria-current");
  $("budgetSection").scrollIntoView({ behavior: "smooth", block: "start" });
};

const renderGeometry = $("review").onclick;
$("review").onclick = async () => {
  try {
    const source = $("roomFile").value;
    if (!source) throw new Error("Choose a community room JSON first.");
    roomData = await api("/api/room?source=" + encodeURIComponent(source));
    geometryDirty = false; geometrySaved = false; confirmedGeometrySteps = 0;
    const config = await api("/api/config?source=" + encodeURIComponent(source));
    $("yaml").value = config.yaml; $("room").value = config.roomName; $("roomName").textContent = config.roomName;
    scenarios(config.scenarios);
    $("approveGeometry").hidden = true;
    await renderGeometry();
    $("geometryNext").hidden = false;
    setGeometryStep(1);
    $("reviewStatus").textContent = roomData.vertices.length + " vertices and " + roomData.segments.length + " edges loaded from " + source + ".";
  } catch (error) { $("reviewStatus").textContent = error.message; }
};
$("edgeSet").onchange = () => { $("edgeSelectionStatus").textContent = "Selected " + $("edgeSet").selectedOptions[0].text + "; click edges in the diagram."; };
$("annotateVertices").onchange = () => document.querySelectorAll(".vertex-annotation").forEach(item => { item.style.display = activeReviewStep === 1 && $("annotateVertices").checked ? "" : "none"; });
$("showMeasurements").onchange = () => document.querySelectorAll(".measurement-label").forEach(item => { item.style.display = activeReviewStep === 2 && $("showMeasurements").checked ? "" : "none"; });
