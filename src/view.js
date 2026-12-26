// File: src/view.js
import { CONFIG } from "./model.js";

const COLORS = {
  S: "#2563eb",
  E: "#d69418",
  I: "#df3655",
  R: "#00a17d",
  D: "#8090a3",
};

function prepare(canvas) {
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, rect.width);
  const height = Math.max(1, rect.height);
  const scale = Math.min(window.devicePixelRatio || 1, 2);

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

export function drawMap(canvas, sim, regionName) {
  const { ctx, width, height } = prepare(canvas);
  const padding = 10;

  const x = (value) => {
    return padding + value * Math.max(1, width - padding * 2);
  };

  const y = (value) => {
    return padding + value * Math.max(1, height - padding * 2);
  };

  ctx.fillStyle = "#f2f6fb";
  ctx.fillRect(0, 0, width, height);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `bold ${Math.min(70, width / 7)}px system-ui, sans-serif`;
  ctx.fillStyle = "rgba(45, 85, 135, 0.06)";
  ctx.fillText(regionName, width / 2, height / 2);

  ctx.strokeStyle = "rgba(223, 54, 85, 0.35)";
  ctx.lineWidth = 1;

  for (const flash of sim.flashes) {
    ctx.beginPath();
    ctx.moveTo(x(flash.x1), y(flash.y1));
    ctx.lineTo(x(flash.x2), y(flash.y2));
    ctx.stroke();
  }

  const radius = Math.max(
    2,
    Math.min(4.5, Math.sqrt((width * height) / sim.agents.length) * 0.075),
  );

  for (const agent of sim.agents) {
    const px = x(agent.x);
    const py = y(agent.y);

    ctx.fillStyle = COLORS[agent.state];
    ctx.strokeStyle = COLORS[agent.state];
    ctx.lineWidth = 1;

    if (agent.state === "D") {
      ctx.beginPath();
      ctx.moveTo(px - 2.5, py - 2.5);
      ctx.lineTo(px + 2.5, py + 2.5);
      ctx.moveTo(px + 2.5, py - 2.5);
      ctx.lineTo(px - 2.5, py + 2.5);
      ctx.stroke();
      continue;
    }

    const size = agent.severe ? radius * 1.45 : radius;

    ctx.beginPath();
    ctx.arc(px, py, size, 0, Math.PI * 2);
    ctx.fill();

    if (agent.vaccineAt <= sim.day) {
      ctx.strokeStyle = "#155eef";
      ctx.beginPath();
      ctx.arc(px, py, size + 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (agent.isolatedUntil > sim.day) {
      ctx.strokeStyle = "#7c3aed";
      ctx.strokeRect(
        px - size - 2.5,
        py - size - 2.5,
        size * 2 + 5,
        size * 2 + 5,
      );
    }
  }

  ctx.textBaseline = "alphabetic";
}

export function drawChart(canvas, sim, baseline) {
  const { ctx, width, height } = prepare(canvas);

  const left = 28;
  const right = 8;
  const top = 7;
  const bottom = 18;
  const population = sim.agents.length;
  const plotHeight = Math.max(1, height - top - bottom);

  const x = (day) => {
    return left + (day / CONFIG.days) * Math.max(1, width - left - right);
  };

  const y = (value) => {
    return top + (1 - value / population) * plotHeight;
  };

  ctx.font = "9px system-ui, sans-serif";

  for (const value of [0, population]) {
    ctx.strokeStyle = "#e2e8f0";
    ctx.beginPath();
    ctx.moveTo(left, y(value));
    ctx.lineTo(width - right, y(value));
    ctx.stroke();

    ctx.fillStyle = "#64748b";
    ctx.textAlign = "right";
    ctx.fillText(String(value), left - 5, y(value) + 3);
  }

  for (const day of [0, 20, 40, 60]) {
    ctx.fillStyle = "#64748b";
    ctx.textAlign = "center";
    ctx.fillText(`${day}日`, x(day), height - 4);
  }

  function line(history, color, dashed) {
    ctx.strokeStyle = color;
    ctx.lineWidth = dashed ? 1.8 : 2.5;
    ctx.setLineDash(dashed ? [4, 3] : []);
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
  line(sim.history, "#2563eb", false);
}
