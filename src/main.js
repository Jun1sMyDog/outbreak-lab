// File: src/main.js
import {
  CONFIG,
  REGIONS,
  POLICIES,
  createSimulation,
  counts,
  applyPolicy,
  policyStatus,
  step,
  score,
  activityAverage,
} from "./model.js";

import { drawMap, drawChart, regionFromPointer } from "./view.js";

const ids = [
  "phase",
  "start",
  "pause",
  "fast",
  "reset",
  "seed",
  "day",
  "points",
  "hospital",
  "score",
  "result",
  "result-message",
  "comparison",
  "retry",
  "new-seed",
  "event",
  "map",
  "counts",
  "regions",
  "chart",
  "target",
  "cards",
  "log",
];

const ui = {};

for (const id of ids) {
  ui[id] = document.getElementById(id);
}

let seed = CONFIG.defaultSeed;
let world = createSimulation(seed);
let baseline = createSimulation(seed);
let selectedRegion = 2;
let phase = "ready";
let previousTime = null;
let accumulator = 0;

const regionButtons = [];
const cardButtons = new Map();

REGIONS.forEach((name, index) => {
  const button = document.createElement("button");

  button.type = "button";
  button.textContent = name;

  button.addEventListener("click", () => {
    selectedRegion = index;
    render();
  });

  ui.regions.append(button);
  regionButtons.push(button);
});

for (const card of POLICIES) {
  const button = document.createElement("button");

  button.type = "button";
  button.className = "policy";

  const title = document.createElement("strong");
  const description = document.createElement("span");
  const status = document.createElement("small");

  title.textContent = `${card.name} ${card.cost}P`;
  description.textContent = card.text;

  button.append(title, description, status);

  button.addEventListener("click", () => {
    if (phase !== "running") {
      return;
    }

    applyPolicy(world, card.id, selectedRegion);
    render();
  });

  ui.cards.append(button);

  cardButtons.set(card.id, {
    button,
    status,
  });
}

function reset(newSeed = seed) {
  seed = newSeed;
  world = createSimulation(seed);
  baseline = createSimulation(seed);
  phase = "ready";
  accumulator = 0;
  previousTime = null;
  ui.result.hidden = true;
  render();
}

function render() {
  const current = counts(world);

  const labels = {
    ready: "準備完了",
    running: "進行中",
    paused: "一時停止中",
    finished: "終了",
  };

  if (ui.phase.textContent !== labels[phase]) {
    ui.phase.textContent = labels[phase];
  }

  ui.seed.textContent = `条件番号：${seed}`;
  ui.day.textContent = `${world.day.toFixed(1)} / ${CONFIG.days}日`;
  ui.points.textContent = `${Math.floor(world.points)} P`;
  ui.hospital.textContent = `${current.severe} / ${world.capacity}人`;
  ui.score.textContent = `${score(world)}点`;

  ui.hospital.style.color =
    current.severe > world.capacity ? "#db3455" : "#183047";

  ui.counts.textContent =
    `S ${current.S} ／ E ${current.E} ／ I ${current.I} ／ ` +
    `R ${current.R} ／ D ${current.D} ／ ` +
    `累計感染 ${current.ever}人`;

  ui.target.textContent = REGIONS[selectedRegion];

  if (world.day < 18) {
    ui.event.textContent =
      "予告：18〜28日は交流イベント。架空の接触・移動増加が起こります。";
  } else if (world.day < 28) {
    ui.event.textContent = "交流イベント中：接触・移動の機会が増えています。";
  } else {
    ui.event.textContent =
      "交流イベントは終了。対策の組合せとタイミングを確認しましょう。";
  }

  ui.start.disabled = phase !== "ready";
  ui.pause.disabled = phase !== "running" && phase !== "paused";
  ui.pause.textContent = phase === "paused" ? "再開" : "一時停止";
  ui.fast.disabled = phase === "ready" || phase === "finished";

  regionButtons.forEach((button, index) => {
    button.setAttribute("aria-pressed", String(index === selectedRegion));
  });

  for (const card of POLICIES) {
    const node = cardButtons.get(card.id);
    const reason = policyStatus(world, card.id, selectedRegion);

    node.button.disabled = phase !== "running" || Boolean(reason);

    if (phase === "ready") {
      node.status.textContent = "開始後に使用できます";
    } else if (phase === "paused") {
      node.status.textContent = "一時停止中";
    } else if (phase === "finished") {
      node.status.textContent = "終了";
    } else {
      node.status.textContent = reason || "使用する";
    }
  }

  ui.log.textContent =
    world.log.length > 0
      ? world.log.join("\n")
      : "まだ対策は使われていません。";

  drawMap(ui.map, world, selectedRegion);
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

  const rows = [
    ["スコア", `${score(world)}点`, `${score(baseline)}点`],
    ["累計感染", `${yours.ever}人`, `${reference.ever}人`],
    ["死亡", `${yours.D}人`, `${reference.D}人`],
    ["重症者の最大数", `${world.peakNeed}人`, `${baseline.peakNeed}人`],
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

  const infectionDifference = yours.ever - reference.ever;
  const deathDifference = yours.D - reference.D;

  function signed(value) {
    return value > 0 ? `＋${value}` : String(value);
  }

  ui["result-message"].textContent =
    `追加対策なしとの差：累計感染 ${signed(infectionDifference)}人、` +
    `死亡 ${signed(deathDifference)}人。` +
    "マイナスは、この試行で少なかったことを示します。";

  ui.result.hidden = false;
  render();
  ui.result.scrollIntoView({
    behavior: "auto",
    block: "start",
  });
}

ui.start.addEventListener("click", () => {
  if (phase !== "ready") {
    return;
  }

  phase = "running";
  previousTime = null;
  accumulator = 0;
  render();
});

ui.pause.addEventListener("click", () => {
  if (phase === "running") {
    phase = "paused";
  } else if (phase === "paused") {
    phase = "running";
  }

  previousTime = null;
  accumulator = 0;
  render();
});

ui.fast.addEventListener("click", () => {
  if (phase !== "running" && phase !== "paused") {
    return;
  }

  while (world.day < CONFIG.days) {
    advancePair();
  }

  finish();
});

ui.reset.addEventListener("click", () => {
  reset();
});

ui.retry.addEventListener("click", () => {
  reset();
  ui.start.focus();
});

ui["new-seed"].addEventListener("click", () => {
  const nextSeed = 1 + Math.floor(Math.random() * 1000000);

  reset(nextSeed);
  ui.start.focus();
});

ui.map.addEventListener("click", (event) => {
  selectedRegion = regionFromPointer(ui.map, event);
  render();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && phase === "running") {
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

  if (phase === "running") {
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

render();
requestAnimationFrame(frame);
