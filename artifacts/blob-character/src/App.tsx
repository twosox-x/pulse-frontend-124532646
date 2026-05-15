import { useEffect, useRef } from "react";

function dist(x1: number, y1: number, x2: number, y2: number) {
  return Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

// Smooth catmull-rom spline through points, returns path on ctx
function smoothBlobPath(
  ctx: CanvasRenderingContext2D,
  pts: { x: number; y: number }[]
) {
  const n = pts.length;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    if (i === 0) ctx.moveTo(p1.x, p1.y);
    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
  }
  ctx.closePath();
}

function getBlobPoints(
  cx: number,
  cy: number,
  baseRadius: number,
  jelloAmp: number,
  jelloAngle: number,
  time: number,
  N = 64
) {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const wobble =
      Math.sin(a * 3 + time * 1.4) * 5 +
      Math.sin(a * 5 - time * 0.9) * 3 +
      Math.sin(a * 7 + time * 2.2) * 1.5 +
      Math.sin(a * 2 - time * 0.5) * 4;
    const jello = jelloAmp * Math.cos(2 * (a - jelloAngle));
    const r = baseRadius + wobble + jello;
    pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
  }
  return pts;
}

function drawBubbleBlob(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  jelloAmp: number,
  jelloAngle: number,
  time: number,
  outerColor: string,
  midColor: string,
  rimColor: string,
  N = 64
) {
  const pts = getBlobPoints(cx, cy, radius, jelloAmp, jelloAngle, time, N);

  ctx.save();
  smoothBlobPath(ctx, pts);
  ctx.clip();

  // Bubble radial gradient: transparent core → color rim
  const off = radius * 0.12;
  const grd = ctx.createRadialGradient(
    cx - off, cy - off * 1.2, radius * 0.01,
    cx, cy, radius * 1.18
  );
  grd.addColorStop(0.0, "rgba(0,0,0,0)");
  grd.addColorStop(0.45, "rgba(0,0,0,0)");
  grd.addColorStop(0.62, outerColor);
  grd.addColorStop(0.78, midColor);
  grd.addColorStop(0.90, rimColor);
  grd.addColorStop(0.98, outerColor);
  grd.addColorStop(1.0, "rgba(0,0,0,0)");

  ctx.fillStyle = grd;
  ctx.fillRect(cx - radius * 1.3, cy - radius * 1.3, radius * 2.6, radius * 2.6);

  // Inner highlight shimmer
  const hl = ctx.createRadialGradient(
    cx - off * 2, cy - off * 2.5, 0,
    cx - off * 2, cy - off * 2.5, radius * 0.55
  );
  hl.addColorStop(0, "rgba(255,255,255,0.12)");
  hl.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = hl;
  ctx.fillRect(cx - radius * 1.3, cy - radius * 1.3, radius * 2.6, radius * 2.6);

  ctx.restore();

  // Rim glow stroke
  ctx.save();
  smoothBlobPath(ctx, pts);
  ctx.strokeStyle = rimColor;
  ctx.lineWidth = 1.8;
  ctx.globalAlpha = 0.55;
  ctx.stroke();
  ctx.restore();
}

function drawConnection(
  ctx: CanvasRenderingContext2D,
  x1: number, y1: number, r1: number,
  x2: number, y2: number, r2: number,
  color: string
) {
  const d = dist(x1, y1, x2, y2);
  const maxD = r1 + r2 * 2.2;
  if (d >= maxD) return;

  const t = clamp(1 - d / maxD, 0, 1);
  const neckW1 = r1 * 0.55 * t;
  const neckW2 = r2 * 0.65 * t;

  const angle = Math.atan2(y2 - y1, x2 - x1);
  const perp = angle + Math.PI / 2;

  const cx1 = x1 + Math.cos(angle) * (r1 * 0.75);
  const cy1 = y1 + Math.sin(angle) * (r1 * 0.75);
  const cx2 = x2 - Math.cos(angle) * (r2 * 0.6);
  const cy2 = y2 - Math.sin(angle) * (r2 * 0.6);

  const mid = 0.5;
  const cpX = lerp(cx1, cx2, mid);
  const cpY = lerp(cy1, cy2, mid);

  ctx.save();
  ctx.beginPath();

  ctx.moveTo(cx1 + Math.cos(perp) * neckW1, cy1 + Math.sin(perp) * neckW1);
  ctx.quadraticCurveTo(
    cpX + Math.cos(perp) * ((neckW1 + neckW2) * 0.4),
    cpY + Math.sin(perp) * ((neckW1 + neckW2) * 0.4),
    cx2 + Math.cos(perp) * neckW2,
    cy2 + Math.sin(perp) * neckW2
  );

  ctx.lineTo(cx2 - Math.cos(perp) * neckW2, cy2 - Math.sin(perp) * neckW2);
  ctx.quadraticCurveTo(
    cpX - Math.cos(perp) * ((neckW1 + neckW2) * 0.4),
    cpY - Math.sin(perp) * ((neckW1 + neckW2) * 0.4),
    cx1 - Math.cos(perp) * neckW1,
    cy1 - Math.sin(perp) * neckW1
  );

  ctx.closePath();

  const grd = ctx.createLinearGradient(x1, y1, x2, y2);
  grd.addColorStop(0, color);
  grd.addColorStop(0.5, color.replace(/[\d.]+\)$/, `${t * 0.85})`));
  grd.addColorStop(1, color);
  ctx.fillStyle = grd;
  ctx.globalAlpha = t;
  ctx.fill();
  ctx.restore();
}

function drawEyes(
  ctx: CanvasRenderingContext2D,
  bx: number, by: number, br: number,
  blinkP: number
) {
  const eyeOffY = -br * 0.16;
  const eyeSep = br * 0.30;
  const eyeW = br * 0.27;
  const maxH = br * 0.15;
  const eyeH = maxH * (1 - blinkP);

  [bx - eyeSep, bx + eyeSep].forEach((ex) => {
    const ey = by + eyeOffY;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 10;

    if (eyeH < 2.5) {
      // Fully closed - just a thin line
      ctx.beginPath();
      ctx.moveTo(ex - eyeW / 2, ey);
      ctx.lineTo(ex + eyeW / 2, ey);
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      ctx.stroke();
    } else {
      // Pill / capsule shape
      const r = eyeH / 2;
      ctx.beginPath();
      ctx.arc(ex - eyeW / 2 + r, ey, r, Math.PI / 2, -Math.PI / 2);
      ctx.arc(ex + eyeW / 2 - r, ey, r, -Math.PI / 2, Math.PI / 2);
      ctx.closePath();
      ctx.fillStyle = "rgba(255,255,255,0.96)";
      ctx.fill();

      // Highlight
      ctx.save();
      ctx.clip();
      ctx.beginPath();
      ctx.arc(ex - eyeW / 2 + r, ey - eyeH * 0.1, r * 0.5, Math.PI / 2, -Math.PI / 2);
      ctx.arc(ex + eyeW * 0.1, ey - eyeH * 0.1, r * 0.3, -Math.PI / 2, Math.PI / 2);
      ctx.closePath();
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  });
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let animId: number;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    // === STATE ===
    let BLOB_R = () => Math.min(canvas.width, canvas.height) * 0.19;

    let blobX = canvas.width / 2;
    let blobY = canvas.height / 2;

    // Jello
    let jelloAmp = 0;
    let jelloAngle = 0;

    // Blink
    let blinkTimer = 2 + Math.random() * 2;
    let blinkProgress = 0;
    let blinkClosing = false;

    // Pull
    let pulling = false;
    let returning = false;
    let pullX = 0, pullY = 0;
    let pullVX = 0, pullVY = 0;
    let pullRadius = 0;

    // Mouse
    let mouseX = canvas.width / 2;
    let mouseY = canvas.height / 2;

    let t = 0;
    let lastTime = performance.now();

    // === LOOP ===
    function loop(now: number) {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      t += dt;

      const BR = BLOB_R();

      // Blink
      blinkTimer -= dt;
      if (blinkTimer <= 0 && !blinkClosing && blinkProgress === 0) {
        blinkClosing = true;
      }
      if (blinkClosing) {
        blinkProgress = Math.min(1, blinkProgress + dt * 10);
        if (blinkProgress >= 1) {
          blinkClosing = false;
          blinkTimer = 3 + Math.random() * 3;
        }
      } else if (blinkProgress > 0) {
        blinkProgress = Math.max(0, blinkProgress - dt * 8);
      }

      // Jello decay
      jelloAmp *= Math.pow(0.88, dt * 60);
      jelloAngle += dt * 4;
      if (jelloAmp < 0.2) jelloAmp = 0;

      // Pull physics
      if (pulling && !returning) {
        const lag = 0.22;
        pullX = lerp(pullX, mouseX, lag);
        pullY = lerp(pullY, mouseY, lag);
        pullRadius = lerp(pullRadius, BR * 0.44, dt * 5);
      }

      if (returning) {
        const kx = (blobX - pullX) * 0.14;
        const ky = (blobY - pullY) * 0.14;
        pullVX = (pullVX + kx) * 0.72;
        pullVY = (pullVY + ky) * 0.72;
        pullX += pullVX;
        pullY += pullVY;
        pullRadius = lerp(pullRadius, 0, dt * 4);

        const d = dist(pullX, pullY, blobX, blobY);
        if (d < BR * 0.55 || pullRadius < 4) {
          pulling = false;
          returning = false;
          pullRadius = 0;
          jelloAmp = 28 + Math.random() * 12;
          jelloAngle = Math.atan2(pullY - blobY, pullX - blobX);
        }
      }

      // Draw
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Color scheme: vibrant iridescent teal/purple/pink
      const c1 = "rgba(80, 0, 220, 0.5)";
      const c2 = "rgba(220, 0, 180, 0.7)";
      const c3 = "rgba(100, 220, 255, 0.85)";

      // Draw connection + pulled blob
      if (pulling && pullRadius > 3) {
        drawConnection(ctx, blobX, blobY, BR, pullX, pullY, pullRadius, "rgba(140, 0, 255, 0.55)");
        drawBubbleBlob(ctx, pullX, pullY, pullRadius, 0, 0, t * 2.0, c1, c2, c3, 40);
      }

      // Main blob (on top of connection)
      drawBubbleBlob(ctx, blobX, blobY, BR, jelloAmp, jelloAngle, t, c1, c2, c3);

      // Eyes
      drawEyes(ctx, blobX, blobY, BR, blinkProgress);

      // Cursor glow hint inside blob
      if (!pulling) {
        const d = dist(mouseX, mouseY, blobX, blobY);
        if (d < BR) {
          const strength = 1 - d / BR;
          ctx.save();
          const grd = ctx.createRadialGradient(mouseX, mouseY, 0, mouseX, mouseY, 22);
          grd.addColorStop(0, `rgba(255,255,255,${strength * 0.18})`);
          grd.addColorStop(1, "rgba(255,255,255,0)");
          ctx.fillStyle = grd;
          ctx.beginPath();
          ctx.arc(mouseX, mouseY, 22, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      animId = requestAnimationFrame(loop);
    }

    animId = requestAnimationFrame(loop);

    // === EVENTS ===
    const getPos = (e: MouseEvent | Touch) => ({ x: e.clientX, y: e.clientY });

    const startPull = (x: number, y: number) => {
      const BR = BLOB_R();
      const d = dist(x, y, blobX, blobY);
      if (d < BR * 1.05) {
        pulling = true;
        returning = false;
        pullX = x;
        pullY = y;
        pullVX = 0;
        pullVY = 0;
        pullRadius = 0;
        mouseX = x;
        mouseY = y;
      }
    };

    const endPull = () => {
      if (pulling && !returning) {
        returning = true;
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
    };
    const onMouseDown = (e: MouseEvent) => startPull(e.clientX, e.clientY);
    const onMouseUp = () => endPull();

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();
      mouseX = e.touches[0].clientX;
      mouseY = e.touches[0].clientY;
    };
    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault();
      const t = e.touches[0];
      mouseX = t.clientX;
      mouseY = t.clientY;
      startPull(t.clientX, t.clientY);
    };
    const onTouchEnd = () => endPull();

    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mousedown", onMouseDown);
    canvas.addEventListener("mouseup", onMouseUp);
    window.addEventListener("mouseup", onMouseUp);
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchstart", onTouchStart, { passive: false });
    canvas.addEventListener("touchend", onTouchEnd);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mouseup", onMouseUp);
      canvas.removeEventListener("mousemove", onMouseMove);
      canvas.removeEventListener("mousedown", onMouseDown);
      canvas.removeEventListener("mouseup", onMouseUp);
      canvas.removeEventListener("touchmove", onTouchMove);
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchend", onTouchEnd);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{
        display: "block",
        width: "100vw",
        height: "100vh",
        background: "#000",
        cursor: "none",
        userSelect: "none",
        touchAction: "none",
      }}
    />
  );
}
