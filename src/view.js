// File: src/view.js
import { CONFIG, REGIONS, counts } from "./model.js";

const COLORS = {
  S: "#2563eb",
  E: "#d69418",
  I: "#df3655",
  R: "#00a17d",
  D: "#8090a3",
};

function prepare(canvas, height) {
  const width = Math.max(240, canvas.clientWidth);
  const scale = Math.min(window.devicePixelRatio || 1, 2);

  canvas.style.height = `${height}px`;

  const pixelWidth = Math.round(width * scale);
  const pixelHeight = Math.round(height * scale);

  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }

  const ctx = canvas.getContext("2d");

  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, width, height);

  return {
    ctx,
    width,
    height,
  };
}

export function drawMap(canvas, sim, selectedRegion) {
  const height = canvas.clientWidth < 500 ? 250 : 310;
  const { ctx, width } = prepare(canvas, height);

  const cellWidth = width / 4;
  const cellHeight = height / 2;

  const point = (region, x, y) => {
    return {
      x: (region % 4) * cellWidth + 8 + x * (cellWidth - 16),
      y: Math.floor(region / 4) * cellHeight + 40 + y * (cellHeight - 50),
    };
  };

  for (let region = 0; region < REGIONS.length; region += 1) {
    const x = (region % 4) * cellWidth;
    const y = Math.floor(region / 4) * cellHeight;
    const current = counts(sim, region);

    ctx.fillStyle = region === selectedRegion ? "#edf3ff" : "#f7f9fc";

    ctx.fillRect(x + 3, y + 3, cellWidth - 6, cellHeight - 6);

    ctx.strokeStyle = region === selectedRegion ? "#155eef" : "#dbe4ef";

    ctx.lineWidth = region === selectedRegion ? 2 : 1;
    ctx.strokeRect(x + 3, y + 3, cellWidth - 6, cellHeight - 6);

    ctx.textAlign = "left";
    ctx.font = "bold 12px system-ui, sans-serif";
    ctx.fillStyle = "#183047";
    ctx.fillText(REGIONS[region], x + 9, y + 19);

    ctx.font = "10px system-ui, sans-serif";
    ctx.fillStyle = "#64748b";
    ctx.fillText(`感染中 ${current.E + current.I}`, x + 9, y + 33);
  }

  ctx.strokeStyle = "rgba(223, 54, 85, 0.35)";
  ctx.lineWidth = 1;

  for (const flash of sim.flashes) {
    const from = point(flash.region, flash.x1, flash.y1);
    const to = point(flash.region, flash.x2, flash.y2);

    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  }

  const radius = width < 500 ? 2 : 2.7;

  for (const agent of sim.agents) {
    const position = point(agent.region, agent.x, agent.y);

    ctx.fillStyle = COLORS[agent.state];
    ctx.strokeStyle = COLORS[agent.state];
    ctx.lineWidth = 1;

    if (agent.state === "D") {
      ctx.beginPath();
      ctx.moveTo(position.x - 2, position.y - 2);
      ctx.lineTo(position.x + 2, position.y + 2);
      ctx.moveTo(position.x + 2, position.y - 2);
      ctx.lineTo(position.x - 2, position.y + 2);
      ctx.stroke();
      continue;
    }

    ctx.beginPath();
    ctx.arc(
      position.x,
      position.y,
      agent.severe ? radius + 1.2 : radius,
      0,
      Math.PI * 2,
    );
    ctx.fill();

    if (agent.vaccineAt <= sim.day) {
      ctx.strokeStyle = "#155eef";
      ctx.beginPath();
      ctx.arc(position.x, position.y, radius + 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (agent.isolatedUntil > sim.day) {
      ctx.strokeStyle = "#7c3aed";
      ctx.strokeRect(
        position.x - radius - 2,
        position.y - radius - 2,
        radius * 2 + 4,
        radius * 2 + 4,
      );
    }
  }
}

export function drawChart(canvas, sim, baseline) {
  const { ctx, width, height } = prepare(canvas, 170);

  const left = 36;
  const right = 12;
  const top = 12;
  const bottom = 30;
  const population = sim.agents.length;

  const x = (day) => {
    return left + (day / CONFIG.days) * (width - left - right);
  };

  const y = (value) => {
    return top + (1 - value / population) * (height - top - bottom);
  };

  ctx.font = "11px system-ui, sans-serif";

  for (const value of [0, population / 2, population]) {
    ctx.strokeStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.moveTo(left, y(value));
    ctx.lineTo(width - right, y(value));
    ctx.stroke();

    ctx.fillStyle = "#64748b";
    ctx.textAlign = "right";
    ctx.fillText(String(value), left - 6, y(value) + 4);
  }

  for (const day of [0, 20, 40, 60]) {
    ctx.fillStyle = "#64748b";
    ctx.textAlign = "center";
    ctx.fillText(`${day}日`, x(day), height - 8);
  }

  function line(history, color, dashed) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.setLineDash(dashed ? [5, 4] : []);
    ctx.beginPath();

    history.forEach((entry, index) => {
      if (index === 0) {
        ctx.moveTo(x(entry.day), y(entry.infected));
      } else {
        ctx.lineTo(x(entry.day), y(entry.infected));
      }
    });

    ctx.stroke();
    ctx.setLineDash([]);
  }

  line(baseline.history, "#94a3b8", true);
  line(sim.history, "#df3655", false);
}

export function regionFromPointer(canvas, event) {
  const rect = canvas.getBoundingClientRect();

  const column = Math.min(
    3,
    Math.max(0, Math.floor(((event.clientX - rect.left) / rect.width) * 4)),
  );

  const row = Math.min(
    1,
    Math.max(0, Math.floor(((event.clientY - rect.top) / rect.height) * 2)),
  );

  return row * 4 + column;
}
