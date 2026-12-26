// File: src/main.js
import {
  CONFIG,
  LEVELS,
  POLICY_GROUPS,
  POLICIES,
  createSimulation,
  counts,
  applyPolicy,
  policyStatus,
  step,
  score,
  isCleared,
  goalText,
  compliance,
  delivery,
  effectiveCapacity,
  averageGauges,
} from "./model.js";

import { drawMap, drawChart } from "./view.js";

const ui = {};

for (const element of document.querySelectorAll("[id]")) {
  ui[element.id] = element;
}

let levelIndex = 0;
let seed = CONFIG.defaultSeed;
let world = createSimulation(seed, levelIndex);
let baseline = createSimulation(seed, levelIndex);
let phase = "ready";
let previousTime = null;
let accumulator = 0;
let selectedGroup = "prevention";

const cardNodes = new Map();
const tabNodes = new Map();

for (let index = 0; index < LEVELS.length; index += 1) {
  const option = document.createElement("option");

  option.value = String(index);
  option.textContent = LEVELS[index].name;
  ui["level-select"].append(option);
}

for (const card of POLICIES) {
  const title = document.createElement("dt");
  const description = document.createElement("dd");

  title.textContent = `${card.name}：${card.cost}P`;
  description.textContent = card.description;

  ui["policy-help"].append(title, description);
}

function closeDialog(dialog) {
  if (dialog.open) {
    dialog.close();
  }
}

function buildCards() {
  ui.cards.replaceChildren();
  ui["policy-tabs"].replaceChildren();
  cardNodes.clear();
  tabNodes.clear();

  const availableGroups = POLICY_GROUPS.filter((group) => {
    return world.level.cards.some((id) => {
      return (
        POLICIES.find((card) => {
          return card.id === id;
        }).group === group.id
      );
    });
  });

  if (
    !availableGroups.some((group) => {
      return group.id === selectedGroup;
    })
  ) {
    selectedGroup = availableGroups[0].id;
  }

  for (const group of availableGroups) {
    const button = document.createElement("button");

    const number = world.level.cards.filter((id) => {
      return (
        POLICIES.find((card) => {
          return card.id === id;
        }).group === group.id
      );
    }).length;

    button.type = "button";
    button.textContent = `${group.name} ${number}`;
    button.setAttribute("aria-controls", "cards");

    button.addEventListener("click", () => {
      selectedGroup = group.id;
      render();
    });

    ui["policy-tabs"].append(button);
    tabNodes.set(group.id, button);
  }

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
    button.title = card.description;

    title.textContent = `${card.name} ${card.cost}P`;
    description.textContent = card.description;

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
      group: card.group,
    });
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
  selectedGroup = "prevention";

  closeDialog(ui["result-dialog"]);
  closeDialog(ui["setup-dialog"]);
  closeDialog(ui["help-dialog"]);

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

  ui["preview-cards"].textContent = `使用できる政策：${names.join("・")}`;
}

function pauseForDialog() {
  if (phase === "running" || phase === "fast") {
    phase = "paused";
  }

  previousTime = null;
  accumulator = 0;
}

function openSetup(nextLevel = levelIndex) {
  pauseForDialog();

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
  ui.goal.title = goalText(world.level);

  ui.day.textContent = `${world.day.toFixed(1)} / ${CONFIG.days}日`;
  ui.infected.textContent = `${current.E + current.I}人`;
  ui.deaths.textContent = `${current.D}人`;
  ui.hospital.textContent = `${current.severe} / ${capacity.toFixed(1)}`;

  ui["budget-value"].textContent = `${Math.floor(world.points)} P`;
  ui["budget-bar"].value = world.points;

  ui["discontent-value"].textContent = `${Math.round(world.discontent)}%`;

  ui["discontent-bar"].value = world.discontent;

  ui["compliance-detail"].textContent =
    `行動制限への協力度 ${Math.round(compliance(world) * 100)}%`;

  ui["pressure-value"].textContent = `${Math.round(world.pressure)}%`;

  ui["pressure-bar"].value = world.pressure;

  const pressureText =
    `需要${world.demand.toFixed(1)} / 能力${capacity.toFixed(1)}` +
    `・人員${Math.round(world.workforce * 100)}%`;

  ui["pressure-detail"].textContent = pressureText;
  ui["pressure-detail"].title = pressureText;

  ui["pressure-bar"].closest(".gauge").dataset.critical = String(
    world.pressure >= CONFIG.overloadThreshold,
  );

  ui["population-line"].textContent =
    `人口${current.N}人 ／ 累計感染${current.ever}人` +
    ` ／ 変異株E＋I ${current.variant}人`;

  ui["card-count"].textContent = `${world.level.cards.length}政策`;

  ui["level-hint"].textContent = world.level.hint;

  if (world.noticeUntil > world.day) {
    ui["event-line"].textContent = world.notice;
  } else if (world.disasterUntil > world.day) {
    ui["event-line"].textContent =
      `震災対応中：医療能力低下はあと${Math.ceil(world.disasterUntil - world.day)}日`;
  } else if (world.variantIntroduced) {
    ui["event-line"].textContent =
      `変異株：伝播×${world.variantTransmission.toFixed(2)}` +
      `／死亡リスク×${world.variantFatality.toFixed(2)}`;
  } else if (levelIndex > 0) {
    ui["event-line"].textContent =
      "変異株の流入に備えよう。Lv.3では災害・人員離脱にも注意。";
  } else {
    ui["event-line"].textContent =
      "変異・災害なし。まず予防と検査の使い分けを試そう。";
  }

  ui["restart-button"].textContent = phase === "ready" ? "開始" : "再挑戦";

  ui["pause-button"].disabled = phase !== "running" && phase !== "paused";

  ui["pause-button"].textContent = phase === "paused" ? "再開" : "一時停止";

  ui["fast-button"].disabled = phase !== "running" && phase !== "paused";

  for (const [group, button] of tabNodes) {
    button.setAttribute("aria-selected", String(group === selectedGroup));
  }

  for (const [id, node] of cardNodes) {
    const reason = policyStatus(world, id);

    node.button.hidden = node.group !== selectedGroup;
    node.button.disabled = phase !== "running" || Boolean(reason);

    node.status.textContent =
      phase === "running" ? reason || "使用する" : labels[phase];
  }

  const serviceText = `医療政策の提供率 ${Math.round(delivery(world) * 100)}%`;

  ui.log.textContent = [serviceText, ...world.log.slice(0, 2)].join("\n");

  ui["seed-label"].textContent = `条件番号 ${seed}`;

  drawMap(ui.map, world, "CITY");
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
  const yourAverage = averageGauges(world);
  const baselineAverage = averageGauges(baseline);

  ui["result-title"].textContent = cleared
    ? `${world.level.name} CLEAR`
    : `${world.level.name} — 再挑戦しよう`;

  ui["result-goal"].textContent = `目標：${goalText(world.level)}`;
  ui["result-score"].textContent = `参考スコア：${score(world)} / 1000点`;

  const rows = [
    ["累計感染", `${yours.ever}人`, `${reference.ever}人`],
    ["死亡", `${yours.D}人`, `${reference.D}人`],
    [
      "平均不満",
      `${yourAverage.discontent.toFixed(1)}%`,
      `${baselineAverage.discontent.toFixed(1)}%`,
    ],
    [
      "平均医療逼迫度",
      `${yourAverage.pressure.toFixed(1)}%`,
      `${baselineAverage.pressure.toFixed(1)}%`,
    ],
    [
      "逼迫85%以上の期間",
      `${world.overloadDays.toFixed(1)}日`,
      `${baseline.overloadDays.toFixed(1)}日`,
    ],
    [
      "終了時の医療人員",
      `${Math.round(world.workforce * 100)}%`,
      `${Math.round(baseline.workforce * 100)}%`,
    ],
    ["人員離脱イベント", `${world.departures}回`, `${baseline.departures}回`],
    ["スコア", `${score(world)}点`, `${score(baseline)}点`],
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
    cleared && lastLevel ? "全ステージ達成" : "次のステージ";

  render();

  if (!ui["result-dialog"].open) {
    ui["result-dialog"].showModal();
  }
}

ui["setup-form"].addEventListener("submit", (event) => {
  event.preventDefault();

  const nextLevel = Number(ui["level-select"].value);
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
  pauseForDialog();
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
