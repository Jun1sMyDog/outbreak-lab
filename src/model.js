// File: src/model.js
export const CONFIG = Object.freeze({
  days: 60,
  dt: 0.05,
  daysPerSecond: 1,
  peoplePerRegion: 24,
  initialPoints: 115,
  dailyPoints: 1,
  baseCapacity: 8,
  contactRadius: 0.16,
  transmissionRate: 0.65,
  travelRate: 0.025,
  vaccineDelay: 6,
  vaccineSusceptibility: 0.5,
  vaccineSeverity: 0.55,
  testDelay: 1,
  isolationDays: 6,
  defaultSeed: 12345,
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

const LINKS = [[1], [0, 2], [1, 3], [2, 4], [3, 5, 6], [4, 7], [4, 7], [5, 6]];

export const POLICIES = [
  {
    id: "mask",
    name: "マスク",
    cost: 8,
    days: 16,
    text: "16日間、接触時の感染成立を減らす。",
  },
  {
    id: "vent",
    name: "換気改善",
    cost: 18,
    text: "この地域の感染成立を終了まで減らす。",
  },
  {
    id: "test",
    name: "検査・接触削減",
    cost: 12,
    text: "最大12人を検査。翌日に結果、陽性者は6日間接触を削減。",
  },
  {
    id: "vaccine",
    name: "ワクチン",
    cost: 20,
    text: "Sを最大12人接種。6日後から感染・重症化リスクを下げる。",
  },
  {
    id: "treat",
    name: "治療体制",
    cost: 16,
    days: 18,
    text: "18日間、地域内の感染者を治療対象にし、死亡リスクを下げる。",
  },
  {
    id: "limit",
    name: "接触削減",
    cost: 10,
    days: 8,
    text: "8日間、接触・移動を削減。活動指標も低下。",
  },
  {
    id: "beds",
    name: "医療増強〈全国〉",
    cost: 28,
    text: "全国の重症対応枠を4増やす。最大3回。",
  },
];

// 教育用の再現可能な乱数。
// 時刻・個人・用途を分け、対策の有無で乱数列がずれにくくする。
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

function newRegionPolicy() {
  return {
    maskUntil: 0,
    vent: false,
    treatUntil: 0,
    limitUntil: 0,
    nextTestAt: 0,
    nextVaccineAt: 0,
  };
}

export function createSimulation(seed = CONFIG.defaultSeed) {
  const agents = [];
  const initialCases = new Set([48, 49, 50, 51, 72, 96, 97, 168]);

  for (let id = 0; id < REGIONS.length * CONFIG.peoplePerRegion; id += 1) {
    const infected = initialCases.has(id);
    const highRisk = random(seed, 0, id, 1) < 0.25;
    const phaseX = random(seed, 0, id, 2) * Math.PI * 2;
    const phaseY = random(seed, 0, id, 3) * Math.PI * 2;

    agents.push({
      id,
      region: Math.floor(id / CONFIG.peoplePerRegion),
      state: infected ? "I" : "S",
      since: 0,
      everInfected: infected,
      highRisk,
      phaseX,
      phaseY,
      motion: 0,
      speed: 0.55 + random(seed, 0, id, 4) * 0.8,
      x: 0.5 + Math.sin(phaseX) * 0.43,
      y: 0.5 + Math.sin(phaseY) * 0.4,
      latentDays: 1.5 + random(seed, 0, id, 5),
      infectiousDays: 6 + random(seed, 0, id, 6) * 2,
      severe: infected && random(seed, 0, id, 7) < (highRisk ? 0.3 : 0.12),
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
    day: 0,
    tick: 0,
    agents,
    policies: REGIONS.map(newRegionPolicy),
    points: CONFIG.initialPoints,
    capacity: CONFIG.baseCapacity,
    upgrades: 0,
    activitySum: 0,
    peakNeed: 0,
    history: [],
    flashes: [],
    log: [],
  };

  record(sim);
  return sim;
}

export function counts(sim, region = -1) {
  const result = {
    N: 0,
    S: 0,
    E: 0,
    I: 0,
    R: 0,
    D: 0,
    ever: 0,
    severe: 0,
    isolated: 0,
  };

  for (const agent of sim.agents) {
    if (region !== -1 && agent.region !== region) {
      continue;
    }

    result.N += 1;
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

function candidates(sim, region, type) {
  return sim.agents.filter((agent) => {
    if (agent.region !== region) {
      return false;
    }

    if (type === "vaccine") {
      return agent.state === "S" && agent.vaccineAt === Infinity;
    }

    return (
      agent.state !== "D" &&
      agent.testDue === Infinity &&
      agent.isolatedUntil <= sim.day
    );
  });
}

export function policyStatus(sim, id, region) {
  const card = POLICIES.find((item) => {
    return item.id === id;
  });

  const policy = sim.policies[region];

  if (!card) {
    return "カードがありません";
  }

  if (sim.points < card.cost) {
    return "ポイント不足";
  }

  const timers = {
    mask: "maskUntil",
    treat: "treatUntil",
    limit: "limitUntil",
  };

  if (timers[id] && policy[timers[id]] > sim.day) {
    const remaining = Math.ceil(policy[timers[id]] - sim.day);
    return `実施中・あと${remaining}日`;
  }

  if (id === "vent" && policy.vent) {
    return "導入済み";
  }

  if (id === "beds" && sim.upgrades >= 3) {
    return "増強済み";
  }

  if (id === "test" || id === "vaccine") {
    const next = id === "test" ? policy.nextTestAt : policy.nextVaccineAt;

    if (next > sim.day) {
      return "次回準備中";
    }

    if (candidates(sim, region, id).length === 0) {
      return "対象者なし";
    }
  }

  return "";
}

export function applyPolicy(sim, id, region) {
  const reason = policyStatus(sim, id, region);

  if (reason) {
    return false;
  }

  const card = POLICIES.find((item) => {
    return item.id === id;
  });

  const policy = sim.policies[region];

  if (id === "mask") {
    policy.maskUntil = sim.day + card.days;
  } else if (id === "vent") {
    policy.vent = true;
  } else if (id === "treat") {
    policy.treatUntil = sim.day + card.days;

    for (const agent of sim.agents) {
      if (agent.region === region && agent.state === "I") {
        agent.treated = true;
      }
    }
  } else if (id === "limit") {
    policy.limitUntil = sim.day + card.days;
  } else if (id === "beds") {
    sim.capacity += 4;
    sim.upgrades += 1;
  } else {
    const selected = candidates(sim, region, id);

    selected.sort((a, b) => {
      return (
        random(sim.seed, sim.tick, a.id, 40) -
        random(sim.seed, sim.tick, b.id, 40)
      );
    });

    for (const agent of selected.slice(0, 12)) {
      if (id === "vaccine") {
        agent.vaccineAt = sim.day + CONFIG.vaccineDelay;
      } else {
        let positiveProbability = 0.01;

        if (agent.state === "I") {
          positiveProbability = 0.85;
        } else if (agent.state === "E") {
          positiveProbability = 0.25;
        }

        agent.testDue = sim.day + CONFIG.testDelay;
        agent.testPositive =
          random(sim.seed, sim.tick, agent.id, 41) < positiveProbability;
      }
    }

    if (id === "test") {
      policy.nextTestAt = sim.day + 2;
    } else {
      policy.nextVaccineAt = sim.day + 2;
    }
  }

  sim.points -= card.cost;

  const target = id === "beds" ? "全国" : REGIONS[region];

  sim.log.unshift(`${sim.day.toFixed(1)}日 ${target}：${card.name}`);

  sim.log = sim.log.slice(0, 4);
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
  const eventFactor = sim.day >= 18 && sim.day < 28 ? 1.3 : 1;

  sim.points += CONFIG.dailyPoints * dt;

  // 検査結果、移動、位置を更新する。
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
    let policy = sim.policies[agent.region];

    if (
      !isolated &&
      random(sim.seed, sim.tick, agent.id, 10) <
        CONFIG.travelRate * dt * eventFactor
    ) {
      const links = LINKS[agent.region];

      const index = Math.floor(
        random(sim.seed, sim.tick, agent.id, 11) * links.length,
      );

      const destination = links[index];
      const destinationPolicy = sim.policies[destination];

      const restricted =
        policy.limitUntil > sim.day || destinationPolicy.limitUntil > sim.day;

      if (!restricted || random(sim.seed, sim.tick, agent.id, 12) < 0.15) {
        agent.region = destination;
        policy = sim.policies[destination];
      }
    }

    const mobility = isolated ? 0.05 : policy.limitUntil > sim.day ? 0.45 : 1;

    agent.motion += dt * agent.speed * mobility;
    agent.x = 0.5 + Math.sin(agent.phaseX + agent.motion) * 0.43;
    agent.y = 0.5 + Math.sin(agent.phaseY + agent.motion * 0.81) * 0.4;

    if (agent.state === "I" && policy.treatUntil > sim.day) {
      agent.treated = true;
    }
  }

  // 重症者への医療資源の充足率を簡略化して計算する。
  const need = counts(sim).severe;
  const careCoverage = need > 0 ? Math.min(1, sim.capacity / need) : 1;

  sim.peakNeed = Math.max(sim.peakNeed, need);

  for (const agent of sim.agents) {
    if (agent.state === "E") {
      if (sim.day - agent.since >= agent.latentDays) {
        agent.state = "I";
        agent.since = sim.day;
        agent.careDays = 0;

        let severeProbability = agent.highRisk ? 0.3 : 0.12;

        if (agent.protectedAtInfection) {
          severeProbability *= CONFIG.vaccineSeverity;
        }

        agent.severe = random(sim.seed, 0, agent.id, 7) < severeProbability;

        if (sim.policies[agent.region].treatUntil > sim.day) {
          agent.treated = true;
        }
      }
    } else if (agent.state === "I") {
      if (agent.severe) {
        agent.careDays += dt * careCoverage;
      }

      if (sim.day - agent.since >= agent.infectiousDays) {
        let deathProbability = 0;

        if (agent.severe) {
          const coverage = Math.min(1, agent.careDays / agent.infectiousDays);

          deathProbability =
            (agent.highRisk ? 0.12 : 0.07) + 0.25 * (1 - coverage);

          if (agent.treated) {
            deathProbability *= 0.5;
          }
        }

        const died = random(sim.seed, 0, agent.id, 60) < deathProbability;

        agent.state = died ? "D" : "R";
        agent.since = sim.day;
        agent.severe = false;
      }
    }
  }

  // 同じ地方の近距離接触から感染を判定する。
  // 新しい感染はまとめて反映し、同じステップ内の連鎖を防ぐ。
  const groups = REGIONS.map(() => []);
  const exposed = new Set();

  for (const agent of sim.agents) {
    if (agent.state !== "D") {
      groups[agent.region].push(agent);
    }
  }

  for (let region = 0; region < groups.length; region += 1) {
    const group = groups[region];
    const policy = sim.policies[region];

    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        const a = group[i];
        const b = group[j];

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

        let factor = eventFactor;

        if (policy.maskUntil > sim.day) {
          factor *= 0.6;
        }

        if (policy.vent) {
          factor *= 0.65;
        }

        if (policy.limitUntil > sim.day) {
          factor *= 0.45;
        }

        if (source.isolatedUntil > sim.day || target.isolatedUntil > sim.day) {
          factor *= 0.08;
        }

        if (target.vaccineAt <= sim.day) {
          factor *= CONFIG.vaccineSusceptibility;
        }

        const probability =
          1 - Math.exp(-CONFIG.transmissionRate * factor * dt);

        const pairId =
          Math.min(a.id, b.id) * sim.agents.length + Math.max(a.id, b.id);

        if (random(sim.seed, sim.tick, pairId, 80) < probability) {
          exposed.add(target.id);

          sim.flashes.push({
            region,
            x1: source.x,
            y1: source.y,
            x2: target.x,
            y2: target.y,
            until: sim.day + 0.7,
          });
        }
      }
    }
  }

  for (const id of exposed) {
    const agent = sim.agents[id];

    agent.protectedAtInfection = agent.vaccineAt <= sim.day;

    agent.state = "E";
    agent.since = sim.day;
    agent.everInfected = true;
  }

  sim.flashes = sim.flashes.filter((flash) => {
    return flash.until > sim.day;
  });

  // 架空の活動指標。GDPや厚生を予測する値ではない。
  let activity = 0;

  for (const agent of sim.agents) {
    if (agent.state === "D") {
      continue;
    }

    let value = agent.severe ? 0.1 : 1;

    if (agent.isolatedUntil > sim.day) {
      value *= 0.35;
    }

    if (sim.policies[agent.region].limitUntil > sim.day) {
      value *= 0.55;
    }

    activity += value;
  }

  sim.activitySum += (activity / sim.agents.length) * dt;

  if (Math.floor(sim.day) > Math.floor(previousDay) || sim.day >= CONFIG.days) {
    record(sim);
  }
}

export function activityAverage(sim) {
  return sim.day > 0 ? sim.activitySum / sim.day : 1;
}

export function score(sim) {
  const current = counts(sim);
  const survival = 1 - current.D / current.N;
  const neverInfected = 1 - current.ever / current.N;

  return Math.round(
    600 * survival + 250 * neverInfected + 150 * activityAverage(sim),
  );
}
