// File: src/model.js
export const CONFIG = Object.freeze({
  days: 60,
  dt: 0.05,
  daysPerSecond: 1,
  defaultSeed: 12345,
  contactRadius: 0.065,
  budgetMax: 100,
  dailyIncome: 10,
  vaccineDelay: 6,
  vaccineSusceptibility: 0.5,
  vaccineSeverity: 0.55,
  isolationDays: 6,
  overloadThreshold: 85,
});

export const POLICY_GROUPS = [
  { id: "prevention", name: "予防" },
  { id: "medical", name: "医療" },
  { id: "support", name: "支援" },
];

export const POLICIES = [
  {
    id: "mask",
    group: "prevention",
    name: "マスク対策",
    cost: 20,
    duration: 14,
    description: "14日間、接触時に感染が成立する確率を下げる。",
  },
  {
    id: "vaccine",
    group: "prevention",
    name: "ワクチン接種",
    cost: 55,
    cooldown: 4,
    description:
      "未接種のSに接種。6日後から感染・重症化リスクを下げる。提供人数は医療逼迫の影響を受ける。",
  },
  {
    id: "lockdown",
    group: "prevention",
    name: "ロックダウン",
    cost: 50,
    duration: 8,
    description:
      "8日間、接触と移動を強く減らす。不満が上がり、不満が高いほど実効性が下がる。",
  },
  {
    id: "test",
    group: "medical",
    name: "検査",
    cost: 30,
    cooldown: 4,
    description:
      "検査陽性者の接触を減らす。結果には時間が必要。受診集中による一時負荷は相談体制で軽減できる。",
  },
  {
    id: "treatment",
    group: "medical",
    name: "治療薬",
    cost: 40,
    cooldown: 4,
    description:
      "現在の感染者に治療を提供し、死亡リスクを下げる。提供人数は医療逼迫の影響を受ける。",
  },
  {
    id: "facility",
    group: "medical",
    name: "臨時医療施設",
    cost: 75,
    description:
      "設営中は一時的に負荷が増える。完成すると基礎対応能力が5増える。最大2施設。",
  },
  {
    id: "communication",
    group: "support",
    name: "リスクコミュニケーション",
    cost: 25,
    duration: 12,
    description:
      "12日間、情報提供と対話で不満・受診集中・誤情報や差別の影響を軽減する。",
  },
  {
    id: "staff",
    group: "support",
    name: "医療従事者支援",
    cost: 35,
    duration: 14,
    description:
      "14日間、休養・保護・応援調整により人員離脱を抑え、利用可能な人員をゆっくり回復させる。",
  },
  {
    id: "triage",
    group: "support",
    name: "受診相談・トリアージ",
    cost: 30,
    duration: 12,
    description:
      "12日間、軽症者の受診先や優先順位を整理し、受診集中を軽減する。重症者の必要医療を減らすものではない。",
  },
];

const BASE_LEVEL = {
  population: 120,
  initialI: 3,
  initialE: 0,
  transmissionRate: 0.4,
  capacity: 12,
  testDelay: 1,
  severityMultiplier: 1,
  maxInfectedRatio: 0.7,
  maxDeaths: 4,
  maxOverloadDays: Infinity,
  minWorkforce: 0,
};

export const LEVELS = [
  {
    ...BASE_LEVEL,
    name: "Lv.1 都市の防衛",
    description: "変異なし。限られた政策で、感染予防と検査の基本を学ぶ。",
    hint: "まず「予防」を確認。予算は1日10P回復します。",
    population: 100,
    capacity: 14,
    severityMultiplier: 0.8,
    maxDeaths: 3,
    cards: ["mask", "vaccine", "test", "communication"],
  },
  {
    ...BASE_LEVEL,
    name: "Lv.2 変異株から身を守れ",
    description: "20日前後に変異株が流入。感染予防と治療を組み合わせよう。",
    hint: "変異株の流入前に準備。行動制限だけに頼ると不満が増えます。",
    maxInfectedRatio: 0.65,
    maxDeaths: 5,
    cards: [
      "mask",
      "vaccine",
      "lockdown",
      "test",
      "treatment",
      "communication",
    ],
  },
  {
    ...BASE_LEVEL,
    name: "Lv.3 医療崩壊を避けろ",
    description: "変異株・巨大地震・誤情報・人員離脱に対応し、医療を維持する。",
    hint: "施設は完成まで時間が必要。人員と受診相談も重要です。",
    initialI: 5,
    initialE: 3,
    capacity: 9,
    maxInfectedRatio: 1,
    maxDeaths: 6,
    maxOverloadDays: 10,
    minWorkforce: 0.6,
    cards: POLICIES.map((card) => {
      return card.id;
    }),
  },
];

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

// 用途別の再現可能な乱数。政策操作で他用途の乱数列を消費しない。
function random(seed, tick, id, channel = 0) {
  let value =
    (seed +
      Math.imul(tick + 1, 374761393) +
      Math.imul(id + 1, 668265263) +
      Math.imul(channel + 1, 1442695041)) |
    0;

  value ^= value >>> 13;
  value = Math.imul(value, 1274126177);
  value ^= value >>> 16;

  return (value >>> 0) / 4294967296;
}

function active(sim, id) {
  return (sim.until[id] || 0) > sim.day;
}

function log(sim, text, announce = false) {
  sim.log.unshift(`${sim.day.toFixed(1)}日：${text}`);
  sim.log = sim.log.slice(0, 3);

  if (announce) {
    sim.notice = text;
    sim.noticeUntil = sim.day + 4;
  }
}

function makeEvents(seed, levelIndex) {
  if (levelIndex === 0) {
    return [];
  }

  const events = [
    {
      type: "variant",
      day:
        levelIndex === 1
          ? 18 + Math.floor(random(seed, 0, 0, 100) * 7)
          : 14 + Math.floor(random(seed, 0, 0, 100) * 8),
      transmission: 1.2 + random(seed, 0, 0, 101) * 0.2,
      fatality: 0.85 + random(seed, 0, 0, 102) * 0.35,
      done: false,
    },
  ];

  if (levelIndex === 2) {
    events.push(
      {
        type: "rumor",
        day: 8 + Math.floor(random(seed, 0, 0, 103) * 8),
        done: false,
      },
      {
        type: "earthquake",
        day: 20 + Math.floor(random(seed, 0, 0, 104) * 10),
        done: false,
      },
      {
        type: "departure",
        day: 35 + Math.floor(random(seed, 0, 0, 105) * 10),
        done: false,
      },
    );
  }

  return events.sort((a, b) => {
    return a.day - b.day;
  });
}

export function counts(sim) {
  const result = {
    N: sim.agents.length,
    S: 0,
    E: 0,
    I: 0,
    R: 0,
    D: 0,
    ever: 0,
    severe: 0,
    isolated: 0,
    variant: 0,
  };

  for (const agent of sim.agents) {
    result[agent.state] += 1;

    if (agent.everInfected) {
      result.ever += 1;
    }

    if (agent.state === "I" && agent.severe) {
      result.severe += 1;
    }

    if (agent.state !== "D" && agent.isolatedUntil > sim.day) {
      result.isolated += 1;
    }

    if (agent.strain === 1 && (agent.state === "E" || agent.state === "I")) {
      result.variant += 1;
    }
  }

  return result;
}

export function compliance(sim) {
  return clamp(1 - sim.discontent * 0.007, 0.3, 1);
}

export function delivery(sim) {
  const staffing = 0.65 + sim.workforce * 0.35;
  const congestion = 1 - 0.45 * (sim.pressure / 100) ** 2;

  return clamp(staffing * congestion, 0.35, 1);
}

export function effectiveCapacity(sim) {
  const disasterFactor = sim.disasterUntil > sim.day ? 0.6 : 1;

  return Math.max(
    1,
    (sim.level.capacity + sim.extraCapacity) * sim.workforce * disasterFactor,
  );
}

export function goalText(level) {
  const parts = [];

  if (level.maxInfectedRatio < 1) {
    parts.push(
      `累計感染${Math.floor(level.population * level.maxInfectedRatio)}人以下`,
    );
  }

  parts.push(`死亡${level.maxDeaths}人以下`);

  if (Number.isFinite(level.maxOverloadDays)) {
    parts.push(`逼迫85%以上は${level.maxOverloadDays}日以下`);
    parts.push(`人員${Math.round(level.minWorkforce * 100)}%以上`);
  }

  return parts.join("・");
}

function record(sim) {
  const current = counts(sim);

  sim.history.push({
    day: sim.day,
    infected: current.E + current.I,
  });
}

export function createSimulation(seed, levelIndex = 0) {
  const level = LEVELS[levelIndex];
  const agents = [];

  for (let id = 0; id < level.population; id += 1) {
    let state = "S";

    if (id < level.initialI) {
      state = "I";
    } else if (id < level.initialI + level.initialE) {
      state = "E";
    }

    const highRisk = random(seed, 0, id, 1) < 0.25;
    const angle = random(seed, 0, id, 2) * Math.PI * 2;
    const speed = 0.15 + random(seed, 0, id, 3) * 0.09;

    agents.push({
      id,
      state,
      strain: 0,
      since: 0,
      everInfected: state !== "S",
      highRisk,
      x: 0.04 + random(seed, 0, id, 4) * 0.92,
      y: 0.04 + random(seed, 0, id, 5) * 0.92,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      latentDays: 1.5 + random(seed, 0, id, 6),
      infectiousDays: 6 + random(seed, 0, id, 7) * 2,
      severe:
        state === "I" &&
        random(seed, 0, id, 8) <
          (highRisk ? 0.3 : 0.12) * level.severityMultiplier,
      careDays: 0,
      treated: false,
      vaccineAt: Infinity,
      protectedAtInfection: false,
      isolatedUntil: 0,
      testDue: Infinity,
      testPositive: false,
    });
  }

  const sim = {
    seed,
    levelIndex,
    level,
    agents,
    day: 0,
    tick: 0,
    points: 100,
    discontent: 0,
    pressure: 8,
    workforce: 1,
    extraCapacity: 0,
    facilitiesStarted: 0,
    builds: [],
    until: {},
    readyAt: {},
    visitLoad: 0,
    stigmaLoad: 0,
    surgeLoad: 0,
    demand: 1,
    disasterUntil: 0,
    departures: 0,
    overloadDays: 0,
    peakNeed: 0,
    discontentSum: 0,
    pressureSum: 0,
    variantIntroduced: false,
    variantTransmission: 1,
    variantFatality: 1,
    events: makeEvents(seed, levelIndex),
    history: [],
    flashes: [],
    log: [],
    notice: "",
    noticeUntil: 0,
  };

  record(sim);
  return sim;
}

function candidates(sim, id) {
  return sim.agents.filter((agent) => {
    if (id === "vaccine") {
      return agent.state === "S" && agent.vaccineAt === Infinity;
    }

    if (id === "treatment") {
      return agent.state === "I" && !agent.treated;
    }

    return (
      agent.state !== "D" &&
      agent.testDue === Infinity &&
      agent.isolatedUntil <= sim.day
    );
  });
}

export function policyStatus(sim, id) {
  const card = POLICIES.find((item) => {
    return item.id === id;
  });

  if (!card || !sim.level.cards.includes(id)) {
    return "このステージでは使用不可";
  }

  if (sim.day >= CONFIG.days) {
    return "終了";
  }

  if (active(sim, id)) {
    return `実施中・あと${Math.ceil(sim.until[id] - sim.day)}日`;
  }

  if ((sim.readyAt[id] || 0) > sim.day) {
    return `準備中・あと${Math.ceil(sim.readyAt[id] - sim.day)}日`;
  }

  if (id === "facility") {
    if (sim.facilitiesStarted >= 2) {
      return "最大2施設";
    }

    if (sim.builds.length > 0) {
      return "施設を設営中";
    }
  }

  if (
    ["test", "vaccine", "treatment"].includes(id) &&
    candidates(sim, id).length === 0
  ) {
    return "対象者なし";
  }

  if (sim.points < card.cost) {
    return "予算不足";
  }

  return "";
}

export function applyPolicy(sim, id) {
  if (policyStatus(sim, id)) {
    return false;
  }

  const card = POLICIES.find((item) => {
    return item.id === id;
  });

  const service = delivery(sim);

  if (card.duration) {
    sim.until[id] = sim.day + card.duration;
  }

  if (id === "communication") {
    sim.discontent = clamp(sim.discontent - 6);
    sim.stigmaLoad *= 0.55;
    sim.visitLoad *= 0.85;
  }

  if (id === "facility") {
    const constructionDays = 3 / Math.max(0.5, service);

    sim.builds.push({
      readyAt: sim.day + constructionDays,
    });

    sim.facilitiesStarted += 1;
  }

  if (["test", "vaccine", "treatment"].includes(id)) {
    const selected = candidates(sim, id);

    selected.sort((a, b) => {
      if (id === "treatment" && a.severe !== b.severe) {
        return Number(b.severe) - Number(a.severe);
      }

      return (
        random(sim.seed, sim.tick, a.id, 30) -
        random(sim.seed, sim.tick, b.id, 30)
      );
    });

    const fraction = id === "treatment" ? 0.18 : 0.3;
    const number = Math.max(
      1,
      Math.floor(sim.agents.length * fraction * service),
    );

    const targets = selected.slice(0, number);

    for (const agent of targets) {
      if (id === "vaccine") {
        agent.vaccineAt = sim.day + CONFIG.vaccineDelay;
      } else if (id === "treatment") {
        agent.treated = true;
      } else {
        let probability = 0.01;

        if (agent.state === "I") {
          probability = 0.85;
        } else if (agent.state === "E") {
          probability = 0.25;
        }

        const congestionDelay = (sim.pressure / 100) * 1.5;

        agent.testDue = sim.day + sim.level.testDelay + congestionDelay;

        agent.testPositive =
          random(sim.seed, sim.tick, agent.id, 31) < probability;
      }
    }

    if (id === "test") {
      const guidance = active(sim, "communication") ? 0.4 : 1;
      const triage = active(sim, "triage") ? 0.55 : 1;

      sim.visitLoad += targets.length * 0.08 * guidance * triage;
    }
  }

  if (card.cooldown) {
    sim.readyAt[id] = sim.day + card.cooldown;
  }

  sim.points = clamp(sim.points - card.cost, 0, CONFIG.budgetMax);

  log(sim, card.name);
  return true;
}

function expose(sim, agent, strain) {
  agent.state = "E";
  agent.strain = strain;
  agent.since = sim.day;
  agent.everInfected = true;
  agent.protectedAtInfection = agent.vaccineAt <= sim.day;
}

function removeStaff(sim, amount, message) {
  const before = sim.workforce;
  sim.workforce = clamp(sim.workforce - amount, 0.4, 1);

  if (sim.workforce < before) {
    sim.departures += 1;
    log(sim, message, true);
  }
}

function processEvents(sim) {
  for (const event of sim.events) {
    if (event.done || event.day > sim.day) {
      continue;
    }

    event.done = true;

    if (event.type === "variant") {
      sim.variantIntroduced = true;
      sim.variantTransmission = event.transmission;
      sim.variantFatality = event.fatality;

      const eligible = sim.agents.filter((agent) => {
        return agent.state === "S";
      });

      eligible.sort((a, b) => {
        return random(sim.seed, 0, a.id, 110) - random(sim.seed, 0, b.id, 110);
      });

      for (const agent of eligible.slice(0, 2)) {
        const susceptibility =
          agent.vaccineAt <= sim.day ? CONFIG.vaccineSusceptibility : 1;

        if (random(sim.seed, 0, agent.id, 111) < susceptibility) {
          expose(sim, agent, 1);
        }
      }

      log(
        sim,
        `変異株流入：伝播係数×${event.transmission.toFixed(2)}・死亡リスク係数×${event.fatality.toFixed(2)}`,
        true,
      );
    } else if (event.type === "earthquake") {
      sim.disasterUntil = sim.day + 12;
      sim.surgeLoad += 3;
      log(sim, "巨大地震：12日間、医療能力が40%低下", true);
    } else if (event.type === "rumor") {
      const mitigation = active(sim, "communication") ? 0.35 : 1;

      sim.stigmaLoad += 3 * mitigation;
      sim.discontent = clamp(sim.discontent + 6 * mitigation);

      removeStaff(
        sim,
        0.025 * mitigation,
        "誤情報と医療従事者への差別が医療提供を阻害",
      );
    } else if (event.type === "departure") {
      const protection = active(sim, "staff") ? 0.35 : 1;

      removeStaff(
        sim,
        0.07 * protection,
        "人員離脱：医療従事者支援で影響を軽減できる",
      );
    }
  }
}

function updateGauges(sim, dt) {
  const current = counts(sim);
  const communication = active(sim, "communication");
  const triage = active(sim, "triage");

  sim.visitLoad *= Math.exp(-dt / (triage ? 1.5 : 3));
  sim.stigmaLoad *= Math.exp(-dt / (communication ? 3 : 10));
  sim.surgeLoad *= Math.exp(-dt / 5);

  if (active(sim, "staff")) {
    sim.workforce = clamp(sim.workforce + 0.003 * dt, 0.4, 1);
  }

  const mild = Math.max(0, current.I - current.severe);
  const mildFactor = triage ? 0.55 : 1;

  sim.demand =
    1 +
    mild * 0.1 * mildFactor +
    current.severe * 1.6 +
    sim.visitLoad +
    sim.stigmaLoad +
    sim.surgeLoad +
    sim.builds.length * 1.5;

  const targetPressure = clamp((sim.demand / effectiveCapacity(sim)) * 100);

  sim.pressure = clamp(
    sim.pressure + (targetPressure - sim.pressure) * (1 - Math.exp(-dt / 2)),
  );

  let increase = active(sim, "lockdown") ? 2.8 : 0;
  increase += (current.isolated / current.N) * 4;

  if (communication) {
    increase *= 0.6;
  }

  const recovery =
    (active(sim, "lockdown") ? 0.2 : 0.7) + (communication ? 1 : 0);

  sim.discontent = clamp(sim.discontent + (increase - recovery) * dt);

  sim.discontentSum += sim.discontent * dt;
  sim.pressureSum += sim.pressure * dt;

  if (sim.pressure >= CONFIG.overloadThreshold) {
    sim.overloadDays += dt;
  }
}

export function step(sim) {
  if (sim.day >= CONFIG.days) {
    return;
  }

  const previousDay = sim.day;

  sim.tick += 1;
  sim.day = Math.min(CONFIG.days, sim.tick * CONFIG.dt);

  const dt = sim.day - previousDay;

  sim.points = clamp(sim.points + CONFIG.dailyIncome * dt, 0, CONFIG.budgetMax);

  processEvents(sim);

  const unfinished = [];

  for (const build of sim.builds) {
    if (build.readyAt <= sim.day) {
      sim.extraCapacity += 5;
      log(sim, "臨時医療施設が完成：基礎対応能力＋5", true);
    } else {
      unfinished.push(build);
    }
  }

  sim.builds = unfinished;

  const cooperation = compliance(sim);
  const lockdownContact = active(sim, "lockdown") ? 1 - 0.7 * cooperation : 1;

  const lockdownMobility = active(sim, "lockdown") ? 1 - 0.55 * cooperation : 1;

  for (const agent of sim.agents) {
    if (agent.state === "D") {
      continue;
    }

    if (agent.testDue <= sim.day) {
      if (agent.testPositive) {
        agent.isolatedUntil = sim.day + CONFIG.isolationDays;
      }

      agent.testDue = Infinity;
    }

    const isolated = agent.isolatedUntil > sim.day;
    const mobility = lockdownMobility * (isolated ? 0.08 : 1);

    agent.x += agent.vx * dt * mobility;
    agent.y += agent.vy * dt * mobility;

    if (agent.x < 0.025 || agent.x > 0.975) {
      agent.vx *= -1;
      agent.x = clamp(agent.x, 0.025, 0.975);
    }

    if (agent.y < 0.025 || agent.y > 0.975) {
      agent.vy *= -1;
      agent.y = clamp(agent.y, 0.025, 0.975);
    }
  }

  updateGauges(sim, dt);

  const need = counts(sim).severe;
  const careCoverage = Math.min(
    1,
    effectiveCapacity(sim) / Math.max(0.01, sim.demand),
  );

  sim.peakNeed = Math.max(sim.peakNeed, need);

  for (const agent of sim.agents) {
    if (agent.state === "E") {
      if (sim.day - agent.since >= agent.latentDays) {
        agent.state = "I";
        agent.since = sim.day;
        agent.careDays = 0;

        let probability =
          (agent.highRisk ? 0.3 : 0.12) * sim.level.severityMultiplier;

        if (agent.protectedAtInfection) {
          probability *= CONFIG.vaccineSeverity;
        }

        agent.severe = random(sim.seed, 0, agent.id, 8) < probability;
      }
    } else if (agent.state === "I") {
      if (agent.severe) {
        agent.careDays += dt * careCoverage;
      }

      if (sim.day - agent.since >= agent.infectiousDays) {
        let deathProbability = 0;

        if (agent.severe) {
          const care = Math.min(1, agent.careDays / agent.infectiousDays);

          deathProbability = (agent.highRisk ? 0.12 : 0.07) + 0.25 * (1 - care);

          if (agent.strain === 1) {
            deathProbability *= sim.variantFatality;
          }

          if (agent.treated) {
            deathProbability *= 0.5;
          }
        }

        const died =
          random(sim.seed, 0, agent.id, 60) < clamp(deathProbability, 0, 0.95);

        agent.state = died ? "D" : "R";
        agent.severe = false;
        agent.since = sim.day;
      }
    }
  }

  const exposed = new Map();
  const agents = sim.agents;

  for (let i = 0; i < agents.length; i += 1) {
    for (let j = i + 1; j < agents.length; j += 1) {
      const a = agents[i];
      const b = agents[j];

      let source;
      let target;

      if (a.state === "I" && b.state === "S") {
        source = a;
        target = b;
      } else if (b.state === "I" && a.state === "S") {
        source = b;
        target = a;
      } else {
        continue;
      }

      if (exposed.has(target.id)) {
        continue;
      }

      const distanceSquared = (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

      if (distanceSquared > CONFIG.contactRadius ** 2) {
        continue;
      }

      let factor = lockdownContact;

      if (active(sim, "mask")) {
        factor *= 0.48;
      }

      if (source.isolatedUntil > sim.day || target.isolatedUntil > sim.day) {
        factor *= 1 - 0.92 * (0.65 + 0.35 * cooperation);
      }

      if (target.vaccineAt <= sim.day) {
        factor *= CONFIG.vaccineSusceptibility;
      }

      if (source.strain === 1) {
        factor *= sim.variantTransmission;
      }

      const probability =
        1 - Math.exp(-sim.level.transmissionRate * factor * dt);

      const pairId = i * agents.length + j;

      if (random(sim.seed, sim.tick, pairId, 80) < probability) {
        exposed.set(target.id, source.strain);

        sim.flashes.push({
          x1: source.x,
          y1: source.y,
          x2: target.x,
          y2: target.y,
          until: sim.day + 0.6,
        });
      }
    }
  }

  for (const [id, strain] of exposed) {
    expose(sim, agents[id], strain);
  }

  sim.flashes = sim.flashes.filter((flash) => {
    return flash.until > sim.day;
  });

  if (Math.floor(sim.day) > Math.floor(previousDay)) {
    const excess = Math.max(
      0,
      (sim.pressure - CONFIG.overloadThreshold) /
        (100 - CONFIG.overloadThreshold),
    );

    const protection = active(sim, "staff") ? 0.3 : 1;
    const probability = excess * 0.35 * protection;

    if (random(sim.seed, Math.floor(sim.day), 0, 120) < probability) {
      removeStaff(sim, 0.04, "過重労働による人員離脱が発生");
    }

    record(sim);
  }
}

export function averageGauges(sim) {
  return {
    discontent: sim.day > 0 ? sim.discontentSum / sim.day : sim.discontent,
    pressure: sim.day > 0 ? sim.pressureSum / sim.day : sim.pressure,
  };
}

export function score(sim) {
  const current = counts(sim);
  const average = averageGauges(sim);

  const penalty =
    current.D * 40 +
    (current.ever / current.N) * 200 +
    average.discontent +
    average.pressure * 0.8 +
    Math.min(120, sim.departures * 12);

  return Math.round(clamp(1000 - penalty, 0, 1000));
}

export function isCleared(sim) {
  const current = counts(sim);
  const level = sim.level;

  return (
    current.ever <= Math.floor(current.N * level.maxInfectedRatio) &&
    current.D <= level.maxDeaths &&
    sim.overloadDays <= level.maxOverloadDays &&
    sim.workforce >= level.minWorkforce
  );
}
