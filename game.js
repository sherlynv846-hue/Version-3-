(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const W = canvas.width, H = canvas.height;

  const intro = document.getElementById("intro");
  const game = document.getElementById("game");
  const startBtn = document.getElementById("startBtn");
  const shardCountEl = document.getElementById("shardCount");
  const victoryEl = document.getElementById("victory");
  const pauseEl = document.getElementById("pause");
  const resumeBtn = document.getElementById("resumeBtn");
  const portalHintEl = document.getElementById("portalHint");
  const muteBtn = document.getElementById("muteBtn");
  const pauseBtn = document.getElementById("pauseBtn");

  // Mobile controls
  const mobileControls = document.getElementById("mobileControls");
  const btnLeft = document.getElementById("btnLeft");
  const btnRight = document.getElementById("btnRight");
  const btnJump = document.getElementById("btnJump");
  const btnQuack = document.getElementById("btnQuack");
  const btnPause = document.getElementById("btnPause");

  // Palettes for Area 1 & 2
  const PALETTES = [{
    sky:"#e9f4ef", far:"#b3d6c7", mid:"#89c3ac", near:"#6aa689", ground:"#7fb28f", platform:"#5a8f73"
  },{
    sky:"#eaf6fb", far:"#a9d3e6", mid:"#7fbad6", near:"#69a3c1", ground:"#87c0b3", platform:"#5aa391"
  }];

  const COLORS = {
    shardCore:"#bfe9ff", shardGlow:"rgba(173,216,255,0.65)",
    player:"#5c6aa8", skin:"#f6d7b0", duck:"#f3c350", beak:"#d28e2c", leg:"#b56b2a"
  };

  // Audio
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  let audioEnabled = true;
  function ping(freq, dur=0.08, type="sine", gain=0.05){
    if(!audioEnabled) return;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = gain;
    o.connect(g); g.connect(audioCtx.destination);
    o.start(); setTimeout(()=>o.stop(), dur*1000);
  }
  function collectSound(){ ping(880,.07,"triangle",.05); ping(1320,.07,"triangle",.04); }
  function stepSound(){ ping(220,.03,"square",.03); }
  function quack(){ ping(300,.09,"square",.06); ping(260,.09,"square",.06); }

  let musicTimer = 0;
  function musicTick(t){
    if(!audioEnabled) return;
    if(t - musicTimer > 450){
      musicTimer = t;
      const seq = [523,659,784,659];
      ping(seq[Math.floor((t/450)%seq.length)], .08, "sine", .02);
    }
  }

  // Input
  const keys = new Set();
  window.addEventListener("keydown",(e)=>{
    const k = e.key.toLowerCase();
    keys.add(k);
    if(k==="q") quack();
    if((k==="p"||k==="escape") && started){ togglePause(); }
    if(k==="r" && state.victory) resetAndLoadArea(0);
  });
  window.addEventListener("keyup",(e)=>keys.delete(e.key.toLowerCase()));

  // Virtual button helpers
  function hold(btn, downFn, upFn){
    if(!btn) return;
    const on = ()=>downFn&&downFn();
    const off= ()=>upFn&&upFn();
    btn.addEventListener('touchstart',e=>{e.preventDefault();on();},{passive:false});
    btn.addEventListener('touchend',e=>{e.preventDefault();off();},{passive:false});
    btn.addEventListener('touchcancel',e=>{e.preventDefault();off();},{passive:false});
    btn.addEventListener('mousedown',on);
    btn.addEventListener('mouseup',off);
    btn.addEventListener('mouseleave',off);
  }
  hold(btnLeft,  ()=>keys.add('arrowleft'), ()=>keys.delete('arrowleft'));
  hold(btnRight, ()=>keys.add('arrowright'),()=>keys.delete('arrowright'));
  hold(btnJump,  ()=>keys.add(' '),         ()=>keys.delete(' '));
  hold(btnQuack, ()=>{ quack(); },          null);
  hold(btnPause, ()=>{ togglePause(); },    null);

  // Show mobile controls on touch devices
  function showMobileIfTouch(){
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints>0;
    mobileControls.classList.toggle('hidden', !isTouch);
  }
  showMobileIfTouch();
  window.addEventListener('resize', showMobileIfTouch);

  // Prevent scroll while playing
  ["touchstart","touchmove","touchend","gesturestart"].forEach(evt => {
    game.addEventListener(evt, e => e.preventDefault(), {passive:false});
  });

  // World
  const GRAV = 0.9, FRICTION = 0.85;
  const state = { cameraX:0, victory:false, shardsCollected:0, area:0, paused:false };
  let started = false;

  const LEVELS = [
    {
      platforms: [
        {x:-100,y:H-60,w:2000,h:60},
        {x:200,y:H-140,w:160,h:16},
        {x:420,y:H-200,w:140,h:16},
        {x:680,y:H-260,w:160,h:16},
        {x:980,y:H-220,w:140,h:16},
        {x:1240,y:H-180,w:160,h:16}
      ],
      shards: [
        {x:220,y:H-180,got:false},
        {x:460,y:H-240,got:false},
        {x:720,y:H-300,got:false},
        {x:1000,y:H-260,got:false}
      ],
      portal:{x:1500,y:H-140,w:42,h:64,active:false}
    },
    {
      platforms: [
        {x:-100,y:H-60,w:2200,h:60},
        {x:260,y:H-160,w:140,h:16},
        {x:520,y:H-210,w:160,h:16},
        {x:860,y:H-240,w:140,h:16},
        {x:1140,y:H-200,w:160,h:16},
        {x:1480,y:H-260,w:200,h:16}
      ],
      shards: [
        {x:290,y:H-200,got:false},
        {x:560,y:H-250,got:false},
        {x:900,y:H-280,got:false},
        {x:1520,y:H-300,got:false}
      ],
      portal:null
    }
  ];

  const player = { x:60,y:H-100,vx:0,vy:0,w:28,h:46,onGround:false,facing:1,walkPhase:0 };
  const duck   = { x:30,y:H-80,vx:0,vy:0,w:22,h:18,wobble:0,stepTimer:0 };

  function aabb(a,b){ return a.x<b.x+b.w && a.x+a.w>b.x && a.y<b.y+b.h && a.y+a.h>b.y; }
  function resolveCollisions(body){
    body.onGround = false;
    for(const p of LEVELS[state.area].platforms){
      if(aabb(body,p)){
        if(body.vy>0 && body.y+body.h - p.y < 20){ body.y=p.y-body.h; body.vy=0; body.onGround=true; }
        else if(body.vy<0 && p.y+p.h - body.y < 20){ body.y=p.y+p.h; body.vy=0; }
        else if(body.vx>0){ body.x=p.x - body.w; body.vx=0; }
        else if(body.vx<0){ body.x=p.x + p.w; body.vx=0; }
      }
    }
  }

  function drawParallax(){
    const pal = PALETTES[state.area];
    ctx.fillStyle = pal.sky; ctx.fillRect(0,0,W,H);
    const grad = ctx.createRadialGradient(W*0.8, H*0.2, 10, W*0.8, H*0.2, 260);
    grad.addColorStop(0,"rgba(255,255,255,0.9)"); grad.addColorStop(1,"rgba(255,255,255,0)");
    ctx.fillStyle = grad; ctx.fillRect(0,0,W,H);

    const cam = state.cameraX*0.2;
    ctx.fillStyle = pal.far;
    for(let i=0;i<8;i++){ const x=-cam+i*180-(state.cameraX%180); ctx.fillRect(x,H-180,120,180); ctx.fillRect(x+60,H-220,80,220); }

    const cam2 = state.cameraX*0.5;
    ctx.fillStyle = pal.mid;
    for(let i=0;i<8;i++){ const x=-cam2+i*220-(state.cameraX%220); ctx.fillRect(x,H-160,140,160); ctx.fillRect(x+90,H-200,100,200); }

    const cam3 = state.cameraX*0.8;
    ctx.fillStyle = pal.near;
    for(let i=0;i<12;i++){ const x=-cam3+i*140-(state.cameraX%140); ctx.beginPath(); ctx.ellipse(x,H-70,70,24,0,0,Math.PI*2); ctx.fill(); }

    ctx.fillStyle = pal.ground; ctx.fillRect(0,H-60,W,60);
  }
  function drawPlatforms(){
    ctx.fillStyle = PALETTES[state.area].platform;
    for(const p of LEVELS[state.area].platforms){
      const x = p.x - state.cameraX;
      if(x+p.w<-50||x>W+50) continue;
      ctx.fillRect(x,p.y,p.h?p.w:p.w, p.h||16);
    }
  }
  function drawShard(s, pulse){
    if(s.got) return;
    const x = s.x - state.cameraX, y = s.y;
    ctx.beginPath(); ctx.fillStyle = COLORS.shardGlow;
    ctx.ellipse(x,y,16+Math.sin(pulse)*2,12+Math.sin(pulse)*1.5,0,0,Math.PI*2); ctx.fill();
    ctx.save(); ctx.translate(x,y); ctx.rotate(Math.sin(pulse*1.2)*0.15);
    ctx.fillStyle = COLORS.shardCore;
    ctx.beginPath(); ctx.moveTo(0,-12); ctx.lineTo(10,0); ctx.lineTo(0,12); ctx.lineTo(-8,0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  function drawPlayer(t){
    const x = player.x - state.cameraX, y = player.y;
    ctx.fillStyle = COLORS.player; ctx.fillRect(x, y, player.w, player.h);
    ctx.fillStyle = COLORS.skin; ctx.fillRect(x+4, y+6, 10, 10);
    const swing = Math.sin(player.walkPhase)*3;
    ctx.fillStyle = "#384a86";
    ctx.fillRect(x+2 + (player.facing>0 ? swing : -swing), y+28, 6, 14);
    ctx.fillRect(x+20 + (player.facing>0 ? -swing : swing), y+28, 6, 14);
  }
  function drawDuck(t){
    const x = duck.x - state.cameraX, y = duck.y;
    ctx.save();
    ctx.translate(x + duck.w/2, y + duck.h/2 + Math.sin(t*8 + duck.wobble)*1.5);
    ctx.translate(-duck.w/2, -duck.h/2);
    ctx.fillStyle = COLORS.duck; ctx.fillRect(2,6,18,10);
    ctx.fillRect(14,2,8,8);
    ctx.fillStyle = COLORS.beak; ctx.fillRect(20,5,6,4);
    ctx.fillStyle = COLORS.leg;
    const step = Math.sin(t*10) > 0 ? 0 : 2;
    ctx.fillRect(6,16,4,3+step); ctx.fillRect(12,16,4,3-step);
    ctx.restore();
  }
  function drawPortal(portal, pulse){
    if(!portal || !portal.active) return;
    const x = portal.x - state.cameraX, y = portal.y;
    ctx.save();
    ctx.translate(x+portal.w/2, y+portal.h/2);
    ctx.strokeStyle = "rgba(173,216,255,0.8)"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.ellipse(0,0,portal.w/2, portal.h/2, 0, 0, Math.PI*2); ctx.stroke();
    const g = ctx.createRadialGradient(0,0,4,0,0,portal.w/2);
    g.addColorStop(0,"rgba(173,216,255,0.9)"); g.addColorStop(1,"rgba(173,216,255,0)");
    ctx.fillStyle = g; ctx.globalAlpha = 0.7 + Math.sin(pulse)*0.15;
    ctx.beginPath(); ctx.ellipse(0,0,portal.w/2-4, portal.h/2-4, 0, 0, Math.PI*2); ctx.fill();
    ctx.restore(); ctx.globalAlpha = 1;
  }

  function updateHUD(){ shardCountEl.textContent = `Shards: ${state.shardsCollected} / 8`; }

  let last = 0;
  function loop(t){
    if(!started) return;
    const dt = Math.min(32, t - last)/16.666; last = t;
    if(state.paused){ requestAnimationFrame(loop); return; }

    musicTick(t);

    const left = keys.has("a")||keys.has("arrowleft");
    const right = keys.has("d")||keys.has("arrowright");
    const jump = keys.has(" ")||keys.has("space");

    if(left){ player.vx -= 0.8; player.facing=-1; player.walkPhase += 0.3; }
    if(right){ player.vx += 0.8; player.facing=1;  player.walkPhase += 0.3; }
    if(!(left||right)){ player.walkPhase *= 0.9; }
    if(jump && player.onGround){ player.vy = -14; ping(520,.06,"sine",.05); }

    player.vx *= 0.85; player.vy += 0.9;
    player.x += player.vx; player.y += player.vy;
    const preGround = player.onGround;
    resolveCollisions(player);
    if(player.onGround && !preGround) stepSound();

    const targetX = player.x - 26 * player.facing;
    const targetY = player.y + 10;
    duck.vx += (targetX - duck.x) * 0.02;
    duck.vy += (targetY - duck.y) * 0.04 + 0.6;
    duck.vx *= 0.9; duck.vy *= 0.86;
    duck.x += duck.vx; duck.y += duck.vy;
    resolveCollisions(duck);

    state.cameraX = Math.max(0, player.x - W*0.4);

    const level = LEVELS[state.area];
    const pulse = t/400;
    for(const s of level.shards){
      if(!s.got){
        const box = {x:s.x-10,y:s.y-10,w:20,h:20};
        if(aabb({x:player.x,y:player.y,w:player.w,h:player.h},{...box})){
          s.got = true; state.shardsCollected++; collectSound(); updateHUD();
          if(state.shardsCollected >= 4 && state.area===0 && level.portal){ level.portal.active = true; portalHintEl.classList.remove("hidden"); }
          if(state.shardsCollected >= 8){ state.victory = true; victoryEl.classList.remove("hidden"); }
        }
      }
    }
    if(level.portal && level.portal.active){
      const p = level.portal;
      const box = {x:p.x,y:p.y,w:p.w,h:p.h};
      if(aabb({x:player.x,y:player.y,w:player.w,h:player.h}, box)){
        portalHintEl.classList.add("hidden"); loadArea(1);
      }
    }

    drawParallax(); drawPlatforms();
    for(const s of level.shards) drawShard(s, pulse);
    drawPortal(level.portal, Math.sin(t/500));
    drawPlayer(t/1000); drawDuck(t/1000);

    requestAnimationFrame(loop);
  }

  function resetAndLoadArea(areaIndex){
    for(const area of LEVELS){ for(const s of area.shards){ s.got=false; } if(area.portal) area.portal.active=false; }
    state.shardsCollected = 0; state.victory = false; updateHUD(); victoryEl.classList.add("hidden");
    loadArea(areaIndex);
  }
  function loadArea(areaIndex){
    state.area = areaIndex;
    player.x = 60; player.y = H-100; player.vx = player.vy = 0;
    duck.x = 30; duck.y = H-80; duck.vx = duck.vy = 0;
    state.cameraX = 0;
  }
  function togglePause(){ if(!started) return; state.paused = !state.paused; pauseEl.classList.toggle("hidden", !state.paused); }

  startBtn.addEventListener("click", () => {
    intro.classList.add("hidden"); game.classList.remove("hidden");
    audioCtx.resume(); started = true; updateHUD(); requestAnimationFrame(loop);
  });
  muteBtn?.addEventListener("click",()=>{ audioEnabled = !audioEnabled; muteBtn.textContent = audioEnabled ? "🔊" : "🔈"; });
  pauseBtn?.addEventListener("click",()=>togglePause());
  resumeBtn?.addEventListener("click",()=>togglePause());
})();