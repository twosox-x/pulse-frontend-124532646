import { useEffect, useRef, useState } from "react";

// ─── Emotion system ───────────────────────────────────────────────────────────

type Emotion = "idle"|"curious"|"happy"|"excited"|"nervous"|"focused"|"sleepy"|"sleeping"|"shocked"|"suspicious";
type AttentionMode = "lookingAround"|"followingCursor"|"staring"|"ignoring"|"sleepyDrift";
type ActivityState = "calm"|"alert"|"interacting"|"recovering"|"sleeping";

// Each emotion expresses through:
//   pillH    — total eye height multiplier (huge variation: 0.03 → 1.55)
//   pillW    — total eye width multiplier (0.85 → 1.25)
//   tilt     — eye rotation, mirrored per eye (radians)
//   spacing  — distance between eyes
//   rightPillH/W — optional override for asymmetric expressions (suspicious)

interface EmotionDef {
  pillH: number;
  pillW: number;
  tilt: number;
  spacing: number;
  rightPillH?: number;
  rightPillW?: number;
  blinkMin: number; blinkMax: number;
  breathRate: number; breathDepth: number;
  wobbleAmp: number; trembleAmp: number; glowMult: number;
}

const E: Record<Emotion, EmotionDef> = {
  idle:       { pillH: 1.00, pillW: 1.00, tilt: 0,      spacing: 1.00, blinkMin: 3.0, blinkMax: 5.5, breathRate: 0.35, breathDepth: 0.018, wobbleAmp: 1.00, trembleAmp: 0,   glowMult: 1.00 },
  curious:    { pillH: 1.22, pillW: 1.05, tilt: 0.11,   spacing: 0.91, blinkMin: 4.5, blinkMax: 8.5, breathRate: 0.44, breathDepth: 0.020, wobbleAmp: 1.20, trembleAmp: 0,   glowMult: 1.08 },
  happy:      { pillH: 0.48, pillW: 1.18, tilt: -0.11,  spacing: 1.07, blinkMin: 2.8, blinkMax: 5.0, breathRate: 0.42, breathDepth: 0.022, wobbleAmp: 1.15, trembleAmp: 0,   glowMult: 1.18 },
  excited:    { pillH: 1.50, pillW: 1.20, tilt: 0.05,   spacing: 1.10, blinkMin: 1.4, blinkMax: 2.5, breathRate: 0.72, breathDepth: 0.030, wobbleAmp: 1.65, trembleAmp: 0,   glowMult: 1.32 },
  nervous:    { pillH: 0.74, pillW: 0.84, tilt: 0.06,   spacing: 0.86, blinkMin: 0.5, blinkMax: 1.5, breathRate: 0.80, breathDepth: 0.014, wobbleAmp: 0.65, trembleAmp: 1.0, glowMult: 0.88 },
  focused:    { pillH: 0.40, pillW: 1.28, tilt: 0,      spacing: 1.00, blinkMin: 6.5, blinkMax: 11.0,breathRate: 0.28, breathDepth: 0.012, wobbleAmp: 0.50, trembleAmp: 0,   glowMult: 1.22 },
  sleepy:     { pillH: 0.36, pillW: 0.92, tilt: -0.08,  spacing: 1.00, blinkMin: 1.8, blinkMax: 3.2, breathRate: 0.20, breathDepth: 0.026, wobbleAmp: 0.40, trembleAmp: 0,   glowMult: 0.65 },
  sleeping:   { pillH: 0.025,pillW: 1.00, tilt: 0,      spacing: 1.00, blinkMin: 999, blinkMax: 999, breathRate: 0.13, breathDepth: 0.032, wobbleAmp: 0.18, trembleAmp: 0,   glowMult: 0.30 },
  shocked:    { pillH: 1.58, pillW: 1.25, tilt: 0,      spacing: 1.15, blinkMin: 8.0, blinkMax: 15.0,breathRate: 0.95, breathDepth: 0.038, wobbleAmp: 2.20, trembleAmp: 0,   glowMult: 1.45 },
  suspicious: { pillH: 0.96, pillW: 1.00, tilt: 0.11,   spacing: 0.92, blinkMin: 4.0, blinkMax: 9.0, breathRate: 0.35, breathDepth: 0.015, wobbleAmp: 0.78, trembleAmp: 0,   glowMult: 0.92,
                rightPillH: 0.36, rightPillW: 0.95 },
};

const NORMAL_EMOTIONS: Emotion[] = ["idle","curious","happy","focused","suspicious","idle","idle"];

// ─── Math helpers ─────────────────────────────────────────────────────────────
function dist(x1:number,y1:number,x2:number,y2:number){return Math.sqrt((x2-x1)**2+(y2-y1)**2);}
function lerp(a:number,b:number,t:number){return a+(b-a)*t;}
function clamp(v:number,lo:number,hi:number){return Math.max(lo,Math.min(hi,v));}
function easeInOut(t:number){return t<0.5?2*t*t:-1+(4-2*t)*t;}
function rand(a:number,b:number){return a+Math.random()*(b-a);}

// ─── Catmull-Rom spline ───────────────────────────────────────────────────────
function smoothPath(ctx:CanvasRenderingContext2D,pts:{x:number;y:number}[]){
  const n=pts.length;
  ctx.beginPath();
  for(let i=0;i<n;i++){
    const p0=pts[(i-1+n)%n],p1=pts[i],p2=pts[(i+1)%n],p3=pts[(i+2)%n];
    const cp1x=p1.x+(p2.x-p0.x)/6,cp1y=p1.y+(p2.y-p0.y)/6;
    const cp2x=p2.x-(p3.x-p1.x)/6,cp2y=p2.y-(p3.y-p1.y)/6;
    if(i===0)ctx.moveTo(p1.x,p1.y);
    ctx.bezierCurveTo(cp1x,cp1y,cp2x,cp2y,p2.x,p2.y);
  }
  ctx.closePath();
}

// ─── Blob geometry ────────────────────────────────────────────────────────────
function getBlobPoints(cx:number,cy:number,baseR:number,jelloValue:number,jelloAngle:number,time:number,pullAngle=0,pullStretch=0,wobbleAmp=1.0,trembleAmp=0,extraBreath=0,N=64):{x:number;y:number}[]{
  const gravSquash=0.09;
  const weightShift=Math.sin(time*0.20)*6*wobbleAmp;
  const breathe=Math.sin(time*0.42)*3.5*wobbleAmp+extraBreath;
  return Array.from({length:N},(_,i)=>{
    const a=(i/N)*Math.PI*2;
    const wobble=(Math.sin(a*2+time*0.30)*4.5+Math.sin(a*3-time*0.24)*3.0+Math.sin(a*4+time*0.48)*2.0+Math.sin(a*1-time*0.13)*weightShift+breathe)*wobbleAmp;
    const tremble=trembleAmp>0?(Math.sin(a*8+time*18)*1.5+Math.sin(a*11-time*22)*1.0)*trembleAmp:0;
    const jello=jelloValue*Math.cos(2*(a-jelloAngle));
    const align=Math.cos(a-pullAngle);
    const pull=pullStretch*Math.max(0,align*align*align);
    const r=baseR+wobble+jello+pull+tremble;
    return{x:cx+Math.cos(a)*r*(1+gravSquash*0.85),y:cy+Math.sin(a)*r*(1-gravSquash*0.50)};
  });
}

function getPullPoints(cx:number,cy:number,radius:number,time:number,N=48):{x:number;y:number}[]{
  return Array.from({length:N},(_,i)=>{
    const a=(i/N)*Math.PI*2;
    const w=Math.sin(a*2+time*0.55)*radius*0.055+Math.sin(a*3-time*0.38)*radius*0.035+Math.sin(a*5+time*0.70)*radius*0.020;
    return{x:cx+Math.cos(a)*(radius+w),y:cy+Math.sin(a)*(radius+w)};
  });
}

// ─── Bubble rendering ─────────────────────────────────────────────────────────
function drawBubble(ctx:CanvasRenderingContext2D,pts:{x:number;y:number}[],cx:number,cy:number,radius:number,glowMult=1.0){
  ctx.save();
  smoothPath(ctx,pts);ctx.clip();
  const box=radius*2.8;
  ctx.fillStyle="#000814";ctx.fillRect(cx-box,cy-box,box*2,box*2);
  const g=clamp(glowMult,0.12,2.0);
  smoothPath(ctx,pts);ctx.shadowColor=`rgba(60,190,255,${g})`;ctx.shadowBlur=48;ctx.strokeStyle=`rgba(80,200,255,${0.15*g})`;ctx.lineWidth=28;ctx.stroke();
  smoothPath(ctx,pts);ctx.shadowColor=`rgba(180,240,255,${0.95*g})`;ctx.shadowBlur=18;ctx.strokeStyle=`rgba(200,248,255,${0.55*g})`;ctx.lineWidth=7;ctx.stroke();
  smoothPath(ctx,pts);ctx.shadowColor=`rgba(255,255,255,${0.6*g})`;ctx.shadowBlur=6;ctx.strokeStyle=`rgba(230,252,255,${0.80*g})`;ctx.lineWidth=2.5;ctx.stroke();
  ctx.shadowColor="transparent";ctx.shadowBlur=0;
  const off=radius*0.25;
  const hl=ctx.createRadialGradient(cx-off,cy-off*1.5,0,cx-off,cy-off,radius*0.55);
  hl.addColorStop(0,"rgba(255,255,255,0.13)");hl.addColorStop(1,"rgba(255,255,255,0)");
  ctx.fillStyle=hl;ctx.fillRect(cx-box,cy-box,box*2,box*2);
  ctx.restore();
  ctx.save();
  smoothPath(ctx,pts);ctx.shadowColor=`rgba(60,180,255,${0.45*g})`;ctx.shadowBlur=22;ctx.strokeStyle=`rgba(100,210,255,${0.50*g})`;ctx.lineWidth=1.8;ctx.stroke();
  ctx.restore();
}

function drawStrand(ctx:CanvasRenderingContext2D,x1:number,y1:number,r1:number,x2:number,y2:number,r2:number){
  const d=dist(x1,y1,x2,y2),maxD=r1+r2*2.8;if(d>=maxD||r2<3)return;
  const t=clamp(1-(d-r1*0.15)/(maxD-r1*0.15),0,1);
  const w1=r1*0.48*t,w2=r2*0.55*t;
  const ang=Math.atan2(y2-y1,x2-x1),perp=ang+Math.PI/2;
  const e1x=x1+Math.cos(ang)*r1*0.80,e1y=y1+Math.sin(ang)*r1*0.80;
  const e2x=x2-Math.cos(ang)*r2*0.72,e2y=y2-Math.sin(ang)*r2*0.72;
  const cp1x=e1x+Math.cos(ang)*d*0.22,cp1y=e1y+Math.sin(ang)*d*0.22;
  const cp2x=e2x-Math.cos(ang)*d*0.22,cp2y=e2y-Math.sin(ang)*d*0.22;
  ctx.save();ctx.beginPath();
  ctx.moveTo(e1x+Math.cos(perp)*w1,e1y+Math.sin(perp)*w1);
  ctx.bezierCurveTo(cp1x+Math.cos(perp)*w1*0.4,cp1y+Math.sin(perp)*w1*0.4,cp2x+Math.cos(perp)*w2*0.4,cp2y+Math.sin(perp)*w2*0.4,e2x+Math.cos(perp)*w2,e2y+Math.sin(perp)*w2);
  ctx.lineTo(e2x-Math.cos(perp)*w2,e2y-Math.sin(perp)*w2);
  ctx.bezierCurveTo(cp2x-Math.cos(perp)*w2*0.4,cp2y-Math.sin(perp)*w2*0.4,cp1x-Math.cos(perp)*w1*0.4,cp1y-Math.sin(perp)*w1*0.4,e1x-Math.cos(perp)*w1,e1y-Math.sin(perp)*w1);
  ctx.closePath();
  const grd=ctx.createLinearGradient(x1,y1,x2,y2);
  grd.addColorStop(0,`rgba(60,190,255,${t*0.70})`);grd.addColorStop(0.5,`rgba(40,160,255,${t*0.45})`);grd.addColorStop(1,`rgba(60,190,255,${t*0.70})`);
  ctx.fillStyle=grd;ctx.shadowColor="rgba(80,200,255,0.4)";ctx.shadowBlur=8;ctx.fill();ctx.restore();
}

// ─── Eye — TRUE semicircular pill ────────────────────────────────────────────
//
// A vertical pill: rectangle with two PERFECT semicircles capping top and bottom.
// When height collapses below the cap diameter, smoothly becomes an ellipse,
// then a thin glow line. Single seamless transition with no visible snaps.

function drawPillEye(
  ctx:CanvasRenderingContext2D,
  ex:number, ey:number,
  pillW:number,         // total width
  pillH:number,         // total height (after blink applied)
  tilt:number,
  glowMult:number
){
  ctx.save();
  ctx.translate(ex, ey);
  ctx.rotate(tilt);

  const pillR  = pillW / 2;
  const halfH  = pillH / 2;

  // ── Closed/sleeping line ────────────────────────────────────────────────────
  if (pillH < 1.5) {
    ctx.beginPath();
    ctx.moveTo(-pillR * 1.55, 0);
    ctx.lineTo( pillR * 1.55, 0);
    ctx.strokeStyle = "rgba(255,255,255,0.86)";
    ctx.lineWidth   = 1.6;
    ctx.lineCap     = "round";
    ctx.shadowColor = `rgba(200,240,255,${0.7 * glowMult})`;
    ctx.shadowBlur  = 6 * glowMult;
    ctx.stroke();
    ctx.restore();
    return;
  }

  ctx.shadowColor = `rgba(215, 248, 255, ${0.88 * glowMult})`;
  ctx.shadowBlur  = 14 * clamp(glowMult, 0.3, 1.9);
  ctx.fillStyle   = "rgba(255, 255, 255, 0.97)";

  // Build path
  const buildPath = () => {
    ctx.beginPath();
    if (halfH <= pillR) {
      // Squashed pill → ellipse (smooth interpolation as eye closes)
      ctx.ellipse(0, 0, pillR, halfH, 0, 0, Math.PI * 2);
    } else {
      // Full pill: rectangle + two semicircles
      const innerH = halfH - pillR;
      ctx.moveTo( pillR, -innerH);
      ctx.lineTo( pillR,  innerH);
      ctx.arc(0,  innerH, pillR, 0, Math.PI);          // bottom semicircle
      ctx.lineTo(-pillR, -innerH);
      ctx.arc(0, -innerH, pillR, Math.PI, 0);          // top semicircle
      ctx.closePath();
    }
  };

  buildPath();
  ctx.fill();

  // Specular highlight (clipped to eye)
  ctx.save();
  buildPath();
  ctx.clip();
  ctx.shadowBlur  = 0;
  ctx.shadowColor = "transparent";
  const hlX = -pillR * 0.18;
  const hlY = -halfH * 0.55;
  const hlRY = Math.min(pillR * 0.78, halfH * 0.78);
  ctx.beginPath();
  ctx.ellipse(hlX, hlY, pillR * 0.55, hlRY, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.46)";
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

// ─── Debug Panel ──────────────────────────────────────────────────────────────
interface DebugInfo{emotion:Emotion;attentionMode:AttentionMode;activityState:ActivityState;fps:number;dragging:boolean;autoBrain:boolean;cursorFollow:boolean;}
interface BlobAPI{setEmotion:(e:Emotion)=>void;triggerBlink:()=>void;triggerDoubleBlink:()=>void;toggleCursorFollow:()=>void;toggleAutoBrain:()=>void;wakeUp:()=>void;}

function DebugPanel({info,api,visible,onToggle}:{info:DebugInfo;api:BlobAPI;visible:boolean;onToggle:()=>void}){
  const emotions:Emotion[]=["idle","curious","happy","excited","nervous","focused","sleepy","sleeping","shocked","suspicious"];
  const base={fontFamily:"monospace",fontSize:11,display:"block" as const,width:"100%",padding:"4px 8px",margin:"2px 0",background:"rgba(40,130,200,0.12)",border:"1px solid rgba(60,180,255,0.25)",borderRadius:4,color:"#90ccf0",cursor:"pointer" as const,textAlign:"left" as const};
  const tog=(on:boolean)=>({...base,background:on?"rgba(60,180,255,0.28)":"rgba(40,130,200,0.08)",color:on?"#d0eeff":"#5090b0"});
  const sep={borderTop:"1px solid rgba(60,180,255,0.18)",margin:"6px 0 4px"};
  return(
    <div style={{position:"fixed",top:12,right:12,zIndex:200,fontFamily:"monospace"}}>
      <button onClick={onToggle} style={{...base,fontWeight:"bold",marginBottom:6}}>{visible?"▾ Debug Panel":"▸ Debug Panel"}</button>
      {visible&&(
        <div style={{background:"rgba(0,6,18,0.88)",border:"1px solid rgba(60,180,255,0.22)",borderRadius:8,padding:10,width:185,backdropFilter:"blur(10px)"}}>
          <div style={{fontSize:11,color:"#5090b0",lineHeight:1.7,marginBottom:6}}>
            <div>emotion: <b style={{color:"#a0dcff"}}>{info.emotion}</b></div>
            <div>attention: <b style={{color:"#a0dcff"}}>{info.attentionMode}</b></div>
            <div>activity: <b style={{color:"#a0dcff"}}>{info.activityState}</b></div>
            <div>fps: <b style={{color:info.fps>50?"#80ff90":"#ffb060"}}>{info.fps}</b></div>
            <div>dragging: <b style={{color:info.dragging?"#f0a020":"#a0dcff"}}>{info.dragging?"yes":"no"}</b></div>
          </div>
          <div style={sep}/>{emotions.map(e=><button key={e} onClick={()=>api.setEmotion(e)} style={base}>Force {e}</button>)}
          <div style={sep}/>
          <button onClick={()=>api.triggerBlink()} style={base}>Trigger Blink</button>
          <button onClick={()=>api.triggerDoubleBlink()} style={base}>Trigger Double Blink</button>
          <div style={sep}/>
          <button onClick={()=>api.toggleCursorFollow()} style={tog(info.cursorFollow)}>Cursor Follow: {info.cursorFollow?"ON":"OFF"}</button>
          <button onClick={()=>api.toggleAutoBrain()} style={tog(info.autoBrain)}>Auto Brain: {info.autoBrain?"ON":"OFF"}</button>
        </div>
      )}
    </div>
  );
}

// ─── Main App ─────────────────────────────────────────────────────────────────

// Blink phase durations (seconds)
const BLINK_CLOSE = 0.065;
const BLINK_HOLD  = 0.025;
const BLINK_OPEN  = 0.105;
const DOUBLE_GAP  = 0.075;

export default function App(){
  const canvasRef=useRef<HTMLCanvasElement>(null);
  const [debugVisible,setDebugVisible]=useState(true);
  const [debugInfo,setDebugInfo]=useState<DebugInfo>({emotion:"idle",attentionMode:"lookingAround",activityState:"calm",fps:60,dragging:false,autoBrain:true,cursorFollow:true});
  const apiRef=useRef<BlobAPI>({setEmotion:()=>{},triggerBlink:()=>{},triggerDoubleBlink:()=>{},toggleCursorFollow:()=>{},toggleAutoBrain:()=>{},wakeUp:()=>{}});

  useEffect(()=>{
    const canvas=canvasRef.current!;
    const ctx=canvas.getContext("2d")!;
    let animId:number;

    const resize=()=>{canvas.width=window.innerWidth;canvas.height=window.innerHeight;};
    resize();window.addEventListener("resize",resize);

    const getBR=()=>Math.min(canvas.width,canvas.height)*0.19;
    const blobX=canvas.width/2,blobY=canvas.height/2;

    // ── Smoothed eye state (per-eye for asymmetric emotions) ────────────────────
    const es={
      lPillH: 1.0, rPillH: 1.0,
      lPillW: 1.0, rPillW: 1.0,
    };

    // ── Behavior state ─────────────────────────────────────────────────────────
    const bs={
      emotion:"idle" as Emotion,
      attentionMode:"lookingAround" as AttentionMode,
      activityState:"calm" as ActivityState,
      autoBrain:true,
      // Smoothed body
      tilt:0, spacing:1.0, glowMult:1.0,
      breathRate:0.35, breathDepth:0.018,
      wobbleAmp:1.0, trembleAmp:0,
      // Blink state machine: 0=idle, 1=closing, 2=holding, 3=opening
      blinkPhase:0,
      blinkPT:0,           // elapsed time in current phase
      blinkTimer:rand(2,4), // countdown to next autonomous blink
      doubleDelay:0,        // >0 = waiting to fire second blink of double
      // Autonomous timers
      emotionTimer:rand(5,10),
      attentionTimer:rand(4,9),
      lastInteract:performance.now(),
      sleepiness:0,
      // Cursor lean
      cursorFollow:true,
      leanX:0, leanY:0, targetLeanX:0, targetLeanY:0,
      // Glow flicker
      glowFlicker:1.0,
      // FPS
      fps:60, frameCount:0, lastFpsTime:performance.now(),
      debugTimer:0.15,
    };

    // ── Physics ────────────────────────────────────────────────────────────────
    let jelloAmp=0,jelloAngle=0,jelloT=0;
    let pullX=blobX,pullY=blobY,pullVX=0,pullVY=0,pullRadius=0,pullTargetR=0;
    let pulling=false,returning=false;
    let mouseX=canvas.width/2,mouseY=canvas.height/2;
    let time=0,lastNow=performance.now(),breathPhase=0;

    // ── Behavior helpers ───────────────────────────────────────────────────────
    const applyEmotion=(e:Emotion)=>{
      bs.emotion=e;
      const cfg=E[e];
      if(e!=="sleeping") bs.blinkTimer=rand(cfg.blinkMin*0.8, cfg.blinkMax);
    };

    const triggerBlink=()=>{
      // Only start a new blink if currently idle
      if (bs.blinkPhase === 0) {
        bs.blinkPhase = 1;
        bs.blinkPT = 0;
      }
    };
    const triggerDoubleBlink=()=>{
      triggerBlink();
      // Mark that a second blink should fire after the first completes
      bs.doubleDelay = -1; // sentinel: pending, not yet started
    };

    const wakeUp=()=>{
      if(bs.emotion==="sleeping"||bs.emotion==="sleepy"){applyEmotion("idle");bs.activityState="alert";bs.sleepiness=0;}
      bs.lastInteract=performance.now();
    };

    apiRef.current={
      setEmotion:(e)=>{applyEmotion(e);bs.autoBrain=false;setTimeout(()=>bs.autoBrain=true,10000);},
      triggerBlink,triggerDoubleBlink,
      toggleCursorFollow:()=>{bs.cursorFollow=!bs.cursorFollow;},
      toggleAutoBrain:()=>{bs.autoBrain=!bs.autoBrain;},
      wakeUp,
    };
    (window as any).__blobAPI=apiRef.current;

    // ── Main loop ──────────────────────────────────────────────────────────────
    function loop(now:number){
      const dt=Math.min((now-lastNow)/1000,0.05);
      lastNow=now;time+=dt;breathPhase+=dt;

      const BR=getBR();
      const cfg=E[bs.emotion];

      // FPS
      bs.frameCount++;
      if(now-bs.lastFpsTime>700){bs.fps=Math.round(bs.frameCount/((now-bs.lastFpsTime)/1000));bs.frameCount=0;bs.lastFpsTime=now;}

      // ── Lerp eye dimensions ────────────────────────────────────────────────
      const el = dt * 2.4;
      const tgtLH = cfg.pillH;
      const tgtLW = cfg.pillW;
      const tgtRH = cfg.rightPillH ?? cfg.pillH;
      const tgtRW = cfg.rightPillW ?? cfg.pillW;
      es.lPillH = lerp(es.lPillH, tgtLH, el);
      es.rPillH = lerp(es.rPillH, tgtRH, el);
      es.lPillW = lerp(es.lPillW, tgtLW, el);
      es.rPillW = lerp(es.rPillW, tgtRW, el);

      // ── Lerp body values ───────────────────────────────────────────────────
      bs.tilt       = lerp(bs.tilt,       cfg.tilt,       el);
      bs.spacing    = lerp(bs.spacing,    cfg.spacing,    el);
      bs.breathRate = lerp(bs.breathRate, cfg.breathRate, el*0.4);
      bs.breathDepth= lerp(bs.breathDepth,cfg.breathDepth,el*0.4);
      bs.wobbleAmp  = lerp(bs.wobbleAmp,  cfg.wobbleAmp,  el);
      bs.trembleAmp = lerp(bs.trembleAmp, cfg.trembleAmp, el*3);
      bs.glowMult   = lerp(bs.glowMult,   cfg.glowMult,   el);
      bs.glowFlicker= 1 + Math.sin(time*0.65)*0.035 + Math.sin(time*1.42)*0.018;
      const finalGlow = clamp(bs.glowMult * bs.glowFlicker, 0.12, 2.0);

      // ── Blink state machine ─────────────────────────────────────────────────
      // Schedule next autonomous blink
      bs.blinkTimer -= dt;
      if (bs.blinkTimer <= 0 && bs.emotion !== "sleeping" && bs.blinkPhase === 0) {
        if (Math.random() < 0.22) triggerDoubleBlink();
        else triggerBlink();
        bs.blinkTimer = rand(cfg.blinkMin, cfg.blinkMax);
      }

      // Drive blink phases
      let blinkAmt = 0;
      if (bs.blinkPhase > 0) {
        bs.blinkPT += dt;
        if (bs.blinkPhase === 1) {
          // Closing
          const t = Math.min(1, bs.blinkPT / BLINK_CLOSE);
          blinkAmt = easeInOut(t);
          if (t >= 1) { bs.blinkPhase = 2; bs.blinkPT = 0; }
        } else if (bs.blinkPhase === 2) {
          // Held closed
          blinkAmt = 1;
          if (bs.blinkPT >= BLINK_HOLD) { bs.blinkPhase = 3; bs.blinkPT = 0; }
        } else if (bs.blinkPhase === 3) {
          // Opening
          const t = Math.min(1, bs.blinkPT / BLINK_OPEN);
          blinkAmt = 1 - easeInOut(t);
          if (t >= 1) {
            bs.blinkPhase = 0; bs.blinkPT = 0; blinkAmt = 0;
            // Pending double blink? Schedule second blink
            if (bs.doubleDelay === -1) bs.doubleDelay = DOUBLE_GAP;
          }
        }
      } else if (bs.doubleDelay > 0) {
        bs.doubleDelay -= dt;
        if (bs.doubleDelay <= 0) { bs.doubleDelay = 0; triggerBlink(); }
      }

      // ── Autonomous brain ───────────────────────────────────────────────────
      if(bs.autoBrain){
        const inactive=(now-bs.lastInteract)/1000;
        bs.sleepiness=clamp((inactive-15)/25,0,1);
        if(bs.sleepiness>0.85&&bs.emotion!=="sleeping"&&bs.emotion!=="sleepy"&&!pulling){
          applyEmotion(bs.sleepiness>0.97?"sleeping":"sleepy");bs.activityState="sleeping";
        }
        bs.emotionTimer-=dt;
        if(bs.emotionTimer<=0&&!pulling&&bs.emotion!=="sleeping"){
          const pool=bs.sleepiness>0.4?["sleepy","sleepy","idle"]:NORMAL_EMOTIONS;
          applyEmotion(pool[Math.floor(Math.random()*pool.length)] as Emotion);
          bs.emotionTimer=rand(7,15);
        }
        bs.attentionTimer-=dt;
        if(bs.attentionTimer<=0){
          const modes:AttentionMode[]=bs.emotion==="sleeping"?["sleepyDrift","sleepyDrift"]:["lookingAround","followingCursor","staring","ignoring","lookingAround"];
          bs.attentionMode=modes[Math.floor(Math.random()*modes.length)];
          bs.attentionTimer=rand(5,13);
        }
      }

      // ── Cursor lean ────────────────────────────────────────────────────────
      const cdx=mouseX-(blobX+bs.leanX),cdy=mouseY-(blobY+bs.leanY);
      const cursorDist=Math.sqrt(cdx*cdx+cdy*cdy);
      if(bs.cursorFollow&&bs.emotion!=="sleeping"){
        const follow=bs.attentionMode==="followingCursor"||bs.attentionMode==="staring";
        const ignore=bs.attentionMode==="ignoring";
        if(follow&&cursorDist<BR*5){bs.targetLeanX=clamp(cdx*0.045,-9,9);bs.targetLeanY=clamp(cdy*0.028,-6,6);}
        else if(!ignore&&cursorDist<BR*1.6){bs.targetLeanX=clamp(cdx*0.012,-4,4);bs.targetLeanY=clamp(cdy*0.008,-3,3);}
        else{bs.targetLeanX*=0.97;bs.targetLeanY*=0.97;}
      }else{bs.targetLeanX*=0.96;bs.targetLeanY*=0.96;}
      bs.leanX=lerp(bs.leanX,bs.targetLeanX,dt*1.1);
      bs.leanY=lerp(bs.leanY,bs.targetLeanY,dt*1.1);
      if(cursorDist<BR*1.5&&bs.emotion==="idle"&&bs.autoBrain&&Math.random()<dt*0.06){
        applyEmotion("curious");bs.emotionTimer=rand(3,6);
      }

      // ── Physics ────────────────────────────────────────────────────────────
      jelloT+=dt;
      const jelloValue=jelloAmp>0.5?jelloAmp*Math.exp(-jelloT*3.8)*Math.sin(jelloT*17):0;
      const extraBreath=Math.sin(breathPhase*bs.breathRate*Math.PI*2)*BR*bs.breathDepth;

      if(pulling&&!returning){
        pullX=lerp(pullX,mouseX,0.17);pullY=lerp(pullY,mouseY,0.17);
        pullRadius=lerp(pullRadius,pullTargetR,dt*5.5);
      }
      if(returning){
        pullVX=(pullVX+(blobX-pullX)*0.042)*0.875;pullVY=(pullVY+(blobY-pullY)*0.042)*0.875;
        pullX+=pullVX;pullY+=pullVY;
        const abD=dist(pullX,pullY,blobX,blobY);
        pullRadius=lerp(pullRadius,0,dt*2.0+clamp(1-abD/(BR*0.9),0,1)*0.06);
        if(abD<BR*0.52||pullRadius<5){
          pulling=returning=false;pullRadius=0;
          jelloAmp=24+Math.random()*12;jelloAngle=Math.atan2(pullY-blobY,pullX-blobX);jelloT=0;
          if(bs.autoBrain){applyEmotion("happy");bs.emotionTimer=rand(2,4);}
          bs.activityState="recovering";
        }
      }
      let pullAngle=0,pullStretch=0;
      if(pulling&&pullRadius>2){
        pullAngle=Math.atan2(pullY-blobY,pullX-blobX);
        pullStretch=clamp(dist(pullX,pullY,blobX,blobY)*0.25,0,BR*0.37);
      }

      // ── Render ─────────────────────────────────────────────────────────────
      ctx.clearRect(0,0,canvas.width,canvas.height);
      ctx.fillStyle="#000";ctx.fillRect(0,0,canvas.width,canvas.height);

      const vcx=blobX+bs.leanX,vcy=blobY+bs.leanY;
      const mainPts=getBlobPoints(vcx,vcy,BR,jelloValue,jelloAngle,time,pullAngle,pullStretch,bs.wobbleAmp,bs.trembleAmp,extraBreath);

      if(pulling&&pullRadius>3){
        const pullPts=getPullPoints(pullX,pullY,pullRadius,time);
        if(dist(pullX,pullY,blobX,blobY)>BR*0.80+pullRadius*0.5)
          drawStrand(ctx,vcx,vcy,BR,pullX,pullY,pullRadius);
        drawBubble(ctx,pullPts,pullX,pullY,pullRadius,finalGlow);
      }
      drawBubble(ctx,mainPts,vcx,vcy,BR,finalGlow);

      // ── Eyes ────────────────────────────────────────────────────────────────
      // Base dimensions
      const baseH = BR * 0.680;
      const baseW = BR * 0.310;
      const eyeOffY = -BR * 0.13;
      const eyeSep  = BR * 0.295 * bs.spacing;

      // Apply blink: collapse height toward 0
      const blinkScale = 1 - blinkAmt;
      const lH = baseH * es.lPillH * blinkScale;
      const rH = baseH * es.rPillH * blinkScale;
      const lW = baseW * es.lPillW;
      const rW = baseW * es.rPillW;

      // Tilt is mirrored per eye (sign convention from emotion def)
      drawPillEye(ctx, vcx - eyeSep, vcy + eyeOffY, lW, lH, -bs.tilt, finalGlow);
      drawPillEye(ctx, vcx + eyeSep, vcy + eyeOffY, rW, rH,  bs.tilt, finalGlow);

      // Debug update
      bs.debugTimer-=dt;
      if(bs.debugTimer<=0){
        bs.debugTimer=0.12;
        setDebugInfo({emotion:bs.emotion,attentionMode:bs.attentionMode,activityState:bs.activityState,fps:bs.fps,dragging:pulling,autoBrain:bs.autoBrain,cursorFollow:bs.cursorFollow});
      }
      animId=requestAnimationFrame(loop);
    }

    animId=requestAnimationFrame(loop);

    // ── Input ──────────────────────────────────────────────────────────────────
    let nowMs=performance.now();
    const startPull=(x:number,y:number)=>{
      if(dist(x,y,blobX,blobY)<getBR()*1.1){
        pulling=true;returning=false;
        pullX=x;pullY=y;pullVX=0;pullVY=0;pullRadius=0;pullTargetR=getBR()*0.26;
        mouseX=x;mouseY=y;
        wakeUp();
        if(bs.autoBrain){applyEmotion("shocked");bs.emotionTimer=rand(1.2,2.2);}
        bs.activityState="interacting";bs.lastInteract=nowMs;
      }
    };
    const endPull=()=>{if(pulling&&!returning){returning=true;bs.activityState="recovering";}};

    const onMM=(e:MouseEvent)=>{mouseX=e.clientX;mouseY=e.clientY;};
    const onMD=(e:MouseEvent)=>{nowMs=performance.now();startPull(e.clientX,e.clientY);};
    const onMU=()=>endPull();
    const onTM=(e:TouchEvent)=>{e.preventDefault();mouseX=e.touches[0].clientX;mouseY=e.touches[0].clientY;};
    const onTS=(e:TouchEvent)=>{e.preventDefault();nowMs=performance.now();const t=e.touches[0];mouseX=t.clientX;mouseY=t.clientY;startPull(t.clientX,t.clientY);};
    const onTE=()=>endPull();

    canvas.addEventListener("mousemove",onMM);canvas.addEventListener("mousedown",onMD);canvas.addEventListener("mouseup",onMU);
    window.addEventListener("mouseup",onMU);
    canvas.addEventListener("touchmove",onTM,{passive:false});canvas.addEventListener("touchstart",onTS,{passive:false});canvas.addEventListener("touchend",onTE);

    return()=>{
      cancelAnimationFrame(animId);window.removeEventListener("resize",resize);window.removeEventListener("mouseup",onMU);
      canvas.removeEventListener("mousemove",onMM);canvas.removeEventListener("mousedown",onMD);canvas.removeEventListener("mouseup",onMU);
      canvas.removeEventListener("touchmove",onTM);canvas.removeEventListener("touchstart",onTS);canvas.removeEventListener("touchend",onTE);
      delete (window as any).__blobAPI;
    };
  },[]);

  return(
    <>
      <canvas ref={canvasRef} style={{display:"block",width:"100vw",height:"100vh",background:"#000",cursor:"none",userSelect:"none",touchAction:"none"}}/>
      <DebugPanel info={debugInfo} api={apiRef.current} visible={debugVisible} onToggle={()=>setDebugVisible(v=>!v)}/>
    </>
  );
}
