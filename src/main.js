// File: src/main.js
import {
  CONFIG,
  REGIONS,
  LEVELS,
  POLICIES,
  createSimulation,
  counts,
  applyPolicy,
  policyStatus,
  step,
  score,
  isCleared,
  goalText,
  activeEvent,
  effectiveCapacity,
  activityAverage,
} from "./model.js";

import { drawMap, drawChart } from "./view.js";

const ids = [
  "phase",
  "settings-button",
  "restart-button",
  "pause-button",
  "fast-button",
  "level-title",
  "goal",
  "event-line",
  "day",
  "infected",
  "deaths",
  "hospital",
  "points",
  "region-title",
  "population-line",
  "map",
  "chart",
  "card-count",
  "level-hint",
  "cards",
  "log",
  "seed-label",
  "help-button",
  "setup-dialog",
  "setup-form",
  "region-select",
  "level-select",
  "preview-title",
  "preview-description",
  "preview-goal",
  "preview-cards",
  "result-dialog",
  "result-title",
  "result-goal",
  "result-score",
  "comparison",
  "next-level-button",
  "retry-button",
  "close-result-button",
  "help-dialog",
  "close-help-button",
];

const ui = {};

for (const id of ids) {
  ui[id] = document.getElementById(id);
}

let regionIndex = 2;
let levelIndex = 0;
let seed = CONFIG.defaultSeed;
let world = createSimulation(seed, levelIndex);
let baseline = createSimulation(seed, levelIndex);
let phase = "ready";
let previousTime = null;
let accumulator = 0;

const cardNodes = new Map();

REGIONS.forEach((name, index) => {
  const option = document.createElement("option");

  option.value = String(index);
  option.textContent = name;
  ui["region-select"].append(option);
});

LEVELS.forEach((level, index) => {
  const option = document.createElement("option");

  option.value = String(index);
  option.textContent = level.name;
  ui["level-select"].append(option);
});

function cardDescription(id) {
  if (id === "mask") {
    return "14日間、接触時に感染が成立する確率を下げる。";
  }

  if (id === "test") {
    const number = Math.ceil(world.agents.length * 0.3);

    return `最大${number}人を検査。${world.level.testDelay}日後に結果。陽性者は接触を削減。`;
  }

  if (id === "vaccine") {
    const number = Math.ceil(world.agents.length * 0.32);

    return `Sを最大${number}人接種。6日後から感染・重症化リスクを下げる。`;
  }

  return "重症対応枠を4増やす。終了まで有効、最大2回。";
}

function buildCards() {
  ui.cards.replaceChildren();
  cardNodes.clear();

  for (const id of world.level.cards) {
    const card = POLICIES.find((item) => {
      return item.id === id;
    });

    const button = document.createElement("button");
    const title = document.createElement("strong");
    const description = document.createElement("span");
    const status = document.createElement("small");

    button.type = "button";
    button.className = "policy";
    title.textContent = `${card.name} ${card.cost}P`;
    description.textContent = cardDescription(id);

    button.append(title, description, status);

    button.addEventListener("click", () => {
      if (phase !== "running") {
        return;
      }

      applyPolicy(world, id);
      render();
    });

    ui.cards.append(button);
    cardNodes.set(id, {
      button,
      status,
    });
  }
}

function closeDialog(dialog) {
  if (dialog.open) {
    dialog.close();
  }
}

function newRun(nextLevel = levelIndex, nextSeed = seed) {
  levelIndex = nextLevel;
  seed = nextSeed;
  world = createSimulation(seed, levelIndex);
  baseline = createSimulation(seed, levelIndex);
  phase = "running";
  previousTime = null;
  accumulator = 0;

  closeDialog(ui["result-dialog"]);
  closeDialog(ui["setup-dialog"]);

  buildCards();
  render();
}

function updatePreview() {
  const index = Number(ui["level-select"].value);
  const level = LEVELS[index];

  ui["preview-title"].textContent = level.name;
  ui["preview-description"].textContent = level.description;
  ui["preview-goal"].textContent = `クリア条件：${goalText(level)}`;

  const names = level.cards.map((id) => {
    return POLICIES.find((card) => {
      return card.id === id;
    }).name;
  });

  ui["preview-cards"].textContent = `使用カード：${names.join("・")}`;
}

function openSetup(nextLevel = levelIndex) {
  if (phase === "running" || phase === "fast") {
    phase = "paused";
  }

  ui["region-select"].value = String(regionIndex);
  ui["level-select"].value = String(nextLevel);

  updatePreview();
  render();

  if (!ui["setup-dialog"].open) {
    ui["setup-dialog"].showModal();
  }
}

function render() {
  const current = counts(world);
  const capacity = effectiveCapacity(world);

  const labels = {
    ready: "準備完了",
    running: "進行中",
    paused: "一時停止",
    fast: "早送り中",
    finished: "終了",
  };

  if (ui.phase.textContent !== labels[phase]) {
    ui.phase.textContent = labels[phase];
  }

  ui["level-title"].textContent = world.level.name;
  ui.goal.textContent = goalText(world.level);
  ui.day.textContent = `${world.day.toFixed(1)} / ${CONFIG.days}日`;
  ui.infected.textContent = `${current.E + current.I}人`;
  ui.deaths.textContent = `${current.D}人`;
  ui.hospital.textContent = `${current.severe} / ${capacity}`;
  ui.points.textContent = `${Math.floor(world.points)} P`;

  ui.hospital.style.color = current.severe > capacity ? "#db3455" : "#193249";

  ui["region-title"].textContent = `${REGIONS[regionIndex]}エリア`;

  ui["population-line"].textContent =
    `人口${current.N}人 ／ 累計感染${current.ever}人`;

  ui["card-count"].textContent = `${world.level.cards.length}種類`;

  ui["level-hint"].textContent = world.level.hint;

  const event = activeEvent(world);
  const plannedEvent = world.level.event;

  if (event) {
    ui["event-line"].textContent = `イベント中：${event.name} — ${event.text}`;
  } else if (plannedEvent && world.day < plannedEvent.start) {
    ui["event-line"].textContent =
      `予告：${plannedEvent.start}〜${plannedEvent.end}日「${plannedEvent.name}」`;
  } else if (plannedEvent) {
    ui["event-line"].textContent = "イベント終了。残りの経過を確認しよう。";
  } else {
    ui["event-line"].textContent =
      "追加イベントなし。基本の対策を試してみよう。";
  }

  ui["restart-button"].textContent = phase === "ready" ? "開始" : "再挑戦";

  ui["pause-button"].disabled = phase !== "running" && phase !== "paused";

  ui["pause-button"].textContent = phase === "paused" ? "再開" : "一時停止";

  ui["fast-button"].disabled = phase !== "running" && phase !== "paused";

  for (const [id, node] of cardNodes) {
    const reason = policyStatus(world, id);

    node.button.disabled = phase !== "running" || Boolean(reason);

    if (phase === "running") {
      node.status.textContent = reason || "使用する";
    } else {
      node.status.textContent = labels[phase];
    }
  }

  ui.log.textContent =
    world.log.length > 0
      ? world.log.join("\n")
      : `ポイントは1日${world.level.income}P回復します。`;

  ui["seed-label"].textContent = `条件番号 ${seed}`;

  drawMap(ui.map, world, REGIONS[regionIndex]);
  drawChart(ui.chart, world, baseline);
}

function advancePair() {
  step(world);
  step(baseline);
}

function finish() {
  phase = "finished";

  const yours = counts(world);
  const reference = counts(baseline);
  const cleared = isCleared(world);

  ui["result-title"].textContent = cleared
    ? `${world.level.name} CLEAR`
    : `${world.level.name} — 再挑戦しよう`;

  ui["result-goal"].textContent =
    `目標：${goalText(world.level)}。` +
    `今回：累計感染${yours.ever}人、死亡${yours.D}人。`;

  ui["result-score"].textContent = `参考スコア：${score(world)} / 1000点`;

  const rows = [
    ["累計感染", `${yours.ever}人`, `${reference.ever}人`],
    ["死亡", `${yours.D}人`, `${reference.D}人`],
    ["重症者の最大数", `${world.peakNeed}人`, `${baseline.peakNeed}人`],
    ["スコア", `${score(world)}点`, `${score(baseline)}点`],
    [
      "平均活動指標",
      `${(activityAverage(world) * 100).toFixed(1)}%`,
      `${(activityAverage(baseline) * 100).toFixed(1)}%`,
    ],
  ];

  ui.comparison.replaceChildren();

  for (const row of rows) {
    const tr = document.createElement("tr");

    row.forEach((value, index) => {
      const cell = document.createElement(index === 0 ? "th" : "td");

      if (index === 0) {
        cell.scope = "row";
      }

      cell.textContent = value;
      tr.append(cell);
    });

    ui.comparison.append(tr);
  }

  const lastLevel = levelIndex === LEVELS.length - 1;

  ui["next-level-button"].disabled = !cleared || lastLevel;
  ui["next-level-button"].textContent =
    cleared && lastLevel ? "全レベル達成" : "次のレベル";

  render();

  if (!ui["result-dialog"].open) {
    ui["result-dialog"].showModal();
  }
}

ui["setup-form"].addEventListener("submit", (event) => {
  event.preventDefault();

  const nextLevel = Number(ui["level-select"].value);
  regionIndex = Number(ui["region-select"].value);

  const nextSeed =
    nextLevel === levelIndex ? seed : CONFIG.defaultSeed + nextLevel * 997;

  newRun(nextLevel, nextSeed);
});

ui["level-select"].addEventListener("change", updatePreview);

ui["settings-button"].addEventListener("click", () => {
  openSetup();
});

ui["restart-button"].addEventListener("click", () => {
  newRun();
});

ui["pause-button"].addEventListener("click", () => {
  if (phase === "running") {
    phase = "paused";
  } else if (phase === "paused") {
    phase = "running";
  }

  previousTime = null;
  accumulator = 0;
  render();
});

ui["fast-button"].addEventListener("click", () => {
  if (phase === "running" || phase === "paused") {
    phase = "fast";
    accumulator = 0;
    render();
  }
});

ui["retry-button"].addEventListener("click", () => {
  newRun();
});

ui["next-level-button"].addEventListener("click", () => {
  if (isCleared(world) && levelIndex < LEVELS.length - 1) {
    closeDialog(ui["result-dialog"]);
    openSetup(levelIndex + 1);
  }
});

ui["close-result-button"].addEventListener("click", () => {
  closeDialog(ui["result-dialog"]);
});

ui["help-button"].addEventListener("click", () => {
  if (phase === "running" || phase === "fast") {
    phase = "paused";
  }

  render();
  ui["help-dialog"].showModal();
});

ui["close-help-button"].addEventListener("click", () => {
  closeDialog(ui["help-dialog"]);
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && (phase === "running" || phase === "fast")) {
    phase = "paused";
    previousTime = null;
    accumulator = 0;
    render();
  }
});

window.addEventListener("resize", render);

function frame(now) {
  if (previousTime === null) {
    previousTime = now;
  }

  const elapsedSeconds = Math.min(
    Math.max((now - previousTime) / 1000, 0),
    0.1,
  );

  previousTime = now;

  if (phase === "fast") {
    for (let i = 0; i < 40 && world.day < CONFIG.days; i += 1) {
      advancePair();
    }

    if (world.day >= CONFIG.days) {
      finish();
    } else {
      render();
    }
  } else if (phase === "running") {
    accumulator += elapsedSeconds * CONFIG.daysPerSecond;
    let advanced = false;

    while (accumulator >= CONFIG.dt && world.day < CONFIG.days) {
      advancePair();
      accumulator -= CONFIG.dt;
      advanced = true;
    }

    if (world.day >= CONFIG.days) {
      finish();
    } else if (advanced) {
      render();
    }
  }

  requestAnimationFrame(frame);
}

buildCards();
render();
openSetup();
requestAnimationFrame(frame);
