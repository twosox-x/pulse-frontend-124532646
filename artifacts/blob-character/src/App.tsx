import { useEffect, useRef } from "react";

// ─── Types ────────────────────────────────────────────────────────────────────

type Emotion = 'idle'|'curious'|'happy'|'excited'|'nervous'|'focused'|'sleepy'|'sleeping'|'shocked'|'suspicious';
type AttentionMode = 'idleLookAround'|'followCursor'|'stareAtCursor'|'ignoreCursor'|'sleepyDrift';
type ActivityState = 'calm'|'alert'|'interacting'|'recovering'|'sleeping';

// ─── Per-emotion configuration tables ────────────────────────────────────────

const EYE_CFG: Record<Emotion,{openness:number;pillW:number;spacing:number;pupilScale:number;asymmetric:boolean}> = {
  idle:       { openness: 0.85, pillW: 1.00, spacing: 1.00, pupilScale: 0.54, asymmetric: false },
  curious:    { openness: 1.14, pillW: 0.96, spacing: 1.06, pupilScale: 0.62, asymmetric: false },
  happy:      { openness: 0.58, pillW: 1.28, spacing: 1.00, pupilScale: 0.60, asymmetric: false },
  excited:    { openness: 1.12, pillW: 1.05, spacing: 1.14, pupilScale: 0.68, asymmetric: false },
  nervous:    { openness: 0.74, pillW: 0.78, spacing: 0.84, pupilScale: 0.32, asymmetric: false },
  focused:    { openness: 0.55, pillW: 1.00, spacing: 1.00, pupilScale: 0.50, asymmetric: false },
  sleepy:     { openness: 0.28, pillW: 1.00, spacing: 1.00, pupilScale: 0.50, asymmetric: false },
  sleeping:   { openness: 0.01, pillW: 1.00, spacing: 1.00, pupilScale: 0.00, asymmetric: false },
  shocked:    { openness: 1.55, pillW: 0.80, spacing: 1.24, pupilScale: 0.25, asymmetric: false },
  suspicious: { openness: 0.50, pillW: 1.00, spacing: 1.00, pupilScale: 0.44, asymmetric: true  },
};

const BODY_CFG: Record<Emotion,{breatheSpeed:number;wobbleMult:number;trembleMult:number;glowMult:number}> = {
  idle:       { breatheSpeed: 1.0, wobbleMult: 1.00, trembleMult: 0.0, glowMult: 1.0  },
  curious:    { breatheSpeed: 1.2, wobbleMult: 1.10, trembleMult: 0.0, glowMult: 1.1  },
  happy:      { breatheSpeed: 1.5, wobbleMult: 1.20, trembleMult: 0.0, glowMult: 1.15 },
  excited:    { breatheSpeed: 2.2, wobbleMult: 1.65, trembleMult: 0.0, glowMult: 1.65 },
  nervous:    { breatheSpeed: 1.9, wobbleMult: 0.85, trembleMult: 1.0, glowMult: 0.75 },
  focused:    { breatheSpeed: 0.7, wobbleMult: 0.70, trembleMult: 0.0, glowMult: 1.30 },
  sleepy:     { breatheSpeed: 0.4, wobbleMult: 0.50, trembleMult: 0.0, glowMult: 0.55 },
  sleeping:   { breatheSpeed: 0.2, wobbleMult: 0.20, trembleMult: 0.0, glowMult: 0.18 },
  shocked:    { breatheSpeed: 3.0, wobbleMult: 2.50, trembleMult: 0.4, glowMult: 3.00 },
  suspicious: { breatheSpeed: 0.8, wobbleMult: 0.85, trembleMult: 0.0, glowMult: 0.90 },
};

const GLOW_RGB: Record<Emotion,[number,number,number]> = {
  idle:       [60,  190, 255],
  curious:    [60,  215, 255],
  happy:      [80,  225, 195],
  excited:    [120, 155, 255],
  nervous:    [60,  185, 155],
  focused:    [20,  205, 255],
  sleepy:     [50,  130, 200],
  sleeping:   [30,   80, 150],
  shocked:    [225, 240, 255],
  suspicious: [40,  165, 210],
};

const EMOTION_NEXT: Record<Emotion,Emotion[]> = {
  idle:       ['idle','idle','curious','curious','happy','focused','sleepy','sleepy','suspicious'],
  curious:    ['idle','idle','happy','focused','suspicious','excited'],
  happy:      ['idle','idle','happy','excited','curious'],
  excited:    ['idle','happy','happy','curious','nervous'],
  nervous:    ['idle','idle','focused','suspicious','curious'],
  focused:    ['idle','curious','focused','suspicious'],
  sleepy:     ['sleeping','idle','idle','sleepy'],
  sleeping:   ['sleeping'],
  shocked:    ['idle','curious','excited','idle'],
  suspicious: ['idle','focused','curious','idle'],
};

// ─── Math helpers ─────────────────────────────────────────────────────────────

function dist(x1: number, y1: number, x2: number, y2: number) {
  return Math.sqrt((x2-x1)**2 + (y2-y1)**2);
}
function lerp(a: number, b: number, t: number) { return a + (b-a)*t; }
function clamp(v: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, v)); }
function easeInOut(t: number) { return t<0.5 ? 2*t*t : -1+(4-2*t)*t; }
function rand(lo: number, hi: number) { return lo + Math.random()*(hi-lo); }
function pick<T>(arr: T[]): T { return arr[Math.floor(Math.random()*arr.length)]; }

// ─── Catmull-Rom smooth path ──────────────────────────────────────────────────

function smoothPath(ctx: CanvasRenderingContext2D, pts: {x:number;y:number}[]) {
  const n = pts.length;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i-1+n)%n], p1 = pts[i], p2 = pts[(i+1)%n], p3 = pts[(i+2)%n];
    const cp1x = p1.x+(p2.x-p0.x)/6, cp1y = p1.y+(p2.y-p0.y)/6;
    const cp2x = p2.x-(p3.x-p1.x)/6, cp2y = p2.y-(p3.y-p1.y)/6;
    if (i===0) ctx.moveTo(p1.x, p1.y);
    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
  }
  ctx.closePath();
}

// ─── Main blob points (with emotion body params) ──────────────────────────────

function getBlobPoints(
  cx: number, cy: number, baseR: number,
  jelloValue: number, jelloAngle: number, time: number,
  pullAngle = 0, pullStretch = 0,
  breatheSpeed = 1.0, wobbleMult = 1.0, trembleMult = 0.0,
  N = 64
): {x:number;y:number}[] {
  const gravSquash = 0.09;
  const weightShift = Math.sin(time * 0.20) * 6;
  const breathe = Math.sin(time * 0.42 * breatheSpeed) * 3.5;
  const tremble = trembleMult > 0 ? Math.sin(time * 19) * trembleMult * 2.8 : 0;

  return Array.from({length:N}, (_,i) => {
    const a = (i/N)*Math.PI*2;
    const wobble = (
      Math.sin(a*2 + time*0.30)*4.5 +
      Math.sin(a*3 - time*0.24)*3.0 +
      Math.sin(a*4 + time*0.48)*2.0 +
      Math.sin(a*1 - time*0.13)*weightShift +
      breathe + tremble
    ) * wobbleMult;
    const jello = jelloValue * Math.cos(2*(a-jelloAngle));
    const alignment = Math.cos(a-pullAngle);
    const pull = pullStretch * Math.max(0, alignment*alignment*alignment);
    const r = baseR + wobble + jello + pull;
    return {
      x: cx + Math.cos(a)*r*(1+gravSquash*0.85),
      y: cy + Math.sin(a)*r*(1-gravSquash*0.50),
    };
  });
}

// ─── Pull-blob points (smooth circle + gentle wobble) ────────────────────────

function getPullPoints(cx: number, cy: number, radius: number, time: number, N=48): {x:number;y:number}[] {
  return Array.from({length:N}, (_,i) => {
    const a = (i/N)*Math.PI*2;
    const wobble =
      Math.sin(a*2+time*0.55)*radius*0.055 +
      Math.sin(a*3-time*0.38)*radius*0.035 +
      Math.sin(a*5+time*0.70)*radius*0.020;
    return {x: cx+Math.cos(a)*(radius+wobble), y: cy+Math.sin(a)*(radius+wobble)};
  });
}

// ─── Bubble draw (shape-reactive rim glow) ────────────────────────────────────

function drawBubble(
  ctx: CanvasRenderingContext2D,
  pts: {x:number;y:number}[],
  cx: number, cy: number, radius: number,
  glowRGB: [number,number,number] = [60,190,255],
  glowMult = 1.0
) {
  const [r,g,b] = glowRGB;
  const gm = clamp(glowMult, 0, 4);
  const box = radius * 2.8;

  ctx.save();
  smoothPath(ctx, pts);
  ctx.clip();

  ctx.fillStyle = "#000814";
  ctx.fillRect(cx-box, cy-box, box*2, box*2);

  smoothPath(ctx, pts);
  ctx.shadowColor = `rgba(${r},${g},${b},${gm})`;
  ctx.shadowBlur = 48 * Math.min(gm, 1.5);
  ctx.strokeStyle = `rgba(${r},${g},${b},${0.15*gm})`;
  ctx.lineWidth = 28;
  ctx.stroke();

  smoothPath(ctx, pts);
  ctx.shadowColor = `rgba(${Math.min(255,r+120)},${Math.min(255,g+50)},${Math.min(255,b+20)},${0.95*gm})`;
  ctx.shadowBlur = 18;
  ctx.strokeStyle = `rgba(${Math.min(255,r+140)},${Math.min(255,g+58)},${Math.min(255,b+25)},${0.55*gm})`;
  ctx.lineWidth = 7;
  ctx.stroke();

  smoothPath(ctx, pts);
  ctx.shadowColor = `rgba(230,252,255,${0.6*gm})`;
  ctx.shadowBlur = 6;
  ctx.strokeStyle = `rgba(230,252,255,${0.80*gm})`;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.shadowColor = "transparent";
  ctx.shadowBlur = 0;

  const off = radius*0.25;
  const hl = ctx.createRadialGradient(cx-off, cy-off*1.5, 0, cx-off, cy-off, radius*0.55);
  hl.addColorStop(0, "rgba(255,255,255,0.13)");
  hl.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = hl;
  ctx.fillRect(cx-box, cy-box, box*2, box*2);

  ctx.restore();

  ctx.save();
  smoothPath(ctx, pts);
  ctx.shadowColor = `rgba(${r},${g},${b},${0.45*Math.min(gm,1.5)})`;
  ctx.shadowBlur = 22;
  ctx.strokeStyle = `rgba(${Math.min(255,r+40)},${Math.min(255,g+20)},${b},${0.50*Math.min(gm,1.5)})`;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.restore();
}

// ─── Strand ───────────────────────────────────────────────────────────────────

function drawStrand(ctx: CanvasRenderingContext2D, x1:number, y1:number, r1:number, x2:number, y2:number, r2:number) {
  const d = dist(x1,y1,x2,y2);
  const maxD = r1+r2*2.8;
  if (d>=maxD||r2<3) return;
  const t = clamp(1-(d-r1*0.15)/(maxD-r1*0.15),0,1);
  const w1=r1*0.48*t, w2=r2*0.55*t;
  const ang=Math.atan2(y2-y1,x2-x1), perp=ang+Math.PI/2;
  const e1x=x1+Math.cos(ang)*r1*0.80, e1y=y1+Math.sin(ang)*r1*0.80;
  const e2x=x2-Math.cos(ang)*r2*0.72, e2y=y2-Math.sin(ang)*r2*0.72;
  const cp1x=e1x+Math.cos(ang)*d*0.22, cp1y=e1y+Math.sin(ang)*d*0.22;
  const cp2x=e2x-Math.cos(ang)*d*0.22, cp2y=e2y-Math.sin(ang)*d*0.22;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(e1x+Math.cos(perp)*w1, e1y+Math.sin(perp)*w1);
  ctx.bezierCurveTo(cp1x+Math.cos(perp)*w1*0.4,cp1y+Math.sin(perp)*w1*0.4, cp2x+Math.cos(perp)*w2*0.4,cp2y+Math.sin(perp)*w2*0.4, e2x+Math.cos(perp)*w2,e2y+Math.sin(perp)*w2);
  ctx.lineTo(e2x-Math.cos(perp)*w2, e2y-Math.sin(perp)*w2);
  ctx.bezierCurveTo(cp2x-Math.cos(perp)*w2*0.4,cp2y-Math.sin(perp)*w2*0.4, cp1x-Math.cos(perp)*w1*0.4,cp1y-Math.sin(perp)*w1*0.4, e1x-Math.cos(perp)*w1,e1y-Math.sin(perp)*w1);
  ctx.closePath();
  const grd=ctx.createLinearGradient(x1,y1,x2,y2);
  grd.addColorStop(0,`rgba(60,190,255,${t*0.70})`);
  grd.addColorStop(0.5,`rgba(40,160,255,${t*0.45})`);
  grd.addColorStop(1,`rgba(60,190,255,${t*0.70})`);
  ctx.fillStyle=grd;
  ctx.shadowColor="rgba(80,200,255,0.4)";
  ctx.shadowBlur=8;
  ctx.fill();
  ctx.restore();
}

// ─── Pill eyes with pupils, per-emotion shape, asymmetry ─────────────────────

function drawPillEyes(
  ctx: CanvasRenderingContext2D,
  bx: number, by: number, br: number,
  blinkP: number,
  eyeOpenness: number,
  eyePillW: number,
  eyeSpacing: number,
  asymmetric: boolean,
  pupils: Array<{x:number;y:number}>,
  pupilScale: number,
) {
  const BASE_W = br * 0.310;
  const BASE_H = br * 0.680;
  const pillW = BASE_W * eyePillW;
  const pillR = pillW / 2;
  const sep = br * 0.295 * eyeSpacing;
  const eyeOffY = -br * 0.13;
  const bp = easeInOut(blinkP);

  [bx-sep, bx+sep].forEach((ex, idx) => {
    const ey = by + eyeOffY;
    const asym = asymmetric && idx===1 ? 0.52 : 1.0;
    const pillH = Math.max(0, BASE_H * eyeOpenness * (1-bp) * asym);

    ctx.save();

    if (pillH <= pillR * 0.85) {
      // Closed — thin line
      ctx.beginPath();
      ctx.moveTo(ex-pillR*1.5, ey);
      ctx.lineTo(ex+pillR*1.5, ey);
      ctx.strokeStyle = "rgba(255,255,255,0.88)";
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(0,0,0,0.4)";
      ctx.shadowBlur = 6;
      ctx.stroke();
      ctx.restore();
      return;
    }

    const halfH = pillH/2;
    const innerH = Math.max(0, halfH-pillR);

    // Draw pill background
    ctx.beginPath();
    ctx.moveTo(ex+pillR, ey-innerH);
    ctx.lineTo(ex+pillR, ey+innerH);
    ctx.arc(ex, ey+innerH, pillR, 0, Math.PI);
    ctx.lineTo(ex-pillR, ey-innerH);
    ctx.arc(ex, ey-innerH, pillR, Math.PI, 0);
    ctx.closePath();
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "rgba(255,255,255,0.97)";
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;

    // Clip to pill for pupil
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(ex+pillR, ey-innerH);
    ctx.lineTo(ex+pillR, ey+innerH);
    ctx.arc(ex, ey+innerH, pillR, 0, Math.PI);
    ctx.lineTo(ex-pillR, ey-innerH);
    ctx.arc(ex, ey-innerH, pillR, Math.PI, 0);
    ctx.closePath();
    ctx.clip();

    if (pupilScale > 0.05) {
      const p = pupils[idx];
      const pupilR = pillR * pupilScale;
      const maxPX = Math.max(0, pillR - pupilR - 1);
      const maxPY = Math.max(0, innerH*0.55 + pillR*0.15 - pupilR);
      const px = clamp(p.x * pillR * 0.75, -maxPX, maxPX);
      const py = clamp(p.y * (innerH*0.45+pillR*0.25), -maxPY, maxPY);

      // Dark pupil
      ctx.beginPath();
      ctx.arc(ex+px, ey+py, pupilR, 0, Math.PI*2);
      ctx.fillStyle = "rgba(8,10,15,0.97)";
      ctx.fill();

      // Main highlight
      ctx.beginPath();
      ctx.arc(ex+px-pupilR*0.28, ey+py-pupilR*0.28, pupilR*0.30, 0, Math.PI*2);
      ctx.fillStyle = "rgba(255,255,255,0.88)";
      ctx.fill();

      // Small secondary highlight
      ctx.beginPath();
      ctx.arc(ex+px+pupilR*0.20, ey+py+pupilR*0.18, pupilR*0.13, 0, Math.PI*2);
      ctx.fillStyle = "rgba(255,255,255,0.52)";
      ctx.fill();
    }

    ctx.restore(); // end pill clip

    // Top specular on pill
    ctx.beginPath();
    ctx.ellipse(ex-pillR*0.10, ey-innerH*0.50, pillR*0.50, pillR*0.72, 0, 0, Math.PI*2);
    ctx.fillStyle = "rgba(255,255,255,0.46)";
    ctx.fill();

    ctx.restore();
  });
}

// ─── Debug panel (drawn on canvas) ───────────────────────────────────────────

interface DbgBtn { x:number;y:number;w:number;h:number; action:()=>void; label:string; }
const DBG_BTNS: DbgBtn[] = [];

function drawDebugPanel(ctx: CanvasRenderingContext2D, state: CharState, api: CharAPI) {
  DBG_BTNS.length = 0;
  const px=16, py=16, pw=228, bh=18, bw=102, gap=4;
  const emotions: Emotion[] = ['idle','curious','happy','excited','nervous','focused','sleepy','sleeping','shocked','suspicious'];

  const totalH = 180 + Math.ceil(emotions.length/2)*(bh+gap) + 5*(bh+gap) + 30;

  ctx.save();
  ctx.fillStyle="rgba(0,8,20,0.84)";
  ctx.strokeStyle="rgba(60,190,255,0.35)";
  ctx.lineWidth=1;
  ctx.beginPath();
  ctx.roundRect(px, py, pw, totalH, 10);
  ctx.fill(); ctx.stroke();

  // Title
  ctx.fillStyle="rgba(60,190,255,0.75)";
  ctx.font="bold 11px monospace";
  ctx.fillText("PULSE ENTITY", px+12, py+20);

  ctx.fillStyle="rgba(160,230,255,0.90)";
  ctx.font="10.5px monospace";
  let ty = py+38;
  const lines = [
    `emotion    : ${state.emotion}`,
    `attention  : ${state.attentionMode}`,
    `activity   : ${state.activityState}`,
    `fps        : ${state.fps.toFixed(0)}`,
    `dragging   : ${state.isDragging}`,
    `blink      : ${state.blinkDir===0?'open':state.blinkDir===1?'closing':'opening'}`,
    `brain      : ${state.brainEnabled?'ON':'OFF'}`,
  ];
  lines.forEach(l => { ctx.fillText(l, px+12, ty); ty+=18; });

  ty+=4;
  ctx.fillStyle="rgba(60,190,255,0.4)";
  ctx.fillRect(px+8, ty, pw-16, 1);
  ty+=10;

  const addBtn = (label: string, bx:number, by:number, w:number, action:()=>void) => {
    DBG_BTNS.push({x:bx,y:by,w,h:bh,action,label});
    ctx.fillStyle="rgba(30,80,140,0.75)";
    ctx.strokeStyle="rgba(60,190,255,0.45)";
    ctx.lineWidth=1;
    ctx.beginPath(); ctx.roundRect(bx,by,w,bh,4); ctx.fill(); ctx.stroke();
    ctx.fillStyle="rgba(200,240,255,0.95)";
    ctx.font="10px monospace";
    ctx.textAlign="center";
    ctx.fillText(label, bx+w/2, by+bh*0.70);
    ctx.textAlign="left";
  };

  // Emotion buttons — 2 columns
  const c1=px+10, c2=px+10+bw+8;
  emotions.forEach((em,i) => {
    const bx = i%2===0 ? c1 : c2;
    const by = ty + Math.floor(i/2)*(bh+gap);
    addBtn(em, bx, by, bw, ()=>api.setEmotion(em));
  });
  ty += Math.ceil(emotions.length/2)*(bh+gap)+8;

  ctx.fillStyle="rgba(60,190,255,0.4)";
  ctx.fillRect(px+8, ty, pw-16, 1);
  ty+=10;

  // Action buttons
  const actions:[string,()=>void][] = [
    ['Blink',       ()=>api.triggerBlink()],
    ['Double Blink',()=>api.triggerDoubleBlink()],
    ['Sleep',       ()=>api.triggerSleep()],
    ['Wake Up',     ()=>api.wakeUp()],
    ['Toggle Brain',()=>{ state.brainEnabled=!state.brainEnabled; }],
  ];
  actions.forEach(([label,action],i) => {
    addBtn(label, px+10, ty+i*(bh+gap), pw-20, action);
  });

  ctx.restore();
}

// ─── Internal state + API types ───────────────────────────────────────────────

interface Pupil { x:number; y:number; tx:number; ty:number; }

interface CharState {
  emotion: Emotion;
  attentionMode: AttentionMode;
  activityState: ActivityState;
  brainEnabled: boolean;
  isDragging: boolean;
  // Blink
  blinkP: number; blinkDir: number; blinkTimer: number;
  doubleBlink: boolean;
  // Eye animated
  eyeOpenness: number; eyePillW: number; eyeSpacing: number; pupilScale: number;
  pupils: Pupil[];
  saccadeTimer: number;
  // Body animated
  breatheSpeed: number; wobbleMult: number; trembleMult: number; glowMult: number;
  // Brain
  emotionTimer: number; attentionTimer: number; proximityTimer: number;
  lastInteraction: number; sleepThreshold: number;
  // Debug
  showDebug: boolean; fps: number; fpsFrames: number; fpsTimer: number;
}

interface CharAPI {
  setEmotion: (e:Emotion)=>void;
  triggerReaction: (type:string)=>void;
  triggerBlink: ()=>void;
  triggerDoubleBlink: ()=>void;
  triggerSleep: ()=>void;
  wakeUp: ()=>void;
  setAttentionMode: (m:AttentionMode)=>void;
}

// ─── App ──────────────────────────────────────────────────────────────────────

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let animId: number;

    const resize = () => { canvas.width=window.innerWidth; canvas.height=window.innerHeight; };
    resize();
    window.addEventListener("resize", resize);

    const getBR = () => Math.min(canvas.width, canvas.height)*0.19;

    let blobX = canvas.width/2, blobY = canvas.height/2;
    let jelloAmp=0, jelloAngle=0, jelloT=0;
    let pulling=false, returning=false;
    let pullX=0, pullY=0, pullVX=0, pullVY=0, pullRadius=0, pullTargetR=0;
    let mouseX=canvas.width/2, mouseY=canvas.height/2;
    let time=0, lastNow=performance.now();

    // ── Character state init ──────────────────────────────────────────────────
    const char: CharState = {
      emotion: 'idle', attentionMode: 'idleLookAround', activityState: 'calm',
      brainEnabled: true, isDragging: false,
      blinkP: 0, blinkDir: 0, blinkTimer: rand(1.5,3), doubleBlink: false,
      eyeOpenness: 0.85, eyePillW: 1.0, eyeSpacing: 1.0, pupilScale: 0.54,
      pupils: [{x:0,y:0,tx:0,ty:0},{x:0,y:0,tx:0,ty:0}],
      saccadeTimer: rand(0.5,1.5),
      breatheSpeed: 1.0, wobbleMult: 1.0, trembleMult: 0.0, glowMult: 1.0,
      emotionTimer: rand(8,14), attentionTimer: rand(4,10),
      proximityTimer: rand(2,5), lastInteraction: 0, sleepThreshold: rand(22,38),
      showDebug: false, fps: 60, fpsFrames: 0, fpsTimer: 0,
    };

    // ── Internal API ──────────────────────────────────────────────────────────
    const setEmotion = (e: Emotion) => {
      char.emotion = e;
      char.activityState =
        e==='sleeping' ? 'sleeping' :
        e==='shocked'||e==='excited' ? 'alert' :
        'calm';
    };

    const triggerBlink = () => {
      if (char.blinkDir===0 && char.blinkP===0) char.blinkDir=1;
    };

    const triggerDoubleBlink = () => { triggerBlink(); char.doubleBlink=true; };

    const triggerSleep = () => setEmotion('sleeping');

    const wakeUp = () => {
      if (char.emotion==='sleeping'||char.emotion==='sleepy') {
        setEmotion('shocked');
        char.emotionTimer = rand(1,2);
        char.lastInteraction = time;
        char.sleepThreshold = rand(22,38);
      }
    };

    const setAttentionMode = (m: AttentionMode) => { char.attentionMode=m; };

    const triggerReaction = (type: string) => {
      const map: Record<string,Emotion> = {
        whaleBuy:'excited', whaleSell:'nervous', defense:'focused',
        voteOpen:'curious', tierUp:'shocked', lowVolume:'sleepy', inactiveMarket:'sleeping',
      };
      if (map[type]) setEmotion(map[type]);
    };

    const api: CharAPI = { setEmotion, triggerReaction, triggerBlink, triggerDoubleBlink, triggerSleep, wakeUp, setAttentionMode };

    // ── Behavior brain ────────────────────────────────────────────────────────
    function updateBrain(dt: number) {
      if (!char.brainEnabled) return;
      const BR = getBR();
      const sinceInteraction = time - char.lastInteraction;

      // Sleep if idle long enough
      if (char.emotion!=='sleeping'&&char.emotion!=='sleepy'&&sinceInteraction>char.sleepThreshold) {
        setEmotion('sleepy');
        char.emotionTimer = rand(6,12);
      } else if (char.emotion==='sleepy'&&sinceInteraction>char.sleepThreshold+rand(8,14)) {
        setEmotion('sleeping');
      }

      // Emotion transition timer
      char.emotionTimer -= dt;
      if (char.emotionTimer<=0) {
        if (char.emotion!=='sleeping') {
          setEmotion(pick(EMOTION_NEXT[char.emotion]));
        }
        char.emotionTimer = rand(6,15);
      }

      // Attention mode timer
      char.attentionTimer -= dt;
      if (char.attentionTimer<=0) {
        const nearCursor = dist(mouseX,mouseY,blobX,blobY)<BR*2.2;
        const roll = Math.random();
        if (char.emotion==='sleeping') {
          char.attentionMode='sleepyDrift';
        } else if (char.emotion==='sleepy') {
          char.attentionMode = roll<0.7 ? 'sleepyDrift' : 'idleLookAround';
        } else if (nearCursor) {
          if (roll<0.32) char.attentionMode='followCursor';
          else if (roll<0.52) char.attentionMode='stareAtCursor';
          else if (roll<0.74) char.attentionMode='idleLookAround';
          else char.attentionMode='ignoreCursor';
        } else {
          if (roll<0.28) char.attentionMode='followCursor';
          else if (roll<0.55) char.attentionMode='idleLookAround';
          else char.attentionMode='ignoreCursor';
        }
        char.attentionTimer = rand(3,8);
      }

      // Proximity reaction
      char.proximityTimer -= dt;
      if (char.proximityTimer<=0) {
        const d = dist(mouseX,mouseY,blobX,blobY);
        if (d<BR*1.6 && char.emotion==='idle' && Math.random()<0.35) setEmotion('curious');
        char.proximityTimer = rand(2,5);
      }
    }

    // ── Eye + pupil update ────────────────────────────────────────────────────
    function updateEyes(dt: number) {
      const cfg = EYE_CFG[char.emotion];
      const s = 3.5*dt;
      char.eyeOpenness = lerp(char.eyeOpenness, cfg.openness, s);
      char.eyePillW    = lerp(char.eyePillW,    cfg.pillW,    s);
      char.eyeSpacing  = lerp(char.eyeSpacing,  cfg.spacing,  s);
      char.pupilScale  = lerp(char.pupilScale,  cfg.pupilScale, s);

      // Blink
      if (char.emotion!=='sleeping') {
        char.blinkTimer -= dt;
        if (char.blinkTimer<=0 && char.blinkDir===0 && char.blinkP===0) {
          char.blinkDir = 1;
          if (Math.random()<0.22) char.doubleBlink=true;
        }
      }
      if (char.blinkDir===1) {
        const spd = char.emotion==='sleepy'?4.5 : char.emotion==='shocked'?22 : 9;
        char.blinkP = Math.min(1, char.blinkP+dt*spd);
        if (char.blinkP>=1) char.blinkDir=-1;
      } else if (char.blinkDir===-1) {
        char.blinkP = Math.max(0, char.blinkP-dt*7);
        if (char.blinkP<=0) {
          char.blinkDir=0;
          if (char.doubleBlink) {
            char.doubleBlink=false;
            char.blinkTimer=rand(0.06,0.14);
          } else {
            char.blinkTimer = rand(2.5,6);
          }
        }
      }

      // Pupil target logic
      char.saccadeTimer -= dt;
      const saccadeNow = char.saccadeTimer<=0;
      if (saccadeNow) char.saccadeTimer = char.emotion==='nervous'?rand(0.08,0.35):rand(0.6,2.5);

      const BR = getBR();
      const dx=mouseX-blobX, dy=mouseY-blobY;
      const dMag = Math.sqrt(dx*dx+dy*dy)||1;
      const normX=dx/dMag, normY=dy/dMag;
      const cursorStrength = Math.min(1, dMag/(BR*2));

      char.pupils.forEach((p, idx) => {
        if (char.attentionMode==='followCursor'||char.attentionMode==='stareAtCursor') {
          p.tx = normX*cursorStrength*0.85;
          p.ty = normY*cursorStrength*0.85;
        } else if (char.attentionMode==='sleepyDrift') {
          p.tx = Math.sin(time*0.28+idx*1.2)*0.18;
          p.ty = Math.sin(time*0.18+idx*0.8)*0.12 + 0.12;
        } else if (saccadeNow) {
          const amp = char.emotion==='nervous'?0.80:0.28;
          p.tx = rand(-amp, amp);
          p.ty = rand(-amp*0.6, amp*0.6);
        }

        // Nervous: extra dart per saccade
        if (char.emotion==='nervous' && saccadeNow) {
          p.tx += rand(-0.3,0.3);
          p.ty += rand(-0.2,0.2);
        }

        const pSpeed = char.emotion==='shocked'?0.38 : char.emotion==='nervous'?0.30 : 0.08;
        p.x = lerp(p.x, p.tx, pSpeed);
        p.y = lerp(p.y, p.ty, pSpeed);
      });
    }

    // ── Body state smooth update ──────────────────────────────────────────────
    function updateBody(dt: number) {
      const cfg = BODY_CFG[char.emotion];
      const s = 2.5*dt;
      char.breatheSpeed = lerp(char.breatheSpeed, cfg.breatheSpeed, s);
      char.wobbleMult   = lerp(char.wobbleMult,   cfg.wobbleMult,   s);
      char.trembleMult  = lerp(char.trembleMult,  cfg.trembleMult,  s*2);
      char.glowMult     = lerp(char.glowMult,     cfg.glowMult,     s);
    }

    // ── Main loop ─────────────────────────────────────────────────────────────
    function loop(now: number) {
      const dt = Math.min((now-lastNow)/1000, 0.05);
      lastNow=now; time+=dt;

      char.fpsFrames++;
      char.fpsTimer+=dt;
      if (char.fpsTimer>=1) { char.fps=char.fpsFrames/char.fpsTimer; char.fpsFrames=0; char.fpsTimer=0; }

      const BR = getBR();
      updateBrain(dt);
      updateEyes(dt);
      updateBody(dt);

      jelloT+=dt;
      const jelloValue = jelloAmp>0.5 ? jelloAmp*Math.exp(-jelloT*3.8)*Math.sin(jelloT*17) : 0;

      if (pulling&&!returning) {
        pullX = lerp(pullX, mouseX, 0.17);
        pullY = lerp(pullY, mouseY, 0.17);
        pullRadius = lerp(pullRadius, pullTargetR, dt*5.5);
      }

      if (returning) {
        pullVX=(pullVX+(blobX-pullX)*0.042)*0.875;
        pullVY=(pullVY+(blobY-pullY)*0.042)*0.875;
        pullX+=pullVX; pullY+=pullVY;
        const d=dist(pullX,pullY,blobX,blobY);
        const absorb=clamp(1-d/(BR*0.9),0,1);
        pullRadius=lerp(pullRadius,0,dt*2.0+absorb*0.06);
        if (d<BR*0.52||pullRadius<5) {
          pulling=returning=false; pullRadius=0;
          jelloAmp=24+Math.random()*12;
          jelloAngle=Math.atan2(pullY-blobY,pullX-blobX);
          jelloT=0;
          char.activityState='recovering';
          char.lastInteraction=time;
          char.isDragging=false;
        }
      }

      // Render
      ctx.clearRect(0,0,canvas.width,canvas.height);
      ctx.fillStyle="#000";
      ctx.fillRect(0,0,canvas.width,canvas.height);

      let pullAngle=0, pullStretch=0;
      if (pulling&&pullRadius>2) {
        pullAngle=Math.atan2(pullY-blobY,pullX-blobX);
        const pd=dist(pullX,pullY,blobX,blobY);
        pullStretch=clamp(pd*0.25,0,BR*0.37);
      }

      const glowRGB = GLOW_RGB[char.emotion];
      const mainPts = getBlobPoints(blobX,blobY,BR,jelloValue,jelloAngle,time,pullAngle,pullStretch,char.breatheSpeed,char.wobbleMult,char.trembleMult);

      if (pulling&&pullRadius>3) {
        const pullPts=getPullPoints(pullX,pullY,pullRadius,time);
        if (dist(pullX,pullY,blobX,blobY)>BR*0.80+pullRadius*0.5) {
          drawStrand(ctx,blobX,blobY,BR,pullX,pullY,pullRadius);
        }
        drawBubble(ctx,pullPts,pullX,pullY,pullRadius,glowRGB,char.glowMult);
      }

      drawBubble(ctx,mainPts,blobX,blobY,BR,glowRGB,char.glowMult);

      drawPillEyes(ctx,blobX,blobY,BR,char.blinkP,char.eyeOpenness,char.eyePillW,char.eyeSpacing,EYE_CFG[char.emotion].asymmetric,char.pupils,char.pupilScale);

      if (char.showDebug) drawDebugPanel(ctx, char, api);

      animId=requestAnimationFrame(loop);
    }
    animId=requestAnimationFrame(loop);

    // ── Input ─────────────────────────────────────────────────────────────────
    const startPull = (x:number, y:number) => {
      if (char.showDebug) {
        for (const btn of DBG_BTNS) {
          if (x>=btn.x&&x<=btn.x+btn.w&&y>=btn.y&&y<=btn.y+btn.h) { btn.action(); return; }
        }
      }
      const BR=getBR();
      if (dist(x,y,blobX,blobY)<BR*1.1) {
        wakeUp();
        char.activityState='interacting';
        char.lastInteraction=time;
        char.isDragging=true;
        pulling=true; returning=false;
        pullX=x; pullY=y; pullVX=0; pullVY=0; pullRadius=0; pullTargetR=BR*0.26;
        mouseX=x; mouseY=y;
      }
    };
    const endPull = () => { if (pulling&&!returning) returning=true; };

    const onMM=(e:MouseEvent)=>{ mouseX=e.clientX; mouseY=e.clientY; };
    const onMD=(e:MouseEvent)=>startPull(e.clientX,e.clientY);
    const onMU=()=>endPull();
    const onTM=(e:TouchEvent)=>{ e.preventDefault(); mouseX=e.touches[0].clientX; mouseY=e.touches[0].clientY; };
    const onTS=(e:TouchEvent)=>{ e.preventDefault(); const t=e.touches[0]; mouseX=t.clientX; mouseY=t.clientY; startPull(t.clientX,t.clientY); };
    const onTE=()=>endPull();
    const onKey=(e:KeyboardEvent)=>{ if (e.key==='d'||e.key==='D') char.showDebug=!char.showDebug; };

    canvas.addEventListener("mousemove",onMM);
    canvas.addEventListener("mousedown",onMD);
    canvas.addEventListener("mouseup",onMU);
    window.addEventListener("mouseup",onMU);
    window.addEventListener("keydown",onKey);
    canvas.addEventListener("touchmove",onTM,{passive:false});
    canvas.addEventListener("touchstart",onTS,{passive:false});
    canvas.addEventListener("touchend",onTE);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize",resize);
      window.removeEventListener("mouseup",onMU);
      window.removeEventListener("keydown",onKey);
      canvas.removeEventListener("mousemove",onMM);
      canvas.removeEventListener("mousedown",onMD);
      canvas.removeEventListener("mouseup",onMU);
      canvas.removeEventListener("touchmove",onTM);
      canvas.removeEventListener("touchstart",onTS);
      canvas.removeEventListener("touchend",onTE);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{
        display:"block", width:"100vw", height:"100vh",
        background:"#000", cursor:"none",
        userSelect:"none", touchAction:"none",
      }}
    />
  );
}
