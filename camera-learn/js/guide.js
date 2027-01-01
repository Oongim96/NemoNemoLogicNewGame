function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function accordionItem(badge, title, sub, body, extra) {
  const details = el("details", "item");
  const summary = document.createElement("summary");
  const mark = el("span", "badge", badge);
  const text = el("span", "item-title", title);
  if (sub) text.append(el("span", "item-sub", sub));
  summary.append(mark, text);
  const content = el("div", "item-body");
  content.append(el("p", "", body));
  if (extra) content.append(extra);
  details.append(summary, content);
  return details;
}

function groupTitle(text, kind) {
  return el("p", `group ${kind}`, text);
}

function fillUi() {
  const root = document.getElementById("guideUi");
  root.replaceChildren();
  let last = "";
  UI_ITEMS.forEach((item) => {
    if (item.group !== last) {
      root.append(groupTitle(item.group, "ui"));
      last = item.group;
    }
    let extra = null;
    if (item.keys) {
      extra = document.createElement("dl");
      item.keys.forEach(([key, meaning]) => {
        extra.append(el("dt", "", key), el("dd", "", meaning));
      });
    }
    root.append(accordionItem(item.badge, item.title, item.sub, item.body, extra));
  });
}

function fillCtrl() {
  const root = document.getElementById("guideCtrl");
  root.replaceChildren();
  const mode = accordionItem(
    "전환",
    "쉬운 조작 / 원래 조작",
    "같은 촬영, 다른 입력",
    "쉬운 조작은 버튼과 드래그로 배웁니다. 원래 조작은 기획서와 같이 마우스 이동, 클릭, 휠을 사용합니다. 아래 버튼으로 바꿀 수 있습니다.",
  );
  const toggle = el("button", "", "원래 조작으로 바꾸기");
  toggle.id = "controlModeBtn";
  toggle.type = "button";
  mode.querySelector(".item-body").append(toggle);
  root.append(groupTitle("조작 방식", "ctrl"), mode);

  let last = "";
  CONTROL_ITEMS.forEach((item) => {
    if (item.group !== last) {
      root.append(groupTitle(item.group, "ctrl"));
      last = item.group;
    }
    root.append(accordionItem(item.badge, item.title, item.sub, item.body));
  });
}

function lensFacts(lens) {
  const dl = document.createElement("dl");
  const zoom = lens.min === lens.max ? "확대 없음 · 단렌즈" : `${lens.min}–${lens.max} mm · 줌렌즈`;
  const fov = (mm) => (2 * Math.atan(18 / mm) * 180 / Math.PI).toFixed(1);
  const angle = lens.min === lens.max ? `${fov(lens.min)}°` : `${fov(lens.min)}° → ${fov(lens.max)}°`;
  [
    ["초점 거리", zoom],
    ["가로로 담는 각도", `${angle} · 숫자가 클수록 넓게 보입니다`],
    ["가장 밝은 구멍", `F${lens.open} · 숫자가 작을수록 배경을 흐리기 쉽습니다`],
    ["쓰는 때", lens.use],
  ].forEach(([key, value]) => dl.append(el("dt", "", key), el("dd", "", value)));
  return dl;
}

function fillGear() {
  const root = document.getElementById("guideGear");
  root.replaceChildren();
  root.append(groupTitle("카메라 본체 2종", "body"));
  BODIES.forEach((item) => root.append(accordionItem(item.badge, item.title, item.sub, item.body)));

  const groups = [
    ["단렌즈", "prime", "초점 거리가 하나라서 확대되지 않습니다."],
    ["광각 줌", "wide", "넓은 장소와 건물을 담을 때 씁니다."],
    ["표준 줌", "standard", "일상에서 가장 자주 쓰는 범위입니다."],
    ["망원 줌", "tele", "멀리 있는 대상을 크게 담습니다."],
  ];
  groups.forEach(([name, kind, note]) => {
    const list = LENSES.filter((lens) => lens.group === name);
    root.append(groupTitle(`${name} ${list.length}종 · ${note}`, kind));
    list.forEach((lens) => {
      root.append(accordionItem(
        lens.min === lens.max ? `${lens.min}` : `${lens.min}–${lens.max}`,
        lens.name,
        lens.starter ? "처음부터 사용 가능" : lens.use,
        lens.use,
        lensFacts(lens),
      ));
    });
  });

  root.append(groupTitle("색 필터 6종 · 색만 바꾸고 초점과 밝기는 그대로", "filter"));
  FILTERS.forEach((filter) => {
    root.append(accordionItem(filter.name, filter.title, filter.use, filter.look));
  });
}

function setGuideTab(tab) {
  document.querySelectorAll(".guide-tabs button").forEach((button) => {
    button.setAttribute("aria-selected", String(button.dataset.tab === tab));
  });
  document.getElementById("guideUi").hidden = tab !== "ui";
  document.getElementById("guideCtrl").hidden = tab !== "ctrl";
  document.getElementById("guideGear").hidden = tab !== "gear";
  const leads = {
    ui: "화면에 보이는 표시를 하나씩 눌러 뜻을 확인하세요.",
    ctrl: "쉬운 조작과 원래 기획서 조작을 나누어 두었습니다.",
    gear: "본체, 렌즈, 필터를 종류별로 나누고 하나씩 펼칠 수 있습니다.",
  };
  document.getElementById("guideLead").textContent = leads[tab];
}

function setAllDetails(open) {
  document.querySelectorAll(".guide-panel:not([hidden]) details").forEach((item) => {
    item.open = open;
  });
}

function initGuide() {
  fillUi();
  fillCtrl();
  fillGear();
  document.querySelectorAll(".guide-tabs button").forEach((button) => {
    button.addEventListener("click", () => setGuideTab(button.dataset.tab));
  });
  document.getElementById("expandAll").addEventListener("click", () => setAllDetails(true));
  document.getElementById("collapseAll").addEventListener("click", () => setAllDetails(false));
}
