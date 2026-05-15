import { useEffect, useRef, useState } from "react";

// ─── Emotion configs ──────────────────────────────────────────────────────────

type Emotion = "idle"|"curious"|"happy"|"excited"|"nervous"|"focused"|"sleepy"|"sleeping"|"shocked"|"suspicious";
type AttentionMode = "lookingAround"|"followingCursor"|"staring"|"ignoring"|"sleepyDrift";
type ActivityState = "calm"|"alert"|"interacting"|"recovering"|"sleeping";

interface EmotionDef {
  leftOpen:number; rightOpen:number;
  tilt:number; spacingMult:number; widthMult:number;
  blinkMin:number; blinkMax:number;
  breathRate:number; breathDepth:number;
  wobbleAmp:number; trembleAmp:number; glowMult:number;
}

const E: Record<Emotion, EmotionDef> = {
  idle:       {leftOpen:0.88,rightOpen:0.88,tilt:0,    spacingMult:1.00,widthMult:1.00,blinkMin:3.0, blinkMax:5.5, breathRate:0.35,breathDepth:0.018,wobbleAmp:1.00,trembleAmp:0,  glowMult:1.00},
  curious:    {leftOpen:1.08,rightOpen:1.08,tilt:0.07, spacingMult:0.93,widthMult:1.00,blinkMin:4.5, blinkMax:8.5, breathRate:0.44,breathDepth:0.020,wobbleAmp:1.20,trembleAmp:0,  glowMult:1.08},
  happy:      {leftOpen:0.72,rightOpen:0.72,tilt:-0.06,spacingMult:1.06,widthMult:0.95,blinkMin:2.8, blinkMax:5.0, breathRate:0.42,breathDepth:0.022,wobbleAmp:1.15,trembleAmp:0,  glowMult:1.12},
  excited:    {leftOpen:1.22,rightOpen:1.22,tilt:0.02, spacingMult:1.08,widthMult:1.08,blinkMin:1.4, blinkMax:2.5, breathRate:0.72,breathDepth:0.030,wobbleAmp:1.65,trembleAmp:0,  glowMult:1.30},
  nervous:    {leftOpen:0.78,rightOpen:0.78,tilt:0.00, spacingMult:0.90,widthMult:0.85,blinkMin:0.7, blinkMax:1.8, breathRate:0.80,breathDepth:0.014,wobbleAmp:0.65,trembleAmp:1.0, glowMult:0.88},
  focused:    {leftOpen:0.62,rightOpen:0.62,tilt:0.00, spacingMult:1.00,widthMult:1.18,blinkMin:6.5, blinkMax:11.0,breathRate:0.28,breathDepth:0.012,wobbleAmp:0.50,trembleAmp:0,  glowMult:1.18},
  sleepy:     {leftOpen:0.42,rightOpen:0.42,tilt:-0.04,spacingMult:1.00,widthMult:0.88,blinkMin:1.8, blinkMax:3.2, breathRate:0.20,breathDepth:0.026,wobbleAmp:0.40,trembleAmp:0,  glowMult:0.65},
  sleeping:   {leftOpen:0.04,rightOpen:0.04,tilt:0.00, spacingMult:1.00,widthMult:1.00,blinkMin:999, blinkMax:999, breathRate:0.13,breathDepth:0.032,wobbleAmp:0.18,trembleAmp:0,  glowMult:0.30},
  shocked:    {leftOpen:1.35,rightOpen:1.35,tilt:0.00, spacingMult:1.12,widthMult:1.12,blinkMin:8.0, blinkMax:15.0,breathRate:0.95,breathDepth:0.038,wobbleAmp:2.20,trembleAmp:0,  glowMult:1.45},
  suspicious: {leftOpen:0.88,rightOpen:0.55,tilt:0.09, spacingMult:0.95,widthMult:1.00,blinkMin:4.0, blinkMax:9.0, breathRate:0.35,breathDepth:0.015,wobbleAmp:0.78,trembleAmp:0,  glowMult:0.92},
};

const NORMAL_EMOTIONS: Emotion[] = ["idle","curious","happy","focused","suspicious","idle","idle"];

// ─── Math helpers ─────────────────────────────────────────────────────────────

function dist(x1:number,y1:number,x2:number,y2:number){return Math.sqrt((x2-x1)**2+(y2-y1)**2);}
function lerp(a:number,b:number,t:number){return a+(b-a)*t;}
function clamp(v:number,lo:number,hi:number){return Math.max(lo,Math.min(hi,v));}
function easeInOut(t:number){return t<0.5?2*t*t:-1+(4-2*t)*t;}
function rand(a:number,b:number){return a+Math.random()*(b-a);}

// ─── Smooth Catmull-Rom path ──────────────────────────────────────────────────

function smoothPath(ctx:CanvasRenderingContext2D, pts:{x:number;y:number}[]){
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

function getBlobPoints(
  cx:number,cy:number,baseR:number,
  jelloValue:number,jelloAngle:number,
  time:number,
  pullAngle=0,pullStretch=0,
  wobbleAmp=1.0,trembleAmp=0,extraBreath=0,
  N=64
):{x:number;y:number}[]{
  const gravSquash=0.09;
  const weightShift=Math.sin(time*0.20)*6*wobbleAmp;
  const breathe=Math.sin(time*0.42)*3.5*wobbleAmp+extraBreath;
  return Array.from({length:N},(_,i)=>{
    const a=(i/N)*Math.PI*2;
    const wobble=(
      Math.sin(a*2+time*0.30)*4.5+
      Math.sin(a*3-time*0.24)*3.0+
      Math.sin(a*4+time*0.48)*2.0+
      Math.sin(a*1-time*0.13)*weightShift+
      breathe
    )*wobbleAmp;
    const tremble=trembleAmp>0
      ?(Math.sin(a*8+time*18)*1.5+Math.sin(a*11-time*22)*1.0)*trembleAmp : 0;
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
  smoothPath(ctx,pts);
  ctx.clip();
  const box=radius*2.8;
  ctx.fillStyle="#000814";
  ctx.fillRect(cx-box,cy-box,box*2,box*2);

  const g1=clamp(glowMult,0.15,2.0);
  smoothPath(ctx,pts);
  ctx.shadowColor=`rgba(60,190,255,${g1})`;ctx.shadowBlur=48;
  ctx.strokeStyle=`rgba(80,200,255,${0.15*g1})`;ctx.lineWidth=28;ctx.stroke();

  smoothPath(ctx,pts);
  ctx.shadowColor=`rgba(180,240,255,${0.95*g1})`;ctx.shadowBlur=18;
  ctx.strokeStyle=`rgba(200,248,255,${0.55*g1})`;ctx.lineWidth=7;ctx.stroke();

  smoothPath(ctx,pts);
  ctx.shadowColor=`rgba(255,255,255,${0.6*g1})`;ctx.shadowBlur=6;
  ctx.strokeStyle=`rgba(230,252,255,${0.80*g1})`;ctx.lineWidth=2.5;ctx.stroke();

  ctx.shadowColor="transparent";ctx.shadowBlur=0;
  const off=radius*0.25;
  const hl=ctx.createRadialGradient(cx-off,cy-off*1.5,0,cx-off,cy-off,radius*0.55);
  hl.addColorStop(0,"rgba(255,255,255,0.13)");hl.addColorStop(1,"rgba(255,255,255,0)");
  ctx.fillStyle=hl;ctx.fillRect(cx-box,cy-box,box*2,box*2);
  ctx.restore();

  ctx.save();
  smoothPath(ctx,pts);
  ctx.shadowColor=`rgba(60,180,255,${0.45*g1})`;ctx.shadowBlur=22;
  ctx.strokeStyle=`rgba(100,210,255,${0.50*g1})`;ctx.lineWidth=1.8;ctx.stroke();
  ctx.restore();
}

function drawStrand(ctx:CanvasRenderingContext2D,x1:number,y1:number,r1:number,x2:number,y2:number,r2:number){
  const d=dist(x1,y1,x2,y2),maxD=r1+r2*2.8;
  if(d>=maxD||r2<3)return;
  const t=clamp(1-(d-r1*0.15)/(maxD-r1*0.15),0,1);
  const w1=r1*0.48*t,w2=r2*0.55*t;
  const ang=Math.atan2(y2-y1,x2-x1),perp=ang+Math.PI/2;
  const e1x=x1+Math.cos(ang)*r1*0.80,e1y=y1+Math.sin(ang)*r1*0.80;
  const e2x=x2-Math.cos(ang)*r2*0.72,e2y=y2-Math.sin(ang)*r2*0.72;
  const cp1x=e1x+Math.cos(ang)*d*0.22,cp1y=e1y+Math.sin(ang)*d*0.22;
  const cp2x=e2x-Math.cos(ang)*d*0.22,cp2y=e2y-Math.sin(ang)*d*0.22;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(e1x+Math.cos(perp)*w1,e1y+Math.sin(perp)*w1);
  ctx.bezierCurveTo(cp1x+Math.cos(perp)*w1*0.4,cp1y+Math.sin(perp)*w1*0.4,cp2x+Math.cos(perp)*w2*0.4,cp2y+Math.sin(perp)*w2*0.4,e2x+Math.cos(perp)*w2,e2y+Math.sin(perp)*w2);
  ctx.lineTo(e2x-Math.cos(perp)*w2,e2y-Math.sin(perp)*w2);
  ctx.bezierCurveTo(cp2x-Math.cos(perp)*w2*0.4,cp2y-Math.sin(perp)*w2*0.4,cp1x-Math.cos(perp)*w1*0.4,cp1y-Math.sin(perp)*w1*0.4,e1x-Math.cos(perp)*w1,e1y-Math.sin(perp)*w1);
  ctx.closePath();
  const grd=ctx.createLinearGradient(x1,y1,x2,y2);
  grd.addColorStop(0,`rgba(60,190,255,${t*0.70})`);
  grd.addColorStop(0.5,`rgba(40,160,255,${t*0.45})`);
  grd.addColorStop(1,`rgba(60,190,255,${t*0.70})`);
  ctx.fillStyle=grd;
  ctx.shadowColor="rgba(80,200,255,0.4)";ctx.shadowBlur=8;
  ctx.fill();ctx.restore();
}

// ─── Eyes — true vertical pill, per-eye openness, tilt, glow ─────────────────

function drawPillEyes(
  ctx:CanvasRenderingContext2D,
  bx:number,by:number,br:number,
  leftOpen:number,rightOpen:number,
  leftBlink:number,rightBlink:number,
  tilt:number,spacingMult:number,widthMult:number,glowMult:number
){
  const eyeOffY=-br*0.13;
  const eyeSep=br*0.295*spacingMult;
  const pillBaseW=br*0.310*widthMult;
  const pillBaseH=br*0.680;
  const pillR=pillBaseW/2;

  ([
    {x:bx-eyeSep, open:leftOpen,  blink:leftBlink,  sign:-1},
    {x:bx+eyeSep, open:rightOpen, blink:rightBlink, sign: 1},
  ] as const).forEach(({x:ex,open,blink,sign})=>{
    const ey=by+eyeOffY;
    const bp=easeInOut(clamp(blink,0,1));
    const pillH=pillBaseH*open*(1-bp);
    const isAsleep=open<0.10;

    ctx.save();
    ctx.translate(ex,ey);
    ctx.rotate(tilt*sign);

    if(pillH<=2.5){
      // Closed or sleeping — thin glowing line
      ctx.beginPath();
      ctx.moveTo(-pillR*1.8,0);ctx.lineTo(pillR*1.8,0);
      ctx.strokeStyle="rgba(255,255,255,0.80)";
      ctx.lineWidth=isAsleep?1.5:2.5;
      ctx.lineCap="round";
      ctx.shadowColor=`rgba(200,240,255,${0.65*glowMult})`;
      ctx.shadowBlur=isAsleep?5:9;
      ctx.stroke();
    } else {
      const halfH=pillH/2;
      const innerH=Math.max(0,halfH-pillR);
      ctx.beginPath();
      ctx.moveTo(pillR,-innerH);
      ctx.lineTo(pillR,innerH);
      ctx.arc(0,innerH,pillR,0,Math.PI);
      ctx.lineTo(-pillR,-innerH);
      ctx.arc(0,-innerH,pillR,Math.PI,0);
      ctx.closePath();
      ctx.shadowColor=`rgba(210,245,255,${0.88*glowMult})`;
      ctx.shadowBlur=14*clamp(glowMult,0.3,1.8);
      ctx.fillStyle="rgba(255,255,255,0.97)";
      ctx.fill();
      // Inner specular
      ctx.save();ctx.clip();
      ctx.shadowBlur=0;ctx.shadowColor="transparent";
      ctx.beginPath();
      ctx.ellipse(-pillR*0.15,-innerH*0.55-pillR*0.1,pillR*0.55,pillR*0.75,0,0,Math.PI*2);
      ctx.fillStyle="rgba(255,255,255,0.46)";ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  });
}

// ─── Debug Panel ──────────────────────────────────────────────────────────────

interface DebugInfo {
  emotion:Emotion; attentionMode:AttentionMode; activityState:ActivityState;
  fps:number; dragging:boolean; autoBrain:boolean; cursorFollow:boolean;
}
interface BlobAPI {
  setEmotion:(e:Emotion)=>void; triggerBlink:()=>void; triggerDoubleBlink:()=>void;
  toggleCursorFollow:()=>void; toggleAutoBrain:()=>void; wakeUp:()=>void;
}

function DebugPanel({info,api,visible,onToggle}:{info:DebugInfo;api:BlobAPI;visible:boolean;onToggle:()=>void}){
  const emotions:Emotion[]=["idle","curious","happy","excited","nervous","focused","sleepy","sleeping","shocked","suspicious"];
  const base={
    fontFamily:"monospace",fontSize:11,display:"block" as const,
    width:"100%",padding:"4px 8px",margin:"2px 0",
    background:"rgba(40,130,200,0.12)",border:"1px solid rgba(60,180,255,0.25)",
    borderRadius:4,color:"#90ccf0",cursor:"pointer" as const,textAlign:"left" as const,
  };
  const toggle=(on:boolean)=>({...base,background:on?"rgba(60,180,255,0.25)":"rgba(40,130,200,0.08)",color:on?"#d0eeff":"#5090b0"});
  const sep={borderTop:"1px solid rgba(60,180,255,0.18)",margin:"6px 0 4px"};

  return(
    <div style={{position:"fixed",top:12,right:12,zIndex:200,fontFamily:"monospace"}}>
      <button onClick={onToggle} style={{...base,fontWeight:"bold",marginBottom:6}}>
        {visible?"▾ Debug Panel":"▸ Debug Panel"}
      </button>
      {visible&&(
        <div style={{background:"rgba(0,6,18,0.88)",border:"1px solid rgba(60,180,255,0.22)",borderRadius:8,padding:10,width:185,backdropFilter:"blur(10px)"}}>
          <div style={{fontSize:11,color:"#5090b0",lineHeight:1.7,marginBottom:6}}>
            <div>emotion: <b style={{color:"#a0dcff"}}>{info.emotion}</b></div>
            <div>attention: <b style={{color:"#a0dcff"}}>{info.attentionMode}</b></div>
            <div>activity: <b style={{color:"#a0dcff"}}>{info.activityState}</b></div>
            <div>fps: <b style={{color:info.fps>50?"#80ff90":"#ffb060"}}>{info.fps}</b></div>
            <div>dragging: <b style={{color:info.dragging?"#f0a020":"#a0dcff"}}>{info.dragging?"yes":"no"}</b></div>
          </div>
          <div style={sep}/>
          {emotions.map(e=><button key={e} onClick={()=>api.setEmotion(e)} style={base}>Force {e}</button>)}
          <div style={sep}/>
          <button onClick={()=>api.triggerBlink()} style={base}>Trigger Blink</button>
          <button onClick={()=>api.triggerDoubleBlink()} style={base}>Trigger Double Blink</button>
          <div style={sep}/>
          <button onClick={()=>api.toggleCursorFollow()} style={toggle(info.cursorFollow)}>Cursor Follow: {info.cursorFollow?"ON":"OFF"}</button>
          <button onClick={()=>api.toggleAutoBrain()} style={toggle(info.autoBrain)}>Auto Brain: {info.autoBrain?"ON":"OFF"}</button>
        </div>
      )}
    </div>
  );
}

// ─── Main App ─────────────────────────────────────────────────────────────────

export default function App(){
  const canvasRef=useRef<HTMLCanvasElement>(null);
  const [debugVisible,setDebugVisible]=useState(true);
  const [debugInfo,setDebugInfo]=useState<DebugInfo>({
    emotion:"idle",attentionMode:"lookingAround",activityState:"calm",
    fps:60,dragging:false,autoBrain:true,cursorFollow:true,
  });

  // Stable API ref — initialized with no-ops, filled in by effect
  const apiRef=useRef<BlobAPI>({
    setEmotion:()=>{},triggerBlink:()=>{},triggerDoubleBlink:()=>{},
    toggleCursorFollow:()=>{},toggleAutoBrain:()=>{},wakeUp:()=>{},
  });

  useEffect(()=>{
    const canvas=canvasRef.current!;
    const ctx=canvas.getContext("2d")!;
    let animId:number;

    const resize=()=>{canvas.width=window.innerWidth;canvas.height=window.innerHeight;};
    resize();
    window.addEventListener("resize",resize);

    const getBR=()=>Math.min(canvas.width,canvas.height)*0.19;
    const blobX=canvas.width/2,blobY=canvas.height/2;

    // ── Smooth behavior state ──────────────────────────────────────────────────
    const bs={
      // Current emotion label
      emotion:"idle" as Emotion,
      attentionMode:"lookingAround" as AttentionMode,
      activityState:"calm" as ActivityState,
      autoBrain:true,
      // Smoothed eye values (lerped each frame)
      leftOpen:0.88,rightOpen:0.88,tilt:0,spacingMult:1.0,widthMult:1.0,
      // Smoothed body values
      breathRate:0.35,breathDepth:0.018,wobbleAmp:1.0,trembleAmp:0,glowMult:1.0,
      // Blink animation
      leftBlink:0,rightBlink:0,leftBlinkDir:0,rightBlinkDir:0,
      blinkTimer:rand(2,4),
      doublePending:false,
      // Autonomous timers
      emotionTimer:rand(5,10),
      attentionTimer:rand(4,9),
      // Inactivity / sleep
      lastInteract:performance.now(),
      sleepiness:0,
      // Cursor lean
      cursorFollow:true,
      leanX:0,leanY:0,targetLeanX:0,targetLeanY:0,
      // Glow flicker
      glowFlicker:1.0,
      // FPS
      fps:60.0,frameCount:0,lastFpsTime:performance.now(),
      // Debug refresh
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

    const triggerBlink=(both=true)=>{
      if(bs.leftBlinkDir===0){bs.leftBlink=0;bs.leftBlinkDir=1;}
      if(both&&bs.rightBlinkDir===0){bs.rightBlink=0;bs.rightBlinkDir=1;}
    };

    const triggerDoubleBlink=()=>{triggerBlink();bs.doublePending=true;};

    const wakeUp=()=>{
      if(bs.emotion==="sleeping"||bs.emotion==="sleepy"){
        applyEmotion("idle");
        bs.activityState="alert";
        bs.sleepiness=0;
      }
      bs.lastInteract=performance.now();
    };

    // Wire up stable API ref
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
      lastNow=now; time+=dt; breathPhase+=dt;

      const BR=getBR();
      const cfg=E[bs.emotion];

      // FPS
      bs.frameCount++;
      if(now-bs.lastFpsTime>700){
        bs.fps=Math.round(bs.frameCount/((now-bs.lastFpsTime)/1000));
        bs.frameCount=0;bs.lastFpsTime=now;
      }

      // ── Smooth emotion targets ───────────────────────────────────────────────
      const el=dt*2.2;
      bs.leftOpen  =lerp(bs.leftOpen,  cfg.leftOpen,  el);
      bs.rightOpen =lerp(bs.rightOpen, cfg.rightOpen, el);
      bs.tilt      =lerp(bs.tilt,      cfg.tilt,      el);
      bs.spacingMult=lerp(bs.spacingMult,cfg.spacingMult,el);
      bs.widthMult  =lerp(bs.widthMult,  cfg.widthMult,  el);
      bs.breathRate =lerp(bs.breathRate, cfg.breathRate, el*0.4);
      bs.breathDepth=lerp(bs.breathDepth,cfg.breathDepth,el*0.4);
      bs.wobbleAmp  =lerp(bs.wobbleAmp,  cfg.wobbleAmp,  el);
      bs.trembleAmp =lerp(bs.trembleAmp, cfg.trembleAmp, el*3);
      bs.glowMult   =lerp(bs.glowMult,   cfg.glowMult,   el);

      // Subtle glow flicker
      bs.glowFlicker=1+Math.sin(time*0.65)*0.035+Math.sin(time*1.42)*0.018;
      const finalGlow=clamp(bs.glowMult*bs.glowFlicker,0.12,2.0);

      // ── Blink system ─────────────────────────────────────────────────────────
      bs.blinkTimer-=dt;
      if(bs.blinkTimer<=0&&bs.emotion!=="sleeping"){
        Math.random()<0.22?triggerDoubleBlink():triggerBlink();
        bs.blinkTimer=rand(cfg.blinkMin,cfg.blinkMax);
      }

      const closeSpd=bs.emotion==="nervous"?15:10;
      const openSpd=7;

      if(bs.leftBlinkDir===1){
        bs.leftBlink=Math.min(1,bs.leftBlink+dt*closeSpd);
        if(bs.leftBlink>=1)bs.leftBlinkDir=-1;
      }else if(bs.leftBlinkDir===-1){
        bs.leftBlink=Math.max(0,bs.leftBlink-dt*openSpd);
        if(bs.leftBlink<=0){
          bs.leftBlinkDir=0;
          if(bs.doublePending){bs.doublePending=false;setTimeout(()=>triggerBlink(),130);}
        }
      }
      if(bs.rightBlinkDir===1){
        bs.rightBlink=Math.min(1,bs.rightBlink+dt*closeSpd);
        if(bs.rightBlink>=1)bs.rightBlinkDir=-1;
      }else if(bs.rightBlinkDir===-1){
        bs.rightBlink=Math.max(0,bs.rightBlink-dt*openSpd);
        if(bs.rightBlink<=0)bs.rightBlinkDir=0;
      }

      // ── Autonomous brain ──────────────────────────────────────────────────────
      if(bs.autoBrain){
        // Sleepiness
        const inactive=(now-bs.lastInteract)/1000;
        bs.sleepiness=clamp((inactive-15)/25,0,1);
        if(bs.sleepiness>0.85&&bs.emotion!=="sleeping"&&bs.emotion!=="sleepy"&&!pulling){
          applyEmotion(bs.sleepiness>0.97?"sleeping":"sleepy");
          bs.activityState="sleeping";
        }

        // Random emotion change
        bs.emotionTimer-=dt;
        if(bs.emotionTimer<=0&&!pulling&&bs.emotion!=="sleeping"){
          const pool=bs.sleepiness>0.4?["sleepy","sleepy","idle"]:NORMAL_EMOTIONS;
          applyEmotion(pool[Math.floor(Math.random()*pool.length)] as Emotion);
          bs.emotionTimer=rand(7,15);
        }

        // Attention mode change
        bs.attentionTimer-=dt;
        if(bs.attentionTimer<=0){
          const modes:AttentionMode[]=bs.emotion==="sleeping"
            ?["sleepyDrift","sleepyDrift"]
            :["lookingAround","followingCursor","staring","ignoring","lookingAround"];
          bs.attentionMode=modes[Math.floor(Math.random()*modes.length)];
          bs.attentionTimer=rand(5,13);
        }
      }

      // ── Cursor lean / personality ──────────────────────────────────────────────
      const cdx=mouseX-(blobX+bs.leanX),cdy=mouseY-(blobY+bs.leanY);
      const cursorDist=Math.sqrt(cdx*cdx+cdy*cdy);

      if(bs.cursorFollow&&bs.emotion!=="sleeping"){
        const follow=bs.attentionMode==="followingCursor"||bs.attentionMode==="staring";
        const ignore=bs.attentionMode==="ignoring";
        if(follow&&cursorDist<BR*5){
          bs.targetLeanX=clamp(cdx*0.045,-9,9);
          bs.targetLeanY=clamp(cdy*0.028,-6,6);
        } else if(!ignore&&cursorDist<BR*1.6){
          bs.targetLeanX=clamp(cdx*0.012,-4,4);
          bs.targetLeanY=clamp(cdy*0.008,-3,3);
        } else {
          bs.targetLeanX*=0.97;bs.targetLeanY*=0.97;
        }
      } else {
        bs.targetLeanX*=0.96;bs.targetLeanY*=0.96;
      }
      bs.leanX=lerp(bs.leanX,bs.targetLeanX,dt*1.1);
      bs.leanY=lerp(bs.leanY,bs.targetLeanY,dt*1.1);

      // Curiosity trigger from nearby cursor
      if(cursorDist<BR*1.5&&bs.emotion==="idle"&&bs.autoBrain&&Math.random()<dt*0.06){
        applyEmotion("curious");bs.emotionTimer=rand(3,6);
      }

      // ── Jello ─────────────────────────────────────────────────────────────────
      jelloT+=dt;
      const jelloValue=jelloAmp>0.5?jelloAmp*Math.exp(-jelloT*3.8)*Math.sin(jelloT*17):0;

      // Breathing offset to base radius
      const extraBreath=Math.sin(breathPhase*bs.breathRate*Math.PI*2)*BR*bs.breathDepth;

      // ── Pull physics ──────────────────────────────────────────────────────────
      if(pulling&&!returning){
        pullX=lerp(pullX,mouseX,0.17);
        pullY=lerp(pullY,mouseY,0.17);
        pullRadius=lerp(pullRadius,pullTargetR,dt*5.5);
      }
      if(returning){
        pullVX=(pullVX+(blobX-pullX)*0.042)*0.875;
        pullVY=(pullVY+(blobY-pullY)*0.042)*0.875;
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

      // Directional bulge
      let pullAngle=0,pullStretch=0;
      if(pulling&&pullRadius>2){
        pullAngle=Math.atan2(pullY-blobY,pullX-blobX);
        pullStretch=clamp(dist(pullX,pullY,blobX,blobY)*0.25,0,BR*0.37);
      }

      // ── Render ────────────────────────────────────────────────────────────────
      ctx.clearRect(0,0,canvas.width,canvas.height);
      ctx.fillStyle="#000";
      ctx.fillRect(0,0,canvas.width,canvas.height);

      const vcx=blobX+bs.leanX,vcy=blobY+bs.leanY;
      const mainPts=getBlobPoints(vcx,vcy,BR,jelloValue,jelloAngle,time,pullAngle,pullStretch,bs.wobbleAmp,bs.trembleAmp,extraBreath);

      if(pulling&&pullRadius>3){
        const pullPts=getPullPoints(pullX,pullY,pullRadius,time);
        if(dist(pullX,pullY,blobX,blobY)>BR*0.80+pullRadius*0.5)
          drawStrand(ctx,vcx,vcy,BR,pullX,pullY,pullRadius);
        drawBubble(ctx,pullPts,pullX,pullY,pullRadius,finalGlow);
      }

      drawBubble(ctx,mainPts,vcx,vcy,BR,finalGlow);
      drawPillEyes(ctx,vcx,vcy,BR,bs.leftOpen,bs.rightOpen,bs.leftBlink,bs.rightBlink,bs.tilt,bs.spacingMult,bs.widthMult,finalGlow);

      // Debug update (every ~120ms to avoid React pressure)
      bs.debugTimer-=dt;
      if(bs.debugTimer<=0){
        bs.debugTimer=0.12;
        setDebugInfo({
          emotion:bs.emotion,attentionMode:bs.attentionMode,activityState:bs.activityState,
          fps:bs.fps,dragging:pulling,autoBrain:bs.autoBrain,cursorFollow:bs.cursorFollow,
        });
      }

      animId=requestAnimationFrame(loop);
    }

    animId=requestAnimationFrame(loop);

    // ── Input ──────────────────────────────────────────────────────────────────
    const startPull=(x:number,y:number)=>{
      if(dist(x,y,blobX,blobY)<getBR()*1.1){
        pulling=true;returning=false;
        pullX=x;pullY=y;pullVX=0;pullVY=0;pullRadius=0;pullTargetR=getBR()*0.26;
        mouseX=x;mouseY=y;
        wakeUp();
        if(bs.autoBrain){applyEmotion("shocked");bs.emotionTimer=rand(1.2,2.2);}
        bs.activityState="interacting";
        bs.lastInteract=now;
      }
    };
    let now=performance.now();
    const endPull=()=>{if(pulling&&!returning){returning=true;bs.activityState="recovering";}};

    const onMM=(e:MouseEvent)=>{mouseX=e.clientX;mouseY=e.clientY;};
    const onMD=(e:MouseEvent)=>{now=performance.now();startPull(e.clientX,e.clientY);};
    const onMU=()=>endPull();
    const onTM=(e:TouchEvent)=>{e.preventDefault();mouseX=e.touches[0].clientX;mouseY=e.touches[0].clientY;};
    const onTS=(e:TouchEvent)=>{e.preventDefault();now=performance.now();const t=e.touches[0];mouseX=t.clientX;mouseY=t.clientY;startPull(t.clientX,t.clientY);};
    const onTE=()=>endPull();

    canvas.addEventListener("mousemove",onMM);
    canvas.addEventListener("mousedown",onMD);
    canvas.addEventListener("mouseup",onMU);
    window.addEventListener("mouseup",onMU);
    canvas.addEventListener("touchmove",onTM,{passive:false});
    canvas.addEventListener("touchstart",onTS,{passive:false});
    canvas.addEventListener("touchend",onTE);

    return()=>{
      cancelAnimationFrame(animId);
      window.removeEventListener("resize",resize);
      window.removeEventListener("mouseup",onMU);
      canvas.removeEventListener("mousemove",onMM);
      canvas.removeEventListener("mousedown",onMD);
      canvas.removeEventListener("mouseup",onMU);
      canvas.removeEventListener("touchmove",onTM);
      canvas.removeEventListener("touchstart",onTS);
      canvas.removeEventListener("touchend",onTE);
      delete (window as any).__blobAPI;
    };
  },[]);

  return(
    <>
      <canvas ref={canvasRef} style={{display:"block",width:"100vw",height:"100vh",background:"#000",cursor:"none",userSelect:"none",touchAction:"none"}}/>
      <DebugPanel
        info={debugInfo}
        api={apiRef.current}
        visible={debugVisible}
        onToggle={()=>setDebugVisible(v=>!v)}
      />
    </>
  );
}
