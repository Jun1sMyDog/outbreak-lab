// File: src/model.js
export const CONFIG = Object.freeze({
  days: 60,
  dt: 0.05,
  daysPerSecond: 1,
  defaultSeed: 12345,
  contactRadius: 0.065,
  vaccineDelay: 6,
  vaccineSusceptibility: 0.5,
  vaccineSeverity: 0.55,
  isolationDays: 6,
});

export const REGIONS = [
  "北海道",
  "東北",
  "関東",
  "中部",
  "近畿",
  "中国",
  "四国",
  "九州",
];

export const POLICIES = [
  {
    id: "mask",
    name: "マスク対策",
    cost: 18,
  },
  {
    id: "test",
    name: "検査・接触削減",
    cost: 15,
  },
  {
    id: "vaccine",
    name: "ワクチン接種",
    cost: 28,
  },
  {
    id: "care",
    name: "医療応援",
    cost: 28,
  },
];

const BASE_LEVEL = {
  population: 120,
  initialI: 3,
  initialE: 0,
  points: 90,
  income: 0.6,
  transmissionRate: 0.4,
  testDelay: 1,
  testSensitivityI: 0.85,
  testSensitivityE: 0.25,
  capacity: 6,
  severityMultiplier: 1,
  maxInfectedRatio: 0.65,
  maxDeaths: 4,
  event: null,
};

export const LEVELS = [
  {
    ...BASE_LEVEL,
    name: "Lv.1 はじめの流行",
    description: "マスクと検査の2枚で、感染の連鎖を抑えよう。",
    hint: "まずは早めの対策。検査結果は翌日に届きます。",
    population: 100,
    maxInfectedRatio: 0.7,
    maxDeaths: 3,
    cards: ["mask", "test"],
  },
  {
    ...BASE_LEVEL,
    name: "Lv.2 交流イベント",
    description: "交流イベントの前に準備。ワクチンが使えます。",
    hint: "ワクチンは6日後から。イベント前の準備が重要です。",
    cards: ["mask", "test", "vaccine"],
    event: {
      start: 18,
      end: 28,
      name: "交流イベント",
      text: "接触機会が増加",
      contactFactor: 1.6,
    },
  },
  {
    ...BASE_LEVEL,
    name: "Lv.3 結果を待つ間に",
    description: "Eが多い状態から開始。検査結果には2日かかります。",
    hint: "見えているEも、検査では見逃すことがあります。",
    initialE: 8,
    testDelay: 2,
    testSensitivityE: 0.15,
    cards: ["mask", "test", "vaccine"],
  },
  {
    ...BASE_LEVEL,
    name: "Lv.4 医療を守れ",
    description: "対応枠が少ない地域。途中で医療人員が不足します。",
    hint: "感染予防に加え、重症者数と対応枠を確認しましょう。",
    initialI: 5,
    initialE: 3,
    capacity: 4,
    maxInfectedRatio: 0.7,
    cards: ["mask", "test", "care"],
    event: {
      start: 20,
      end: 35,
      name: "医療人員不足",
      text: "重症対応枠が2減少",
      capacityLoss: 2,
    },
  },
];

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

export function activeEvent(sim) {
  const event = sim.level.event;

  if (event && sim.day >= event.start && sim.day < event.end) {
    return event;
  }

  return null;
}

export function effectiveCapacity(sim) {
  const event = activeEvent(sim);
  const loss = event ? event.capacityLoss || 0 : 0;

  return Math.max(1, sim.capacity - loss);
}

export function goalText(level) {
  const limit = Math.floor(level.population * level.maxInfectedRatio);

  return `累計感染${limit}人以下・死亡${level.maxDeaths}人以下`;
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
    points: level.points,
    capacity: level.capacity,
    careUpgrades: 0,
    maskUntil: 0,
    nextTestAt: 0,
    nextVaccineAt: 0,
    activitySum: 0,
    peakNeed: 0,
    history: [],
    flashes: [],
    log: [],
  };

  record(sim);
  return sim;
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
  };

  for (const agent of sim.agents) {
    result[agent.state] += 1;

    if (agent.everInfected) {
      result.ever += 1;
    }

    if (agent.state === "I" && agent.severe) {
      result.severe += 1;
    }
  }

  return result;
}

function record(sim) {
  const current = counts(sim);

  sim.history.push({
    day: sim.day,
    infected: current.E + current.I,
  });
}

function candidates(sim, id) {
  return sim.agents.filter((agent) => {
    if (id === "vaccine") {
      return agent.state === "S" && agent.vaccineAt === Infinity;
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
    return "このレベルでは使用しません";
  }

  if (id === "mask" && sim.maskUntil > sim.day) {
    return `実施中・あと${Math.ceil(sim.maskUntil - sim.day)}日`;
  }

  if (id === "care" && sim.careUpgrades >= 2) {
    return "増強済み";
  }

  if (id === "test" || id === "vaccine") {
    const next = id === "test" ? sim.nextTestAt : sim.nextVaccineAt;

    if (next > sim.day) {
      return "次回準備中";
    }

    if (candidates(sim, id).length === 0) {
      return "対象者なし";
    }
  }

  if (sim.points < card.cost) {
    return "ポイント不足";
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

  if (id === "mask") {
    sim.maskUntil = sim.day + 14;
  } else if (id === "care") {
    sim.capacity += 4;
    sim.careUpgrades += 1;
  } else {
    const selected = candidates(sim, id);

    selected.sort((a, b) => {
      return (
        random(sim.seed, sim.tick, a.id, 30) -
        random(sim.seed, sim.tick, b.id, 30)
      );
    });

    const number = Math.ceil(sim.agents.length * (id === "test" ? 0.3 : 0.32));

    for (const agent of selected.slice(0, number)) {
      if (id === "vaccine") {
        agent.vaccineAt = sim.day + CONFIG.vaccineDelay;
      } else {
        let probability = 0.01;

        if (agent.state === "I") {
          probability = sim.level.testSensitivityI;
        } else if (agent.state === "E") {
          probability = sim.level.testSensitivityE;
        }

        agent.testDue = sim.day + sim.level.testDelay;
        agent.testPositive =
          random(sim.seed, sim.tick, agent.id, 31) < probability;
      }
    }

    if (id === "test") {
      sim.nextTestAt = sim.day + 2;
    } else {
      sim.nextVaccineAt = sim.day + 2;
    }
  }

  sim.points -= card.cost;
  sim.log.unshift(`${sim.day.toFixed(1)}日：${card.name}`);
  sim.log = sim.log.slice(0, 2);

  return true;
}

export function step(sim) {
  if (sim.day >= CONFIG.days) {
    return;
  }

  const previousDay = sim.day;

  sim.tick += 1;
  sim.day = Math.min(CONFIG.days, sim.tick * CONFIG.dt);

  const dt = sim.day - previousDay;
  const event = activeEvent(sim);
  const contactFactor = event ? event.contactFactor || 1 : 1;

  sim.points += sim.level.income * dt;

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
    const mobility = isolated ? 0.08 : 1;

    agent.x += agent.vx * dt * mobility;
    agent.y += agent.vy * dt * mobility;

    if (agent.x < 0.025 || agent.x > 0.975) {
      agent.vx *= -1;
      agent.x = Math.max(0.025, Math.min(0.975, agent.x));
    }

    if (agent.y < 0.025 || agent.y > 0.975) {
      agent.vy *= -1;
      agent.y = Math.max(0.025, Math.min(0.975, agent.y));
    }
  }

  const need = counts(sim).severe;
  const coverage = need > 0 ? Math.min(1, effectiveCapacity(sim) / need) : 1;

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
        agent.careDays += dt * coverage;
      }

      if (sim.day - agent.since >= agent.infectiousDays) {
        let deathProbability = 0;

        if (agent.severe) {
          const care = Math.min(1, agent.careDays / agent.infectiousDays);

          deathProbability = (agent.highRisk ? 0.12 : 0.07) + 0.25 * (1 - care);
        }

        agent.state =
          random(sim.seed, 0, agent.id, 60) < deathProbability ? "D" : "R";

        agent.severe = false;
        agent.since = sim.day;
      }
    }
  }

  const exposed = new Set();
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

      let factor = contactFactor;

      if (sim.maskUntil > sim.day) {
        factor *= 0.48;
      }

      if (source.isolatedUntil > sim.day || target.isolatedUntil > sim.day) {
        factor *= 0.08;
      }

      if (target.vaccineAt <= sim.day) {
        factor *= CONFIG.vaccineSusceptibility;
      }

      const probability =
        1 - Math.exp(-sim.level.transmissionRate * factor * dt);

      const pairId = i * agents.length + j;

      if (random(sim.seed, sim.tick, pairId, 80) < probability) {
        exposed.add(target.id);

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

  for (const id of exposed) {
    const agent = agents[id];

    agent.protectedAtInfection = agent.vaccineAt <= sim.day;

    agent.state = "E";
    agent.since = sim.day;
    agent.everInfected = true;
  }

  sim.flashes = sim.flashes.filter((flash) => {
    return flash.until > sim.day;
  });

  let activity = 0;

  for (const agent of agents) {
    if (agent.state === "D") {
      continue;
    }

    let value = agent.severe ? 0.1 : 1;

    if (agent.isolatedUntil > sim.day) {
      value *= 0.35;
    }

    activity += value;
  }

  sim.activitySum += (activity / agents.length) * dt;

  if (Math.floor(sim.day) > Math.floor(previousDay) || sim.day >= CONFIG.days) {
    record(sim);
  }
}

export function activityAverage(sim) {
  return sim.day > 0 ? sim.activitySum / sim.day : 1;
}

export function score(sim) {
  const current = counts(sim);

  return Math.round(
    600 * (1 - current.D / current.N) +
      250 * (1 - current.ever / current.N) +
      150 * activityAverage(sim),
  );
}

export function isCleared(sim) {
  const current = counts(sim);

  return (
    current.ever <= Math.floor(current.N * sim.level.maxInfectedRatio) &&
    current.D <= sim.level.maxDeaths
  );
}
