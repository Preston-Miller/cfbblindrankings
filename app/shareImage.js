// Renders the user's Top 25 as a 1080x1350 PNG (5x5 grid) for sharing.

const WIDTH = 1080;
const HEIGHT = 1350;
const GOLD = "#c89211";
const FONT = 'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

function loadImage(url) {
  return new Promise(resolve => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    // Separate cache entry from the page's non-CORS copies so the canvas isn't tainted
    img.src = `${url}${url.includes("?") ? "&" : "?"}share=1`;
  });
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

export async function renderRankingsImage(rankedTeams) {
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");

  const logos = await Promise.all(rankedTeams.map(team => loadImage(team?.logoUrl)));

  // Background
  const bg = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  bg.addColorStop(0, "#130c0e");
  bg.addColorStop(1, "#2a1a1f");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Header
  ctx.textAlign = "center";
  ctx.fillStyle = GOLD;
  ctx.font = `800 64px ${FONT}`;
  ctx.fillText("MY CFB TOP 25", WIDTH / 2, 112);
  ctx.fillStyle = "rgba(248, 248, 248, 0.7)";
  ctx.font = `500 28px ${FONT}`;
  const date = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  ctx.fillText(`Blind resume rankings · ${date}`, WIDTH / 2, 160);

  // Grid
  const cols = 5;
  const gap = 12;
  const left = 40;
  const top = 200;
  const cellW = (WIDTH - left * 2 - gap * (cols - 1)) / cols;
  const cellH = 200;

  rankedTeams.slice(0, 25).forEach((team, idx) => {
    const x = left + (idx % cols) * (cellW + gap);
    const y = top + Math.floor(idx / cols) * (cellH + gap);

    roundedRect(ctx, x, y, cellW, cellH, 16);
    ctx.fillStyle = team ? "rgba(255, 255, 255, 0.06)" : "rgba(255, 255, 255, 0.02)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = team ? "rgba(200, 146, 17, 0.45)" : "rgba(200, 146, 17, 0.2)";
    ctx.setLineDash(team ? [] : [8, 8]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Rank
    ctx.textAlign = "left";
    ctx.fillStyle = GOLD;
    ctx.font = `800 30px ${FONT}`;
    ctx.fillText(`${idx + 1}`, x + 14, y + 40);

    if (!team) return;

    // Record
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(248, 248, 248, 0.75)";
    ctx.font = `600 22px ${FONT}`;
    ctx.fillText(`${team.wins}-${team.losses}`, x + cellW - 14, y + 38);

    // Logo
    const logo = logos[idx];
    if (logo) {
      const size = 92;
      ctx.drawImage(logo, x + (cellW - size) / 2, y + 52, size, size);
    }

    // Name
    ctx.textAlign = "center";
    ctx.fillStyle = "#f8f8f8";
    ctx.font = `700 21px ${FONT}`;
    ctx.fillText(fitText(ctx, team.teamName, cellW - 20), x + cellW / 2, logo ? y + 178 : y + 110);
  });

  // Footer
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(248, 248, 248, 0.55)";
  ctx.font = `600 26px ${FONT}`;
  ctx.fillText(window.location.host, WIDTH / 2, HEIGHT - 40);

  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("Failed to render image"))), "image/png");
  });
}
