import { useEffect, useRef } from "react";

// ─── Math helpers ────────────────────────────────────────────────────────────

function dist(x1: number, y1: number, x2: number, y2: number) {
  return Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
}
function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}

// ─── Smooth spline through control points (Catmull-Rom) ──────────────────────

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

// ─── Main blob control points ─────────────────────────────────────────────────
// Gravity squash + slow organic idle + damped-sine jello

function getBlobPoints(
  cx: number,
  cy: number,
  baseR: number,
  jelloValue: number, // oscillating (±), decays to 0
  jelloAngle: number,
  time: number,
  N = 64
): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  // Gravity squash: slightly wider than tall, settles on imaginary floor
  const gravSquash = 0.10;
  // Very slow weight-shift wave
  const weightShift = Math.sin(time * 0.18) * 7;
  // Slow breathing
  const breathe = (Math.sin(time * 0.38) * 0.5 + 0.5) * 4;

  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;

    // Gentle multi-frequency organic wobble (slow)
    const wobble =
      Math.sin(a * 2 + time * 0.28) * 4.5 +
      Math.sin(a * 3 - time * 0.22) * 3.0 +
      Math.sin(a * 4 + time * 0.45) * 2.0 +
      Math.sin(a * 1 - time * 0.12) * weightShift +
      breathe;

    // Jello: damped oscillation deforms on two axes
    const jello = jelloValue * Math.cos(2 * (a - jelloAngle));

    const r = baseR + wobble + jello;

    // Apply gravity squash: scale x wider, y shorter
    const px = cx + Math.cos(a) * r * (1 + gravSquash * 0.9);
    const py = cy + Math.sin(a) * r * (1 - gravSquash * 0.55);

    pts.push({ x: px, y: py });
  }
  return pts;
}

// ─── Draw the main blob with bubble gradient ──────────────────────────────────

function drawBubbleBlob(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  jelloValue: number,
  jelloAngle: number,
  time: number
) {
  const pts = getBlobPoints(cx, cy, radius, jelloValue, jelloAngle, time);

  ctx.save();
  smoothBlobPath(ctx, pts);
  ctx.clip();

  // Light blue bubble: transparent core → blue ring → bright rim → fade
  const off = radius * 0.13;
  const grd = ctx.createRadialGradient(
    cx - off, cy - off * 1.3, radius * 0.01,
    cx, cy, radius * 1.22
  );
  grd.addColorStop(0.00, "rgba(0,0,0,0)");
  grd.addColorStop(0.40, "rgba(0,0,0,0)");
  grd.addColorStop(0.58, "rgba(90, 200, 255, 0.25)");
  grd.addColorStop(0.72, "rgba(60, 180, 255, 0.60)");
  grd.addColorStop(0.85, "rgba(140, 230, 255, 0.90)");
  grd.addColorStop(0.94, "rgba(200, 245, 255, 0.70)");
  grd.addColorStop(1.00, "rgba(60, 180, 255, 0.00)");

  ctx.fillStyle = grd;
  ctx.fillRect(cx - radius * 1.4, cy - radius * 1.4, radius * 2.8, radius * 2.8);

  // Inner specular highlight
  const hl = ctx.createRadialGradient(
    cx - off * 2.2, cy - off * 3.0, 0,
    cx - off * 1.5, cy - off * 2.0, radius * 0.50
  );
  hl.addColorStop(0, "rgba(255,255,255,0.18)");
  hl.addColorStop(1, "rgba(255,255,255,0.00)");
  ctx.fillStyle = hl;
  ctx.fillRect(cx - radius * 1.4, cy - radius * 1.4, radius * 2.8, radius * 2.8);

  ctx.restore();

  // Rim glow stroke
  ctx.save();
  smoothBlobPath(ctx, pts);
  ctx.strokeStyle = "rgba(160, 235, 255, 0.55)";
  ctx.lineWidth = 2.0;
  ctx.stroke();
  ctx.restore();
}

// ─── Draw the pulled-out piece (smooth ellipse, elongated toward pull dir) ───

function drawPullPiece(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  radius: number,
  bx: number,
  by: number,
  time: number
) {
  if (radius < 2) return;

  const angle = Math.atan2(py - by, px - bx);
  const d = dist(px, py, bx, by);

  // Slightly elongate in pull direction based on distance
  const stretch = clamp(1 + d * 0.0025, 1, 1.25);
  const squishPerp = 1 / stretch;

  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(angle);
  ctx.scale(stretch, squishPerp);

  // Smooth circle (no random wobble — clean pulled piece)
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);

  // Same bubble gradient, fitted to this piece
  const grd = ctx.createRadialGradient(
    -radius * 0.12, -radius * 0.18, radius * 0.01,
    0, 0, radius * 1.18
  );
  grd.addColorStop(0.00, "rgba(0,0,0,0)");
  grd.addColorStop(0.38, "rgba(0,0,0,0)");
  grd.addColorStop(0.60, "rgba(90, 200, 255, 0.30)");
  grd.addColorStop(0.75, "rgba(60, 180, 255, 0.65)");
  grd.addColorStop(0.88, "rgba(140, 230, 255, 0.92)");
  grd.addColorStop(0.96, "rgba(200, 245, 255, 0.65)");
  grd.addColorStop(1.00, "rgba(60, 180, 255, 0.00)");
  ctx.fillStyle = grd;
  ctx.fill();

  // Rim
  ctx.strokeStyle = "rgba(160, 235, 255, 0.55)";
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Specular
  const hl = ctx.createRadialGradient(-radius * 0.3, -radius * 0.4, 0, -radius * 0.3, -radius * 0.4, radius * 0.45);
  hl.addColorStop(0, "rgba(255,255,255,0.2)");
  hl.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = hl;
  ctx.fill();

  ctx.restore();
}

// ─── Draw the stretchy connection strand ──────────────────────────────────────

function drawStrand(
  ctx: CanvasRenderingContext2D,
  x1: number, y1: number, r1: number,
  x2: number, y2: number, r2: number
) {
  const d = dist(x1, y1, x2, y2);
  const maxD = r1 + r2 * 2.6;
  if (d >= maxD || r2 < 3) return;

  const t = clamp(1 - (d - r1 * 0.2) / (maxD - r1 * 0.2), 0, 1);
  const w1 = r1 * 0.50 * t;
  const w2 = r2 * 0.60 * t;

  const angle = Math.atan2(y2 - y1, x2 - x1);
  const perp = angle + Math.PI / 2;

  // Points on edges of each circle
  const edge1x = x1 + Math.cos(angle) * r1 * 0.82;
  const edge1y = y1 + Math.sin(angle) * r1 * 0.82;
  const edge2x = x2 - Math.cos(angle) * r2 * 0.75;
  const edge2y = y2 - Math.sin(angle) * r2 * 0.75;

  const cp1x = edge1x + Math.cos(angle) * (d * 0.2);
  const cp1y = edge1y + Math.sin(angle) * (d * 0.2);
  const cp2x = edge2x - Math.cos(angle) * (d * 0.2);
  const cp2y = edge2y - Math.sin(angle) * (d * 0.2);

  ctx.save();
  ctx.beginPath();

  ctx.moveTo(
    edge1x + Math.cos(perp) * w1,
    edge1y + Math.sin(perp) * w1
  );
  ctx.bezierCurveTo(
    cp1x + Math.cos(perp) * (w1 * 0.5),
    cp1y + Math.sin(perp) * (w1 * 0.5),
    cp2x + Math.cos(perp) * (w2 * 0.5),
    cp2y + Math.sin(perp) * (w2 * 0.5),
    edge2x + Math.cos(perp) * w2,
    edge2y + Math.sin(perp) * w2
  );
  ctx.lineTo(
    edge2x - Math.cos(perp) * w2,
    edge2y - Math.sin(perp) * w2
  );
  ctx.bezierCurveTo(
    cp2x - Math.cos(perp) * (w2 * 0.5),
    cp2y - Math.sin(perp) * (w2 * 0.5),
    cp1x - Math.cos(perp) * (w1 * 0.5),
    cp1y - Math.sin(perp) * (w1 * 0.5),
    edge1x - Math.cos(perp) * w1,
    edge1y - Math.sin(perp) * w1
  );
  ctx.closePath();

  const grd = ctx.createLinearGradient(x1, y1, x2, y2);
  grd.addColorStop(0, `rgba(100, 210, 255, ${t * 0.65})`);
  grd.addColorStop(0.5, `rgba(60, 180, 255, ${t * 0.40})`);
  grd.addColorStop(1, `rgba(100, 210, 255, ${t * 0.65})`);
  ctx.fillStyle = grd;
  ctx.fill();

  ctx.restore();
}

// ─── Draw eyes (vertical pill capsules) ──────────────────────────────────────

function drawEyes(
  ctx: CanvasRenderingContext2D,
  bx: number, by: number, br: number,
  blinkP: number
) {
  const eyeOffY = -br * 0.14;
  const eyeSep = br * 0.30;
  // Vertical pill: height >> width
  const eyeH = br * 0.34;
  const eyeW = br * 0.17 * (1 - blinkP * 0.98);  // squish horizontally to blink

  [bx - eyeSep, bx + eyeSep].forEach((ex) => {
    const ey = by + eyeOffY;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = 10;

    if (eyeW < 2) {
      // Closed — thin horizontal line
      ctx.beginPath();
      ctx.moveTo(ex - eyeH * 0.35, ey);
      ctx.lineTo(ex + eyeH * 0.35, ey);
      ctx.strokeStyle = "rgba(255,255,255,0.88)";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      ctx.stroke();
    } else {
      // Vertical pill: arc on top, arc on bottom
      const rx = eyeW / 2;
      const ry = eyeH / 2;
      ctx.beginPath();
      // Draw as ellipse (vertical)
      ctx.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 255, 255, 0.96)";
      ctx.fill();

      // Inner specular shine (top of pill)
      ctx.beginPath();
      ctx.ellipse(ex - rx * 0.18, ey - ry * 0.28, rx * 0.38, ry * 0.28, -0.1, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fill();
    }

    ctx.restore();
  });
}

// ─── Main component ───────────────────────────────────────────────────────────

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

    const getBR = () => Math.min(canvas.width, canvas.height) * 0.19;

    let blobX = canvas.width / 2;
    let blobY = canvas.height / 2;

    // Jello (damped sine oscillation)
    let jelloAmp = 0;
    let jelloAngle = 0;
    let jelloT = 0; // time since last trigger

    // Blink
    let blinkTimer = 1.5 + Math.random() * 2;
    let blinkP = 0;
    let blinkDir = 0; // 0 = idle, 1 = closing, -1 = opening

    // Pull state
    let pulling = false;
    let returning = false;
    let pullX = 0, pullY = 0;
    let pullVX = 0, pullVY = 0;
    let pullRadius = 0;
    let pullTargetRadius = 0;

    // Mouse
    let mouseX = canvas.width / 2;
    let mouseY = canvas.height / 2;

    let time = 0;
    let lastNow = performance.now();

    // ── Loop ────────────────────────────────────────────────────────────────

    function loop(now: number) {
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;
      time += dt;

      const BR = getBR();

      // Blink logic
      blinkTimer -= dt;
      if (blinkTimer <= 0 && blinkDir === 0 && blinkP === 0) {
        blinkDir = 1;
      }
      if (blinkDir === 1) {
        blinkP = Math.min(1, blinkP + dt * 9);
        if (blinkP >= 1) blinkDir = -1;
      } else if (blinkDir === -1) {
        blinkP = Math.max(0, blinkP - dt * 7);
        if (blinkP <= 0) {
          blinkDir = 0;
          blinkTimer = 2.5 + Math.random() * 3;
        }
      }

      // Jello: damped sine — smooth and physically correct
      jelloT += dt;
      const jelloValue = jelloT < 0.02
        ? 0
        : jelloAmp * Math.exp(-jelloT * 4.0) * Math.sin(jelloT * 16);

      // Pull: follow mouse with soft lag
      if (pulling && !returning) {
        const lag = 0.18;
        pullX = lerp(pullX, mouseX, lag);
        pullY = lerp(pullY, mouseY, lag);
        pullRadius = lerp(pullRadius, pullTargetRadius, dt * 6);
      }

      // Return: smooth spring — low stiffness so it floats back gently
      if (returning) {
        const spring = 0.045;
        const damp = 0.88;
        pullVX = (pullVX + (blobX - pullX) * spring) * damp;
        pullVY = (pullVY + (blobY - pullY) * spring) * damp;
        pullX += pullVX;
        pullY += pullVY;
        // Shrink the piece as it approaches
        const d = dist(pullX, pullY, blobX, blobY);
        const absorb = clamp(1 - d / (BR * 0.8), 0, 1);
        pullRadius = lerp(pullRadius, 0, dt * 2.5 + absorb * 0.08);

        if (d < BR * 0.5 || pullRadius < 4) {
          pulling = false;
          returning = false;
          pullRadius = 0;
          jelloAmp = 22 + Math.random() * 10;
          jelloAngle = Math.atan2(pullY - blobY, pullX - blobX);
          jelloT = 0;
        }
      }

      // ── Draw ──────────────────────────────────────────────────────────────

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Strand + pulled piece (behind main blob)
      if (pulling && pullRadius > 2) {
        drawStrand(ctx, blobX, blobY, BR, pullX, pullY, pullRadius);
        drawPullPiece(ctx, pullX, pullY, pullRadius, blobX, blobY, time);
      }

      // Main blob on top
      drawBubbleBlob(ctx, blobX, blobY, BR, jelloValue, jelloAngle, time);

      // Eyes
      drawEyes(ctx, blobX, blobY, BR, blinkP);

      animId = requestAnimationFrame(loop);
    }

    animId = requestAnimationFrame(loop);

    // ── Events ──────────────────────────────────────────────────────────────

    const startPull = (x: number, y: number) => {
      const BR = getBR();
      const d = dist(x, y, blobX, blobY);
      if (d < BR * 1.08) {
        pulling = true;
        returning = false;
        pullX = x;
        pullY = y;
        pullVX = 0;
        pullVY = 0;
        pullRadius = 0;
        pullTargetRadius = BR * 0.42;
        mouseX = x;
        mouseY = y;
      }
    };

    const endPull = () => {
      if (pulling && !returning) {
        returning = true;
      }
    };

    const onMouseMove = (e: MouseEvent) => { mouseX = e.clientX; mouseY = e.clientY; };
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
      mouseX = t.clientX; mouseY = t.clientY;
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
