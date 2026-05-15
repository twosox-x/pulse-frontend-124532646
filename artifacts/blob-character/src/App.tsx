import { useEffect, useRef } from "react";

// ─── Math helpers ─────────────────────────────────────────────────────────────

function dist(x1: number, y1: number, x2: number, y2: number) {
  return Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
}
function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}
function easeInOut(t: number) {
  return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
}

// ─── Smooth Catmull-Rom path ──────────────────────────────────────────────────

function smoothPath(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]) {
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

function getBlobPoints(
  cx: number, cy: number, baseR: number,
  jelloValue: number, jelloAngle: number,
  time: number,
  pullAngle = 0, pullStretch = 0,
  N = 64
): { x: number; y: number }[] {
  const gravSquash = 0.09;
  const weightShift = Math.sin(time * 0.20) * 6;
  const breathe = Math.sin(time * 0.42) * 3.5;

  return Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2;
    const wobble =
      Math.sin(a * 2 + time * 0.30) * 4.5 +
      Math.sin(a * 3 - time * 0.24) * 3.0 +
      Math.sin(a * 4 + time * 0.48) * 2.0 +
      Math.sin(a * 1 - time * 0.13) * weightShift +
      breathe;
    const jello = jelloValue * Math.cos(2 * (a - jelloAngle));
    // Sharp Gaussian-like peak in pull direction — squared cosine = localized bump
    const alignment = Math.cos(a - pullAngle);
    const pull = pullStretch * Math.max(0, alignment * alignment * alignment);
    const r = baseR + wobble + jello + pull;
    return {
      x: cx + Math.cos(a) * r * (1 + gravSquash * 0.85),
      y: cy + Math.sin(a) * r * (1 - gravSquash * 0.50),
    };
  });
}

// ─── Pull-blob control points (circle + gentle organic wobble) ───────────────

function getPullPoints(
  cx: number, cy: number, radius: number,
  time: number, N = 48
): { x: number; y: number }[] {
  return Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2;
    const wobble =
      Math.sin(a * 2 + time * 0.55) * radius * 0.055 +
      Math.sin(a * 3 - time * 0.38) * radius * 0.035 +
      Math.sin(a * 5 + time * 0.70) * radius * 0.020;
    const r = radius + wobble;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  });
}

// ─── Shape-reactive bubble gradient ──────────────────────────────────────────
// Clips to the actual blob path, then uses inward shadow-blur of the rim stroke
// so the bright glow always follows the real edge of the shape.

function drawBubble(
  ctx: CanvasRenderingContext2D,
  pts: { x: number; y: number }[],
  cx: number, cy: number, radius: number
) {
  // ── Clip to shape ──
  ctx.save();
  smoothPath(ctx, pts);
  ctx.clip();

  // Dark core fill
  ctx.fillStyle = "#000814";
  const box = radius * 2.8;
  ctx.fillRect(cx - box, cy - box, box * 2, box * 2);

  // Rim glow 1 — wide soft bloom that follows the edge
  smoothPath(ctx, pts);
  ctx.shadowColor = "rgba(60, 190, 255, 1.0)";
  ctx.shadowBlur = 48;
  ctx.strokeStyle = "rgba(80, 200, 255, 0.15)";
  ctx.lineWidth = 28;
  ctx.stroke();

  // Rim glow 2 — tighter bright ring
  smoothPath(ctx, pts);
  ctx.shadowColor = "rgba(180, 240, 255, 0.95)";
  ctx.shadowBlur = 18;
  ctx.strokeStyle = "rgba(200, 248, 255, 0.55)";
  ctx.lineWidth = 7;
  ctx.stroke();

  // Rim glow 3 — crisp bright highlight line
  smoothPath(ctx, pts);
  ctx.shadowColor = "rgba(255,255,255,0.6)";
  ctx.shadowBlur = 6;
  ctx.strokeStyle = "rgba(230, 252, 255, 0.80)";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Reset shadow before specular
  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;

  // Specular highlight top-left
  const off = radius * 0.25;
  const hl = ctx.createRadialGradient(cx - off, cy - off * 1.5, 0, cx - off, cy - off, radius * 0.55);
  hl.addColorStop(0, "rgba(255,255,255,0.13)");
  hl.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = hl;
  ctx.fillRect(cx - box, cy - box, box * 2, box * 2);

  ctx.restore();

  // Outer glow halo (outside clip, follows shape contour)
  ctx.save();
  smoothPath(ctx, pts);
  ctx.shadowColor = "rgba(60, 180, 255, 0.45)";
  ctx.shadowBlur = 22;
  ctx.strokeStyle = "rgba(100, 210, 255, 0.50)";
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();
}

// ─── Draw the stretchy connection strand ──────────────────────────────────────

function drawStrand(
  ctx: CanvasRenderingContext2D,
  x1: number, y1: number, r1: number,
  x2: number, y2: number, r2: number
) {
  const d = dist(x1, y1, x2, y2);
  const maxD = r1 + r2 * 2.8;
  if (d >= maxD || r2 < 3) return;

  const t = clamp(1 - (d - r1 * 0.15) / (maxD - r1 * 0.15), 0, 1);
  const w1 = r1 * 0.48 * t;
  const w2 = r2 * 0.55 * t;

  const ang = Math.atan2(y2 - y1, x2 - x1);
  const perp = ang + Math.PI / 2;

  const e1x = x1 + Math.cos(ang) * r1 * 0.80;
  const e1y = y1 + Math.sin(ang) * r1 * 0.80;
  const e2x = x2 - Math.cos(ang) * r2 * 0.72;
  const e2y = y2 - Math.sin(ang) * r2 * 0.72;

  const cp1x = e1x + Math.cos(ang) * d * 0.22;
  const cp1y = e1y + Math.sin(ang) * d * 0.22;
  const cp2x = e2x - Math.cos(ang) * d * 0.22;
  const cp2y = e2y - Math.sin(ang) * d * 0.22;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(e1x + Math.cos(perp) * w1, e1y + Math.sin(perp) * w1);
  ctx.bezierCurveTo(
    cp1x + Math.cos(perp) * w1 * 0.4, cp1y + Math.sin(perp) * w1 * 0.4,
    cp2x + Math.cos(perp) * w2 * 0.4, cp2y + Math.sin(perp) * w2 * 0.4,
    e2x + Math.cos(perp) * w2, e2y + Math.sin(perp) * w2
  );
  ctx.lineTo(e2x - Math.cos(perp) * w2, e2y - Math.sin(perp) * w2);
  ctx.bezierCurveTo(
    cp2x - Math.cos(perp) * w2 * 0.4, cp2y - Math.sin(perp) * w2 * 0.4,
    cp1x - Math.cos(perp) * w1 * 0.4, cp1y - Math.sin(perp) * w1 * 0.4,
    e1x - Math.cos(perp) * w1, e1y - Math.sin(perp) * w1
  );
  ctx.closePath();

  const grd = ctx.createLinearGradient(x1, y1, x2, y2);
  grd.addColorStop(0, `rgba(60, 190, 255, ${t * 0.70})`);
  grd.addColorStop(0.5, `rgba(40, 160, 255, ${t * 0.45})`);
  grd.addColorStop(1, `rgba(60, 190, 255, ${t * 0.70})`);
  ctx.fillStyle = grd;
  ctx.shadowColor = "rgba(80, 200, 255, 0.4)";
  ctx.shadowBlur = 8;
  ctx.fill();
  ctx.restore();
}

// ─── Vertical pill eyes — true capsule shape, blink by collapsing height ──────

function drawPillEyes(
  ctx: CanvasRenderingContext2D,
  bx: number, by: number, br: number,
  blinkP: number // 0=open, 1=closed
) {
  const eyeOffY = -br * 0.13;
  const eyeSep = br * 0.295;
  const pillW = br * 0.310;        // thick pill
  const pillHMax = br * 0.680;     // tall when open
  const pillR = pillW / 2;         // radius for the semicircle ends

  // Ease blink so it snaps shut fast then opens gently
  const bp = easeInOut(blinkP);
  const pillH = Math.max(0, pillHMax * (1 - bp));

  [bx - eyeSep, bx + eyeSep].forEach((ex) => {
    const ey = by + eyeOffY;
    ctx.save();

    if (pillH <= pillR * 1.2) {
      // Fully (or almost) closed — draw a thin horizontal line
      ctx.beginPath();
      ctx.moveTo(ex - pillR * 1.5, ey);
      ctx.lineTo(ex + pillR * 1.5, ey);
      ctx.strokeStyle = "rgba(255,255,255,0.90)";
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(0,0,0,0.4)";
      ctx.shadowBlur = 6;
      ctx.stroke();
    } else {
      // Open vertical pill: top arc + sides + bottom arc
      const halfH = pillH / 2;
      const innerH = halfH - pillR; // straight section half-length

      ctx.beginPath();
      // Start top-right
      ctx.moveTo(ex + pillR, ey - innerH);
      // Right side down
      ctx.lineTo(ex + pillR, ey + innerH);
      // Bottom arc
      ctx.arc(ex, ey + innerH, pillR, 0, Math.PI);
      // Left side up
      ctx.lineTo(ex - pillR, ey - innerH);
      // Top arc
      ctx.arc(ex, ey - innerH, pillR, Math.PI, 0);
      ctx.closePath();

      ctx.shadowColor = "rgba(0,0,0,0.55)";
      ctx.shadowBlur = 10;
      ctx.fillStyle = "rgba(255, 255, 255, 0.97)";
      ctx.fill();

      // Inner shine at top of pill
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.save();
      ctx.clip();
      ctx.beginPath();
      ctx.ellipse(ex - pillR * 0.15, ey - innerH * 0.55, pillR * 0.55, pillR * 0.80, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.50)";
      ctx.fill();
      ctx.restore();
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

    // Jello (damped sine)
    let jelloAmp = 0;
    let jelloAngle = 0;
    let jelloT = 0;

    // Blink
    let blinkTimer = 1.8 + Math.random() * 2;
    let blinkP = 0;
    let blinkDir = 0;

    // Pull
    let pulling = false;
    let returning = false;
    let pullX = 0, pullY = 0;
    let pullVX = 0, pullVY = 0;
    let pullRadius = 0;
    let pullTargetR = 0;

    let mouseX = canvas.width / 2;
    let mouseY = canvas.height / 2;

    let time = 0;
    let lastNow = performance.now();

    function loop(now: number) {
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;
      time += dt;

      const BR = getBR();

      // ── Blink ───────────────────────────────────────────────────────────────
      blinkTimer -= dt;
      if (blinkTimer <= 0 && blinkDir === 0 && blinkP === 0) blinkDir = 1;
      if (blinkDir === 1) {
        blinkP = Math.min(1, blinkP + dt * 9);
        if (blinkP >= 1) blinkDir = -1;
      } else if (blinkDir === -1) {
        blinkP = Math.max(0, blinkP - dt * 7);
        if (blinkP <= 0) { blinkDir = 0; blinkTimer = 2.5 + Math.random() * 3.5; }
      }

      // ── Jello damped sine ────────────────────────────────────────────────────
      jelloT += dt;
      const jelloValue = jelloAmp > 0.5
        ? jelloAmp * Math.exp(-jelloT * 3.8) * Math.sin(jelloT * 17)
        : 0;

      // ── Pull follow ──────────────────────────────────────────────────────────
      if (pulling && !returning) {
        pullX = lerp(pullX, mouseX, 0.17);
        pullY = lerp(pullY, mouseY, 0.17);
        pullRadius = lerp(pullRadius, pullTargetR, dt * 5.5);
      }

      // ── Return spring ────────────────────────────────────────────────────────
      if (returning) {
        const spring = 0.042;
        const damp = 0.875;
        pullVX = (pullVX + (blobX - pullX) * spring) * damp;
        pullVY = (pullVY + (blobY - pullY) * spring) * damp;
        pullX += pullVX;
        pullY += pullVY;

        const d = dist(pullX, pullY, blobX, blobY);
        const absorb = clamp(1 - d / (BR * 0.9), 0, 1);
        pullRadius = lerp(pullRadius, 0, dt * 2.0 + absorb * 0.06);

        if (d < BR * 0.52 || pullRadius < 5) {
          pulling = returning = false;
          pullRadius = 0;
          jelloAmp = 24 + Math.random() * 12;
          jelloAngle = Math.atan2(pullY - blobY, pullX - blobX);
          jelloT = 0;
        }
      }

      // ── Render ───────────────────────────────────────────────────────────────
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Directional pull deformation on main body
      let pullAngle = 0;
      let pullStretch = 0;
      if (pulling && pullRadius > 2) {
        pullAngle = Math.atan2(pullY - blobY, pullX - blobX);
        const pullDist = dist(pullX, pullY, blobX, blobY);
        // Strong enough to clearly see the bump, capped so body doesn't distort wildly
        pullStretch = clamp(pullDist * 0.50, 0, BR * 0.75);
      }

      const mainPts = getBlobPoints(blobX, blobY, BR, jelloValue, jelloAngle, time, pullAngle, pullStretch);

      // Pull sphere — drawn BEHIND main blob
      // When close: fuses with the body bump; when far: connected by strand
      if (pulling && pullRadius > 3) {
        const pullPts = getPullPoints(pullX, pullY, pullRadius, time);
        const dToBlob = dist(pullX, pullY, blobX, blobY);
        if (dToBlob > BR * 0.80 + pullRadius * 0.5) {
          drawStrand(ctx, blobX, blobY, BR, pullX, pullY, pullRadius);
        }
        drawBubble(ctx, pullPts, pullX, pullY, pullRadius);
      }

      // Main blob on top
      drawBubble(ctx, mainPts, blobX, blobY, BR);

      // Eyes
      drawPillEyes(ctx, blobX, blobY, BR, blinkP);

      animId = requestAnimationFrame(loop);
    }

    animId = requestAnimationFrame(loop);

    // ── Input ────────────────────────────────────────────────────────────────

    const startPull = (x: number, y: number) => {
      const BR = getBR();
      if (dist(x, y, blobX, blobY) < BR * 1.1) {
        pulling = true;
        returning = false;
        pullX = x; pullY = y;
        pullVX = 0; pullVY = 0;
        pullRadius = 0;
        pullTargetR = BR * 0.26;
        mouseX = x; mouseY = y;
      }
    };
    const endPull = () => { if (pulling && !returning) returning = true; };

    const onMM = (e: MouseEvent) => { mouseX = e.clientX; mouseY = e.clientY; };
    const onMD = (e: MouseEvent) => startPull(e.clientX, e.clientY);
    const onMU = () => endPull();
    const onTM = (e: TouchEvent) => {
      e.preventDefault();
      mouseX = e.touches[0].clientX; mouseY = e.touches[0].clientY;
    };
    const onTS = (e: TouchEvent) => {
      e.preventDefault();
      const t = e.touches[0];
      mouseX = t.clientX; mouseY = t.clientY;
      startPull(t.clientX, t.clientY);
    };
    const onTE = () => endPull();

    canvas.addEventListener("mousemove", onMM);
    canvas.addEventListener("mousedown", onMD);
    canvas.addEventListener("mouseup", onMU);
    window.addEventListener("mouseup", onMU);
    canvas.addEventListener("touchmove", onTM, { passive: false });
    canvas.addEventListener("touchstart", onTS, { passive: false });
    canvas.addEventListener("touchend", onTE);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("mouseup", onMU);
      canvas.removeEventListener("mousemove", onMM);
      canvas.removeEventListener("mousedown", onMD);
      canvas.removeEventListener("mouseup", onMU);
      canvas.removeEventListener("touchmove", onTM);
      canvas.removeEventListener("touchstart", onTS);
      canvas.removeEventListener("touchend", onTE);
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
