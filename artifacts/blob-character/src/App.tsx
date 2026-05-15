import { useEffect, useRef, useState } from "react";

// ─── Emotion system ───────────────────────────────────────────────────────────

type Emotion = "idle"|"curious"|"happy"|"excited"|"nervous"|"focused"|"sleepy"|"sleeping"|"shocked"|"suspicious";
type AttentionMode = "lookingAround"|"followingCursor"|"staring"|"ignoring"|"sleepyDrift";
type ActivityState = "calm"|"alert"|"interacting"|"recovering"|"sleeping";

// Per-eye shape params (all values smoothly interpolated each frame)
interface EyeShapeDef {
  openFrac:   number; // 0–1.4: how tall the eye is (1 = full base height)
  topBow:     number; // -1…1: >0 = top cap arches higher (excited), <0 = flat/squash (focused)
  botSquint:  number; // 0–1: bottom cap bows UP into the eye (happy squint)
  outerDroop: number; // 0–1: outer corner of top cap drops (sleepy droop)
  innerDroop: number; // 0–1: inner corner of top cap drops (worried furrowed brow)
  wMult:      number; // width scale
}

interface EmotionDef {
  left:       EyeShapeDef;
  right:      EyeShapeDef;
  tilt:       number; // eye rotation (mirrored per eye)
  spacing:    number; // distance between eyes multiplier
  blinkMin:   number;
  blinkMax:   number;
  breathRate: number;
  breathDepth:number;
  wobbleAmp:  number;
  trembleAmp: number;
  glowMult:   number;
}

const sym = (o:Partial<EyeShapeDef>):EyeShapeDef => ({openFrac:1,topBow:0,botSquint:0,outerDroop:0,innerDroop:0,wMult:1,...o});

const E: Record<Emotion, EmotionDef> = {
  idle: {
    left:  sym({openFrac:0.88}),
    right: sym({openFrac:0.88}),
    tilt:0, spacing:1.00, blinkMin:3.0, blinkMax:5.5,
    breathRate:0.35, breathDepth:0.018, wobbleAmp:1.00, trembleAmp:0, glowMult:1.00,
  },
  curious: {
    left:  sym({openFrac:1.10, topBow:0.32, innerDroop:0.30}),
    right: sym({openFrac:1.10, topBow:0.32, innerDroop:0.30}),
    tilt:0.07, spacing:0.93, blinkMin:4.5, blinkMax:8.5,
    breathRate:0.44, breathDepth:0.020, wobbleAmp:1.20, trembleAmp:0, glowMult:1.08,
  },
  happy: {
    left:  sym({openFrac:0.70, topBow:-0.15, botSquint:0.72, outerDroop:0.12}),
    right: sym({openFrac:0.70, topBow:-0.15, botSquint:0.72, outerDroop:0.12}),
    tilt:-0.06, spacing:1.06, blinkMin:2.8, blinkMax:5.0,
    breathRate:0.42, breathDepth:0.022, wobbleAmp:1.15, trembleAmp:0, glowMult:1.12,
  },
  excited: {
    left:  sym({openFrac:1.32, topBow:0.72, botSquint:-0.20}),
    right: sym({openFrac:1.32, topBow:0.72, botSquint:-0.20}),
    tilt:0.02, spacing:1.08, blinkMin:1.4, blinkMax:2.5,
    breathRate:0.72, breathDepth:0.030, wobbleAmp:1.65, trembleAmp:0, glowMult:1.30,
  },
  nervous: {
    left:  sym({openFrac:0.75, topBow:-0.10, innerDroop:0.58}),
    right: sym({openFrac:0.75, topBow:-0.10, innerDroop:0.58}),
    tilt:0.04, spacing:0.90, blinkMin:0.6, blinkMax:1.8,
    breathRate:0.80, breathDepth:0.014, wobbleAmp:0.65, trembleAmp:1.0, glowMult:0.88,
  },
  focused: {
    left:  sym({openFrac:0.48, topBow:-0.40, botSquint:0.12, wMult:1.22}),
    right: sym({openFrac:0.48, topBow:-0.40, botSquint:0.12, wMult:1.22}),
    tilt:0, spacing:1.00, blinkMin:6.5, blinkMax:11.0,
    breathRate:0.28, breathDepth:0.012, wobbleAmp:0.50, trembleAmp:0, glowMult:1.18,
  },
  sleepy: {
    left:  sym({openFrac:0.36, topBow:-0.08, outerDroop:0.82}),
    right: sym({openFrac:0.36, topBow:-0.08, outerDroop:0.82}),
    tilt:-0.05, spacing:1.00, blinkMin:1.8, blinkMax:3.2,
    breathRate:0.20, breathDepth:0.026, wobbleAmp:0.40, trembleAmp:0, glowMult:0.65,
  },
  sleeping: {
    left:  sym({openFrac:0.03}),
    right: sym({openFrac:0.03}),
    tilt:0, spacing:1.00, blinkMin:999, blinkMax:999,
    breathRate:0.13, breathDepth:0.032, wobbleAmp:0.18, trembleAmp:0, glowMult:0.30,
  },
  shocked: {
    left:  sym({openFrac:1.42, topBow:0.85, botSquint:-0.30}),
    right: sym({openFrac:1.42, topBow:0.85, botSquint:-0.30}),
    tilt:0, spacing:1.12, blinkMin:8.0, blinkMax:15.0,
    breathRate:0.95, breathDepth:0.038, wobbleAmp:2.20, trembleAmp:0, glowMult:1.45,
  },
  suspicious: {
    left:  sym({openFrac:0.82, topBow:0.05, innerDroop:0.10}),
    right: sym({openFrac:0.54, topBow:-0.28, outerDroop:0.60, innerDroop:0.22, botSquint:0.18}),
    tilt:0.09, spacing:0.95, blinkMin:4.0, blinkMax:9.0,
    breathRate:0.35, breathDepth:0.015, wobbleAmp:0.78, trembleAmp:0, glowMult:0.92,
  },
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

// ─── Expressive eye — deformable capsule with eyelid control ─────────────────
//
//  sign = -1 (left eye): "outer" = left side of the eye (-x in local space)
//  sign = +1 (right eye): "outer" = right side of the eye (+x in local space)
//
//  Shape knobs:
//    topBow      > 0 → top cap arches higher (excited/surprised)
//                < 0 → top cap is flatter / squashed inward (focused/sleepy)
//    botSquint   > 0 → bottom cap bows UP, shrinking the eye from below (happy squint)
//                < 0 → bottom cap pushed DOWN (fully open shocked look)
//    outerDroop  > 0 → outer top corner drops (heavy sleepy lid)
//    innerDroop  > 0 → inner top corner drops (furrowed brow / worried)

function drawExpressiveEye(
  ctx:CanvasRenderingContext2D,
  ex:number,ey:number,      // eye center position
  hw:number,                // half-width
  openH:number,             // current open height (blink collapses this toward 0)
  topBow:number,
  botSquint:number,
  outerDroop:number,
  innerDroop:number,
  tilt:number,
  sign:number,              // -1=left, +1=right
  glowMult:number
){
  ctx.save();
  ctx.translate(ex,ey);
  ctx.rotate(tilt*sign);

  // ── Closed / sleeping state ─────────────────────────────────────────────────
  if(openH<3){
    ctx.beginPath();
    ctx.moveTo(-hw*1.7,0);ctx.lineTo(hw*1.7,0);
    ctx.strokeStyle="rgba(255,255,255,0.82)";
    ctx.lineWidth=openH<0.8?1.3:2.2;
    ctx.lineCap="round";
    ctx.shadowColor=`rgba(200,240,255,${0.65*glowMult})`;
    ctx.shadowBlur=6*glowMult;
    ctx.stroke();
    ctx.restore();return;
  }

  // ── Geometry ────────────────────────────────────────────────────────────────
  // Outer/inner x in local space
  const ox=sign*hw;   // outer corner x  (left eye: ox=-hw, right: ox=+hw)
  const ix=-sign*hw;  // inner corner x

  // Straight side height (vertical wall between caps)
  const sideH=Math.max(0,openH*0.22);

  // Cap protrusion height (how far cap extends beyond sideH)
  const capProj=Math.max(hw*0.85,openH*0.30);

  // ── Top cap ─────────────────────────────────────────────────────────────────
  // Base corner y (top of straight side)
  const baseTopY=-sideH;
  // Drooping shifts the corner downward (positive y = lower = more closed)
  const topOuterCornerY=baseTopY+outerDroop*openH*0.52;
  const topInnerCornerY=baseTopY+innerDroop*openH*0.22;
  // Apex: center top — positive topBow pushes it higher (more negative y)
  const topApexY=-(sideH+capProj*(1+topBow*0.55));

  // ── Bottom cap ───────────────────────────────────────────────────────────────
  // botSquint>0 → apex moves UP (less negative — bows into the eye)
  // botSquint<0 → apex moves DOWN (more positive — eye opens wider at bottom)
  const botOuterCornerY=sideH;
  const botInnerCornerY=sideH;
  const botApexY=sideH+capProj*(1-botSquint*0.62);

  // ── Draw path ─────────────────────────────────────────────────────────────────
  ctx.beginPath();

  // Start at outer-top corner
  ctx.moveTo(ox,topOuterCornerY);

  // TOP CAP: outer corner → apex → inner corner
  // Control points: pull toward the apex, biased by corner heights
  const tCP1x=ox*0.30;
  const tCP1y=topApexY+(topOuterCornerY-topApexY)*0.08;
  const tCP2x=ix*0.30;
  const tCP2y=topApexY+(topInnerCornerY-topApexY)*0.08;
  ctx.bezierCurveTo(tCP1x,tCP1y,tCP2x,tCP2y,ix,topInnerCornerY);

  // Inner side: straight down
  ctx.lineTo(ix,botInnerCornerY);

  // BOTTOM CAP: inner corner → apex → outer corner
  const bCP1x=ix*0.30;
  const bCP2x=ox*0.30;
  ctx.bezierCurveTo(bCP1x,botApexY,bCP2x,botApexY,ox,botOuterCornerY);

  // Outer side: back to start (closePath)
  ctx.closePath();

  // ── Fill ──────────────────────────────────────────────────────────────────────
  ctx.shadowColor=`rgba(215,248,255,${0.90*glowMult})`;
  ctx.shadowBlur=15*clamp(glowMult,0.25,1.9);
  ctx.fillStyle="rgba(255,255,255,0.97)";
  ctx.fill();

  // ── Specular ──────────────────────────────────────────────────────────────────
  ctx.save();ctx.clip();
  ctx.shadowBlur=0;ctx.shadowColor="transparent";
  // Highlight in upper-outer quadrant
  const hlX=ox*0.18;
  const hlY=(topApexY*0.30)-sideH*0.25;
  ctx.beginPath();
  ctx.ellipse(hlX,hlY,hw*0.58,hw*0.80,0,0,Math.PI*2);
  ctx.fillStyle="rgba(255,255,255,0.44)";ctx.fill();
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

    // ── Smoothed eye shape state (each field lerped toward emotion target) ─────
    // We track left and right eye separately for asymmetric emotions
    const es={
      lOpenFrac:0.88, rOpenFrac:0.88,
      lTopBow:0, rTopBow:0,
      lBotSquint:0, rBotSquint:0,
      lOuterDroop:0, rOuterDroop:0,
      lInnerDroop:0, rInnerDroop:0,
      lWMult:1, rWMult:1,
    };

    // ── Behavior state ─────────────────────────────────────────────────────────
    const bs={
      emotion:"idle" as Emotion,
      attentionMode:"lookingAround" as AttentionMode,
      activityState:"calm" as ActivityState,
      autoBrain:true,
      // Body smoothed
      tilt:0, spacing:1.0, glowMult:1.0,
      breathRate:0.35, breathDepth:0.018,
      wobbleAmp:1.0, trembleAmp:0,
      // Blink (single shared animation — both eyes blink together)
      blinkAmt:0,       // 0=open, 1=closed
      blinkDir:0,       // 0=none, 1=closing, -1=opening
      blinkTimer:rand(2,4),
      doublePending:false,
      // Autonomous timers
      emotionTimer:rand(5,10),
      attentionTimer:rand(4,9),
      lastInteract:performance.now(),
      sleepiness:0,
      // Cursor follow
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
      if(e!=="sleeping") bs.blinkTimer=rand(cfg.blinkMin*0.8,cfg.blinkMax);
    };

    const triggerBlink=()=>{
      if(bs.blinkDir===0){bs.blinkAmt=0;bs.blinkDir=1;}
    };
    const triggerDoubleBlink=()=>{triggerBlink();bs.doublePending=true;};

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

      // ── Lerp eye shape toward emotion targets ──────────────────────────────
      const el=dt*2.0;
      const el2=dt*2.8; // slightly faster for droop/bow which need to feel snappy
      es.lOpenFrac    =lerp(es.lOpenFrac,   cfg.left.openFrac,   el);
      es.rOpenFrac    =lerp(es.rOpenFrac,   cfg.right.openFrac,  el);
      es.lTopBow      =lerp(es.lTopBow,     cfg.left.topBow,     el2);
      es.rTopBow      =lerp(es.rTopBow,     cfg.right.topBow,    el2);
      es.lBotSquint   =lerp(es.lBotSquint,  cfg.left.botSquint,  el2);
      es.rBotSquint   =lerp(es.rBotSquint,  cfg.right.botSquint, el2);
      es.lOuterDroop  =lerp(es.lOuterDroop, cfg.left.outerDroop, el2);
      es.rOuterDroop  =lerp(es.rOuterDroop, cfg.right.outerDroop,el2);
      es.lInnerDroop  =lerp(es.lInnerDroop, cfg.left.innerDroop, el2);
      es.rInnerDroop  =lerp(es.rInnerDroop, cfg.right.innerDroop,el2);
      es.lWMult       =lerp(es.lWMult,      cfg.left.wMult,      el);
      es.rWMult       =lerp(es.rWMult,      cfg.right.wMult,     el);

      // ── Lerp body values ───────────────────────────────────────────────────
      bs.tilt      =lerp(bs.tilt,      cfg.tilt,      el);
      bs.spacing   =lerp(bs.spacing,   cfg.spacing,   el);
      bs.breathRate=lerp(bs.breathRate,cfg.breathRate,el*0.4);
      bs.breathDepth=lerp(bs.breathDepth,cfg.breathDepth,el*0.4);
      bs.wobbleAmp =lerp(bs.wobbleAmp, cfg.wobbleAmp, el);
      bs.trembleAmp=lerp(bs.trembleAmp,cfg.trembleAmp,el*3);
      bs.glowMult  =lerp(bs.glowMult,  cfg.glowMult,  el);
      bs.glowFlicker=1+Math.sin(time*0.65)*0.035+Math.sin(time*1.42)*0.018;
      const finalGlow=clamp(bs.glowMult*bs.glowFlicker,0.12,2.0);

      // ── Blink animation ────────────────────────────────────────────────────
      bs.blinkTimer-=dt;
      if(bs.blinkTimer<=0&&bs.emotion!=="sleeping"){
        Math.random()<0.22?triggerDoubleBlink():triggerBlink();
        bs.blinkTimer=rand(cfg.blinkMin,cfg.blinkMax);
      }

      // Animate: close fast (80ms), open slower (200ms)
      if(bs.blinkDir===1){
        bs.blinkAmt=Math.min(1,bs.blinkAmt+dt*14);
        if(bs.blinkAmt>=1)bs.blinkDir=-1;
      }else if(bs.blinkDir===-1){
        bs.blinkAmt=Math.max(0,bs.blinkAmt-dt*5.5);
        if(bs.blinkAmt<=0){
          bs.blinkDir=0;
          if(bs.doublePending){bs.doublePending=false;setTimeout(()=>triggerBlink(),115);}
        }
      }
      const blink=easeInOut(clamp(bs.blinkAmt,0,1));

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

      // ── Draw eyes ──────────────────────────────────────────────────────────
      const baseH=BR*0.680;
      const eyeOffY=-BR*0.13;
      const eyeSep=BR*0.295*bs.spacing;

      // Apply blink: collapse openFrac toward 0
      const lOpenH=baseH*es.lOpenFrac*(1-blink);
      const rOpenH=baseH*es.rOpenFrac*(1-blink);

      const lhw=BR*0.155*es.lWMult;
      const rhw=BR*0.155*es.rWMult;

      drawExpressiveEye(ctx,vcx-eyeSep,vcy+eyeOffY,lhw,lOpenH,es.lTopBow,es.lBotSquint,es.lOuterDroop,es.lInnerDroop,bs.tilt,-1,finalGlow);
      drawExpressiveEye(ctx,vcx+eyeSep,vcy+eyeOffY,rhw,rOpenH,es.rTopBow,es.rBotSquint,es.rOuterDroop,es.rInnerDroop,bs.tilt, 1,finalGlow);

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
