const sceneCanvas = document.getElementById("scene");
const noiseCanvas = document.getElementById("noise");
const sceneCtx = sceneCanvas.getContext("2d");
const noiseCtx = noiseCanvas.getContext("2d");
const finder = document.getElementById("finder");

const state = {
  lens: LENSES[0],
  mm: 35,
  mode: "P",
  apIndex: F_STOPS.indexOf(4),
  shIndex: SHUTTERS.indexOf(125),
  isoIndex: ISOS.indexOf(400),
  filter: 0,
  pendingFilter: 0,
  filterBackup: 0,
  panX: 0,
  panY: 0,
  portrait: false,
  focusX: 0.5,
  focusY: 0.5,
  focused: false,
  focusTarget: "far",
  selected: "",
  originalControls: false,
  dragging: false,
  lastPointer: null,
  mission: 0,
  freePlay: false,
  seenWide: false,
  seenTele: false,
  photos: [],
  photoIndex: 0,
  personX: 980,
  personDir: 1,
  boatX: 420,
  time: 0,
  enabled: true,
};

function currentF() { return F_STOPS[state.apIndex]; }
function currentShutter() { return SHUTTERS[state.shIndex]; }
function currentIso() { return ISOS[state.isoIndex]; }
function minApIndex() { return F_STOPS.indexOf(state.lens.open); }

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

function viewSize() {
  const base = state.portrait ? { w: 520, h: 780 } : { w: 980, h: 654 };
  const scale = 35 / state.mm;
  return { w: base.w * scale, h: base.h * scale };
}

function worldPoint(nx, ny) {
  const view = viewSize();
  return {
    x: 1000 + state.panX + (nx - 0.5) * view.w,
    y: 620 + state.panY + (ny - 0.5) * view.h,
  };
}

function personBox() {
  return { x: state.personX, y: 742, w: 46, h: 118 };
}

function boatBox() {
  return { x: state.boatX, y: 688, w: 120, h: 42 };
}

function hitBox(point, box) {
  return point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h;
}

function detectTarget(nx = state.focusX, ny = state.focusY) {
  const point = worldPoint(nx, ny);
  if (hitBox(point, personBox())) return "person";
  if (hitBox(point, boatBox())) return "boat";
  if (point.y < 560) return "far";
  return "mid";
}

function personVisible() {
  const view = viewSize();
  const left = 1000 + state.panX - view.w / 2;
  const right = left + view.w;
  const top = 620 + state.panY - view.h / 2;
  const bottom = top + view.h;
  const box = personBox();
  return box.x + box.w > left && box.x < right && box.y + box.h > top && box.y < bottom;
}

function boatVisible() {
  const view = viewSize();
  const left = 1000 + state.panX - view.w / 2;
  const right = left + view.w;
  const box = boatBox();
  return box.x + box.w > left && box.x < right;
}

function exposureEv() {
  const shutter = currentShutter();
  const timeRatio = (1 / shutter) / (1 / 125);
  return Math.log2(timeRatio * (4 / currentF()) ** 2 * (currentIso() / 400));
}

function solveAuto() {
  const min = minApIndex();
  if (state.apIndex < min) state.apIndex = min;
  if (state.mode === "P") {
    state.apIndex = nearestIndex(F_STOPS, 4);
    if (state.apIndex < min) state.apIndex = min;
  }
  if (state.mode === "P" || state.mode === "Av") {
    const needed = 125 * (currentF() / 4) ** 2 * (400 / currentIso());
    state.shIndex = nearestIndex(SHUTTERS, needed);
  }
  if (state.mode === "Tv") {
    const needed = 4 * Math.sqrt((125 / currentShutter()) * (400 / currentIso()));
    state.apIndex = nearestIndex(F_STOPS, needed);
    if (state.apIndex < min) state.apIndex = min;
  }
}

function toast(message) {
  const node = document.getElementById("toast");
  node.textContent = message;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { node.textContent = ""; }, 1500);
}

function resizeCanvases() {
  const width = state.portrait ? 600 : 900;
  const height = state.portrait ? 900 : 600;
  sceneCanvas.width = width;
  sceneCanvas.height = height;
  noiseCanvas.width = width;
  noiseCanvas.height = height;
  paintNoise();
}

function paintNoise() {
  const image = noiseCtx.createImageData(noiseCanvas.width, noiseCanvas.height);
  for (let i = 0; i < image.data.length; i += 4) {
    const value = 80 + Math.random() * 140;
    image.data[i] = value;
    image.data[i + 1] = value;
    image.data[i + 2] = value;
    image.data[i + 3] = 255;
  }
  noiseCtx.putImageData(image, 0, 0);
  const iso = currentIso();
  const strength = iso <= 400 ? 0 : Math.min(0.28, (iso - 400) / 9000);
  noiseCanvas.style.opacity = String(strength);
  noiseCanvas.style.filter = state.filter === 5 ? "grayscale(1)" : "none";
}

function applyLook() {
  const looks = [
    "none",
    "saturate(1.12) contrast(1.07)",
    "saturate(1.55) contrast(1.22)",
    "saturate(0.92) contrast(0.9) sepia(0.18)",
    "saturate(0.62) contrast(1.12) hue-rotate(-10deg)",
    "grayscale(1) contrast(1.24)",
  ];
  sceneCanvas.style.filter = looks[state.filter];
}

function drawWorld(ctx, width, height, options = {}) {
  const view = viewSize();
  const left = 1000 + state.panX - view.w / 2;
  const top = 620 + state.panY - view.h / 2;
  ctx.save();
  ctx.scale(width / view.w, height / view.h);
  ctx.translate(-left, -top);

  const sky = ctx.createLinearGradient(0, 180, 0, 560);
  sky.addColorStop(0, "#3d7ea0");
  sky.addColorStop(0.62, "#f0a57a");
  sky.addColorStop(1, "#ffd89a");
  ctx.fillStyle = sky;
  ctx.fillRect(left - 40, top - 40, view.w + 80, view.h + 80);

  ctx.fillStyle = "#ffe7b0";
  ctx.beginPath();
  ctx.arc(1280, 430, 46, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#8d6a72";
  ctx.beginPath();
  ctx.moveTo(200, 560);
  ctx.lineTo(460, 390);
  ctx.lineTo(640, 500);
  ctx.lineTo(860, 360);
  ctx.lineTo(1100, 520);
  ctx.lineTo(1380, 340);
  ctx.lineTo(1680, 500);
  ctx.lineTo(1900, 430);
  ctx.lineTo(1900, 620);
  ctx.lineTo(200, 620);
  ctx.fill();

  const lake = ctx.createLinearGradient(0, 560, 0, 980);
  lake.addColorStop(0, "#e39a74");
  lake.addColorStop(0.45, "#4f7d8c");
  lake.addColorStop(1, "#1b4454");
  ctx.fillStyle = lake;
  ctx.fillRect(200, 560, 1700, 520);

  ctx.fillStyle = "#d7a36a88";
  ctx.fillRect(1240, 575, 70, 90);

  ctx.fillStyle = "#2a4b3a";
  ctx.fillRect(200, 860, 1700, 220);
  ctx.fillStyle = "#6d5340";
  ctx.fillRect(620, 800, 760, 28);
  ctx.fillStyle = "#8a6a4e";
  for (let x = 640; x < 1360; x += 70) ctx.fillRect(x, 772, 10, 56);

  drawBoat(ctx, state.boatX, 688, options.boatShift || 0);
  drawPerson(ctx, state.personX, 742, options.personShift || 0);
  ctx.restore();
}

function drawBoat(ctx, x, y, shift) {
  ctx.save();
  ctx.translate(x + shift, y);
  ctx.fillStyle = "#f4efe4";
  ctx.beginPath();
  ctx.moveTo(0, 18);
  ctx.lineTo(108, 14);
  ctx.lineTo(92, 36);
  ctx.lineTo(16, 38);
  ctx.fill();
  ctx.fillStyle = "#d24b32";
  ctx.fillRect(18, 20, 78, 12);
  ctx.fillStyle = "#1d3340";
  ctx.fillRect(40, 0, 28, 18);
  ctx.restore();
}

function drawPerson(ctx, x, y, shift) {
  const swing = Math.sin(state.time * 6) * 8;
  ctx.save();
  ctx.translate(x + shift, y);
  ctx.fillStyle = "#f2d2b0";
  ctx.beginPath();
  ctx.arc(22, 16, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#d85a3a";
  ctx.fillRect(10, 30, 24, 40);
  ctx.strokeStyle = "#24343c";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(16, 70);
  ctx.lineTo(12 + swing, 112);
  ctx.moveTo(28, 70);
  ctx.lineTo(32 - swing, 112);
  ctx.moveTo(10, 40);
  ctx.lineTo(0, 62 - swing / 2);
  ctx.moveTo(34, 40);
  ctx.lineTo(46, 60 + swing / 2);
  ctx.stroke();
  ctx.restore();
}

function blurFor(target) {
  const focus = state.focusTarget;
  const same = target === focus || (target === "boat" && focus === "person") || (target === "person" && focus === "boat");
  if (same && state.focused) return 0;
  const gap = target === "far" ? 2.4 : target === "mid" ? 1.3 : 1.6;
  return Math.max(0, (8 / currentF()) * gap * (state.focused ? 1 : 0.7));
}

function renderScene() {
  const width = sceneCanvas.width;
  const height = sceneCanvas.height;
  sceneCtx.clearRect(0, 0, width, height);
  const layers = [
    { blur: blurFor("far"), clip: null },
  ];
  sceneCtx.filter = `blur(${blurFor("far")}px) brightness(${2 ** (exposureEv() / 2.4)})`;
  drawWorld(sceneCtx, width, height);
  sceneCtx.filter = "none";

  const view = viewSize();
  const left = 1000 + state.panX - view.w / 2;
  const top = 620 + state.panY - view.h / 2;
  const sx = width / view.w;
  const sy = height / view.h;

  function stamp(box, blur, shiftKey) {
    sceneCtx.save();
    sceneCtx.beginPath();
    sceneCtx.rect((box.x - left - 20) * sx, (box.y - top - 20) * sy, (box.w + 40) * sx, (box.h + 40) * sy);
    sceneCtx.clip();
    sceneCtx.filter = `blur(${blur}px) brightness(${2 ** (exposureEv() / 2.4)})`;
    drawWorld(sceneCtx, width, height);
    sceneCtx.restore();
  }

  stamp(personBox(), blurFor("person"));
  stamp(boatBox(), blurFor("boat"));
  sceneCtx.filter = "none";
}

function updateHud() {
  solveAuto();
  const modeBtn = document.getElementById("modeBtn");
  modeBtn.innerHTML = `${state.mode}<span>${MODE_HELP[state.mode].split(".")[0]}</span>`;
  document.getElementById("shotCount").textContent = `사진 ${state.photos.length}장`;
  document.getElementById("tvNum").textContent = shutterLabel(currentShutter());
  document.getElementById("avNum").textContent = `F${currentF()}`;
  document.getElementById("isoNum").textContent = String(currentIso());
  document.getElementById("mmRead").textContent = `${state.mm} mm · ${state.mm < 30 ? "넓게" : state.mm > 55 ? "크게" : "보통"}`;
  document.getElementById("zoomOut").textContent = `${state.mm} mm`;
  document.getElementById("lutBtn").textContent = state.filter ? FILTERS[state.filter].name : "색 필터 없음";
  document.getElementById("afLabel").textContent = state.focused ? "AF 자동 초점 · 맞춤" : "AF 자동 초점 · 한 번 맞춤";

  const manual = { P: ["iso"], Av: ["ap", "iso"], Tv: ["sh", "iso"], M: ["sh", "ap", "iso"] }[state.mode];
  document.querySelectorAll("[data-control]").forEach((button) => {
    const id = button.dataset.control;
    button.disabled = !manual.includes(id);
    button.classList.toggle("on", state.selected === id);
  });

  const ev = exposureEv();
  document.getElementById("evNum").textContent = `${ev > 0 ? "+" : ""}${ev.toFixed(1)}`;
  document.getElementById("evMark").style.left = `${50 + clamp(ev, -3, 3) * 16}%`;

  const zoom = document.getElementById("zoomRange");
  zoom.min = state.lens.min;
  zoom.max = state.lens.max;
  zoom.value = state.mm;
  zoom.disabled = state.lens.min === state.lens.max;

  finder.classList.toggle("portrait", state.portrait);
  document.getElementById("rotateBtn").textContent = state.portrait ? "가로로 돌리기" : "세로로 돌리기";
  document.getElementById("focusBox").style.left = `${state.focusX * 100}%`;
  document.getElementById("focusBox").style.top = `${state.focusY * 100}%`;
  document.getElementById("focusBox").classList.toggle("hit", state.focused);
  applyLook();
  paintNoise();
}

function focusNow() {
  state.focusTarget = detectTarget();
  state.focused = state.focusTarget === "person" || state.focusTarget === "boat" || state.focusTarget === "mid";
  updateHud();
  toast(state.focused ? "초점을 맞췄습니다" : "먼 배경에 초점이 있습니다");
}

function cycleMode() {
  state.mode = MODES[(MODES.indexOf(state.mode) + 1) % MODES.length];
  state.selected = "";
  updateHud();
  toast(`${state.mode} · ${MODE_HELP[state.mode]}`);
}

function nudge(kind, dir) {
  if (kind === "zoom") {
    if (state.lens.min === state.lens.max) {
      toast("이 렌즈는 확대되지 않습니다");
      return;
    }
    state.mm = clamp(state.mm + dir, state.lens.min, state.lens.max);
  } else if (kind === "ap") {
    state.apIndex = clamp(state.apIndex + dir, minApIndex(), F_STOPS.length - 1);
  } else if (kind === "sh") {
    state.shIndex = clamp(state.shIndex + dir, 0, SHUTTERS.length - 1);
  } else if (kind === "iso") {
    state.isoIndex = clamp(state.isoIndex + dir, 0, ISOS.length - 1);
  }
  if (state.mm <= 24) state.seenWide = true;
  if (state.mm >= 70) state.seenTele = true;
  updateHud();
}

function changeLens(lens) {
  const oldF = currentF();
  state.lens = lens;
  state.mm = clamp(state.mm, lens.min, lens.max);
  if (lens.min === lens.max) state.mm = lens.min;
  if (state.apIndex < minApIndex()) state.apIndex = minApIndex();
  state.focused = false;
  updateHud();
  toast(oldF < lens.open ? `${lens.name} · 가장 밝은 구멍은 F${lens.open}` : `${lens.name} 장착`);
}

function openPanel(title, builder) {
  document.getElementById("panelTitle").textContent = title;
  const body = document.getElementById("panelBody");
  body.replaceChildren();
  builder(body);
  document.getElementById("panelDialog").showModal();
}

function openLensPanel() {
  openPanel("렌즈 교체", (body) => {
    const list = elList();
    LENSES.forEach((lens) => {
      const button = document.createElement("button");
      button.type = "button";
      button.classList.toggle("current", lens.id === state.lens.id);
      button.innerHTML = `${lens.name}${lens.id === state.lens.id ? " · 장착 중" : ""}<span>${lens.use}</span>`;
      button.addEventListener("click", () => {
        changeLens(lens);
        document.getElementById("panelDialog").close();
      });
      list.append(button);
    });
    body.append(list);
  });
}

function elList() {
  const list = document.createElement("div");
  list.className = "choice-list";
  return list;
}

function openFilterPanel() {
  state.pendingFilter = state.filter;
  state.filterBackup = state.filter;
  openPanel("색 필터", (body) => {
    const list = elList();
    FILTERS.forEach((filter) => {
      const button = document.createElement("button");
      button.type = "button";
      button.classList.toggle("current", filter.id === state.pendingFilter);
      button.innerHTML = `${filter.name} · ${filter.title}<span>${filter.look}</span>`;
      button.addEventListener("click", () => {
        state.pendingFilter = filter.id;
        state.filter = filter.id;
        applyLook();
        [...list.children].forEach((child, index) => child.classList.toggle("current", index === filter.id));
      });
      list.append(button);
    });
    const apply = document.createElement("button");
    apply.type = "button";
    apply.textContent = "적용";
    apply.addEventListener("click", () => {
      state.filter = state.pendingFilter;
      updateHud();
      document.getElementById("panelDialog").close();
    });
    body.append(list, apply);
  });
}

function openGallery() {
  openPanel("촬영한 사진", (body) => {
    if (!state.photos.length) {
      body.append(document.createTextNode("저장된 사진이 없습니다."));
      return;
    }
    state.photoIndex = clamp(state.photoIndex, 0, state.photos.length - 1);
    const photo = state.photos[state.photoIndex];
    const img = document.createElement("img");
    img.src = photo.url;
    img.alt = photo.label;
    const nav = document.createElement("div");
    nav.className = "gallery-nav";
    const prev = document.createElement("button");
    prev.textContent = "이전";
    prev.disabled = state.photoIndex === 0;
    prev.onclick = () => { state.photoIndex -= 1; document.getElementById("panelDialog").close(); openGallery(); };
    const next = document.createElement("button");
    next.textContent = "다음";
    next.disabled = state.photoIndex === state.photos.length - 1;
    next.onclick = () => { state.photoIndex += 1; document.getElementById("panelDialog").close(); openGallery(); };
    nav.append(prev, `${state.photoIndex + 1} / ${state.photos.length}`, next);
    body.append(img, nav, document.createTextNode(photo.label));
  });
}

function capturePhoto() {
  const width = state.portrait ? 800 : 1200;
  const height = state.portrait ? 1200 : 800;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const trail = 180 / currentShutter();
  const samples = Math.max(1, Math.min(10, Math.round(trail / 8)));
  ctx.filter = sceneCanvas.style.filter === "none" ? `brightness(${2 ** (exposureEv() / 2.4)})` : `${sceneCanvas.style.filter} brightness(${2 ** (exposureEv() / 2.4)})`;
  for (let i = 0; i < samples; i += 1) {
    ctx.globalAlpha = 1 / samples;
    const shift = (i - (samples - 1) / 2) * (trail / samples);
    drawWorld(ctx, width, height, { boatShift: shift, personShift: shift * 0.35 });
  }
  ctx.globalAlpha = 1;
  ctx.filter = "none";
  if (currentIso() > 400) {
    ctx.globalAlpha = Math.min(0.22, (currentIso() - 400) / 12000);
    ctx.drawImage(noiseCanvas, 0, 0, width, height);
    ctx.globalAlpha = 1;
  }
  return canvas.toDataURL("image/jpeg", 0.9);
}

function evaluateShot() {
  const notes = [];
  const mission = MISSIONS[state.mission];
  let pass = state.freePlay;
  if (!state.freePlay) {
    if (mission.id === "read") pass = true;
    if (mission.id === "find") pass = personVisible() && state.focused && state.focusTarget === "person";
    if (mission.id === "zoom") pass = state.lens.min <= 24 && state.lens.max >= 70 && state.seenWide && state.seenTele && state.mm >= 70 && personVisible();
    if (mission.id === "bokeh") pass = state.lens.id === "50-f18" && currentF() <= 1.8 && state.focusTarget === "person" && personVisible();
    if (mission.id === "freeze") pass = currentShutter() >= 500 && boatVisible();
    if (mission.id === "portrait") pass = state.portrait && personVisible();
    if (mission.id === "filter") pass = state.filter === 2;
    if (mission.id === "manual") pass = state.mode === "M" && currentShutter() === 500 && currentIso() === 1600 && Math.abs(exposureEv()) <= 1.1;
  }

  notes.push(personVisible() ? "사람이 화면에 들어왔습니다." : "사람이 화면 밖에 있습니다.");
  notes.push(state.focused ? "초점이 맞은 상태입니다." : "초점을 맞추지 않은 채 찍었습니다.");
  notes.push(Math.abs(exposureEv()) < 0.8 ? "밝기가 기준에 가깝습니다." : exposureEv() < 0 ? "기준보다 어둡습니다." : "기준보다 밝습니다.");
  notes.push(currentShutter() >= 500 ? "셔터가 빨라 움직임이 짧게 남습니다." : "셔터가 느리면 배와 발이 옆으로 번질 수 있습니다.");
  notes.push(currentF() <= 2 ? "구멍이 커서 배경이 흐려지기 쉽습니다." : "구멍이 작아 앞뒤가 함께 선명해지기 쉽습니다.");
  if (!pass && !state.freePlay) notes.push(`이번 미션 조건: ${mission.hint}`);
  return { pass, notes };
}

function shoot() {
  if (!state.enabled) return;
  if (!state.focused) focusNow();
  finder.classList.add("flash");
  setTimeout(() => finder.classList.remove("flash"), 120);
  const url = capturePhoto();
  const label = `${state.mode} · ${state.mm} mm · ${shutterLabel(currentShutter())} · F${currentF()} · ISO ${currentIso()} · ${FILTERS[state.filter].name}`;
  state.photos.push({ url, label });
  state.photoIndex = state.photos.length - 1;
  const result = evaluateShot();
  document.getElementById("resultTitle").textContent = result.pass ? "미션 사진을 남겼습니다" : "사진은 저장했습니다";
  document.getElementById("resultImage").src = url;
  document.getElementById("resultMeta").textContent = label;
  const list = document.getElementById("resultNotes");
  list.replaceChildren();
  result.notes.forEach((note) => {
    const item = document.createElement("li");
    item.textContent = note;
    list.append(item);
  });
  document.getElementById("resultDialog").showModal();
  if (result.pass && !state.freePlay && state.mission < MISSIONS.length - 1) {
    state.mission += 1;
  } else if (result.pass && !state.freePlay) {
    state.freePlay = true;
  }
  updateMission();
  updateHud();
}

function updateMission() {
  const done = state.freePlay ? MISSIONS.length : state.mission;
  document.getElementById("missionProgress").textContent = state.freePlay ? "자유 촬영" : `미션 ${state.mission + 1} / ${MISSIONS.length}`;
  const mission = state.freePlay
    ? { title: "자유롭게 찍어 보기", body: "미션을 마쳤습니다. 렌즈, 밝기, 필터를 바꿔 가며 원하는 사진을 남겨 보세요.", why: "왜 하나 · 같은 장면도 설정에 따라 전혀 다른 사진이 됩니다.", hint: "오른쪽 장비 목록을 펼쳐 다른 렌즈의 쓰임을 확인해 보세요." }
    : MISSIONS[state.mission];
  document.getElementById("missionKicker").textContent = state.freePlay ? "연습 완료" : `미션 ${state.mission + 1}`;
  document.getElementById("missionTitle").textContent = mission.title;
  document.getElementById("missionBody").textContent = mission.body;
  document.getElementById("missionWhy").textContent = mission.why;
  document.getElementById("liveHint").textContent = mission.hint;
  const row = document.getElementById("stepRow");
  row.replaceChildren();
  MISSIONS.forEach((item, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `${index + 1}. ${item.title}`;
    if (index < done) button.classList.add("done");
    if (!state.freePlay && index === state.mission) button.classList.add("now");
    button.addEventListener("click", () => {
      state.freePlay = false;
      state.mission = index;
      updateMission();
    });
    row.append(button);
  });
}

function setOriginalControls(on) {
  state.originalControls = on;
  const button = document.getElementById("controlModeBtn");
  if (button) button.textContent = on ? "쉬운 조작으로 바꾸기" : "원래 조작으로 바꾸기";
  toast(on ? "원래 조작 · 마우스를 움직여 구도를 잡습니다" : "쉬운 조작 · 화면을 끌어 구도를 잡습니다");
}

function pointerPos(event) {
  const rect = finder.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) / rect.width,
    y: (event.clientY - rect.top) / rect.height,
  };
}

function bind() {
  document.getElementById("modeBtn").onclick = cycleMode;
  document.getElementById("lensBtn").onclick = openLensPanel;
  document.getElementById("lutBtn").onclick = openFilterPanel;
  document.getElementById("galleryBtn").onclick = openGallery;
  document.getElementById("focusBtn").onclick = focusNow;
  document.getElementById("shutterBtn").onclick = shoot;
  document.getElementById("rotateBtn").onclick = () => {
    state.portrait = !state.portrait;
    resizeCanvases();
    updateHud();
  };
  document.getElementById("zoomRange").oninput = (event) => {
    state.mm = Number(event.target.value);
    if (state.mm <= 24) state.seenWide = true;
    if (state.mm >= 70) state.seenTele = true;
    updateHud();
  };
  document.querySelectorAll("[data-control]").forEach((button) => {
    button.onclick = () => {
      state.selected = button.dataset.control;
      updateHud();
    };
  });
  document.getElementById("panelClose").onclick = () => {
    if (document.getElementById("panelTitle").textContent === "색 필터") {
      state.filter = state.filterBackup;
    }
    document.getElementById("panelDialog").close();
    updateHud();
  };
  document.getElementById("helpBtn").onclick = () => document.getElementById("introDialog").showModal();
  document.getElementById("freeBtn").onclick = () => { state.freePlay = true; updateMission(); };
  document.getElementById("resumeBtn").onclick = () => {
    state.enabled = true;
    document.getElementById("sleepView").hidden = true;
  };
  document.getElementById("guideCtrl").addEventListener("click", (event) => {
    if (event.target.id === "controlModeBtn") setOriginalControls(!state.originalControls);
  });

  finder.addEventListener("pointerdown", (event) => {
    if (!state.enabled || event.target.closest("button")) return;
    finder.setPointerCapture(event.pointerId);
    if (state.originalControls) {
      if (event.button === 0) shoot();
      if (event.button === 1) focusNow();
      return;
    }
    state.dragging = true;
    state.lastPointer = { x: event.clientX, y: event.clientY };
  });
  finder.addEventListener("pointermove", (event) => {
    if (!state.enabled) return;
    if (state.originalControls) {
      const pos = pointerPos(event);
      state.panX = clamp(state.panX + (pos.x - 0.5) * 8, -280, 280);
      state.panY = clamp(state.panY + (pos.y - 0.5) * 6, -160, 160);
      return;
    }
    if (!state.dragging || !state.lastPointer) return;
    state.panX = clamp(state.panX - (event.clientX - state.lastPointer.x) * 1.4, -280, 280);
    state.panY = clamp(state.panY - (event.clientY - state.lastPointer.y) * 1.4, -160, 160);
    state.lastPointer = { x: event.clientX, y: event.clientY };
  });
  finder.addEventListener("pointerup", () => { state.dragging = false; state.lastPointer = null; });
  finder.addEventListener("wheel", (event) => {
    event.preventDefault();
    const dir = event.deltaY < 0 ? 1 : -1;
    if (state.selected) nudge(state.selected, dir);
    else nudge("zoom", dir);
  }, { passive: false });
  finder.addEventListener("contextmenu", (event) => event.preventDefault());

  document.addEventListener("keydown", (event) => {
    if (event.repeat) return;
    if (event.key === "m" || event.key === "M") cycleMode();
    if (event.key === "r" || event.key === "R") document.getElementById("rotateBtn").click();
    if (event.key === "Escape") {
      const panel = document.getElementById("panelDialog");
      if (panel.open) panel.close();
      else {
        state.enabled = false;
        document.getElementById("sleepView").hidden = false;
      }
    }
    if (event.key === "Alt") {
      event.preventDefault();
      setOriginalControls(!state.originalControls);
    }
  });
}

function tick(now) {
  const dt = Math.min(0.05, (now - (tick.last || now)) / 1000);
  tick.last = now;
  state.time += dt;
  state.personX += state.personDir * 46 * dt;
  if (state.personX > 1240 || state.personX < 760) state.personDir *= -1;
  state.boatX += 150 * dt;
  if (state.boatX > 1500) state.boatX = 280;
  if (state.focused && state.focusTarget === "person") {
    const view = viewSize();
    const left = 1000 + state.panX - view.w / 2;
    state.focusX = clamp((state.personX + 22 - left) / view.w, 0.08, 0.92);
  }
  renderScene();
  requestAnimationFrame(tick);
}

function boot() {
  initGuide();
  bind();
  resizeCanvases();
  updateMission();
  updateHud();
  document.getElementById("introDialog").showModal();
  requestAnimationFrame(tick);
}

boot();
