/* THE CANCEL IS COMING — engine part 1: utils, meta, assets, avatars, run state, map */
const $ = id => document.getElementById(id);
/* Everything the game decides by chance goes through rnd(). During a run it is a seeded generator whose
   state is saved with the run, so reloading the page replays the same outcomes, and a daily run starts
   everyone from the same seed. Purely visual randomness (confetti, grain) keeps using Math.random. */
let SEED = null; // null = not in a run: plain Math.random
function rnd(){
  if(SEED===null) return Math.random();
  SEED = (SEED + 0x6D2B79F5) | 0;
  let t = Math.imul(SEED ^ (SEED>>>15), 1|SEED);
  t = (t + Math.imul(t ^ (t>>>7), 61|t)) ^ t;
  return ((t ^ (t>>>14))>>>0) / 4294967296;
}
function cosmetic(fn){ // run fn on plain randomness: how something looks must not shift the seeded sequence
  const keep = SEED; SEED = null;
  try{ return fn(); } finally{ SEED = keep; }
}
function seedFrom(str){ let h = 2166136261; for(const c of str){ h ^= c.codePointAt(0); h = Math.imul(h, 16777619); } return h|0; }
const randi = (a,b) => a + Math.floor(rnd()*(b-a+1));
const choice = arr => arr[Math.floor(rnd()*arr.length)];
const shuffle = arr => { const a=[...arr]; for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1)); [a[i],a[j]]=[a[j],a[i]];} return a; };
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const relicById = id => RELICS.find(r=>r.id===id);

/* ---------- meta (localStorage) ---------- */
const META_KEY = "tcc_meta_v1";
let META = {drip:0, wins:0, runs:0, best:0, unlocks:{}, speed:1, mute:false, seen:{}, tut:false, ach:{}, heat:0, tribe:"", daily:null, nft:null, name:"", auto:true, quick:true, calm:false, bg3d:true};
function loadMeta(){ try{ const m = JSON.parse(localStorage.getItem(META_KEY)); if(m) META = {...META, ...m}; }catch(e){} }
/* Settings follow a signed-in player from machine to machine: when one changes, the time is noted, and the newest set wins. */
const PREF_KEYS = ["speed","mute","auto","quick","calm","bg3d","tribe","name","frame","last"];
const prefsOf = () => { const v = {}; for(const k of PREF_KEYS) if(META[k]!==undefined && META[k]!==null) v[k] = META[k]; return v; };
function saveMeta(){
  try{
    const sig = JSON.stringify(prefsOf());
    if(META.prefsSig!==undefined && sig!==META.prefsSig) META.prefsAt = Date.now();
    META.prefsSig = sig;
    localStorage.setItem(META_KEY, JSON.stringify(META));
  }catch(e){}
}

/* ---------- juice: synth sound, particles, shake ---------- */
const SFX = { beat:["sine",[58,46],0.09,0.16], // [wave, notes (Hz), seconds per note, volume]
  step:["triangle",[440],0.04,0.03], click:["triangle",[700],0.03,0.04],
  hit:["square",[190,130],0.05,0.04], hurt:["square",[120,90],0.06,0.05], crit:["sawtooth",[440,660,880],0.05,0.06],
  hover:["triangle",[1100],0.022,0.022], coin:["triangle",[988,1319],0.07,0.06], heal:["sine",[523,784],0.09,0.06], relic:["triangle",[523,659,784,1047],0.08,0.07],
  bad:["sawtooth",[200,150,110],0.09,0.05], fight:["square",[220,330],0.07,0.04], night:["sine",[330,262,196],0.16,0.06],
  boss:["sawtooth",[110,104,110,98],0.16,0.08], win:["triangle",[523,659,784],0.09,0.06],
  fanfare:["triangle",[523,659,784,1047,1319,1568],0.11,0.07], lose:["sawtooth",[330,262,196,131],0.18,0.07],
  drop:["triangle",[392,262,175],0.07,0.05], tick:["triangle",[1319],0.025,0.03], synergy:["triangle",[784,1047,1568],0.07,0.06],
};
let AC = null;
function sfx(name){
  if(META.mute || !SFX[name]) return;
  try{
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    if(AC.state==="suspended") AC.resume();
    const [wave, notes, dur, vol] = SFX[name], t0 = AC.currentTime;
    notes.forEach((f,i)=>{
      const o = AC.createOscillator(), g = AC.createGain(), t = t0+i*dur;
      o.type = wave; o.frequency.value = f;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t+dur*1.6);
      o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t+dur*1.7);
    });
  }catch(e){}
}
/* a faint blip when the mouse comes onto something you can press (not on the home page): once per thing, not for every child it crosses, and
   never in a rattle when the pointer sweeps across a row of them. Silent until a click has woken the audio. */
const HOVERABLE = "button,a[href],select,summary,label,[role=button],[role=switch],[role=tab],.cal-cell";
let hoverOn = null, hoverAt = 0;
document.addEventListener("pointerover", e=>{
  if(e.pointerType!=="mouse" || $("screen-title").classList.contains("active")) return; // a tap already clicks; and the home page stays quiet
  const el = e.target.closest && e.target.closest(HOVERABLE);
  if(el===hoverOn) return; hoverOn = el;
  if(!el || el.disabled || el.matches("i.cal-cell,.future") || !AC || AC.state!=="running") return;
  const now = performance.now(); if(now-hoverAt < 45) return; hoverAt = now;
  sfx("hover");
});
function burst(emojis){ // a pop of emoji confetti from the middle of the screen
  if(META.calm) return;
  const chars = [...emojis];
  for(let i=0;i<18;i++){
    const d = document.createElement("div"); d.className="confetti"; d.textContent=chars[Math.floor(Math.random()*chars.length)];
    const a = Math.random()*Math.PI*2, r = 120+Math.random()*220;
    d.style.setProperty("--dx", Math.cos(a)*r+"px"); d.style.setProperty("--dy", (Math.sin(a)*r-80)+"px");
    d.style.setProperty("--rot", (Math.random()*720-360)+"deg");
    document.body.appendChild(d); setTimeout(()=>d.remove(), 1100);
  }
}
function splash(text, cls){ // a line of big type across the screen for a beat; never blocks input
  const d = document.createElement("div"); d.className = "splash "+(cls||""); d.innerHTML = text;
  document.body.appendChild(d); setTimeout(()=>d.remove(), 1700);
}
function quake(){ bgKick(1); if(META.calm) return; const a=$("app"); a.classList.remove("quake"); void a.offsetWidth; a.classList.add("quake"); }
function setMute(m){
  META.mute = m; saveMeta();
  document.querySelectorAll(".mute").forEach(b=>{ b.textContent = m ? "🔇" : "🔊"; });
}

/* ---------- assets ---------- */
let ASSETS = null; // asset_index.json
const imgCache = {};
const ICONS = {};  // relic id -> cropped icon URL
function assetURL(cfg, layer, file){ return "assets/img/"+cfg+"/"+layer+"/"+file; }
function loadImg(url){
  if(imgCache[url]) return imgCache[url];
  imgCache[url] = new Promise((res,rej)=>{
    const im = new Image();
    im.onload = ()=>res(im); im.onerror = ()=>rej(url);
    im.src = (window.INLINE_FILES && window.INLINE_FILES[url]) || url;
  });
  return imgCache[url];
}
async function loadAssets(){
  if(!ASSETS){
    if(window.INLINE_ASSET_INDEX) ASSETS = window.INLINE_ASSET_INDEX;
    else {
      const r = await fetch("assets/asset_index.json");
      if(!r.ok) throw new Error("asset index "+r.status);
      ASSETS = await r.json();
    }
  }
  await Promise.all(RELICS.map(buildIcon));
}
/* How often an optional trait layer shows up on a generated character (anything not listed always does).
   Wearing every layer at once is what made them look piled-up. */
const LAYER_ODDS = {
  Milady:  { Face:0.6, Necklaces:0.3, "Face Decoration":0.2, Earrings:0.3, Glasses:0.3, Hat:0.4 },
  Remilio: { Costume:0.2, Mouth:0.6, Face:0.3, Earrings:0.3, Glasses:0.3, Hat:0.4, Friend:0.3, Weapon:0.25 },
  Bonkler: { Armor:1, Hand:0.6, Offhand:0.5, Pilot:0.7 }, // "Armor" is a Bonkler's arms and legs: without it there is only a torso
};
function randomPicks(cfg, pinned){
  const picks = {}, odds = LAYER_ODDS[cfg] || {};
  for(const layer of ASSETS.order[cfg]){
    const files = (ASSETS[cfg]||{})[layer] || [];
    if(files.length && (odds[layer]==null || rnd()<odds[layer])) picks[layer] = choice(files);
  }
  for(const k in (pinned||{})) picks[k] = pinned[k]+".webp";
  // a costume is a full hood and body: nothing else goes on the head or torso unless the data asks for it
  if(picks.Costume) for(const k of ["Hair","Hat","Shirt","Earrings"]) if(!(pinned||{})[k]) delete picks[k];
  const M = TOKEN_MAP[cfg.toLowerCase()]; // and what the collection itself hides (a Southpark face has no brows)
  if(M) for(const layer in M.exclusions){ const v = picks[layer] && picks[layer].slice(0,-5); for(const gone of (M.exclusions[layer][v]||[])) if(!(pinned||{})[gone]) delete picks[gone]; }
  return picks;
}
/* Layers are composited at their native size (each collection has its own aspect ratio);
   small pixel-art layers are upscaled by a whole factor so they stay crisp. */
async function compositePortrait(cfg, picks){
  const ims = (await Promise.all(ASSETS.order[cfg].map(layer =>
    picks[layer] ? loadImg(assetURL(cfg, layer, picks[layer])).catch(()=>null) : null
  ))).filter(Boolean);
  const w = ims.length ? ims[0].naturalWidth : 600, h = ims.length ? ims[0].naturalHeight : 750;
  const k = Math.max(1, Math.round(480/w));
  const cv = document.createElement("canvas"); cv.width=w*k; cv.height=h*k;
  const cx = cv.getContext("2d"); cx.imageSmoothingEnabled = k===1;
  for(const im of ims) cx.drawImage(im,0,0,cv.width,cv.height);
  return cv;
}
/* ---------- the player: a Milady with no background, wearing her relics ---------- */
const BASE_LAYERS = ["Skin","Shirt","Hair","Eyes","Mouth","Brows","Face"];
/* where a relic's trait goes on the body. Single slots show the newest relic; the rest stack. */
const WEAR = {
  Milady:  { Hat:"hat", Glasses:"glasses", Shirt:"shirt", Hair:"hair", Eyes:"eyes", Necklaces:"neck", Earrings:"ear", "Face Decoration":"deco" },
  Remilio: { Hat:"hat", Glasses:"glasses", Shirt:"shirt", Costume:"costume", Face:"deco", Mouth:"smoke", Earrings:"ear", Weapon:"weapon", Friend:"friend" },
  Bonkler: { Body:"prop", Armor:"prop", Hand:"prop", Offhand:"prop", Head:"prop" },
};
const SINGLE = ["hat","glasses","shirt","hair","eyes","costume"];
/* Where Remilio art lands on the 600x750 canvas, as [x, y, width, height]. A Remilio is square with a smaller head and
   narrower shoulders, so on a Milady each kind of piece is stretched to her proportions instead of sharing one fit. */
const REMILIO_FIT = { base:[-70,-32,762,762],
  onMilady:{ shirt:[-179,-85,1006,838],   // wider, to her shoulders, and a little longer
             hat:[-130,-37,876,876],      // her head is bigger: hats grow and sit lower
             glasses:[-92,-62,800,800],   // barely bigger, and up to meet her eyes
             costume:[-118,-36,838,823],  // a hood wide enough for her head, and a body that reaches the bottom of the frame
             deco:[-157,-129,914,914],    // face paint and scars spread across her cheeks
             smoke:[-116,-78,838,838],    // whatever is in her mouth
             ear:[-120,-42,762,762] } };  // out to where her ear actually is
/* back-to-front order of the slots, following each collection's own layering (hair sits over the eyes, brows over the hair) */
const DRAW_ORDER = {
  Milady:  ["skin","face","eyes","mouth","necktat","neck","shirt","hair","costume","brows","smoke","ear","deco","glasses","hat","weapon","friend","prop"],
  Remilio: ["skin","brows","eyes","hair","face","deco","shirt","neck","mouth","smoke","costume","ear","glasses","hat","weapon","friend","prop"],
};
/* which slot each of a token's own trait layers fills */
const TOKEN_SLOTS = {
  Milady:  { Skin:"skin", Face:"face", Eyes:"eyes", Mouth:"mouth", Neck:"necktat", Necklaces:"neck", Shirt:"shirt", Hair:"hair", Brows:"brows",
             Earrings:"ear", "Face Decoration":"deco", Glasses:"glasses", Hat:"hat" },
  Remilio: { Race:"skin", Brows:"brows", Eyes:"eyes", Hair:"hair", Face:"face", Shirt:"shirt", Mouth:"mouth", Costume:"costume",
             Earrings:"ear", Glasses:"glasses", Hat:"hat", Weapon:"weapon", Friend:"friend" },
};
function genRemilio(){ // a Remilio made from the trait files, the way a token would be laid out, with no number
  const M = TOKEN_MAP.remilio, keep = SEED; SEED = null; // a look is cosmetic: it doesn't spend the run's luck
  try{
    for(let i=0;i<8;i++){
      const p = randomPicks("Remilio"), layers = {};
      if(!p.Mouth){ // enemies go without a mouth sometimes; a character you play always has one, unless something it wears hides it
        const hid = Object.keys(M.exclusions||{}).some(l=>p[l] && ((M.exclusions[l][p[l].slice(0,-5)]||[]).includes("Mouth")));
        if(!hid && (ASSETS.Remilio.Mouth||[]).length) p.Mouth = choice(ASSETS.Remilio.Mouth);
      }
      for(const l in p) if(TOKEN_SLOTS.Remilio[l]) layers[l] = p[l];
      if(layers[M.body]) return { cfg:"Remilio", layers, eyeColor:"" };
    }
  } finally { SEED = keep; }
  return null;
}
function basePicks(){
  const picks = {};
  for(const layer of BASE_LAYERS) picks[layer] = choice(ASSETS.Milady[layer]);
  picks.eyeColor = choice(ASSETS.Milady["Eye Color"]).slice(0,-5);
  return picks;
}
/* What a token brings to a run, read from its traits: its Core picks the tribe, its drip (or swag) score is starting
   $CULT, and if it wears something that is a relic's art it starts with that relic in place of the tribe's. */
function tokenKit(kind, attrs, tk){
  const get = t => { const a = attrs.find(x=>x[0]===t); return a ? a[1] : ""; };
  const kit = { tribe:"", cult:0, relic:"", note:[] };
  const core = get("Core").toLowerCase();
  if(TRIBES.some(t=>t.id===core)){ kit.tribe = core; kit.note.push("core "+core+" → "+TRIBES.find(t=>t.id===core).name.toLowerCase()); }
  const score = parseInt(get("Drip Score") || "", 10), swag = parseInt(get("Swag Score") || "", 10);
  if(score>0){ kit.cult = clamp(score, 0, 80); kit.note.push("drip "+score+" → +"+kit.cult+" $CULT"); }
  else if(swag>0){ kit.cult = clamp(Math.round(swag/3), 0, 80); kit.note.push("swag "+swag+" → +"+kit.cult+" $CULT"); }
  const worn = RELICS.filter(r=>r.icon[0]===tk.cfg && tk.layers[r.icon[1]]===r.icon[2]+".webp"
    && r.rar!=="legendary" && r.rar!=="cursed" && !(LOCKED[r.id] && !META.ach[LOCKED[r.id]]));
  const pick = worn.find(r=>r.rar==="rare") || worn[0];
  if(pick){ kit.relic = pick.id; kit.note.push("wears "+pick.name); }
  return kit;
}
/* ---------- a token rebuilt from its own traits, so a relic hat replaces its hat instead of sitting on top ---------- */
async function tokenTraits(nft){ const r = await api("/api/token?kind="+nft.kind+"&id="+nft.id); return r && r.attributes; }
function tokenLayers(kind, attrs){ // [[trait, value], ...] -> { cfg, layers:{Layer: file}, eyeColor } or null
  const M = TOKEN_MAP[kind], files = ASSETS[M.cfg], layers = {};
  const title = v => v.split(" ").map(w=>w ? w[0].toUpperCase()+w.slice(1) : w).join(" ");
  let eyeColor = "";
  for(const [trait, value] of attrs){
    const layer = M.names[trait] || trait;
    const want = (M.values[trait]||{})[value] || (M.transform==="titlecase" ? title(value) : value);
    if(M.tint && layer===M.tint.by){ eyeColor = want; continue; }
    if(!TOKEN_SLOTS[M.cfg][layer] || !files[layer]) continue; // backgrounds, overlays and scores are not worn
    const f = files[layer].find(x=>x.toLowerCase()===(want+".webp").toLowerCase());
    if(f) layers[layer] = f;
  }
  // traits that the collection itself hides under others
  for(const layer in M.exclusions){ const v = layers[layer] && layers[layer].slice(0,-5); for(const gone of (M.exclusions[layer][v]||[])) delete layers[gone]; }
  for(const layer in M.layerExclusions) if(layers[layer]) for(const gone of M.layerExclusions[layer]) delete layers[gone];
  return layers[M.body] ? { cfg:M.cfg, layers, eyeColor } : null;
}
function rgb2hsl(r,g,b){ // degrees, percent, percent
  r/=255; g/=255; b/=255;
  const mx=Math.max(r,g,b), mn=Math.min(r,g,b), l=(mx+mn)/2, d=mx-mn;
  let h=0, s=0;
  if(d){ s = d/(1-Math.abs(2*l-1)); h = mx===r ? ((g-b)/d)%6 : mx===g ? (b-r)/d+2 : (r-g)/d+4; h*=60; if(h<0) h+=360; }
  return [h, s*100, l*100];
}
function hsl2rgb(h,s,l){
  s/=100; l/=100;
  const k = n => (n+h/30)%12, a = s*Math.min(l,1-l), f = n => l-a*Math.max(-1, Math.min(k(n)-3, Math.min(9-k(n), 1)));
  return [255*f(0), 255*f(8), 255*f(4)];
}
/* Milady eye color, as the maker does it: inside the eye mask, keep each pixel's lightness and take the color's hue and saturation */
function tintEyes(cx, mask, swatch, darken){
  const W=600, Y=180, H=320; // the eyes sit in this band
  const t = document.createElement("canvas"); t.width=W; t.height=750;
  const tx = t.getContext("2d", {willReadFrequently:true});
  tx.drawImage(swatch,0,0,W,750);
  const c = tx.getImageData(300,375,1,1).data, [th,ts] = rgb2hsl(c[0],c[1],c[2]);
  tx.clearRect(0,0,W,750); tx.drawImage(mask,0,0,W,750);
  const m = tx.getImageData(0,Y,W,H), e = cx.getImageData(0,Y,W,H), md = m.data, ed = e.data;
  for(let i=0;i<md.length;i+=4){
    if(md[i+3]<128 || md[i]+md[i+1]+md[i+2]<180){ md[i+3]=0; continue; } // black or empty: not the iris
    let l = rgb2hsl(ed[i],ed[i+1],ed[i+2])[2];
    if(darken) l = l<5 ? 5 : l*darken;
    const [r,g,b] = hsl2rgb(th,ts,l);
    md[i]=r; md[i+1]=g; md[i+2]=b; md[i+3]=255;
  }
  tx.clearRect(0,0,W,750); tx.putImageData(m,0,Y);
  cx.drawImage(t,0,0);
}
/* Token art. You can play as a Milady or Remilio you hold; the other collections supply enemy portraits. Each collection says where its token images live and how the art is framed.
   Images go through an image proxy that resizes them and adds the CORS header most hosts lack (without it
   the canvas could not be exported for map tokens or share cards). Ownership is not checked. */
const IPFS = "https://ipfs.filebase.io/ipfs/";
const viaGateway = u => u.replace(/^ipfs:\/\//, IPFS).replace(/^https:\/\/([a-z0-9]+)\.ipfs\.[^/]+\//, IPFS+"$1/")
  .replace(/^https:\/\/(?!ipfs\.filebase\.io)[^/]+\/ipfs\//, IPFS); // any other gateway's /ipfs/ path too
async function metaImage(url){ // a token's metadata JSON -> its image URL
  const j = await (await fetch(viaGateway(url))).json();
  return viaGateway(j.image || j.image_url || j.file_url);
}
async function tokenURI(contract, id){ // ask a public Ethereum node where a token's metadata is
  const r = await fetch("https://ethereum-rpc.publicnode.com", { method:"POST", headers:{"content-type":"application/json"},
    body: JSON.stringify({ jsonrpc:"2.0", id:1, method:"eth_call", params:[{ to:contract, data:"0xc87b56dd"+id.toString(16).padStart(64,"0") }, "latest"] }) });
  const hex = (await r.json()).result, len = parseInt(hex.slice(66,130), 16), data = hex.slice(130, 130+len*2);
  return new TextDecoder().decode(new Uint8Array(data.match(/../g).map(h=>parseInt(h,16))));
}
/* playable: the player can be one (Miladys and Remilios only). Every other collection appears in the game
   as enemies and NPCs, never as the player.
   frame: milady = the 4:5 Milady template (relics line up exactly) · remilio = square with a smaller head ·
   square = square close-up · poster = 2:3 */
// SchizoPosters ship with the game (the sixteen from tylerirl.com's gallery): the collection's own host is too flaky to rely on
const SCHIZO_LOCAL = ["atlantean","brobot","celestial","crystalline","demon","grey","ice","microlady","monument","nebulady","psychedelic","robro","rockbro","sealady","tulpa","wired"];
// Radbros ship with the game too: the collection's images live on a gateway that fails more often than it answers
const PIXELADY_LOCAL = [77,111,256,404,888,1500,1999,2222,4242,5000,5555,6000,6969,8192,9001]; // and Pixeladys (Paper Hands, Pixelady), for the same reason
const RADBRO_LOCAL = [7,420,1111,1337,1984,2187,2600];
const RADCAT_LOCAL = [722, 5304, 1923, 2817]; // Radcats from the Radbro Webring, shipped with the game
const SURVIVOR_LOCAL = [18620, 18628]; // the two Death Knights: Survivors from Pixelady Maker CATA, chosen because they look the part
const localFile = path => (window.INLINE_FILES && window.INLINE_FILES[path]) || path;
const NFT = {
  milady:   { name:"Milady",          max:9999,  frame:"milady",  playable:true, src:id=>"https://www.miladymaker.net/milady/"+id+".png" },
  remilio:  { name:"Remilio",         max:9999,  frame:"remilio", playable:true, src:id=>"https://remilio.org/remilio/"+id+".png" },
  pixelady: { name:"Pixelady",        max:PIXELADY_LOCAL.length, frame:"milady", faces:"right",  src:id=>localFile("assets/img/Pixelady/"+PIXELADY_LOCAL[(id-1)%PIXELADY_LOCAL.length]+".webp") },
  survivor: { name:"Survivor",        max:SURVIVOR_LOCAL.length, frame:"milady", src:id=>localFile("assets/img/Survivor/"+SURVIVOR_LOCAL[(id-1)%SURVIVOR_LOCAL.length]+".webp") },
  cig:      { name:"Cigawrette Pack", max:16, frame:"milady", faces:"right", src:id=>localFile("assets/img/Cig/"+(1+(id-1)%16)+".webp") }, // sixteen packs, shipped with the game
  radcat:   { name:"Radcat",          max:RADCAT_LOCAL.length, frame:"square", src:id=>localFile("assets/img/Radcat/"+RADCAT_LOCAL[(id-1)%RADCAT_LOCAL.length]+".webp") },
  radbro:   { name:"Radbro",          max:RADBRO_LOCAL.length, frame:"remilio", faces:"right", src:id=>localFile("assets/img/Radbro/"+RADBRO_LOCAL[(id-1)%RADBRO_LOCAL.length]+".webp") },
  schizo:   { name:"SchizoPoster",    max:SCHIZO_LOCAL.length, frame:"poster", src:id=>localFile("assets/img/Schizo/"+SCHIZO_LOCAL[(id-1)%SCHIZO_LOCAL.length]+".webp") },
  station:  { name:"MiladyStation",   max:1212,  frame:"square",  src:id=>IPFS+"QmSjnEsFWBWC3hCcm1UarThXLSRrKuYLq1e8oYFaZpVmJS/"+id+".png" },
  seen:     { name:"oh.. I've seen",  max:202,   frame:"square",  src:async id=>metaImage(await tokenURI("0x39dac0b2943757c6e53c3a1f02eb75330128c159", id)) },
};
const nftCache = {};
function loadNft(n){
  const key = n.kind+n.id;
  const get = url => new Promise((res,rej)=>{ const im = new Image(); im.crossOrigin="anonymous"; im.onload=()=>res(im); im.onerror=()=>rej(url); im.src=url; });
  return nftCache[key] || (nftCache[key] = Promise.resolve(NFT[n.kind].src(n.id))
    .then(src => /^https?:/.test(src) ? get("https://wsrv.nl/?w=600&output=webp&url="+encodeURIComponent(src)).catch(()=>get(src)) : get(src)) // bundled art needs no proxy
    .catch(e=>{ delete nftCache[key]; throw e; }));
}
async function composeAvatar(base, relicIds){
  const tk = base.token || null, body = tk ? tk.cfg : "Milady";
  // a token whose traits couldn't be read falls back to its flat picture; with no token at all, the generated look
  const nftIm = !tk && base.nft && NFT[base.nft.kind] ? await loadNft(base.nft).catch(()=>null) : null;
  const slots = {};
  const add = (slot, item)=>{ if(SINGLE.includes(slot)) slots[slot]=[item]; else (slots[slot]=slots[slot]||[]).push(item); };
  if(tk){
    for(const layer in tk.layers){ const slot = TOKEN_SLOTS[tk.cfg][layer]; if(slot) add(slot, {cfg:tk.cfg, url:assetURL(tk.cfg, layer, tk.layers[layer]), own:true, file:tk.layers[layer]}); }
  } else if(!nftIm){
    for(const layer of BASE_LAYERS) add(layer.toLowerCase(), {cfg:"Milady", url:assetURL("Milady", layer, base[layer]), own:true, file:base[layer]});
  }
  for(const id of new Set(relicIds)){
    const [cfg, layer, name, tint] = relicById(id).icon;
    const slot = (WEAR[cfg]||{})[layer];
    if(slot) add(slot, {cfg, url:assetURL(cfg, layer, name+".webp"), tint});
  }
  // on a Remilio body a costume hides what the collection hides under one; a relic you put on still shows
  if(body==="Remilio" && slots.costume) for(const k of ["shirt","hat","glasses","hair","face"]) if(slots[k]) slots[k] = slots[k].filter(it=>!it.own);
  if(body==="Milady" && slots.costume && slots.shirt) slots.shirt = slots.shirt.filter(it=>!it.own); // a costume is the whole outfit: her own shirt doesn't poke out of its collar
  const items = DRAW_ORDER[body].flatMap(slot => (slots[slot]||[]).map(it=>({...it, slot})));
  const ims = await Promise.all(items.map(it=>loadImg(it.url).catch(()=>null)));
  // eye color applies to her own eyes, when they are a kind that takes a color
  const TINT = TOKEN_MAP.milady.tint, eyes = (slots.eyes||[])[0], color = tk ? tk.eyeColor : base.eyeColor;
  let tintWith = null;
  if(body==="Milady" && !nftIm && eyes && eyes.own && color && TINT.values.includes(eyes.file.slice(0,-5))){
    tintWith = await Promise.all([loadImg(assetURL("Milady", TINT.mask, eyes.file)), loadImg(assetURL("Milady", TINT.by, color+".webp"))]).catch(()=>null);
  }
  const cv = document.createElement("canvas"); cv.width=600; cv.height=750;
  const cx = cv.getContext("2d", {willReadFrequently:true});
  if(nftIm){
    const frame = NFT[base.nft.kind].frame;
    if(frame==="remilio"){ // square art with a smaller head: fill the frame, then line the face up like a Remilio relic
      cx.drawImage(nftIm, 0, 0, 600, 750); cx.drawImage(nftIm, -70, -32, 762, 762);
      cx.drawImage(nftIm, 0, nftIm.height*0.97, nftIm.width, nftIm.height*0.03, -70, 729, 762, 21);
    } else if(frame==="square") cx.drawImage(nftIm, -75, 0, 750, 750);
    else if(frame==="poster") cx.drawImage(nftIm, 0, -75, 600, 900);
    else cx.drawImage(nftIm, 0, 0, 600, 750);
  }
  let friends = 0, props = 0;
  items.forEach((it,i)=>{
    const im = ims[i]; if(!im) return;
    cx.filter = it.tint==="gray" ? "grayscale(1) contrast(1.15)" : "none";
    cx.imageSmoothingEnabled = true;
    if(it.slot==="friend"){ // Remilio friends sit in the bottom-right corner, side by side
      cx.drawImage(im, -85*friends++, 150, 600, 600);
    } else if(it.slot==="prop"){ // Bonkler parts are pixel art: carried as props down the left edge
      const [bx,by,bw,bh] = traitBounds(im, it.url);
      const k = Math.min(140/bw, 140/bh, 4);
      cx.imageSmoothingEnabled = false;
      cx.drawImage(im, bx,by,bw,bh, 78-bw*k/2, 742-150*props-bh*k, bw*k, bh*k);
      props++;
    } else if(it.cfg==="Remilio"){ // Remilio art is 600x600 with a smaller head: line its face up with hers
      const f = (body==="Milady" && !nftIm && REMILIO_FIT.onMilady[it.slot]) || REMILIO_FIT.base;
      cx.drawImage(im, f[0], f[1], f[2], f[3]);
    } else if(it.slot==="hair" && slots.costume){ // under a hood only the hair around the face shows
      cx.save(); cx.beginPath(); cx.ellipse(330, 300, 225, 255, 0, 0, Math.PI*2); cx.clip();
      cx.drawImage(im, 0, 0, 600, 750); cx.restore();
    } else cx.drawImage(im, 0, 0, 600, 750);
    if(it===items.find(x=>x.slot==="eyes") && tintWith){ cx.filter = "none"; try{ tintEyes(cx, tintWith[0], tintWith[1], TINT.darken[color]||0); }catch(e){} }
  });
  cx.filter = "none";
  let out = base.ps1 ? ps1(cv) : cv; // booted up a MiladyStation this run
  return (setCounts(relicIds).cheese||0) >= 2 ? fry(out) : out; // CHEESEWORLD builds get deep fried
}
let avatarTok = 0;
function refreshAvatar(){ // repaint the player everywhere after her relics change
  const run = G, tok = ++avatarTok;
  composeAvatar(run.base, run.relics).then(cv=>{
    if(G!==run || tok!==avatarTok) return;
    run.avatar = cv; run.face = faceToken(cv, "Milady");
    paint($("hud-avatar"), cv); paint($("combat-you"), cv);
    $("you-img").src = run.face;
  });
}
/* ---------- the living portrait: she blinks, and shuts her eyes when she is hit ----------
   The shut-eyed frame is the same character composed again with closed eyes, so relics, eye tint and effects match. */
function blinkBase(base){
  if(base.token){
    const layers = {...base.token.layers};
    if(base.token.cfg==="Milady") layers.Eyes = "Closed.webp"; else delete layers.Eyes; // Remilios have no closed-eye trait: theirs go blank for a frame
    return {...base, token:{...base.token, layers}};
  }
  return base.nft ? null : {...base, Eyes:"Closed.webp"}; // a flat token picture can't blink
}
function ensureShut(){ // build the shut-eyed frame for the portrait as it is now, once
  const run = G, av = run && run.avatar;
  if(!av || run.shutFor===av || run.shutBusy===av) return;
  const bb = blinkBase(run.base); if(!bb) return;
  run.shutBusy = av;
  composeAvatar(bb, run.relics).then(cv=>{ if(run.avatar===av){ run.avatarShut = cv; run.shutFor = av; } }).catch(()=>{});
}
function showEyes(shut){
  if(!G || G.over || !G.avatar) return;
  const cv = shut && G.shutFor===G.avatar ? G.avatarShut : G.avatar;
  for(const id of ["hud-avatar","combat-you"]){ const el = $(id); if(el && el.offsetParent!==null) paint(el, cv); }
}
let shutTimer = 0;
function shutEyes(ms){
  if(META.calm || !G || G.over) return;
  ensureShut(); showEyes(true);
  clearTimeout(shutTimer); shutTimer = setTimeout(()=>showEyes(false), ms);
}
(function blinkLoop(){
  setTimeout(()=>{
    if(G && !G.over && !document.hidden){
      shutEyes(110+Math.random()*60);
      if(Math.random()<0.2) setTimeout(()=>shutEyes(100), 320); // now and then, twice
    }
    blinkLoop();
  }, 2400+Math.random()*3800);
})();
/* CHEESEWORLD treatment: crushed, oversaturated, grainy, with an Impact caption */
function fry(src, caption){
  const cv = document.createElement("canvas"); cv.width=src.width; cv.height=src.height;
  const cx = cv.getContext("2d");
  const t = document.createElement("canvas"); t.width=Math.round(src.width/3); t.height=Math.round(src.height/3);
  t.getContext("2d").drawImage(src,0,0,t.width,t.height);
  cx.filter = "saturate(2.6) contrast(1.6) brightness(1.08)";
  cx.drawImage(t,0,0,cv.width,cv.height);
  cx.filter = "none";
  cx.globalCompositeOperation = "source-atop"; // keep whatever transparency the portrait had
  cx.fillStyle = "rgba(255,110,0,.16)"; cx.fillRect(0,0,cv.width,cv.height);
  const g = Math.max(2, Math.round(cv.width/160));
  for(let i=0;i<1400;i++){
    cx.fillStyle = "hsla("+Math.floor(Math.random()*360)+",90%,60%,.13)";
    cx.fillRect(Math.random()*cv.width, Math.random()*cv.height, g, g);
  }
  cx.globalCompositeOperation = "source-over";
  if(caption){
    const fs = Math.round(cv.width/7.5);
    cx.font = "900 "+fs+"px Impact, Haettenschweiler, 'Arial Narrow Bold', 'Arial Black', sans-serif";
    cx.textAlign = "center"; cx.lineJoin = "round";
    cx.lineWidth = fs/7; cx.strokeStyle = "#000"; cx.fillStyle = "#fff";
    cx.strokeText(caption, cv.width/2, cv.height-fs*0.45, cv.width*0.94);
    cx.fillText(caption, cv.width/2, cv.height-fs*0.45, cv.width*0.94);
  }
  return cv;
}
/* MILADYCRAFT treatment: everything is blocks */
function blocky(src){
  const t = document.createElement("canvas"); t.width=30; t.height=Math.round(30*src.height/src.width);
  t.getContext("2d").drawImage(src,0,0,t.width,t.height);
  const cv = document.createElement("canvas"); cv.width=src.width; cv.height=src.height;
  const cx = cv.getContext("2d"); cx.imageSmoothingEnabled = false;
  cx.drawImage(t,0,0,cv.width,cv.height);
  return cv;
}
/* SCHIZOPOSTERS treatment: the picture buried under scattered text */
const SCHIZO_TEXT = ["I HATE THE ANTICHRIST","I HATE THE ANTICHRIST","FOR FOUR YEARS I SLEPT","THEY ARE WATCHING","post through it","i love you","NETWORK SPIRITUALITY","it's all connected","NGMI","do not reply","the wired","remember what they took","wagmi?","LOG OFF","he is coming","read the manifesto","1000x","trust the plan","who is posting","it's over","we're so back"];
function schizo(src){
  const cv = document.createElement("canvas"); cv.width=src.width; cv.height=src.height;
  const cx = cv.getContext("2d");
  cx.filter = "contrast(1.25) saturate(1.3) hue-rotate(-12deg)"; cx.drawImage(src,0,0); cx.filter = "none";
  cx.globalCompositeOperation = "source-atop";
  const u = cv.width/600;
  for(let i=0;i<16;i++){
    const t = SCHIZO_TEXT[Math.floor(Math.random()*SCHIZO_TEXT.length)], fs = (14+Math.random()*30)*u;
    cx.save();
    cx.translate(Math.random()*cv.width, Math.random()*cv.height); cx.rotate((Math.random()-0.5)*0.9);
    cx.font = (Math.random()<0.5?"bold ":"")+fs+"px "+(Math.random()<0.5 ? "'Courier New', monospace" : "Impact, 'Arial Black', sans-serif");
    cx.textAlign = "center"; cx.lineWidth = fs/6; cx.strokeStyle = "rgba(0,0,0,.85)";
    cx.fillStyle = ["#fff","#ff3b3b","#ffe14a","#7dffb0"][Math.floor(Math.random()*4)];
    cx.strokeText(t,0,0); cx.fillText(t,0,0);
    cx.restore();
  }
  cx.globalCompositeOperation = "source-over";
  return cv;
}
/* MILADYSTATION treatment: a first-generation console render, low resolution with dithered 15-bit color */
function ps1(src){
  const w = 110, h = Math.round(w*src.height/src.width);
  const t = document.createElement("canvas"); t.width=w; t.height=h;
  const tx = t.getContext("2d", {willReadFrequently:true}); tx.drawImage(src,0,0,w,h);
  try{
    const img = tx.getImageData(0,0,w,h), d = img.data, bayer = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){
      const i = (y*w+x)*4, n = (bayer[(y&3)*4+(x&3)]-7.5)*1.6;
      for(let c=0;c<3;c++) d[i+c] = clamp(Math.round((d[i+c]+n)/8)*8, 0, 255);
      d[i+3] = d[i+3]>110 ? 255 : 0;
    }
    tx.putImageData(img,0,0);
  }catch(e){ /* a canvas that can't be read still gets the low resolution */ }
  const cv = document.createElement("canvas"); cv.width=src.width; cv.height=src.height;
  const cx = cv.getContext("2d"); cx.imageSmoothingEnabled = false;
  cx.drawImage(t,0,0,cv.width,cv.height);
  return cv;
}
function pixel(src){ // PIXELADY treatment: chunky pixels, finer than Miladycraft's blocks
  const t = document.createElement("canvas"); t.width=64; t.height=Math.round(64*src.height/src.width);
  t.getContext("2d").drawImage(src,0,0,t.width,t.height);
  const cv = document.createElement("canvas"); cv.width=src.width; cv.height=src.height;
  const cx = cv.getContext("2d"); cx.imageSmoothingEnabled = false;
  cx.drawImage(t,0,0,cv.width,cv.height);
  return cv;
}
function undead(src){ // Pixelady WOTLK: a burned token, revived as a Death Knight
  const cv = pixel(src), cx = cv.getContext("2d");
  cx.globalCompositeOperation = "source-atop"; cx.fillStyle = "rgba(60,150,255,.38)"; cx.fillRect(0,0,cv.width,cv.height);
  cx.globalCompositeOperation = "source-over";
  return cv;
}
function frost(src){ // the Death Knight tint on its own, for art that is already pixelated
  const cv = document.createElement("canvas"); cv.width=src.width; cv.height=src.height;
  const cx = cv.getContext("2d"); cx.drawImage(src,0,0);
  cx.globalCompositeOperation = "source-atop"; cx.fillStyle = "rgba(60,150,255,.38)"; cx.fillRect(0,0,cv.width,cv.height);
  cx.globalCompositeOperation = "source-over";
  return cv;
}
const PORTRAIT_FX = { fried:(cv,def)=>fry(cv, def.caption), blocky, schizo, ps1, pixel, undead, frost };
/* You never fight your own collection: a Milady meets no Miladys, a Radbro no Radbros. */
function playerCollection(){ return G && G.base ? (G.base.nft ? G.base.nft.kind : G.base.token ? G.base.token.cfg.toLowerCase() : "milady") : "milady"; }
function collectionOf(def){ return def.nft || def.cfg.toLowerCase(); }
function clashes(def){ return collectionOf(def)===playerCollection(); }
const CIG_FROM = "2026-10-12";
function foePool(tier, district){
  const ok = ENEMIES.filter(e=>e.tier===tier && !clashes(e) && !((e.nft==="cig" || e.nft==="radcat") && G && G.daily && G.daily < CIG_FROM)); // daily maps from before the packs arrived keep the enemies their players met
  const local = ok.filter(e=>district===3 || e.home.includes(district));
  return local.length ? local : ok;
}
/* In a fight the enemy stands on the right, so art that looks right (a collection marked faces:"right") is turned to
   look at you. Only token art is turned, and only on the fight screen: the map and the codex show it as it was drawn. */
function towardYou(cv, def){
  if(!def || !def.nft || !NFT[def.nft] || NFT[def.nft].faces!=="right" || cv.cfg) return cv; // cv.cfg: it fell back to trait layers, not the token
  const m = document.createElement("canvas"); m.width = cv.width; m.height = cv.height;
  const cx = m.getContext("2d"); cx.translate(m.width, 0); cx.scale(-1, 1); cx.drawImage(cv, 0, 0);
  m.frame = cv.frame; return m;
}
/* An enemy's portrait. Enemies from a token collection (def.nft) show a real token, picked by number;
   if it can't be fetched in time they fall back to trait layers with that collection's look. */
async function foePortrait(def, picks, tok){
  if(def.nft && tok){
    try{
      const im = await Promise.race([loadNft({kind:def.nft, id:tok}), new Promise((_,rej)=>setTimeout(rej, 9000))]);
      let cv = document.createElement("canvas"); cv.width=600; cv.height=Math.round(600*im.naturalHeight/im.naturalWidth);
      cv.getContext("2d").drawImage(im,0,0,cv.width,cv.height);
      if(PORTRAIT_FX[def.nftFx]) cv = PORTRAIT_FX[def.nftFx](cv, def);
      cv.frame = NFT[def.nft].frame;
      return cv;
    }catch(e){ /* offline, or a token that doesn't exist: draw one from layers instead */ }
  }
  let cfg = def.cfg;
  if(cfg.toLowerCase()===playerCollection()){ // the fallback must not look like the player's collection either
    cfg = cfg==="Milady" ? "Remilio" : "Milady";
    const keep = SEED; SEED = null; picks = randomPicks(cfg); SEED = keep; // a look is cosmetic: don't spend the run's luck on it
  }
  let cv = await compositePortrait(cfg, picks);
  if(PORTRAIT_FX[def.fx]) cv = PORTRAIT_FX[def.fx](cv, def);
  cv.cfg = cfg;
  return cv;
}
function paint(el, src){
  el.width=src.width; el.height=src.height;
  el.getContext("2d").drawImage(src,0,0);
}
/* Trait layers are full-canvas with the item somewhere inside: find its alpha bounds [x,y,w,h]. */
const boundsCache = {};
function traitBounds(im, url){
  if(boundsCache[url]) return boundsCache[url];
  const iw = im.naturalWidth, ih = im.naturalHeight;
  const sw = Math.min(iw,150), sh = Math.round(sw*ih/iw);
  const sc = document.createElement("canvas"); sc.width=sw; sc.height=sh;
  const sx = sc.getContext("2d", {willReadFrequently:true}); sx.drawImage(im,0,0,sw,sh);
  const d = sx.getImageData(0,0,sw,sh).data;
  let x0=sw, y0=sh, x1=-1, y1=-1;
  for(let y=0;y<sh;y++) for(let x=0;x<sw;x++){
    if(d[(y*sw+x)*4+3] > 24){ if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; }
  }
  if(x1<0){ x0=0; y0=0; x1=sw-1; y1=sh-1; }
  const f = iw/sw;
  const bx = Math.max(0,(x0-1)*f), by = Math.max(0,(y0-1)*f);
  return boundsCache[url] = [bx, by, Math.min(iw,(x1+2)*f)-bx, Math.min(ih,(y1+2)*f)-by];
}
async function buildIcon(rel){
  const [cfg, layer, name, tint] = rel.icon;
  const url = assetURL(cfg, layer, name+".webp");
  try{
    const im = await loadImg(url);
    const iw = im.naturalWidth;
    const [bx,by,bw,bh] = traitBounds(im, url);
    const S = 96, pad = 10, k = Math.min((S-2*pad)/bw, (S-2*pad)/bh);
    const out = document.createElement("canvas"); out.width=S; out.height=S;
    const ox = out.getContext("2d");
    ox.imageSmoothingEnabled = !(iw<=200 && k>1);
    if(tint==="gray") ox.filter = "grayscale(1) contrast(1.15)";
    const draw = ()=>ox.drawImage(im, bx,by,bw,bh, (S-bw*k)/2, (S-bh*k)/2, bw*k, bh*k);
    // white sticker outline, so dark traits still read on the dark UI
    ox.shadowColor = "#fff";
    for(let a=0;a<8;a++){ ox.shadowOffsetX=Math.cos(a*Math.PI/4)*3; ox.shadowOffsetY=Math.sin(a*Math.PI/4)*3; draw(); }
    ox.shadowColor = "transparent"; draw();
    ICONS[rel.id] = out.toDataURL();
  }catch(e){ ICONS[rel.id] = url; }
}

/* ---------- run state ---------- */
let G = null;
const DAY_MOVES = 34, NIGHT_MOVES = 16, BOSS_DAYS = [3,6,9];
const tribeIs = id => !!G && G.tribe===id; // the run's class; each tribe's rules are marked with its id where they apply
const dayMoves = () => DAY_MOVES - (tribeIs("harajuku") ? 6 : 0);
const nightMoves = () => NIGHT_MOVES - (tribeIs("harajuku") ? 4 : 0) + (G.heat>=3 ? 3 : 0) + (hasRelic("crescent") ? 6 : 0) + (G.endless ? ENDLESS.moves : 0);
/* TERMINALLY ONLINE: the night never ends. No bosses, no monsters in the rooms: only Schizoposters, more of them every
   night, and they don't go home. Each maze has a rift in every district; through one is a fresh maze, deeper and worse.
   moves: extra steps a night lasts. deep: how much tougher every foe is per depth. cap: the most hunting you at once. */
const ENDLESS = { moves:8, deep:0.12, cap:12, pts:{ night:20, depth:60, kill:3 }, rivergod:10, tenx:8, tenxNights:2, press:{ from:30, rate:0.06 } }; // pts: what each night lived through, each maze down and each kill score.
// Nights and kills are scored as they happen, times the depth you're at (depthOf()): what you do deeper down is worth
// more, and farming the first maze before diving doesn't multiply what was farmed. depth is paid once per maze down.
// rivergod, tenx: how many of each a maze holds (4 and 3 on the timeline). tenxNights: a 10x position runs to the end of the night this many after the deposit
const depthOf = () => (G && G.endless && G.depth) || 1;
// press: past night press.from the night stops being a slope. Every night after it, the Schizoposters hit and hold
// rate harder than the night before, compounding (about 6× by night 60, 60× by 100, 1,000× by 150), so a run ends
// however good the build is. What they drop stops growing there too, so $CULT can't snowball to outpace it.
const pressOf = () => G && G.endless ? Math.pow(1+ENDLESS.press.rate, Math.max(0, G.day-ENDLESS.press.from)) : 1;
const marketUps = () => G.endless ? depthOf()-1 : G.bossesBeaten; // what prices rise with: bosses beaten, or how deep you are
/* Unlocks belong to an account: they are bought, kept and switched on only while signed in. */
const perk = id => !!(rnUser() && META.unlocks[id]);
/* Frames are cosmetic, so which one you wear is yours to pick: any you own, or none. Unset means the best you have. */
const FRAME_NAMES = ["none", "gold", "diamond", "holographic"];
const framesOwned = () => perk("frame3") ? 3 : perk("frame2") ? 2 : perk("frame1") ? 1 : 0;
const frameWorn = () => { const own = framesOwned(); return META.frame==null ? own : Math.min(own, Math.max(0, META.frame|0)); };
function setFrame(n){ // takes effect at once, in the middle of a run too
  META.frame = n; saveMeta();
  if(G) document.body.dataset.frame = frameWorn();
}
const framePick = () => !framesOwned() ? "" : "<div class='seg frame-pick'>"+FRAME_NAMES.slice(0, framesOwned()+1).map((n,i)=>"<button class='tog f"+i+(frameWorn()===i?" on":"")+"' data-frame='"+i+"'>"+n+"</button>").join("")+"</div>";
function baseStats(){
  return { hp:50, maxhp:50, atk:6, arm:0, spd:5, lck:10 };
}
function newRun(ava, opt){
  const tribe = TRIBES.find(t=>t.id===opt.tribe) || TRIBES[0], heat = opt.endless ? 0 : opt.heat||0;
  // the whole run grows from one short code: the date for a daily, or six characters that a link can carry
  const code = opt.daily ? "daily-"+opt.daily : (opt.seed || opt.code || Math.random().toString(36).slice(2,8).padEnd(6,"0"));
  SEED = seedFrom((opt.endless ? "tcc-endless-" : "tcc-")+code);
  const kit = ava.picks.kit || {};
  const pk = id => !opt.daily && perk(id); // the daily is the same for everyone: unlocks that change the game are switched off there
  const startCult = 100 + (pk("cult3")?400:pk("cult2")?250:pk("cult1")?100:0) + (tribe.cult||0) + (kit.cult||0) + (opt.daily ? 0 : cheeseCult()); // a cheese patron's, not on the daily
  G = {
    name: ava.name, base: ava.picks, avatar: ava.canvas, face: faceToken(ava.canvas),
    tribe: tribe.id, heat, daily: opt.daily||"", seedCode: opt.daily ? "" : code, linked: !!opt.seed,
    endless: !!opt.endless, depth: 1,
    runId: Array.from(crypto.getRandomValues(new Uint8Array(8)), b=>b.toString(16).padStart(2,"0")).join(""), // this run, for the daily's one-attempt rule
    cult: startCult, cheese: cheeseLv(), // the cheese patron level this run started with: its badge on the boards
    relics: [],
    maxSlots: 4 + (pk("slot1")?1:0) + (tribe.id==="collector"?1:0) - (heat>=5?1:0),
    day: 1, phase: opt.endless ? "night" : "day", movesLeft: DAY_MOVES - (tribe.id==="harajuku" ? 6 : 0),
    px: SX, py: SY,
    map: [], fog: [],
    hunters: [], shops: {}, foes: {}, seen: [], bossLook: [],
    bonus: {maxhp:0, atk:0, spd:0},
    queue: [], over: false, newSeen: 0, sel: "", lit: {},
    tiers: [], // tiers[i] is the tier of relics[i]: 1 normal, 2 gold, 3 diamond
    bossesBeaten: 0, bossUnlocked: -1,
    kills: 0, tilesSeen: 0,
    stats: null,
  };
  // three bosses a run: one early, one mid, and THE CANCEL always closes
  G.bossIds = [0,1,2].map(slot=>choice(BOSSES.filter(b=>b.slot===slot)).id);
  G.keys = pk("key1") ? 1 : 0;
  G.banished = []; G.banishes = tribe.id==="collector" ? BANISH_COLLECTOR : BANISH_START;
  G.perks = { hp:(pk("hp2") ? 20 : pk("hp1") ? 10 : 0) + (opt.daily ? 0 : cheeseHp()), // a cheese patron's too, not on the daily reroll:pk("reroll1"), freeRoll:pk("reroll2"), shop:pk("shop1"), shopMul:pk("shop2") ? 0.8 : pk("shop1") ? 0.9 : 1,
    vault:pk("key2") ? 250 : 100, night:pk("night1") ? 1 : 0, chest:pk("chest1") ? 1 : 0,
    }; // fixed for the run (the frame isn't kept here: it is whatever is switched on in settings)
  G.flags = {}; G.curses = {}; G.altars = {}; youLeft = false; // a new run starts looking right
  G.objectives = shuffle(OBJECTIVES.filter(o=>!(G.endless && (o.id==="elite_early" || o.id==="gate_boss")))).slice(0,3).map(o=>({id:o.id, state:""})); // seeded, so a shared map shares its objectives. Endless has no elites or bosses to beat
  const first = kit.relic || tribe.relic; // a token that wears a relic's art starts with that relic instead of the tribe's
  addRelic(first); discover(first);
  if(pk("secondchance")){ addRelic("wartime_pfp"); discover("wartime_pfp"); }
  if(pk("care1")){ const c = rollRelics(1, 0)[0]; if(c){ addRelic(c.id); discover(c.id); G.care = c.id; } } // Care Package
  oddsCache = {}; adaptCache = {}; shownCult = G.cult; shownStats = null; shownHp = null;
  recalcStats();
  G.stats.hp = G.stats.maxhp;
  genMap();
  G.bossIds.forEach((id,i)=>spawnBoss(i, cosmetic(()=>pinnedPicks(runBoss(i)))));
}

/* ---------- autosave: the run is written out whenever the map is idle ---------- */
const RUN_KEY = "tcc_run_v4";
const RUN_FIELDS = ["name","base","cult","cheese","relics","maxSlots","day","phase","movesLeft","px","py","map","fog","gate","hunters","shops","seen","bonus","bossesBeaten","bossUnlocked","kills","tilesSeen","newSeen","lit","seed","seedDug","seedKnown","fudKills","newAch","tribe","heat","daily","bossIds","memUsed","gates","tiers","seedCode","linked","keys","flags","objectives","well","late","pins","rerolls","watchDay","runId","practice","curses","altars","marks","perks","calls","rivergod","armory","setBoost","tenx","banished","banishes","journal","candles","endless","depth","nightPts","killPts"];
function saveRun(){
  if(!G || G.over || busy() || G.queue.length) return;
  const d = { v:4, rng:SEED, hp:G.stats.hp, log:$("map-log").innerHTML, foes:{}, boss:G.bossLook.map(l=>l.picks) };
  for(const k of RUN_FIELDS) d[k] = G[k];
  for(const k in G.foes) d.foes[k] = { id:G.foes[k].def.id, picks:G.foes[k].picks, tok:G.foes[k].tok };
  try{ localStorage.setItem(RUN_KEY, JSON.stringify(d)); }catch(e){}
}
function clearRun(){ try{ localStorage.removeItem(RUN_KEY); }catch(e){} }
function loadRun(){
  try{
    const d = JSON.parse(localStorage.getItem(RUN_KEY));
    // a save from an older build may name things that no longer exist: drop it rather than break
    if(!d || d.v!==4 || !d.relics.every(relicById) || !Object.values(d.foes).every(f=>ENEMIES.some(e=>e.id===f.id))) return null;
    return d;
  }catch(e){ return null; }
}
async function resumeRun(d){
  G = { queue:[], over:false, sel:"", foes:{}, bossLook:[], stats:null };
  for(const k of RUN_FIELDS) G[k] = d[k];
  G.flags = G.flags || {}; G.objectives = G.objectives || []; G.keys = G.keys || 0;
  if(!Array.isArray(G.tiers)) G.tiers = G.relics.map(id=>(d.tier||{})[id]||1); // a save from before relics had their own slots
  SEED = d.rng;
  G.avatar = await composeAvatar(G.base, G.relics);
  G.face = faceToken(G.avatar, "Milady"); G.worn = G.relics.join();
  oddsCache = {}; adaptCache = {}; shownCult = G.cult;
  recalcStats(); G.stats.hp = clamp(d.hp, 1, G.stats.maxhp);
  for(const k in d.foes) spawnFoe(k, ENEMIES.find(e=>e.id===d.foes[k].id), d.foes[k].picks, d.foes[k].tok);
  G.bossIds.forEach((id,i)=>spawnBoss(i, d.boss[i] || cosmetic(()=>pinnedPicks(runBoss(i)))));
  paint($("hud-avatar"), G.avatar);
  $("map-log").innerHTML = d.log || "";
  renderLegend(); showBanner();
  show("screen-map");
  mlog("💾 Run restored.", "gold");
  renderMap();
}
const FACE_CROP = { Milady:[0.14,0.2,0.72], Remilio:[0.14,0.1,0.72], Bonkler:[0.14,0,0.72] }; // x, y, size as fractions of width
const FRAME_CROP = { milady:[0.14,0.2,0.72], remilio:[0.14,0.1,0.72], square:[0.12,0.06,0.76], poster:[0.14,0.3,0.72] }; // token art, by framing
function faceToken(cv, cfg){ // head crop of a portrait, used as a map piece
  try{
    const out = document.createElement("canvas"); out.width=96; out.height=96;
    const w = cv.width, [fx,fy,fs] = FRAME_CROP[cv.frame] || FACE_CROP[cv.cfg||cfg||"Milady"];
    const ox = out.getContext("2d"); ox.imageSmoothingEnabled = (cv.cfg||cfg)!=="Bonkler";
    ox.drawImage(cv, w*fx, w*fy, w*fs, w*fs, 0,0,96,96);
    return out.toDataURL();
  }catch(e){ return ""; }
}
function pinnedPicks(def){ // random look, with any layers the data pins down
  return randomPicks(def.cfg, def.picks);
}

/* ---------- relic engine ---------- */
function hasRelic(id){ return G.relics.includes(id); }
/* Tiers. Every relic you hold is its own item in its own slot, duplicates included, and G.tiers[i] is the tier of
   G.relics[i]. Copies stack: two of the same relic give twice its numbers. Remilia Jackson fuses a pair into one
   item worth both, which frees a slot: two normal make one GOLD (x2), two gold make one DIAMOND (x4). */
const TIERS = [null, {name:"", mult:1}, {name:"GOLD", mult:2, icon:"🥇"}, {name:"DIAMOND", mult:4, icon:"💎"}];
const tierAt = i => (G && G.tiers && G.tiers[i]) || 1;
const tierOf = id => { let t = 1; if(G && G.relics) G.relics.forEach((x,i)=>{ if(x===id && tierAt(i)>t) t = tierAt(i); }); return t; };
const tm = id => { // how much a relic's numbers are multiplied by: every copy you hold adds its tier's worth
  let m = 0;
  if(G && G.relics) G.relics.forEach((x,i)=>{ if(x===id) m += TIERS[tierAt(i)].mult; });
  return m || 1;
};
const tierCls = t => ["","","gold","diamond"][t||1];
const tierLabel = t => t>1 ? " <small class='tier-tag "+tierCls(t)+"'>"+TIERS[t].icon+" "+TIERS[t].name+"</small>" : "";
const tierClass = id => tierCls(tierOf(id));
function addRelic(id, tier){ G.relics.push(id); G.tiers.push(tier||1); }
function dropRelicAt(i){ G.relics.splice(i,1); G.tiers.splice(i,1); }
/* relics whose fight numbers are scaled where they are used (in fightEngine and settleWin); the rest get their
   stat bonuses scaled in computeStats, or a flat bonus per tier if they have no numbers at all */
const TIER_IN_FIGHT = ["network_spirituality","jesus_tank","cookie","cult_robe","lollipop","snakebites","pikachu","remilio_friend","tails","dino",
  "evil_eye","trucker","cat_ears","birthday_hat","maid","strawberry","silver_coin","blood_splatter","cigarette","fbi_cap","bonkler",
  "cia","gnome","juicebox","sleepyhead","flower_clip","burger_earring","mcdonalds","hunter_friend","flame_emoji","hikki_hoodie"];
/* A relic's text at a given worth (1 normal, 2 gold, 4 diamond): the same numbers the engine uses, so the
   description always says what the item in that slot really gives. */
const STAT_RX = /\+(\d+)(%? ?)(ATK|ARM|SPD|max HP|crit chance|dodge)/g, DODGE_RX = /^(\d+)(% dodge chance)/;
const HEAL_RX = /(Heal )(\d+)/;
const FIGHT_RX = { network_spirituality:/(an? )(\d+)( HP shield)/, jesus_tank:/(an? )(\d+)( HP shield)/, cookie:HEAL_RX, cult_robe:HEAL_RX, lollipop:HEAL_RX,
  birthday_hat:HEAL_RX, maid:HEAL_RX, strawberry:HEAL_RX, cat_ears:HEAL_RX, snakebites:/(poison: )(\d+)/, pikachu:/(shock for )(\d+)/,
  remilio_friend:/(strikes for )(\d+)/, tails:/(hit for )(\d+)/, dino:/(bites for )(\d+)/, evil_eye:/(Reflect )(\d+)/, trucker:/(heal you for )(\d+)/,
  silver_coin:/(\+)(\d+)( \$CULT)/, blood_splatter:/(\+)(\d+)( ATK)/, cigarette:/(deal \+)(\d+)/, fbi_cap:/(deals )(\d+)( less)/, bonkler:/^()(\d+)(%)/,
  cia:/(strikes for )(\d+)/, gnome:/(heals you )(\d+)/, juicebox:/(heals you )(\d+)/, sleepyhead:HEAL_RX, flower_clip:HEAL_RX, burger_earring:/(heal )(\d+)/, mcdonalds:/(heal )(\d+)/,
  hunter_friend:/(strikes for )(\d+)/, flame_emoji:/(\+)(\d+)( ATK)/, hikki_hoodie:/(heals you )(\d+)/ };
const hasStatText = r => r.id!=="blood_splatter" && r.id!=="flame_emoji" && (new RegExp(STAT_RX.source).test(r.desc) || DODGE_RX.test(r.desc));
const flatTier = r => !hasStatText(r) && !TIER_IN_FIGHT.includes(r.id); // nothing numeric to scale: +2 ATK, +6 max HP per extra copy's worth
/* A relic that has been used up shows it. The MiladyStation Memory Card loads its save once a run; after that the
   card you are holding is corrupted, and looks it, so nobody counts on it twice. */
const isSpent = id => id==="memcard" && !!(G && G.memUsed);
const shown = r => r && isSpent(r.id) ? { ...r, name:"Corrupted Memory Card", desc:"SAVE DATA CORRUPTED. It loaded once this run and won't load again." } : r;
const spentCls = id => isSpent(id) ? " corrupt" : "";
function relicText(r, m, plain, copy){ // copy: a second item of a relic you already hold, whose effect can't happen twice
  m = m||1; const flat = flatTier(r) ? m-1+(copy?1:0) : 0;
  if(m<=1 && !flat) return r.desc;
  const hi = v => plain ? v : "<b class='boost'>"+v+"</b>";
  let d = r.desc;
  if(FIGHT_RX[r.id]) d = d.replace(FIGHT_RX[r.id], (_, a, n, z)=>(/^an? $/.test(a) ? "a " : a)+"\u0001"+Math.round(n*m)+"\u0002"+(typeof z==="string" ? z : ""));
  if(r.id==="ss_drip") return "\u0001+"+Math.round(50+100*BAL.dripExtra*(m-1))+"% ATK\u0002.".replace(/\u0001([^\u0002]*)\u0002/g, (_, v)=>hi(v));
  if(hasStatText(r)) d = d.replace(STAT_RX, (_, n, u, k)=>"\u0001+"+Math.round(n*m)+u+k+"\u0002").replace(DODGE_RX, (_, n, z)=>"\u0001"+Math.round(n*m)+"\u0002"+z);
  if(r.id==="mushroom") d = d.replace("up to 30", "up to \u0001"+Math.round(30*m)+"\u0002"); // the ceiling grows with the tier too
  if(flat) d += " \u0001+"+2*flat+" ATK, +"+6*flat+" max HP.\u0002";
  return d.replace(/\u0001([^\u0002]*)\u0002/g, (_, v)=>hi(v));
}
/* Just what a tier changes, without the rest of the sentence: "+8 ATK, +20% crit chance", "bites for 12". */
function tierChange(r, m){
  if(r.id==="ss_drip") return "+"+Math.round(50+100*BAL.dripExtra*(m-1))+"% ATK";
  const out = [];
  const f = FIGHT_RX[r.id] && r.desc.match(FIGHT_RX[r.id]);
  if(f) out.push(((/^an? $/.test(f[1]) ? "" : f[1])+Math.round(f[2]*m)+(f[3]||"")).trim().replace(/^[A-Z]/, c=>c.toLowerCase()));
  if(hasStatText(r)){
    for(const s of r.desc.matchAll(new RegExp(STAT_RX.source, "g"))) out.push("+"+Math.round(s[1]*m)+s[2]+s[3]);
    const d = r.desc.match(DODGE_RX); if(d) out.push(Math.round(d[1]*m)+d[2]);
  }
  if(flatTier(r)) out.push("+"+2*(m-1)+" ATK, +"+6*(m-1)+" max HP");
  return out.join(", ").replace(/^(\d+%)$/, "$1 chance").replace(/^poison: (\d+)/, "poison $1 a tick");
}
/* Hover a relic and its tiers are spelled out: what it is now, and what gold and diamond would make it. */
function relicTipHTML(el){
  const r = shown(relicById(el.dataset.rid)); if(!r) return "";
  const t = +el.dataset.tier || 1;
  const row = (k, cls, label, m) => "<div class='rt-tier "+cls+(t===k ? " now" : "")+"'><b>"+label+"</b><span>"+(k===1 ? r.desc : tierChange(r, m) || "the same effect")+"</span></div>";
  return "<b class='rt-name "+r.rar+"'>"+r.name+"</b>"+row(1,"base","normal",1)+row(2,"gold","🥇 gold",2)+row(3,"diamond","💎 diamond",4)
    + "<small>two of the same fuse into the next tier at Remilia Jackson</small>";
}
let tipFor = null;
function relicTipMove(el, held){
  let tip = $("rtip"); if(!tip){ tip = document.createElement("div"); tip.id = "rtip"; document.body.appendChild(tip); }
  if(!el || (TOUCH && !held)){ tip.classList.remove("show"); tipFor = null; return; }
  if(el===tipFor) return;
  tipFor = el; tip.innerHTML = relicTipHTML(el); if(!tip.innerHTML){ tip.classList.remove("show"); return; }
  tip.classList.add("show");
  const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, pad = 8;
  // beside it if there is room, otherwise under or over it; always inside the window
  let x = r.right+pad+w <= innerWidth ? r.right+pad : r.left-pad-w >= 0 ? r.left-pad-w : clamp(r.left+r.width/2-w/2, pad, innerWidth-w-pad);
  let y = x>=r.right || x+w<=r.left ? clamp(r.top, pad, innerHeight-h-pad) : (r.bottom+pad+h <= innerHeight ? r.bottom+pad : Math.max(pad, r.top-pad-h));
  tip.style.left = Math.round(x)+"px"; tip.style.top = Math.round(y)+"px";
}
document.addEventListener("mouseover", e=>{ if(!TOUCH) relicTipMove(e.target.closest ? e.target.closest("[data-rid]") : null); });
{ // no hover on a touch screen: press and hold a relic instead. The tap that ends the hold doesn't pick anything.
  let hold = 0, heldTip = false, at = null;
  document.addEventListener("touchstart", e=>{
    clearTimeout(hold); if(heldTip){ heldTip = false; relicTipMove(null); }
    const el = e.target.closest && e.target.closest("[data-rid]"); if(!el) return;
    at = [e.touches[0].clientX, e.touches[0].clientY];
    hold = setTimeout(()=>{ heldTip = true; relicTipMove(el, true); if(navigator.vibrate) navigator.vibrate(8); }, 420);
  }, {passive:true});
  document.addEventListener("touchmove", e=>{ if(at && Math.hypot(e.touches[0].clientX-at[0], e.touches[0].clientY-at[1])>10) clearTimeout(hold); }, {passive:true});
  document.addEventListener("touchend", ()=>clearTimeout(hold), {passive:true});
  document.addEventListener("click", e=>{ if(heldTip && e.target.closest && e.target.closest("[data-rid]")){ e.stopPropagation(); e.preventDefault(); } }, true);
}
for(const ev of ["mousedown","keydown","wheel"]) document.addEventListener(ev, ()=>{ if(!TOUCH) relicTipMove(null); }, true);
const textAt = (r, i, plain) => relicText(r, TIERS[tierAt(i)].mult, plain, G.relics.indexOf(r.id)!==i); // the item in slot i
function runBoss(i){ return BOSSES.find(b=>b.id===G.bossIds[i]); } // this run's i-th boss (bosses are drawn from a pool)
function rarity(r){ return r.rar; }
function discover(id){ // first time ever holding a relic: it joins the collection on the title screen
  if(META.seen[id]) return;
  META.seen[id]=1; saveMeta(); if(G) G.newSeen++;
  if(Object.keys(META.seen).length>=30) achieve("collector");
  if(Object.keys(META.seen).length>=70) achieve("collector2");
}
/* Achievements persist across runs; each one adds its relic to the loot pool for good. */
const LOCKED = {}; // relic id -> the achievement that unlocks it
for(const a of ACHIEVEMENTS) LOCKED[a.relic] = a.id;
function achieve(id){
  if(META.ach[id]) return;
  const a = ACHIEVEMENTS.find(x=>x.id===id); if(!a) return;
  META.ach[id]=1; saveMeta();
  if(G) G.newAch = (G.newAch||0)+1;
  const r = relicById(a.relic);
  const t = document.createElement("div"); t.className="toast";
  t.innerHTML = "<img src='"+(ICONS[r.id]||"")+"' alt=''><div><em>🏆 ACHIEVEMENT</em><b>"+a.name+"</b><span>"+r.name+" joins the loot pool</span></div>";
  $("toasts").appendChild(t); setTimeout(()=>t.remove(), 4600);
  sfx("fanfare"); burst("🏆✨");
  if(G && !G.over && $("screen-map").classList.contains("active")) mlog("🏆 <b>"+a.name+"</b> — "+r.name+" unlocked for every future run.", "gold");
}
/* what equipping r would do to the numbers on your sheet, as little +/- chips */
const DELTA_STATS = [["maxhp","HP"],["atk","ATK"],["arm","ARM"],["spd","SPD"],["crit","% crit"],["dodge","% dodge"]];
function statDelta(r){
  /* What the relic itself brings, as if added to what you hold. With full slots taking it means dropping one, but
     which one isn't chosen yet: the drop screen after this shows each swap's real numbers, so the card doesn't guess */
  const a = G.stats, full = G.relics.length >= G.maxSlots;
  G.relics.push(r.id); G.tiers.push(1); // as if you held it: a copy of something you already hold stacks
  let b; try{ b = computeStats(G.relics); } finally { G.relics.pop(); G.tiers.pop(); }
  const chips = DELTA_STATS.map(([k,label])=>{
    const d = Math.round(b[k]-a[k]);
    return d ? "<i class='"+(d>0?"up":"down")+"'>"+(d>0?"+":"−")+Math.abs(d)+(label[0]==="%"?label:" "+label)+"</i>" : "";
  }).join("");
  return chips && full ? chips+"<i title='your slots are full: you pick which relic it replaces next, and see what each swap costs'>replaces one</i>" : chips;
}
function relicPool(){
  return RELICS.filter(r => {
    if(r.tags.includes("blackmarket") && !(perk("blackmarket") && !(G && G.daily))) return false;
    if(LOCKED[r.id] && !META.ach[LOCKED[r.id]] && !(G && G.daily)) return false; // on the daily everyone draws from the same pool, whatever they have unlocked
    if(G && G.banished && G.banished.includes(r.id)) return false; // banished this run: it won't be offered again
    if(G && G.rivergod && r.tags.includes("gun")) return false;
    if(G && G.daily && G.daily < ONLINE_FROM && r.tags.includes("online")) return false; // the endless relics arrived mid-day: earlier daily maps keep the loot their players already saw // guns have one dealer now: they are not in chests, drops or the marts
    return true;
  });
}
function setCounts(relics){
  const n = {};
  for(const id of new Set(relics)) for(const k of relicById(id).set) n[k] = (n[k]||0)+1; // a duplicate doesn't count twice
  if(relics.includes("webring")) for(const k in n) n[k]++; // the webring links in to every set you already hold
  if(G && G.setBoost) for(const k in G.setBoost) n[k] = (n[k]||0)+G.setBoost[k]; // ETH Chan's blessing: that synergy counts one more, for the rest of the run
  if(tribeIs("collector")){ // COLLECTOR: the two largest synergies you have started each count one more, so their higher tiers come early
    const top = SETS.map(t=>t.id).filter(k=>n[k]>=2).sort((x,y)=>n[y]-n[x]).slice(0, 2); // ties go to the order the synergies are listed in
    for(const k of top) n[k]++;
  }
  return n;
}
function computeStats(relics){
  const base = rawStats(relics), s = {...base};
  for(const id of new Set(relics)){ // an upgraded relic's positive stat bonuses grow with its tier
    const m = tm(id); if(m===1) continue;
    const without = rawStats(relics.filter(x=>x!==id), base.sets); // same synergies either way: a tier scales the relic's own numbers, not a set bonus it helps switch on
    for(const k of ["atk","maxhp","arm","spd","crit","dodge"]){ const d = base[k]-without[k]; if(d>0) s[k] += Math.round(id==="ss_drip" && k==="atk" ? without.atk*BAL.dripExtra*(m-1) : d*(m-1)); } // SS Drip's first copy is +50%, each further copy's worth +20%: a multiplier that doubled every time ran away with the game
    if(flatTier(relicById(id))){ s.atk += 2*(m-1); s.maxhp += 6*(m-1); } // nothing numeric to scale: a flat bonus per extra copy's worth instead
  }
  s.dodge = Math.min(DODGE_CAP, s.dodge); // past this, nothing would ever land
  return s;
}
function rawStats(relics, setsAs){
  const s = baseStats();
  const R = id => relics.includes(id);
  const sets = s.sets = setsAs || setCounts(relics), S = (id,n) => (sets[id]||0) >= n;
  const tb = (G && (TRIBES.find(t=>t.id===G.tribe)||{}).stat) || {};
  if(G){ s.maxhp+=G.bonus.maxhp+((G.perks||{}).hp||0)+(tb.maxhp||0); s.atk+=G.bonus.atk+(tb.atk||0); s.spd+=G.bonus.spd+(tb.spd||0); s.arm+=tb.arm||0; }
  if(R("ak47")){ s.atk+=9; s.spd-=2; }
  if(R("bfg")){ s.atk+=15; s.maxhp-=15; }
  if(R("gold_ak")) s.atk+=13;
  if(R("balenciaga_bat")) s.atk+=5;
  if(R("katana")) s.atk+=4;
  if(R("golden_axe")) s.atk+=6;
  if(R("knife")){ s.atk+=3; s.spd+=2; }
  if(R("chrome_hearts")) s.atk+=1;
  if(R("yakuza_suit")){ s.atk+=3; s.arm+=4; }
  if(R("wwe_belt")) s.atk += 4*(sets.armed||0);
  if(R("drip_score")) s.atk += 2*relics.length;
  if(R("post_authorship")) s.atk += Math.min(10, G.kills);
  if(R("cancelversary")) s.atk += 4*G.bossesBeaten;
  if(R("tattoo_sheet") && G) s.atk += Math.min(10, Math.floor((G.fudKills||0)/5));
  if(R("bat")) s.atk+=3;
  if(R("atf_cap")){ s.atk+=2; s.arm+=3; }
  if(R("pistol")){ s.atk+=5; s.spd+=1; }
  if(R("newports")) s.atk+=2;
  if(R("super_soaker")) s.atk+=2;
  if(R("shooting_glasses")) s.atk+=3;
  if(R("goth_headband")) s.atk+=2;
  if(R("pickaxe")){ s.atk+=5; s.arm+=2; }
  if(R("hk416")){ s.atk+=7; s.arm+=2; }
  if(G && G.phase==="night"){ if(R("crescent")) s.atk+=4; if(S("night",2)) s.atk+=3; if(R("kossphones")) s.spd+=2; }
  if(tribeIs("schizoposter") && G.phase) s.atk += G.phase==="night" ? 4 : -1;
  if(S("armed",2)) s.atk+=4;
  if(R("ss_drip")) s.atk *= 1.5;
  if(R("diamond_stud")) s.maxhp+=30;
  if(R("frog_costume")){ s.maxhp+=40; s.spd-=1; }
  if(R("harajuku")){ s.maxhp+=10; s.spd+=1; }
  if(R("mexican_coke")){ s.maxhp+=10; s.spd+=2; }
  if(R("desert_eagle")) s.atk+=4;
  if(R("bugatti")) s.spd+=2;
  if(R("shark_suit")){ s.atk+=4; s.maxhp+=10; }
  if(R("blockhead")){ s.arm+=3; s.maxhp+=12; }
  if(R("mape_hoodie")) s.maxhp+=12;
  if(R("strawberry")) s.maxhp+=8;
  if(R("custom")){ s.atk+=3; s.arm+=2; s.spd+=1; s.maxhp+=10; }
  if(S("kawaii",2)) s.maxhp+=12;
  if(R("un_helmet")){ s.arm+=4; s.maxhp+=8; }
  if(R("lab_coat")) s.maxhp+=8;
  if(R("prison_uniform")) s.maxhp+=10;
  if(R("face_mask")) s.arm+=2;
  if(R("skull_sweater")){ s.maxhp+=12; s.arm+=2; }
  if(R("straw_hat")){ s.spd+=2; s.maxhp+=8; }
  if(R("sheep_pullover")) s.maxhp+=16;
  if(R("flower_clip")) s.maxhp+=10;
  if(R("cherry")) s.maxhp+=6;
  if(R("sandwich")) s.maxhp+=10;
  if(R("astronaut") && G) s.maxhp += 12*marketUps(); // bosses beaten on the timeline, mazes down in endless
  if(R("mushroom") && G) s.maxhp += Math.min(30, Math.floor((G.tilesSeen||0)/12));
  if(R("airtag")) s.spd+=2;
  if(R("dont_dial")) s.spd+=1;
  if(R("black_niqab")) s.spd+=2;
  if(S("grass",2)) s.maxhp+=10;
  if(S("food",2)) s.maxhp+=15;
  if(R("safety_glasses")) s.arm+=3;
  if(R("firefighter")) s.arm+=5;
  if(R("bike_helmet")) s.arm+=2;
  if(S("war",2)) s.arm+=4;
  if(R("hat_911")) s.spd+=3;
  if(R("bulletproof")) s.arm+=8;
  if(R("moteiga")) s.arm+=5;
  if(R("hypebeast")) s.arm+=6;
  if(S("bonkler",2)) s.arm+=3;
  if(R("bp_vest")) s.arm+=4;
  if(R("terminator") && G) s.arm += Math.min(15, G.fudKills||0);
  if(R("punisher")) s.atk += Math.floor(Math.max(0, s.arm)/2); // after every source of ARM
  if(tribeIs("prep")) s.maxhp += Math.max(0, s.arm-10); // WARTIME POSTER: armor past 10 is health too
  s.atk = Math.round(s.atk); s.spd = Math.max(1, s.spd); s.maxhp = Math.max(10, s.maxhp);
  s.crit = 5 + s.lck/2 + (R("gucci_cone")?20:0) + (R("katana")?10:0) + (R("swag_score")?3*relics.length:0)
    + (R("chrome_hearts")?8:0) + (R("mape_hoodie")?5:0) + (S("hype",2)?10:0) + (tb.crit||0)
    + (R("bluetooth")?5:0) + (R("shooting_glasses")?15:0) + (R("cherry")?6:0) + (R("tyson_tattoo")?5:0) + (R("vr_goggles")?10:0)
    + (tribeIs("hypebeast") ? 5*(relics.length - new Set(relics).size) : 0);
  s.cultMult = (R("eth_necklace")?1.5:1) * (R("crown")?2:1) * (S("degen",2)?1.3:1);
  s.dodge = (R("cobain_glasses")?15:0) + (R("lain")?25:0) + (R("moteiga")?12:0) + (R("cat_ears")?6:0) + (R("matrix")?12:0) + (S("schizo",2)?10:0) + (tb.dodge||0)
    + (R("bluetooth")?8:0) + (R("goth_headband")?6:0) + (R("black_niqab")?12:0) + (R("safety_glasses")?5:0) + (R("deal_with_it")?6:0) + (G && G.phase==="night" && S("night",2) ? 10 : 0)
    + (tribeIs("schizoposter") && G.phase==="night" ? 15 : 0);
  s.dodgeRaw = s.dodge;
  s.shopDisc = (tribeIs("gyaru") ? 1.15 : tribeIs("collector") ? 1.25 : 1) * (R("platinum")?0.7:1) * (R("hypebeast")?1.15:1) * (S("degen",3)?0.75:1) * (G && G.heat>=2 ? 1.25 : 1);
  return s;
}
/* synergy rows for the sidebar, the build sheet and mint cards */
function setRows(relics){
  const n = setCounts(relics);
  return SETS.filter(t=>n[t.id]).map(t=>{
    const c = n[t.id], next = t.tiers.find(([k])=>c<k);
    return { t, c, on: t.tiers.filter(([k])=>c>=k), next };
  }).sort((a,b)=>b.on.length-a.on.length || b.c-a.c);
}
function setsHTML(relics, full){
  const rows = setRows(relics);
  if(!rows.length) return "<div class='syn none'>hold 2 relics of the same set to switch on a synergy</div>";
  return rows.map(({t,c,on,next})=>
    "<div class='syn"+(on.length?" on":"")+"' style='--sc:"+t.color+"' title='"+t.tiers.map(([k,d])=>k+": "+d).join(" · ")+"'>"
    + "<b>"+setIco(t)+" "+t.name+(G && (G.setBoost||{})[t.id] ? " <i class='rstate eth' title='blessed by ETH Chan: counts "+G.setBoost[t.id]+" more'>◆ +"+G.setBoost[t.id]+"</i>" : "")+(t.id==="night" && on.length && G ? (G.phase==="night" ? " <i class='rstate on'>awake</i>" : " <i class='rstate'>waits for night</i>") : "")+"</b><em>"+c+(next?" / "+next[0]:"")+"</em>"
    + "<span>"+(on.length ? on.map(([k,d])=>d).join(" · ") : "")+(next && (full || !on.length) ? (on.length?" · ":"")+"<i>"+next[0]+": "+next[1]+"</i>" : "")+"</span></div>").join("");
}
/* weighted relic roll: rarer is scarcer, luck tilts toward rare, and sets you already hold come up more */
function rollRelics(n, luck){
  const held = setCounts(G.relics), out = [];
  const pool = relicPool().map(r=>({ r, w: RARITY[r.rar].w * (r.rar==="common" ? 1 : 1+(luck||0)) * (r.set.some(k=>held[k]) ? 2 : 1) }));
  while(out.length<n && pool.length){
    let x = rnd()*pool.reduce((a,p)=>a+p.w,0), i = 0;
    while(i<pool.length-1 && (x-=pool[i].w) > 0) i++;
    out.push(pool.splice(i,1)[0].r);
  }
  return out;
}
/* A synergy switching on (or reaching its next tier) outside a fight: its name across the screen as the relic lands.
   Judged against the last build seen in this same run, so loading a save or starting a run shows nothing */
let setsSeen = null;
function announceSets(){
  const rows = setRows(G.relics), lv = {};
  for(const r of rows) lv[r.t.id] = r.on.length;
  const live = !G.over && !G.setup && G.fog && G.fog.length;
  const up = live && setsSeen && setsSeen.run===G ? rows.find(r=>r.on.length > (setsSeen.lv[r.t.id]||0)) : null;
  setsSeen = { run:G, lv };
  if(!up) return;
  const [k, desc] = up.on[up.on.length-1];
  mlog(setIco(up.t)+" <b>"+up.t.name+"</b> switches on ("+k+"): "+desc, "gold");
  setTimeout(()=>{ sfx("synergy"); splash("<span style='color:"+up.t.color+"'>"+setIco(up.t)+" "+up.t.name+"</span><small>"+k+" set · "+desc+"</small>", "district synergy"); }, 650);
}
function recalcStats(){
  const s = computeStats(G.relics), was = G.stats;
  G.stats = s;
  // max HP that comes or goes moves your health by the same amount: "+30 max HP" at 26/46 is 56/76, as the card
  // says, not the same fraction of a bigger bar. Taking it off again takes the same 30 back, so a swap heals nothing
  G.stats.hp = was ? clamp(Math.round(was.hp + (s.maxhp - was.maxhp)), 1, s.maxhp) : s.maxhp;
  G.tiers = G.relics.map((_,i)=>tierAt(i)); // keep one tier per slot
  if((G.worn||"") !== G.relics.join()){ G.worn = G.relics.join(); refreshAvatar(); }
  if(setRows(G.relics).some(r=>!r.next)) achieve("synergy");
  announceSets();
  if(!G.over && G.fog && G.fog.length && !G.setup){ // the build itself earns things (only a real run in progress: not a preview, not a king's build)
    if(s.arm>=20) achieve("wall"); if(s.atk>=40) achieve("cannon"); if(s.dodge>=50) achieve("ghost"); if(s.maxhp>=200) achieve("thicc");
    if(setRows(G.relics).filter(r=>r.on.length).length>=3) achieve("trio");
    if(G.tiers.some(t=>t>=3)) achieve("diamond");
  }
}

/* ---------- map generation ---------- */
const W=41, H=41, SX=20, SY=20; // maze size, spawn (rooms sit on even coordinates)
const viewTiles = () => window.innerWidth<=520 ? 7 : 9; // tiles visible across: fewer and bigger on a phone
const DIRS4 = [[1,0],[-1,0],[0,1],[0,-1]];
const T = { EMPTY:0, CHEST:1, GRAVE:2, MON:3, ELITE:4, SHOP:5, SHRINE:6, FIRE:7, GATE:8, EVENT:9, WALL:10, FORGE:11, KEY:12, VAULT:13, FOUNTAIN:14, ONNO:15, FANG:16, SCEARPO:17, ALTAR:18, RIVERGOD:19, ETHCHAN:20, TENX:21, DRBABY:22, RIFT:23 };
const REMILIA_LOGO = "assets/img/npc/remilia_logo.webp"; // the Remilia smiley: Remilia Jackson's face, and the mark on the sign-in button
const NPC_ART = { [T.ONNO]:"assets/img/npc/onno.webp", [T.FANG]:"assets/img/npc/charlotte.webp", [T.SCEARPO]:"assets/img/npc/scearpo.webp", [T.RIVERGOD]:"assets/img/npc/rivergod.webp", [T.ETHCHAN]:"assets/img/npc/ethchan.webp", [T.TENX]:"assets/img/npc/tenx.webp", [T.DRBABY]:"assets/img/npc/drbaby.webp" }; // their own profile pictures
const T_EMOJI = { [T.CHEST]:"🎁", [T.GRAVE]:"🪦", [T.MON]:"👹", [T.ELITE]:"💀", [T.SHOP]:"🏪", [T.SHRINE]:"🎰", [T.FIRE]:"🔥", [T.GATE]:"⛩️", [T.EVENT]:"❓", [T.KEY]:"🗝️", [T.VAULT]:"🔐", [T.FOUNTAIN]:"⛲", [T.ALTAR]:"🕯️", [T.RIFT]:"🌀" };
const T_NAME = { [T.CHEST]:"chest", [T.GRAVE]:"grave", [T.MON]:"monster", [T.ELITE]:"elite monster", [T.SHOP]:"shop", [T.SHRINE]:"degen shrine", [T.FIRE]:"campfire", [T.GATE]:"boss gate", [T.EVENT]:"something is happening", [T.FORGE]:"Remilia Jackson", [T.KEY]:"key", [T.VAULT]:"vault", [T.FOUNTAIN]:"fountain", [T.ONNO]:"onno", [T.FANG]:"Charlotte Fang", [T.SCEARPO]:"Scearpo", [T.ALTAR]:"cursed altar" , [T.RIVERGOD]:"Rivergod", [T.ETHCHAN]:"ETH Chan", [T.TENX]:"10x", [T.DRBABY]:"Dr. Remilio Baby", [T.RIFT]:"rift" };
function districtAt(x,y){ return (y<H/2 ? (x<W/2?0:1) : (x<W/2?2:3)); }
function isFloor(x,y){ return x>=0 && y>=0 && x<W && y<H && G.map[y][x]!==T.WALL; }
/* walking distance from (sx,sy) to every floor tile it can reach, as {"x,y": steps} */
function walkDist(sx, sy, max){
  const dist = {[sx+","+sy]:0}, q = [[sx,sy]];
  for(let i=0;i<q.length;i++){
    const [x,y] = q[i], d = dist[x+","+y];
    if(max!=null && d>=max) continue;
    for(const [dx,dy] of DIRS4){
      const nx=x+dx, ny=y+dy, k=nx+","+ny;
      if(isFloor(nx,ny) && dist[k]==null){ dist[k]=d+1; q.push([nx,ny]); }
    }
  }
  return dist;
}
function genMap(){
  G.map = []; G.fog = [];
  for(let y=0;y<H;y++){ G.map.push(new Array(W).fill(T.WALL)); G.fog.push(new Array(W).fill(true)); }
  // carve a maze: rooms sit on even coordinates, corridors run between them
  const seen = new Set([SX+","+SY]), stack = [[SX,SY]];
  G.map[SY][SX] = T.EMPTY;
  while(stack.length){
    const [x,y] = stack[stack.length-1];
    const next = shuffle(DIRS4).map(([dx,dy])=>[x+dx*2, y+dy*2, x+dx, y+dy])
      .find(([nx,ny])=>nx>=0 && ny>=0 && nx<W && ny<H && !seen.has(nx+","+ny));
    if(!next){ stack.pop(); continue; }
    const [nx,ny,wx,wy] = next;
    G.map[wy][wx] = T.EMPTY; G.map[ny][nx] = T.EMPTY;
    seen.add(nx+","+ny); stack.push([nx,ny]);
  }
  // knock through extra walls: loops mean there is usually a way round a fight you can't win
  for(let y=0;y<H;y++) for(let x=0;x<W;x++){
    if((x+y)%2===1 && G.map[y][x]===T.WALL && rnd()<0.16) G.map[y][x] = T.EMPTY;
  }
  const dist = walkDist(SX,SY);
  const exits = (x,y) => DIRS4.filter(([dx,dy])=>isFloor(x+dx,y+dy)).length;
  const rooms = [], halls = [];
  for(let y=0;y<H;y++) for(let x=0;x<W;x++){
    const d = dist[x+","+y];
    if(d==null || d<=2) continue;
    if(x%2===0 && y%2===0) rooms.push({x,y,d,dead:exits(x,y)===1}); else halls.push({x,y,d});
  }
  // a boss gate in every district, a fair walk from spawn, so one is always within reach. In endless, a rift instead
  G.gates = [];
  for(let q=0;q<4;q++){
    const here = rooms.filter(r=>districtAt(r.x,r.y)===q);
    const good = here.filter(r=>r.d>=16 && r.d<=40);
    const g = good.length ? choice(good) : [...here].sort((a,b)=>Math.abs(a.d-28)-Math.abs(b.d-28))[0];
    if(!g) continue;
    G.map[g.y][g.x] = G.endless ? T.RIFT : T.GATE; G.gates.push([g.x,g.y]); g.used = true;
  }
  G.gate = G.gates[0];
  // loot likes dead ends; everything else takes whatever rooms are left
  const dead = shuffle(rooms.filter(r=>r.dead && !r.used)), open = shuffle(rooms.filter(r=>!r.dead && !r.used));
  const put = (t, n, deadEnd) => {
    for(let i=0;i<n;i++){
      const r = (deadEnd && dead.length ? dead : open.length ? open : dead).pop();
      if(!r) return;
      G.map[r.y][r.x] = t;
    }
  };
  put(T.VAULT,5,true); // locked rooms at dead ends; the keys are somewhere else entirely
  put(T.CHEST,40,true); put(T.SHRINE,14,true); put(T.GRAVE,20,true); put(T.FORGE,8); put(T.KEY,6);
  put(T.SHOP,12); put(T.FIRE,18); put(T.EVENT,30);
  if(!G.endless){ put(T.ELITE,24); put(T.MON,45); } // in endless the only foes are the ones hunting you
  put(T.FOUNTAIN,4); put(T.ONNO,4); put(T.FANG,3); put(T.SCEARPO,3); put(T.ALTAR,4); // placed last, so everything above stays where it always was on a given seed
  G.rivergod = !(G.daily && G.daily < RIVERGOD_FROM); // daily maps from before he arrived keep the layout, and the loot, their players already saw
  if(G.rivergod) put(T.RIVERGOD, G.endless ? ENDLESS.rivergod : 4); // down here the guns are the point
  if(!(G.daily && G.daily < ETHCHAN_FROM)) put(T.ETHCHAN,3);
  if(!(G.daily && G.daily < TENX_FROM)) put(T.TENX, G.endless ? ENDLESS.tenx : 3); // in endless a position runs a couple of nights instead of to the next boss
  if(!(G.daily && G.daily < DRBABY_FROM)) put(T.DRBABY,3);
  spreadOut(rooms);
  if(!G.endless) for(const h of shuffle(halls).slice(0,30)) G.map[h.y][h.x] = T.MON; // and some monsters hold the corridors
  // Miladycraft lore: a seed phrase is buried somewhere near spawn
  const near = Object.keys(walkDist(SX,SY,3)).map(k=>k.split(",").map(Number)).filter(([x,y])=>(x!==SX||y!==SY) && G.map[y][x]===T.EMPTY);
  G.seed = near.length ? choice(near) : null;
  // every monster tile gets its foe up front, themed to the district it stands in (its portrait waits until it is seen)
  for(let y=0;y<H;y++) for(let x=0;x<W;x++){
    const t = G.map[y][x]; if(t!==T.MON && t!==T.ELITE) continue;
    const d = districtAt(x,y), tier = t===T.ELITE ? "elite" : "mon";
    const def = choice(foePool(tier, d));
    spawnFoe(x+","+y, def, cosmetic(()=>pinnedPicks(def)), def.nft ? cosmetic(()=>randi(1, NFT[def.nft].max)) : 0);
  }
  // Elites mostly stay away until the first boss falls: none within a long walk of spawn, and only every other one
  // beyond that. The rest are already chosen (so a seed's map doesn't change) and take their rooms once it's down.
  G.late = [];
  let far = 0;
  for(let y=0;y<H;y++) for(let x=0;x<W;x++){
    if(G.map[y][x]!==T.ELITE) continue;
    if((dist[x+","+y]||0) <= 18 || far++ % 2){ G.map[y][x] = T.EMPTY; G.late.push(x+","+y); }
  }
  updateFog();
}
/* The same character twice in a few steps is one spot too few: a cluster of onno is hard to find again and leaves the
   rest of the maze without him. Any of the people (and the fountain and altars) standing within SPREAD steps of another
   of its kind trades rooms with an ordinary encounter far from all of them. No dice are rolled, so nothing else about
   a seed's map moves. Daily maps from before this rule keep the layout their players already saw. */
const SPREAD = 12, SPREAD_FROM = "2026-10-12", RIVERGOD_FROM = "2026-10-12", ETHCHAN_FROM = "2026-10-12", TENX_FROM = "2026-10-12", DRBABY_FROM = "2026-10-12"; const ONLINE_FROM = "2026-10-25";
function spreadOut(rooms){
  if(G.daily && G.daily < SPREAD_FROM) return;
  const far = (a,b) => Math.abs(a.x-b.x)+Math.abs(a.y-b.y);
  for(const t of [T.FORGE, T.ONNO, T.FANG, T.SCEARPO, T.FOUNTAIN, T.ALTAR, T.RIVERGOD, T.ETHCHAN, T.TENX, T.DRBABY]){
    const kept = [];
    for(const r of rooms.filter(r=>G.map[r.y][r.x]===t)){
      if(kept.every(k=>far(k,r) >= SPREAD)){ kept.push(r); continue; }
      const others = rooms.filter(o=>G.map[o.y][o.x]===t && o!==r);
      let best = null, bestD = -1; // the ordinary room furthest from every other one of this kind
      for(const o of rooms){
        const here = G.map[o.y][o.x]; if(here!==T.EVENT && here!==T.MON && here!==T.FIRE) continue;
        const d = Math.min(...others.map(k=>far(k,o)));
        if(d > bestD){ bestD = d; best = o; }
      }
      if(!best || bestD < SPREAD){ kept.push(r); continue; } // nowhere better: it stays
      const swap = G.map[best.y][best.x]; G.map[best.y][best.x] = t; G.map[r.y][r.x] = swap; kept.push(best);
    }
  }
}
function wakeElites(){ // the first boss is down: the held-back elites move into whatever rooms are still empty
  let n = 0;
  for(const k of G.late||[]){
    const [x,y] = k.split(",").map(Number);
    if(G.map[y][x]===T.EMPTY && !(x===G.px && y===G.py) && G.foes[k]){ G.map[y][x] = T.ELITE; n++; }
  }
  G.late = [];
  if(n) mlog("💀 Word of the fall spreads. <b>"+n+" elites</b> move into the maze.", "bad");
}
function spawnFoe(key, def, picks, tok){ G.foes[key] = { def, picks, tok, face:"", portrait:null }; }
function foeArt(foe){ // a foe's portrait and map face are put together the first time it is seen
  if(!foe.portrait){
    const run = G;
    foe.portrait = foePortrait(foe.def, foe.picks, foe.tok);
    foe.portrait.then(cv=>{ foe.face = faceToken(cv, foe.def.cfg); if(G===run) queueRender(); });
  }
  return foe.portrait;
}
let renderQueued = false;
function queueRender(){ // many portraits can finish at once: redraw the map once for all of them
  if(renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(()=>{ renderQueued = false; if(G && !G.over && !busy()) renderMap(); });
}
function spawnBoss(i, picks){
  const limbs = (ASSETS.Bonkler||{}).Armor || [];
  if(runBoss(i).cfg==="Bonkler" && !picks.Armor && limbs.length) picks.Armor = limbs[Math.floor(Math.random()*limbs.length)]; // a look saved before limbs were guaranteed
  const run = G, b = runBoss(i), look = G.bossLook[i] = { picks, face:"", portrait: compositePortrait(b.cfg, picks) };
  look.portrait.then(cv=>{ look.face = faceToken(cv, b.cfg); if(G===run) renderTimeline(); });
}
function updateFog(){ // you see three steps down every corridor, and the walls beside what you see
  for(const k in walkDist(G.px,G.py,3)){
    const [fx,fy] = k.split(",").map(Number);
    for(let y=fy-1;y<=fy+1;y++) for(let x=fx-1;x<=fx+1;x++){
      if(x<0||y<0||x>=W||y>=H) continue;
      if(G.fog[y][x]){
        if(++G.tilesSeen>=400 && !G.setup) achieve("cartographer");
        if(G.tilesSeen%12===0 && G.tilesSeen<=360 && !G.setup && G.stats && hasRelic("mushroom")){ recalcStats(); G.stats.hp = Math.min(G.stats.maxhp, G.stats.hp+tm("mushroom")); mlog("🍄 The Mushroom grows: <b>+"+tm("mushroom")+" max HP</b>.", "good"); pulseRelic("mushroom"); }
      }
      G.fog[y][x] = false;
    }
  }
}
function tileAt(x,y){ return (x<0||y<0||x>=W||y>=H) ? -1 : G.map[y][x]; }

/* ---------- logging / HUD ---------- */
function mlog(msg, cls){
  const el = $("map-log");
  const d=document.createElement("div"); if(cls)d.className=cls; d.innerHTML=si(msg).replace(/🗝️/g, KEY_ICO).replace(/📌/g, PIN_SVG); el.appendChild(d);
  while(el.childElementCount > 80) el.firstElementChild.remove();
  el.scrollTop=el.scrollHeight;
}
let shownCult = 0, shownStats = null, shownHp = null;
/* $CULT, charted. Every day of a run is a candle: what you held when it began, the most and least you held during it,
   and what you ended it with. The summary screen and the share card draw it like a memecoin chart. */
function trackCult(){
  if(!G || G.setup || !G.stats || typeof G.cult!=="number") return;
  const cs = G.candles = G.candles || [], i = clamp(G.day, 1, G.endless ? 999 : 9)-1; // endless keeps every night; charts show the last nine
  while(cs.length<=i){ const p = cs.length ? cs[cs.length-1][3] : G.cult; cs.push([p,p,p,p]); }
  const c = cs[i]; c[3] = G.cult; if(G.cult>c[1]) c[1] = G.cult; if(G.cult<c[2]) c[2] = G.cult;
}
function drawCandles(cx, x, y, w, h, cs, k, flush){ // k: text scale. Nine slots across; days never reached stay empty. flush: the slots run edge to edge, to sit under nine columns of the same width
  k = k || 1;
  cx.save();
  cx.fillStyle = "rgba(2,7,10,.72)"; cx.strokeStyle = "rgba(139,233,253,.28)"; cx.lineWidth = 1;
  cx.beginPath(); cx.roundRect(x, y, w, h, 6*k); cx.fill(); cx.stroke();
  const first = cs[0][0], last = cs[cs.length-1][3], pct = first>0 ? Math.round(100*(last-first)/first) : 0, up = last>=first;
  const MONO = "'JetBrains Mono','Fira Mono','Menlo','Consolas',monospace", head = 22*k, pad = 8*k;
  cx.textBaseline = "alphabetic"; cx.font = "700 "+Math.round(12*k)+"px "+MONO; cx.fillStyle = "#f1fa8c"; cx.textAlign = "left"; cx.fillText("$CULT", x+pad, y+15*k);
  cx.font = "400 "+Math.round(10*k)+"px "+MONO; cx.fillStyle = "#6b7a80"; cx.fillText("/ 9D", x+pad+cx.measureText("$CULT ").width*1.25, y+15*k);
  cx.textAlign = "right"; cx.font = "700 "+Math.round(12*k)+"px "+MONO; cx.fillStyle = up ? "#50fa7b" : "#ff5555";
  cx.fillText(last.toLocaleString("en-US")+"  "+(pct>=0 ? "+" : "")+pct+"%", x+w-pad, y+15*k);
  const lo = Math.min(...cs.map(c=>c[2])), hi = Math.max(...cs.map(c=>c[1])), span = Math.max(1, hi-lo);
  const top = y+head+4*k, bot = y+h-pad, Y = v => bot-(v-lo)/span*(bot-top), cpad = flush ? 0 : pad, slot = (w-2*cpad)/9, bw = Math.max(3*k, Math.min(slot*0.52, 46*k));
  cx.strokeStyle = "rgba(139,233,253,.09)"; cx.lineWidth = 1; // faint grid
  for(let g=0; g<=3; g++){ const gy = Math.round(top+(bot-top)*g/3)+0.5; cx.beginPath(); cx.moveTo(x+pad, gy); cx.lineTo(x+w-pad, gy); cx.stroke(); }
  cs.slice(0,9).forEach((c,i)=>{
    const mx = x+cpad+slot*(i+0.5), green = c[3]>=c[0], col = green ? "#50fa7b" : "#ff5555";
    cx.strokeStyle = col; cx.lineWidth = Math.max(1, 1.4*k); cx.beginPath(); cx.moveTo(mx, Y(c[1])); cx.lineTo(mx, Y(c[2])); cx.stroke();
    const a = Y(Math.max(c[0],c[3])), b = Y(Math.min(c[0],c[3]));
    cx.fillStyle = col; cx.fillRect(mx-bw/2, a, bw, Math.max(2*k, b-a));
  });
  cx.setLineDash([3*k, 3*k]); cx.strokeStyle = up ? "rgba(80,250,123,.5)" : "rgba(255,85,85,.5)"; cx.beginPath(); cx.moveTo(x+pad, Y(last)); cx.lineTo(x+w-pad, Y(last)); cx.stroke(); // where it closed
  cx.restore();
}
/* The relics-and-synergies box is as tall as the space it has. When a build outgrows it, it tightens in two steps
   before it ever scrolls: relic descriptions fold away first (hover still shows them), then synergies become chips,
   then the relics themselves become a grid of icons. */
function fitBuildBox(){
  const box = $("relic-box"); if(!box) return;
  box.classList.remove("tight","tighter","tightest");
  if(getComputedStyle(box).overflowY!=="auto") return; // only where the box has a fixed height to fit
  for(const step of ["tight","tighter","tightest"]) if(box.scrollHeight > box.clientHeight+2) box.classList.add(step); // descriptions fold, then synergies become chips, then relics become a grid of icons
}
window.addEventListener("resize", ()=>{ if(G && !G.over && $("screen-map").classList.contains("active")) fitBuildBox(); });
function renderHUD(){
  trackCult();
  const s = G.stats;
  $("hp-fill").style.width = clamp(100*s.hp/s.maxhp,0,100)+"%";
  $("hp-fill").classList.toggle("low", s.hp <= s.maxhp*0.3);
  $("hud-avatar").classList.toggle("hurt", s.hp <= s.maxhp*0.3);
  { // what the build does beyond its stat line
    const th = thornsOf(s.arm), hf = heftOf(s.maxhp), over = Math.max(0, s.crit-100), gr = Math.round(BAL.growth*(G.day-1)*100);
    const dot = G.relics.some(id=>["fire_glasses","laser_eyes","claw","vampire","desert_eagle","snakebites","pikachu","dino","tails","remilio_friend","amogus","cia",
      "cult_robe","lollipop","cookie","strawberry","maid","birthday_hat","cat_ears","trucker","gnome","juicebox","plaster","flower_clip","burger_earring","mcdonalds"].includes(id)) || (s.sets.kawaii||0)>=4;
    const tv = (id, n) => hasRelic(id) ? Math.round(n*tm(id)) : 0; // the same sums the fight makes (fightEngine)
    const regen = Math.round(grow(tv("cult_robe",4) + tv("lollipop",2) + ((s.sets.kawaii||0)>=4 ? 4 : 0)) * (hasRelic("heart_tattoo") ? 2 : 1) * (tribeIs("lolita") ? 1.5 : 1));
    const shield = tv("network_spirituality",16) + tv("jesus_tank",12) + ((s.sets.cult||0)>=2 ? 8 : 0);
    const bits = [ th ? ["🛡️ thorns "+th, "every enemy swing that lands costs it a quarter of your ARM"] : 0,
      s.dodge ? ["💨 counter "+Math.max(1,Math.round(s.atk/2)), "every dodge ("+Math.round(s.dodge)+"%) hits back for half your ATK"] : 0,
      hf ? ["💪 heft +"+hf, "every 12 max HP above 50 adds 1 to your hits"] : 0,
      over ? ["✨ crit dmg +"+Math.round(over*BAL.critOver*100)+"%", "crit chance past 100% becomes crit damage"] : 0,
      tribeIs("gyaru") ? ["📈 +"+Math.min(8, Math.floor(G.cult/100))+" ATK", "Degen Trader: +1 ATK for every 100 $CULT you hold, up to +8"] : 0,
      tribeIs("schizoposter") ? [G.phase==="night" ? "📡 awake" : "📡 daylight", "Schizoposter: +4 ATK and +15% dodge at night, −1 ATK by day"] : 0,
      tribeIs("hypebeast") && G.relics.length>new Set(G.relics).size ? ["👟 +"+5*(G.relics.length-new Set(G.relics).size)+"% crit", "Hypebeast: +5% crit for every duplicate relic"] : 0,
      regen ? ["💚 +"+regen+"/round", "what you heal every round of a fight, from "+[hasRelic("cult_robe") && "Cult Robe", hasRelic("lollipop") && "Lollipop", (s.sets.kawaii||0)>=4 && "KAWAII"].filter(Boolean).join(", ")] : 0,
      shield ? ["🕯️ "+shield+" shield", "you start every fight with this much shield, from "+[hasRelic("network_spirituality") && "Network Spirituality", hasRelic("jesus_tank") && "Jesus Tank", (s.sets.cult||0)>=2 && "CULT"].filter(Boolean).join(", ")] : 0,
      dot && gr ? ["🔥 +"+gr+"%", "your burn, bleed, poison, shocks, companions and healing have grown this much with the days"] : 0 ].filter(Boolean);
    $("hud-build").innerHTML = si(bits.map(([t,why])=>"<span title='"+why+"'>"+t+"</span>").join(""));
    if(hf) tip("heft"); if(over) tip("crit");
  }
  { const el = $("hp-text"), from = shownHp;
    if(from!=null && from!==s.hp && !G.setup){
      const t0 = performance.now(), tok = el._roll = (el._roll||0)+1, to = s.hp, max = s.maxhp;
      const f = now => { if(el._roll!==tok) return; const k = Math.min(1,(now-t0)/420); el.textContent = Math.round(from+(to-from)*(1-Math.pow(1-k,3)))+" / "+max; if(k<1) requestAnimationFrame(f); };
      requestAnimationFrame(f); setTimeout(()=>{ if(el._roll===tok) el.textContent = to+" / "+max; }, 500);
      const g = document.createElement("span"); g.className = "hpgain "+(to>from ? "up" : "down"); g.textContent = (to>from ? "+" : "−")+Math.abs(to-from);
      el.parentNode.appendChild(g); setTimeout(()=>g.remove(), 1000);
    } else if(from===s.hp || from==null || G.setup) el.textContent = s.hp+" / "+s.maxhp;
    shownHp = s.hp; }
  if(shownCult!==G.cult){
    const d = G.cult-shownCult, c = $("hud-cult");
    countUp(c, shownCult, G.cult, 450); shownCult = G.cult;
    const f = document.createElement("span"); f.className="gain "+(d>0?"up":"down"); f.textContent=(d>0?"+":"−")+Math.abs(d);
    c.parentNode.appendChild(f); setTimeout(()=>f.remove(), 1000);
    if(d>0) sfx("coin");
  } else if(!$("hud-cult")._counting) $("hud-cult").textContent = G.cult;
  document.body.classList.toggle("danger", !G.over && s.hp <= s.maxhp*0.3);
  if(G.cult>=800) achieve("rich");
  const chip = (ico,label,v) => "<span class='chip' title='"+label+"'>"+ico+" <span class='cv'>"+v+"</span></span>";
  const now = {ATK:s.atk, ARM:s.arm, SPD:s.spd, crit:Math.round(s.crit||0), dodge:s.dodge, HP:s.maxhp};
  $("hud-chips").innerHTML = si(chip("⚔️","ATK",s.atk)+chip("🛡️","ARM",s.arm)+chip("💨","SPD",s.spd)+chip("✨","crit",Math.round(s.crit||0)+"%")+(s.dodge?chip("🍃","dodge",s.dodge+"%"):""))
    + "<span class='hud-res'>"+tribeBadge(G.tribe)
      + (G.tenx ? "<span class='chip res tenx' title='10x holds "+G.tenx.dep+" $CULT of yours. kill "+G.tenx.goal+" Schizoposters before "+(G.tenx.until ? "the end of night "+G.tenx.until : "your next boss fight")+" and it comes back as "+tenxPay(G.tenx)+". miss and it is gone'>10x "+G.tenx.got+"/"+G.tenx.goal+"</span>" : "")
      + "<span class='chip res kills' title='enemies beaten this run'>💀 "+(G.kills||0)+"</span>"
      + "<span class='chip res' title='keys: each one opens a vault'>"+KEY_ICO+" "+(G.keys||0)+"</span>"
      + "<span class='chip res' title='banishes: use one on a mint to throw a relic out of the run. shops sell more'>🚫 "+(G.banishes||0)+"</span>"
      + "<span class='chip res' title='"+(tribeIs("collector") ? "a Collector can't reroll" : "what the next reroll of a mint will cost. it doubles each time")+"'>🎲 "+(tribeIs("collector") ? "—" : rerollCost())+"</span></span>"
    + (G.curses ? (G.curses.dawn?"<span class='chip curse' title='cursed: you lose this much HP every dawn'>🩸 −"+G.curses.dawn+"/dawn</span>":"")
      + (G.curses.shunned?"<span class='chip curse' title='cursed: no shop will serve you'>🚫 shunned</span>":"")
      + (G.curses.sealed?"<span class='chip curse' title='cursed: relic slots sealed'>🔒 −"+G.curses.sealed+" slot</span>":"")
      + (G.curses.frail?"<span class='chip curse' title='cursed: max HP taken'>💔 −"+G.curses.frail+"</span>":"") : "");
  if(shownStats) for(const el of $("hud-chips").children){ const k = el.title, d = now[k]-shownStats[k]; if(!d) continue;
    el.classList.add(d>0?"bump-up":"bump-down");
    const v = el.querySelector(".cv"); if(v && !META.calm) countUp(v, shownStats[k], now[k], 500, k==="crit" || k==="dodge" ? "%" : ""); } // the number climbs to its new value
  if(shownStats && now.HP!==shownStats.HP) { const hb = $("hp-fill").parentNode; hb.classList.remove("bump"); void hb.offsetWidth; hb.classList.add("bump"); }
  shownStats = now;
  const dist = DISTRICTS[districtAt(G.px,G.py)];
  const tr = TRIBES.find(t=>t.id===G.tribe);
  $("hud-name").textContent = G.name+(G.heat ? " 🔥"+G.heat : "")+(G.endless ? " 📡" : G.daily ? " 📅" : G.linked ? " 🔗" : ""); // the tribe has its own badge below
  $("hud-day").textContent = (G.phase==="day" ? "☀️ DAY " : "NIGHT ")+G.day+(G.endless ? " · DEPTH "+depthOf() : "");
  $("hud-district").innerHTML = "<span style='color:"+dist.color+"'>📍 "+dist.name+"</span> · "+dist.rule+" · "+G.movesLeft+" moves left";
  const total = G.phase==="day" ? dayMoves() : nightMoves();
  let pips = "";
  for(let i=0;i<total;i++) pips += "<i"+(i<G.movesLeft?"":" class='spent'")+"></i>";
  const mv = $("hud-moves"); mv.innerHTML = pips; mv.title = G.movesLeft+" moves left"; mv.className = G.phase;
  $("relic-count").textContent = G.relics.length+" / "+G.maxSlots;
  let rb = "";
  for(let i=0;i<G.maxSlots;i++){
    const rel = G.relics[i] && shown(relicById(G.relics[i]));
    rb += rel ? "<div class='relic"+spentCls(rel.id)+(Date.now()-(relicPulseAt[rel.id]||0) < 1100 ? " rproc" : "")+"' data-rid='"+rel.id+"' data-tier='"+tierAt(i)+"'><img class='relic-ico "+tierCls(tierAt(i))+spentCls(rel.id)+"' src='"+ICONS[rel.id]+"' alt=''>"+(G.relics.indexOf(rel.id)!==i ? "<i class='copies'>copy</i>" : "")+"<div class='rtxt'><b class='"+rel.rar+"'>"+rel.name+tierLabel(tierAt(i))+relicState(rel.id)+" <small>"+rel.set.map(k=>setIco(SETS.find(t=>t.id===k))).join("")+"</small></b><span>"+textAt(rel,i)+"</span></div></div>"
              : "<div class='relic'><div class='relic-ico empty'></div><div class='rtxt'><span>empty slot</span></div></div>";
  }
  $("relic-bar").innerHTML = rb;
  $("syn-bar").innerHTML = setsHTML(G.relics, false);
  fitBuildBox();
  for(const k of Object.keys(G.pins||{})){ const [x,y] = k.split(",").map(Number); if(G.map[y][x]===T.EMPTY) delete G.pins[k]; } // what was there is gone
  $("obj-bar").innerHTML = objectivesHTML()+pinsHTML()+placesHTML();
  $("obj-bar").querySelectorAll("[data-pin]").forEach(el=>{ el.onclick=()=>{ const [x,y] = el.dataset.pin.split(",").map(Number); stopTravel(); travelTo(x,y); }; });
  renderTimeline();
}
/* the nine-day track across the top: where you are, and what is coming */
function renderTimeline(){
  if(!G) return;
  document.body.classList.toggle("endless", !!G.endless);
  if(G.endless) return renderEndlessTrack();
  let h = "";
  for(let d=1; d<=9; d++){
    const bi = BOSS_DAYS.indexOf(d), look = bi>=0 && G.bossLook[bi];
    const cls = "day"+(d<G.day?" past":"")+(d===G.day?" now "+G.phase:"")+(bi>=0?" boss":"")+(bi>=0 && bi<G.bossesBeaten?" beaten":"");
    const next = bi>=0 && bi===G.bossesBeaten; // the one that is coming: click it to stop waiting
    h += "<div class='"+cls+(next?" next":"")+"'"+(bi>=0?" title='"+runBoss(bi).name+(next?" — click to call it out and fight it now":"")+"'":"")+(next?" data-skip='1'":"")+">"
      + (bi>=0 ? (look && look.face ? "<img src='"+look.face+"' alt=''>" : "<span>☠</span>") : "<span>"+d+"</span>")
      + (bi>=0 ? "<em>"+runBoss(bi).name+"</em>" : "")+(next ? "<kbd class='callkey' aria-hidden='true'>"+(TOUCH && !PAD.on ? "tap" : padGlyph("C"))+"</kbd>" : "")+"</div>";
  }
  $("timeline").innerHTML = h;
  const nb = runBoss(G.bossesBeaten), left = nb ? BOSS_DAYS[G.bossesBeaten]-G.day : 0;
  $("doom").title = nb ? "click to call out "+nb.name+" and fight it now" : "";
  $("doom").innerHTML = !nb ? "" : "<b>"+nb.name+"</b> "+(left>0 ? "arrives in "+left+" day"+(left>1?"s":"") : G.phase==="day" ? "arrives at dawn" : "arrives when this night ends")
    + " <span class='callhint'>· "+(TOUCH && !PAD.on ? "tap to call it out" : "<kbd>"+padGlyph("C")+"</kbd> call it out")+"</span>";
}
const pressText = () => { const p = pressOf(); return (p<10 ? p.toFixed(1) : Math.round(p).toLocaleString("en-US"))+"×"; };
/* endless: the same track, sliding along with you. The nights where they get worse are marked in red. */
function renderEndlessTrack(){
  const from = Math.max(1, G.day-4);
  let h = "";
  for(let d=from; d<from+9; d++){
    const press = d===ENDLESS.press.from+1; // the night the compounding starts
    const surge = press || (d>1 && (d-1)%3===0 && Math.floor((d-1)/3)+depthOf()-1<=2); // the nights the hunters' tier goes up
    const gift = BOSS_DAYS.includes(d); // the nights that pay tribute (endlessTribute)
    const title = [gift && (d<=G.day ? "paid tribute: +1 relic slot and a mint" : "pays tribute: +1 relic slot and a mint"), surge && (press ? "from this night every night is "+Math.round(ENDLESS.press.rate*100)+"% worse than the last" : "they get worse from this night")].filter(Boolean).join(" · ");
    h += "<div class='day"+(d<G.day?" past":"")+(d===G.day?" now night":"")+(surge?" surge":"")+(gift?" gift":"")+"'"+(title?" title='"+title+"'":"")+"><span>"+(gift && d>G.day ? "🎁" : d)+"</span></div>";
  }
  $("timeline").innerHTML = h;
  const out = G.hunters.length;
  $("doom").title = "";
  $("doom").innerHTML = "<b>TERMINALLY ONLINE</b> · night "+G.day+" · depth "+depthOf()+(pressOf()>1 ? " · <b>"+pressText()+"</b>" : "")+" · "+(out ? out+" hunting you" : "nobody on your trail, for now");
}
/* ---------- one icon language ----------
   The six stats and the seventeen sets are drawn, like the things on the map, so they look the same on every device.
   Emoji stay where the game is writing a sentence (the feed, the fight log, shared results): there they are punctuation. */
const svgS = (b, cls) => "<svg class='si"+(cls ? " "+cls : "")+"' viewBox='0 0 16 16' aria-hidden='true'>"+b+"</svg>";
const STAT_SVG = {
  "❤️": svgS("<path d='M8 14 C3 10.4 1.6 8 1.6 5.6 A3.2 3.2 0 0 1 8 4.2 A3.2 3.2 0 0 1 14.4 5.6 C14.4 8 13 10.4 8 14 Z' fill='#ff5d73'/><path d='M4.2 4.6 A1.9 1.9 0 0 1 6 3.9' fill='none' stroke='#ffd0d6' stroke-width='1' stroke-linecap='round'/>"),
  "⚔️": svgS("<path d='M13.2 2.8 L6 10' stroke='#e6f6fb' stroke-width='2' stroke-linecap='round'/><path d='M13.4 2.6 L11 3.2 L12.8 5 Z' fill='#e6f6fb'/><path d='M4.2 8.2 L7.8 11.8' stroke='#8be9fd' stroke-width='1.8' stroke-linecap='round'/><path d='M5.4 10.6 L3 13' stroke='#c9975c' stroke-width='2.2' stroke-linecap='round'/>"),
  "🛡️": svgS("<path d='M8 1.6 L13.2 3.5 V7.8 C13.2 11 11 13.3 8 14.5 C5 13.3 2.8 11 2.8 7.8 V3.5 Z' fill='#4f7890' stroke='#d6eef7' stroke-width='1.1' stroke-linejoin='round'/><path d='M8 3.4 V12.6' stroke='#d6eef7' stroke-width='1' opacity='.6'/>"),
  "💨": svgS("<path d='M2.5 4 L6.5 8 L2.5 12 M8 4 L12 8 L8 12' fill='none' stroke='#8be9fd' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/>"),
  "✨": svgS("<path d='M8 1.2 L9.7 6.3 L14.8 8 L9.7 9.7 L8 14.8 L6.3 9.7 L1.2 8 L6.3 6.3 Z' fill='#f1fa8c'/>"),
  "🌀": svgS("<circle cx='10.6' cy='8' r='3.4' fill='none' stroke='#b9a4ff' stroke-width='1.6'/><path d='M1.6 5.6 H5.4 M1 8 H4.6 M1.6 10.4 H5.4' stroke='#b9a4ff' stroke-width='1.4' stroke-linecap='round' opacity='.75'/>"),
};
STAT_SVG["🍃"] = STAT_SVG["🌀"];
const si = html => String(html).replace(/❤️|⚔️|🛡️|💨|✨|🌀|🍃/g, m=>STAT_SVG[m]); // swap the stat emoji in a piece of interface for their drawings
const SET_SVG = {
  armed:"<path d='M13.2 2.8 L6 10' stroke='currentColor' stroke-width='2' stroke-linecap='round'/><path d='M4.2 8.2 L7.8 11.8 M5.4 10.6 L3 13' stroke='currentColor' stroke-width='1.9' stroke-linecap='round'/>",
  hype:"<path d='M2 11 V6.6 H4.8 L7.4 9 L12.2 9.7 Q14 10.1 14 11.6 V12.6 H2 Z' fill='currentColor'/>",
  degen:"<rect x='2.6' y='2.6' width='10.8' height='10.8' rx='2.2' fill='none' stroke='currentColor' stroke-width='1.6'/><circle cx='5.6' cy='5.6' r='1.1' fill='currentColor'/><circle cx='8' cy='8' r='1.1' fill='currentColor'/><circle cx='10.4' cy='10.4' r='1.1' fill='currentColor'/>",
  kawaii:"<path d='M8 8 L2.4 4.4 V11.6 Z M8 8 L13.6 4.4 V11.6 Z' fill='currentColor'/><circle cx='8' cy='8' r='1.9' fill='currentColor'/>",
  cult:"<rect x='6.4' y='7.2' width='3.2' height='6.6' fill='currentColor'/><path d='M8 1.6 C9.8 3.8 9.8 5.4 8 6.4 C6.2 5.4 6.2 3.8 8 1.6 Z' fill='currentColor'/>",
  schizo:"<circle cx='8' cy='8.6' r='1.6' fill='currentColor'/><path d='M5.2 5.6 A4.2 4.2 0 0 0 5.2 11.6 M10.8 5.6 A4.2 4.2 0 0 1 10.8 11.6 M3 3.6 A7 7 0 0 0 3 13.6 M13 3.6 A7 7 0 0 1 13 13.6' fill='none' stroke='currentColor' stroke-width='1.3' stroke-linecap='round'/>",
  squad:"<circle cx='8' cy='9' r='4.6' fill='currentColor'/><circle cx='4.2' cy='4.6' r='1.9' fill='currentColor'/><circle cx='11.8' cy='4.6' r='1.9' fill='currentColor'/>",
  bonkler:"<rect x='3.2' y='5.2' width='9.6' height='8' rx='1.6' fill='none' stroke='currentColor' stroke-width='1.6'/><rect x='5.3' y='7.6' width='1.9' height='1.9' fill='currentColor'/><rect x='8.8' y='7.6' width='1.9' height='1.9' fill='currentColor'/><path d='M8 5 V2.8' stroke='currentColor' stroke-width='1.4'/><circle cx='8' cy='2.2' r='1' fill='currentColor'/>",
  flame:"<path d='M8 1.4 C10 4.4 12.6 6 12.1 9.6 C11.8 12.6 10 14.4 8 14.4 C6 14.4 4.2 12.6 3.9 9.6 C3.7 7.6 5 7 5.4 5.4 C6.4 6.4 6.8 7 7 7.9 C7.4 5.6 7.4 3.5 8 1.4 Z' fill='currentColor'/>",
  blood:"<path d='M8 1.6 C10.6 5.4 12.3 7.6 12.3 10 A4.3 4.3 0 0 1 3.7 10 C3.7 7.6 5.4 5.4 8 1.6 Z' fill='currentColor'/>",
  ice:"<path d='M8 1.8 V14.2 M2.6 4.9 L13.4 11.1 M13.4 4.9 L2.6 11.1' stroke='currentColor' stroke-width='1.6' stroke-linecap='round'/>",
  cheese:"<path fill-rule='evenodd' d='M1.8 11.4 L13.8 4.8 V12.8 H1.8 Z M5.6 10.6 a1.1 1.1 0 1 0 2.2 0 a1.1 1.1 0 1 0 -2.2 0 Z M10 8.6 a1.2 1.2 0 1 0 2.4 0 a1.2 1.2 0 1 0 -2.4 0 Z' fill='currentColor'/>",
  agency:"<path d='M1.4 5.8 H7 V8.6 A2.8 2.8 0 0 1 1.8 9.6 Z M9 5.8 H14.6 L14.2 9.6 A2.8 2.8 0 0 1 9 8.6 Z' fill='currentColor'/><path d='M6.8 6.6 H9.2' stroke='currentColor' stroke-width='1.2'/>",
  night:"<path d='M11.2 2 A6.4 6.4 0 1 0 14 10.6 A5.2 5.2 0 0 1 11.2 2 Z' fill='currentColor'/>",
  grass:"<path d='M13.8 2.2 C6 2.2 2.8 5.8 2.8 10.6 V13.4 H5.4 C10.2 13.4 13.8 10.2 13.8 2.2 Z' fill='currentColor'/>",
  food:"<path d='M2.4 7 A5.6 4.6 0 0 1 13.6 7 Z' fill='currentColor'/><rect x='2.4' y='8.2' width='11.2' height='2' rx='.6' fill='currentColor'/><path d='M2.4 11.4 H13.6 A2.2 2.4 0 0 1 11.4 13.8 H4.6 A2.2 2.4 0 0 1 2.4 11.4 Z' fill='currentColor'/>",
  war:"<path d='M2.6 10.4 A5.4 6.4 0 0 1 13.4 10.4 V11.4 H2.6 Z' fill='currentColor'/><rect x='1.4' y='11.6' width='13.2' height='1.8' rx='.6' fill='currentColor'/>",
};
const PIN_SVG = "<svg class='si pin' viewBox='0 0 16 16' aria-hidden='true'><path d='M8 14.6 C8 14.6 3.4 9.6 3.4 6.2 A4.6 4.6 0 0 1 12.6 6.2 C12.6 9.6 8 14.6 8 14.6 Z' fill='#ff5d73' stroke='#3a0710' stroke-width='1'/><circle cx='8' cy='6.2' r='1.7' fill='#fff'/></svg>";
const KEY_ICO = "<svg class='si' viewBox='0 0 16 16' aria-hidden='true'><g fill='none' stroke='#f1fa8c' stroke-width='1.8' stroke-linecap='round'><circle cx='5.2' cy='5.6' r='2.8'/><path d='M7.2 7.6 L13.4 13.8 M10.4 10.8 l1.6 -1.6 M12.2 12.6 l1.4 -1.4'/></g></svg>";
const setIco = t => SET_SVG[t.id] ? "<svg class='si set' viewBox='0 0 16 16' aria-hidden='true' style='color:"+t.color+"'>"+SET_SVG[t.id]+"</svg>" : t.icon;
/* ---------- the ground ----------
   Floors, walls and their shadows are painted on one canvas that sits under the tiles. A wall is a raised block: a lit
   top, and a front face wherever there is floor to the south of it. Each district has its own floor. The canvas is
   only repainted when something new has been seen, not on every step. */
const hash2 = (x,y,k) => { const s = Math.sin(x*127.1+y*311.7+(k||0)*74.7)*43758.5453; return s-Math.floor(s); };
const hexRgb = h => [1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const mixHex = (a,b,k) => { const x = hexRgb(a), y = hexRgb(b); return "rgb("+x.map((v,i)=>Math.round(v*k+y[i]*(1-k))).join(",")+")"; };
const rgbaHex = (h,a) => "rgba("+hexRgb(h).join(",")+","+a+")";
const GROUND = DISTRICTS.map(d=>({ a:mixHex(d.color,"#121f26",.15), b:mixHex(d.color,"#121f26",.24), ink:rgbaHex(d.color,.26),
  top:mixHex(d.color,"#06090c",.07), top2:mixHex(d.color,"#0b1115",.13), rim:rgbaHex(d.color,.9), rimSoft:rgbaHex(d.color,.34),
  face1:mixHex(d.color,"#17232c",.34), face0:mixHex(d.color,"#04070a",.10) }));
let groundSig = "", fogMask = null, fogSoft = null;
function drawGround(){
  const cv = $("map-ground"), css = $("map-inner").clientWidth/W;
  if(!cv || !css) return;
  const ts = clamp(Math.round(css*Math.min(2, window.devicePixelRatio||1)), 24, 64);
  let seen = 0; for(let y=0;y<H;y++) for(let x=0;x<W;x++) if(!G.fog[y][x]) seen++;
  const sig = [G.runId||G.seedCode, depthOf(), seen, Object.keys(G.marks||{}).length, ts].join("|");
  if(sig===groundSig) return;
  groundSig = sig;
  if(cv.width!==W*ts){ cv.width = W*ts; cv.height = H*ts; }
  const c = cv.getContext("2d"), lw = Math.max(1, Math.round(ts/24)), fh = Math.round(ts*0.36), th = ts-fh;
  c.setTransform(1,0,0,1,0,0); c.globalCompositeOperation = "source-over"; c.clearRect(0,0,cv.width,cv.height);
  const wall = (x,y) => x<0 || y<0 || x>=W || y>=H || G.map[y][x]===T.WALL;
  const fade = (x0,y0,x1,y1,a) => { const g = c.createLinearGradient(x0,y0,x1,y1); g.addColorStop(0,"rgba(0,0,0,"+a+")"); g.addColorStop(1,"rgba(0,0,0,0)"); return g; };
  // made once and reused on every tile: the tile is drawn in its own coordinates
  const shN = fade(0,0,0,ts*.55,.6), shW = fade(0,0,ts*.34,0,.34), shE = fade(ts,0,ts*.84,0,.24), shS = fade(0,ts,0,ts*.86,.2);
  const faces = GROUND.map(p=>{ const g = c.createLinearGradient(0,th,0,ts); g.addColorStop(0,p.face1); g.addColorStop(1,p.face0); return g; });
  const scorch = c.createRadialGradient(ts/2,ts/2,0,ts/2,ts/2,ts*.42); scorch.addColorStop(0,"rgba(0,0,0,.55)"); scorch.addColorStop(1,"rgba(0,0,0,0)");
  for(let y=0;y<H;y++) for(let x=0;x<W;x++){
    if(G.fog[y][x]) continue;
    const d = districtAt(x,y), p = GROUND[d], r = hash2(x,y);
    c.setTransform(1,0,0,1,x*ts,y*ts);
    if(wall(x,y)){
      const face = !wall(x,y+1), h = face ? th : ts;
      c.fillStyle = p.top; c.fillRect(0,0,ts,h);
      if(r<.55){ c.fillStyle = p.top2; c.fillRect(ts*(.12+.5*hash2(x,y,6)), h*(.14+.5*hash2(x,y,7)), ts*.26, Math.max(lw, h*.1)); } // a worn patch
      c.fillStyle = "rgba(255,255,255,.05)"; c.fillRect(0,0,ts,lw); // light from above
      c.fillStyle = p.rimSoft; // an edge wherever the block stands over floor
      if(!wall(x,y-1)) c.fillRect(0,0,ts,lw);
      if(!wall(x-1,y)) c.fillRect(0,0,lw,h);
      if(!wall(x+1,y)) c.fillRect(ts-lw,0,lw,h);
      if(face){
        c.fillStyle = faces[d]; c.fillRect(0,th,ts,fh);
        c.fillStyle = "rgba(0,0,0,.4)"; // courses of block
        c.fillRect(0,th+Math.round(fh/2),ts,lw);
        c.fillRect(Math.round(ts*(x%2 ? .3 : .68)),th,lw,Math.round(fh/2)); c.fillRect(Math.round(ts*(x%2 ? .7 : .22)),th+Math.round(fh/2),lw,fh);
        c.fillStyle = p.rimSoft; c.fillRect(0,th,ts,lw*3);
        c.fillStyle = p.rim; c.fillRect(0,th-lw,ts,lw*2); // the lip, lit in the district's color
      }
      continue;
    }
    if(d===0){ // Milady Maker: soft checks, the odd flower
      c.fillStyle = (x+y)%2 ? p.a : p.b; c.fillRect(0,0,ts,ts);
      if(r<.16){ c.fillStyle = p.ink; const fx = ts*(.3+.4*hash2(x,y,1)), fy = ts*(.3+.4*hash2(x,y,2)), q = ts*.06;
        for(const [dx,dy] of DIRS4){ c.beginPath(); c.arc(fx+dx*q,fy+dy*q,q*.8,0,7); c.fill(); } }
    } else if(d===1){ // Remilio: a circuit board
      c.fillStyle = p.a; c.fillRect(0,0,ts,ts);
      c.fillStyle = p.ink; c.fillRect(0,0,ts,lw); c.fillRect(0,0,lw,ts); c.fillRect(-lw,-lw,lw*3,lw*3);
      if(r<.26){ const m = Math.round(ts/2), v = hash2(x,y,1)<.5;
        c.fillRect(v ? m : 0, v ? 0 : m, v ? lw : m, v ? m : lw);
        c.beginPath(); c.arc(m+lw/2,m+lw/2,lw*2.2,0,7); c.fill(); }
    } else if(d===2){ // Bonkler: chunky blocks
      c.fillStyle = "#060c0a"; c.fillRect(0,0,ts,ts);
      for(let j=0;j<2;j++) for(let i=0;i<2;i++){ c.fillStyle = hash2(x*2+i,y*2+j,3)<.5 ? p.a : p.b; c.fillRect(i*ts/2+lw/2,j*ts/2+lw/2,ts/2-lw,ts/2-lw); }
    } else { // Cult: flagstones, the odd sign cut into one
      c.fillStyle = r<.3 ? p.b : p.a; c.fillRect(0,0,ts,ts);
      c.fillStyle = "rgba(0,0,0,.38)"; c.fillRect(0,0,ts,lw); c.fillRect(0,Math.round(ts/2),ts,lw);
      c.fillRect(Math.round(ts*(y%2 ? .28 : .62)),0,lw,ts/2); c.fillRect(Math.round(ts*(y%2 ? .7 : .2)),ts/2,lw,ts/2);
      if(r>.9){ c.strokeStyle = p.ink; c.lineWidth = lw; c.beginPath(); c.moveTo(ts*.5,ts*.3); c.lineTo(ts*.68,ts*.66); c.lineTo(ts*.32,ts*.66); c.closePath(); c.stroke(); }
    }
    const mark = (G.marks||{})[x+","+y];
    if(mark && G.map[y][x]===T.EMPTY){ // what happened here
      const m = ts/2;
      if(mark===T.MON || mark===T.ELITE){ // a fight: scorched ground, three claw lines
        c.fillStyle = scorch; c.fillRect(0,0,ts,ts);
        c.strokeStyle = mark===T.ELITE ? "rgba(241,250,140,.3)" : "rgba(255,85,85,.3)"; c.lineWidth = lw*1.5; c.lineCap = "round"; c.beginPath();
        for(let i=-1;i<=1;i++){ c.moveTo(m+i*ts*.12+ts*.07, m-ts*.17); c.lineTo(m+i*ts*.12-ts*.07, m+ts*.17); }
        c.stroke();
      } else if(mark===T.FIRE){ // a dead fire: ash and a ring of stones
        c.fillStyle = scorch; c.fillRect(0,0,ts,ts);
        c.fillStyle = "rgba(170,170,170,.3)";
        for(let i=0;i<7;i++){ c.beginPath(); c.arc(m+Math.cos(i*.9)*ts*.2, m+Math.sin(i*.9)*ts*.2, ts*.045, 0, 7); c.fill(); }
      } else if(mark===T.CHEST || mark===T.VAULT || mark===T.GRAVE || mark===T.KEY){ // emptied
        c.strokeStyle = "rgba(255,255,255,.16)"; c.lineWidth = lw; c.strokeRect(m-ts*.17, m-ts*.06, ts*.34, ts*.2);
        c.beginPath(); c.moveTo(m-ts*.17, m-ts*.06); c.lineTo(m-ts*.1, m-ts*.18); c.lineTo(m+ts*.24, m-ts*.18); c.stroke();
      } else { // someone was here, and left
        c.strokeStyle = "rgba(255,255,255,.12)"; c.lineWidth = lw; c.setLineDash([ts*.08, ts*.06]); c.beginPath(); c.arc(m,m,ts*.2,0,7); c.stroke(); c.setLineDash([]);
      }
    }
    // walls throw shadow onto the floor beside them: deepest under the one to the north
    if(wall(x,y-1)){ c.fillStyle = shN; c.fillRect(0,0,ts,ts*.55); }
    if(wall(x-1,y)){ c.fillStyle = shW; c.fillRect(0,0,ts*.34,ts); }
    if(wall(x+1,y)){ c.fillStyle = shE; c.fillRect(ts*.84,0,ts*.16,ts); }
    if(wall(x,y+1)){ c.fillStyle = shS; c.fillRect(0,ts*.86,ts,ts*.14); }
  }
  // the edge of what you have seen fades out instead of stopping at a line
  if(!fogMask){ fogMask = document.createElement("canvas"); fogSoft = document.createElement("canvas"); }
  fogMask.width = W; fogMask.height = H; fogSoft.width = W*8; fogSoft.height = H*8;
  const mc = fogMask.getContext("2d"), sc = fogSoft.getContext("2d");
  mc.fillStyle = "#fff"; for(let y=0;y<H;y++) for(let x=0;x<W;x++) if(!G.fog[y][x]) mc.fillRect(x,y,1,1);
  sc.imageSmoothingEnabled = true; sc.imageSmoothingQuality = "high";
  sc.drawImage(fogMask,0,0,W*8,H*8); sc.globalCompositeOperation = "lighter"; sc.globalAlpha = .7; sc.drawImage(fogMask,0,0,W*8,H*8);
  c.setTransform(1,0,0,1,0,0); c.globalCompositeOperation = "destination-in"; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = "high";
  c.drawImage(fogSoft,0,0,cv.width,cv.height);
  c.globalCompositeOperation = "source-over";
}
/* What stands on a tile, drawn rather than typed: emoji look different on every device, and none of them like the dark. */
const svgIco = b => "<svg class='pico' viewBox='0 0 32 32' aria-hidden='true'>"+b+"</svg>";
const TORII = "<path d='M3 8 Q16 4.5 29 8 L28 11.2 Q16 8 4 11.2 Z' fill='#ff5555' stroke='#3a0707' stroke-width='1.3' stroke-linejoin='round'/>"
  + "<rect x='8' y='10.5' width='3.4' height='17.5' fill='#ff5555' stroke='#3a0707' stroke-width='1.2'/><rect x='20.6' y='10.5' width='3.4' height='17.5' fill='#ff5555' stroke='#3a0707' stroke-width='1.2'/>"
  + "<rect x='5.5' y='13.6' width='21' height='2.8' fill='#ff5555' stroke='#3a0707' stroke-width='1.2'/>";
const POI_SVG = {
  [T.CHEST]: svgIco("<path d='M5 14 A11 8 0 0 1 27 14 Z' fill='#ff79c6' stroke='#3a0f2a' stroke-width='1.5' stroke-linejoin='round'/><rect x='5' y='14' width='22' height='11.5' rx='1.5' fill='#c2418f' stroke='#3a0f2a' stroke-width='1.5'/>"
    + "<rect x='14' y='6.4' width='4' height='19' fill='#f1fa8c'/><rect x='12.8' y='12.4' width='6.4' height='5.4' rx='1' fill='#f1fa8c' stroke='#3a0f2a' stroke-width='1.2'/><circle cx='16' cy='15.1' r='1.1' fill='#3a0f2a'/>"),
  [T.GRAVE]: svgIco("<path d='M5 27 h22' stroke='#3f4d46' stroke-width='2.6' stroke-linecap='round'/><path d='M9 27 V13 a7 7 0 0 1 14 0 V27 Z' fill='#8d98a0' stroke='#20282d' stroke-width='1.5' stroke-linejoin='round'/>"
    + "<path d='M16 11 v8.5 M12.8 14 h6.4' stroke='#20282d' stroke-width='1.9' stroke-linecap='round'/>"),
  [T.SHOP]: svgIco("<rect x='6' y='13.5' width='20' height='13.5' rx='1' fill='#12323c' stroke='#062028' stroke-width='1.5'/><rect x='9' y='18' width='6' height='9' fill='#8be9fd' opacity='.6'/><rect x='17.2' y='18' width='6' height='5' fill='#f1fa8c' opacity='.85'/>"
    + "<path d='M3.8 14 L6.5 6 H25.5 L28.2 14 Z' fill='#8be9fd' stroke='#062028' stroke-width='1.5' stroke-linejoin='round'/><path d='M10.6 6.6 L9.4 13.4 M16 6.6 V13.4 M21.4 6.6 L22.6 13.4' stroke='#fff' stroke-width='2.3' opacity='.8'/>"),
  [T.SHRINE]: svgIco("<path d='M24 17 h3.2 V9.5' stroke='#cfd6da' stroke-width='1.8' fill='none' stroke-linecap='round' stroke-linejoin='round'/><circle cx='27.2' cy='8' r='2.3' fill='#ff5555' stroke='#2a1d02' stroke-width='1'/>"
    + "<rect x='5' y='5' width='19' height='22' rx='3' fill='#c9981f' stroke='#2a1d02' stroke-width='1.5'/><rect x='7.5' y='9.5' width='14' height='8.5' rx='1' fill='#fff8d6' stroke='#2a1d02' stroke-width='1.2'/>"
    + "<path d='M12.2 9.5 v8.5 M16.8 9.5 v8.5' stroke='#2a1d02' stroke-width='1'/><circle cx='9.9' cy='13.8' r='1.5' fill='#ff5555'/><circle cx='14.5' cy='13.8' r='1.5' fill='#ff5555'/><circle cx='19.1' cy='13.8' r='1.5' fill='#ff5555'/>"
    + "<rect x='10' y='21' width='9' height='2.6' rx='1' fill='#2a1d02'/>"),
  [T.FIRE]: svgIco("<path d='M7 26.5 L25 22.5 M7 22.5 L25 26.5' stroke='#7a4a22' stroke-width='3.2' stroke-linecap='round'/>"
    + "<path d='M16 3.5 C18 8.5 23 11 22 17 C21.4 21 18.6 23.4 16 23.4 C13.4 23.4 10.6 21 10 17 C9.6 13.6 12 12.6 12.5 9.6 C14 11 14.5 12 14.8 13.2 C15.5 10 15 7 16 3.5 Z' fill='#ff8a2a' stroke='#5a1e00' stroke-width='1.2' stroke-linejoin='round'/>"
    + "<path d='M16 12.2 C17.5 15 19 16.2 18.6 18.8 C18.3 20.8 17.2 21.8 16 21.8 C14.8 21.8 13.6 20.8 13.4 19 C13.2 17.2 14.6 16 16 12.2 Z' fill='#ffe07a'/>"),
  [T.EVENT]: svgIco("<path d='M16 3 L29 16 L16 29 L3 16 Z' fill='#2a1848' stroke='#bd93f9' stroke-width='1.8' stroke-linejoin='round'/>"
    + "<path d='M12.2 12.6 a3.9 3.9 0 1 1 5.6 3.5 c-1.3 .7 -1.8 1.3 -1.8 2.8' fill='none' stroke='#efe6ff' stroke-width='2.4' stroke-linecap='round'/><circle cx='16' cy='22.8' r='1.5' fill='#efe6ff'/>"),
  [T.KEY]: svgIco(["#3d3a00' stroke-width='5.6", "#f1fa8c' stroke-width='3"].map(k=>"<g fill='none' stroke='"+k+"' stroke-linecap='round'><circle cx='10.5' cy='11.5' r='5.2'/><path d='M14.4 15.4 L26 27 M20.6 21.6 l3 -3 M24 25 l2.6 -2.6'/></g>").join("")),
  [T.VAULT]: svgIco("<rect x='7' y='26' width='4' height='3' fill='#1f1203'/><rect x='21' y='26' width='4' height='3' fill='#1f1203'/><rect x='4.5' y='4.5' width='23' height='22.5' rx='3' fill='#5a3a16' stroke='#1f1203' stroke-width='1.5'/>"
    + "<rect x='7.5' y='7.5' width='17' height='16.5' rx='2' fill='#ffb86c' stroke='#1f1203' stroke-width='1.2'/><circle cx='16' cy='15.8' r='4.8' fill='#3a2208' stroke='#1f1203' stroke-width='1.2'/>"
    + "<path d='M16 11.2 v9.2 M11.4 15.8 h9.2 M12.7 12.5 l6.6 6.6 M19.3 12.5 l-6.6 6.6' stroke='#ffb86c' stroke-width='1.3' stroke-linecap='round'/><circle cx='16' cy='15.8' r='1.6' fill='#ffb86c'/>"),
  [T.FOUNTAIN]: svgIco("<path d='M16 11 C16 5.5 10.6 5.5 9.8 10 M16 11 C16 5.5 21.4 5.5 22.2 10 M16 10 V4.5' fill='none' stroke='#8be9fd' stroke-width='1.9' stroke-linecap='round'/><circle cx='9.6' cy='12.6' r='1' fill='#8be9fd'/><circle cx='22.4' cy='12.6' r='1' fill='#8be9fd'/>"
    + "<rect x='14.5' y='11' width='3' height='9' fill='#6b8f9c' stroke='#0b222b' stroke-width='1'/><path d='M5 20 h22 l-2.6 7.4 h-16.8 Z' fill='#557784' stroke='#0b222b' stroke-width='1.5' stroke-linejoin='round'/>"
    + "<ellipse cx='16' cy='20' rx='11' ry='2.7' fill='#8be9fd' stroke='#0b222b' stroke-width='1.2'/>"),
  [T.ALTAR]: svgIco("<path d='M5 27.5 h22 v-4.2 h-22 Z' fill='#3b2a5c' stroke='#12091f' stroke-width='1.5' stroke-linejoin='round'/><path d='M8 23.3 h16 v-3.3 h-16 Z' fill='#52397d' stroke='#12091f' stroke-width='1.5' stroke-linejoin='round'/>"
    + "<rect x='14.3' y='11' width='3.4' height='9' fill='#efe6ff' stroke='#12091f' stroke-width='1.1'/><rect x='9.3' y='14.6' width='2.7' height='5.4' fill='#efe6ff' stroke='#12091f' stroke-width='1'/><rect x='20' y='14.6' width='2.7' height='5.4' fill='#efe6ff' stroke='#12091f' stroke-width='1'/>"
    + "<path d='M16 3.4 c2 2.5 2.4 4 2.4 5 a2.4 2.4 0 0 1 -4.8 0 c0 -1 .4 -2.5 2.4 -5 Z' fill='#bd93f9'/><path d='M10.65 9.4 c1.2 1.6 1.5 2.4 1.5 3 a1.5 1.5 0 0 1 -3 0 c0 -.6 .3 -1.4 1.5 -3 Z M21.35 9.4 c1.2 1.6 1.5 2.4 1.5 3 a1.5 1.5 0 0 1 -3 0 c0 -.6 .3 -1.4 1.5 -3 Z' fill='#bd93f9'/>"),
  [T.GATE]: svgIco(TORII),
  [T.RIFT]: svgIco("<ellipse cx='16' cy='17' rx='11.5' ry='10' fill='#14020a' stroke='#3a0010' stroke-width='1.5'/>"
    + "<path d='M16 8 C23 8 26 14 22.5 18.5 C19.5 22.5 13 21.5 12.5 17 C12 13.6 16.4 12.4 18.2 14.6 C19.6 16.4 17.8 18.4 16.2 17.6' fill='none' stroke='#ff2a3d' stroke-width='2.4' stroke-linecap='round'/>"
    + "<path d='M6.2 13 C5 19.5 9.6 26.5 17.5 26.8 M25.8 21 C27.3 15 24 9.4 19 7.8' fill='none' stroke='#ff5555' stroke-width='1.5' stroke-linecap='round' opacity='.75'/><circle cx='16.2' cy='17.4' r='1.6' fill='#ffb3b3'/>"),
  locked: svgIco("<g opacity='.55'>"+TORII+"</g><path d='M13.2 19 v-2.4 a2.8 2.8 0 0 1 5.6 0 V19' fill='none' stroke='#f1fa8c' stroke-width='1.9'/><rect x='11.3' y='18.6' width='9.4' height='8' rx='1.5' fill='#f1fa8c' stroke='#2a2a00' stroke-width='1.2'/><circle cx='16' cy='22.4' r='1.2' fill='#2a2a00'/>"),
  dig: svgIco("<path d='M8 8 L24 24 M24 8 L8 24' stroke='#3a0707' stroke-width='5.4' stroke-linecap='round'/><path d='M8 8 L24 24 M24 8 L8 24' stroke='#ff5555' stroke-width='3' stroke-linecap='round'/>"),
};
function renderLegend(){ // the key under the map uses the same drawings as the tiles
  const el = document.querySelector(".legend"); if(!el) return;
  const it = (t, label) => "<span>"+POI_SVG[t]+label+"</span>";
  el.innerHTML = it(T.CHEST,"loot")+it(T.GRAVE,"grave")+it(T.SHOP,"shop")+it(T.SHRINE,"shrine")+it(T.FIRE,"rest")+it(T.EVENT,"event")+it(T.FOUNTAIN,"fountain")+it(T.ALTAR,"cursed altar")
    + it(T.KEY,"key")+it(T.VAULT,"vault")+(G && G.endless ? it(T.RIFT,"rift: go deeper")+"<span class='lg-npc'>someone to trade with</span>"
      : it(T.GATE,"boss gate")+"<span class='lg-npc'>someone to trade with</span><span class='lg-foe'>foe</span><span class='lg-elite'>elite</span>");
}
/* Some relics are not simply "on": a meal is waiting to be eaten once, and a few only work after dark. They say so. */
const MEALS = { burger_earring:"eaten below 30% health", sandwich:"eaten at dawn if you're hurt", modelo:"drunk at the next boss" };
const relicPulseAt = {}; // relic id -> when it last did something on the map
function pulseRelic(id){ relicPulseAt[id] = Date.now(); setTimeout(()=>{ if(G && !G.over && $("screen-map").classList.contains("active")) renderHUD(); }, 30); }
function relicState(id){
  if(MEALS[id]) return " <i class='rstate meal' title='a meal: used once, then gone'>🍴 "+MEALS[id]+"</i>";
  if(id==="crescent" || id==="kossphones" || id==="hikki_hoodie") return G.phase==="night" ? " <i class='rstate on'>🌙 awake</i>" : " <i class='rstate'>🌙 waits for night</i>";
  return "";
}
let tileEl = {}; // "x,y" -> its element, for the tiles currently drawn
let hoverTile = null, pinHold = 0, pinHeld = false;
function renderMap(){
  const m = $("map");
  m.style.gridTemplateColumns = "repeat("+W+", 1fr)"; m.style.gridTemplateRows = "repeat("+H+", 1fr)";
  $("map-inner").style.width = (W/viewTiles()*100)+"%"; // that many tiles fit across the window; the rest scrolls
  m.classList.toggle("night", G.phase==="night");
  document.body.dataset.frame = frameWorn(); // whichever unlocked frame is switched on right now
  document.body.dataset.phase = G.phase; // the whole interface warms by day and cools by night
  { const w = $("weather"); if(w) w.className = "weather w"+districtAt(G.px,G.py)+(G.phase==="night" ? " night" : ""); }
  setDoom();
  m.innerHTML = ""; tileEl = {};
  $("map-inner").style.setProperty("--w", W);
  drawGround();
  $("map-inner").querySelectorAll(".fire-glow").forEach(el=>el.remove());
  const coin = coinSrc();
  for(let y=0;y<H;y++) for(let x=0;x<W;x++){
    if(G.fog[y][x]) continue; // unexplored tiles are not drawn at all: the map's own background is the fog
    const d = document.createElement("div"), key = x+","+y, t = G.map[y][x];
    if(!G.lit[key]){ // seen for the first time: the fog lifts off it
      G.lit[key]=1;
      const f = document.createElement("i"); f.className = "unfog"; f.style.gridColumn = x+1; f.style.gridRow = y+1; m.appendChild(f);
    }
    if(t===T.WALL) continue; // walls and floors are painted on the ground canvas; only what you can step on is an element
    d.className = "tile";
    d.style.gridColumn = x+1; d.style.gridRow = y+1;
    d.style.setProperty("--dc", DISTRICTS[districtAt(x,y)].color);
    if(G.sel===key) d.classList.add("sel");
    if((G.pins||{})[key]) d.classList.add("pinned");
    tileEl[key] = d;
    if(x===G.px && y===G.py){
      d.classList.add("you"); // the token itself is #you-tok, which slides between tiles
    } else if(G.hunters.some(h=>h.x===x&&h.y===y)){ d.classList.add("hunted"); d.title="Schizoposter"; } // drawn by placeHunters
    else if(t!==T.EMPTY){
      const foe = G.foes[key];
      if(foe && (t===T.MON || t===T.ELITE)){
        foeArt(foe);
        d.classList.add("foe"); if(t===T.ELITE) d.classList.add("elite");
        d.innerHTML = foe.face ? "<img class='tok' src='"+foe.face+"' alt=''>" : "<i class='tok ph'></i>"; // its portrait is still being put together
        d.classList.add("d-"+fightOdds(foe.def, {elite:t===T.ELITE}).tag);
      } else {
        const person = t===T.FORGE || NPC_ART[t], ico = t===T.GATE && G.bossUnlocked<0 ? POI_SVG.locked : POI_SVG[t];
        d.classList.add("poi", "t"+t); if(!person && ico) d.classList.add("ico");
        d.style.setProperty("--pc", MINI[t]||"#8be9fd");
        d.innerHTML = "<span>"+(t===T.FORGE ? "<img class='npc' src='"+localFile(REMILIA_LOGO)+"' alt=''>" : NPC_ART[t] ? "<img class='npc' src='"+localFile(NPC_ART[t])+"' alt=''>" : ico || T_EMOJI[t])+"</span>";
        d.title = T_NAME[t];
        if(t===T.GATE && G.bossUnlocked>=0) d.classList.add("gate-open");
        if(t===T.RIVERGOD && G.phase==="day"){ d.classList.add("shut"); d.title = T_NAME[t]+" (opens at night)"; }
        if(t===T.FIRE){ // a campfire lights the ground around it, and at night it is the thing you look for
          const g = document.createElement("div"); g.className = "fire-glow";
          g.style.left = "calc("+(x+0.5)+" * 100% / "+W+")"; g.style.top = "calc("+(y+0.5)+" * 100% / "+W+")";
          $("map-inner").appendChild(g);
        }
      }
    }
    if(G.seedKnown && !G.seedDug && G.seed && x===G.seed[0] && y===G.seed[1] && !(x===G.px && y===G.py)){ d.classList.add("dig"); d.innerHTML=POI_SVG.dig; }
    if(Math.abs(x-G.px)+Math.abs(y-G.py)===1) d.classList.add("moveable");
    d.onmouseenter = ()=>{
      let info = tileInfo(x,y);
      clearPath();
      if(!busy() && Math.abs(x-G.px)+Math.abs(y-G.py)>1){ // preview the walk a click would take
        const path = pathTo(x,y);
        if(path){
          for(const [qx,qy] of path){ const el = tileEl[qx+","+qy]; if(el) el.classList.add("path"); }
          info += " · <b>"+path.length+" steps</b>"+(path.length>G.movesLeft ? " <span class='bad'>(past "+(G.phase==="day"?"nightfall":"dawn")+")</span>" : "");
        }
      }
      $("tile-info").innerHTML = info + (!TOUCH && canPin(x,y) && !(x===G.px && y===G.py) ? " <small class='dim'>· right-click or P to "+((G.pins||{})[key] ? "unpin" : "pin")+"</small>" : "");
      hoverTile = [x,y];
    };
    m.appendChild(d); // clicks, presses and pins are handled on #map itself (initMapInput): the tiles are rebuilt too often to hold them
  }
  m.onmouseleave = ()=>{ clearPath(); hoverTile = null; $("tile-info").innerHTML = tileInfo(G.px,G.py); };
  $("tile-info").innerHTML = tileInfo(G.px,G.py);
  placeYou(); placeHunters();
  centerMap();
  renderMinimap();
  renderHUD();
}
/* keep the player in the middle of the window; you can still scroll or drag away to look around */
function clearPath(){ document.querySelectorAll("#map .tile.path").forEach(t=>t.classList.remove("path")); }
let camSnap = true;
const GAP = 0; // px between tiles, as in the stylesheet: the ground is one continuous surface
let youLeft = false; // which way the token on the map is looking. The art looks right; it is turned for a step to the left
function placeYou(){
  const t = $("you-tok"), img = $("you-img"), cell = "((100% - "+(W-1)*GAP+"px) / "+W+" + "+GAP+"px)";
  if(img.getAttribute("src")!==G.face) img.src = G.face;
  t.classList.toggle("left", youLeft);
  t.classList.toggle("snap", camSnap); // arriving on this screen: appear in place, don't slide in from the last run
  t.style.width = "calc((100% - "+(W-1)*GAP+"px) / "+W+")";
  const moved = t.dataset.at !== G.px+","+G.py;
  t.style.left = "calc("+G.px+" * "+cell+")"; t.style.top = "calc("+G.py+" * "+cell+")";
  t.dataset.at = G.px+","+G.py;
  { const l = $("map-light"); // the light you carry: the maze is dimmer away from you, and at night it closes in
    l.classList.toggle("snap", camSnap); l.classList.toggle("night", G.phase==="night");
    l.style.left = "calc("+(G.px+0.5)+" * "+cell+")"; l.style.top = "calc("+(G.py+0.5)+" * "+cell+")"; }
  if(moved && !camSnap){ img.classList.remove("hop"); void img.offsetWidth; img.classList.add("hop"); }
}
function placeHunters(){ // one sliding token per demon you can see
  const inner = $("map-inner"), live = {}, cell = "((100% - "+(W-1)*GAP+"px) / "+W+" + "+GAP+"px)";
  for(const h of G.hunters){
    if(G.fog[h.y][h.x] && !((G.stats.sets.agency||0)>=2)) continue; // THREE LETTER AGENCY has eyes on them
    h.id = h.id || Math.random().toString(36).slice(2,9); live[h.id] = 1;
    let el = inner.querySelector(".hunter-tok[data-id='"+h.id+"']");
    if(!el){ el = document.createElement("div"); el.className="hunter-tok nt"+nightTier(); el.dataset.id=h.id; el.innerHTML="<img alt='' src='"+NFT.schizo.src(1+parseInt(h.id,36)%SCHIZO_LOCAL.length)+"'>"; inner.appendChild(el); }
    el.style.width = "calc((100% - "+(W-1)*GAP+"px) / "+W+")";
    el.style.left = "calc("+h.x+" * "+cell+")"; el.style.top = "calc("+h.y+" * "+cell+")";
  }
  inner.querySelectorAll(".hunter-tok:not(.flee)").forEach(el=>{ if(!live[el.dataset.id]) el.remove(); });
  // the ones you can't see yet: if they are close, their eyes show in the dark
  inner.querySelectorAll(".hunter-eyes:not(.flee)").forEach(el=>el.remove());
  for(const h of G.hunters){
    if(!G.fog[h.y][h.x] || (G.stats.sets.agency||0)>=2 || Math.abs(h.x-G.px)+Math.abs(h.y-G.py) > 8) continue;
    const el = document.createElement("div"); el.className = "hunter-eyes nt"+nightTier(); el.innerHTML = "<i></i><i></i>";
    el.style.width = "calc((100% - "+(W-1)*GAP+"px) / "+W+")";
    el.style.left = "calc("+h.x+" * "+cell+")"; el.style.top = "calc("+h.y+" * "+cell+")";
    el.style.animationDelay = (-(h.x*7+h.y*3)%30/10)+"s";
    inner.appendChild(el);
  }
}
/* ---------- THE CANCEL is coming: from day 7 the interface itself starts to give ----------
   doom-1 on day 7, doom-2 on day 8, doom-3 on day 9, for as long as THE CANCEL is still out there. */
const callName = () => { const u = rnUser(); return u ? (isShip(u.handle) ? u.handle : "~"+u.handle) : ""; }; // how the timeline addresses you, when it knows who you are
const DOOM_NAMED = [
  n=>["someone just quote-posted "+n+".", "\""+n+"\" is being typed into a lot of search bars.", "a screenshot of "+n+" is going around.",
      "the timeline is happening. "+n+" is in it."],
  n=>["people are being asked to \"address\" "+n+".", n+"'s mentions are loading slowly. there are a lot of them.", "a document about "+n+" has been compiled. it has headings.",
      "someone is flooding the search results with "+n+"'s name. it isn't burying anything.", "the consensus on "+n+" is still forming. it is forming quickly."],
  n=>["the thread about "+n+" has a part two.", n+" is trending.", "everyone "+n+" knows has seen it.",
      "the consensus on "+n+" has reached a verdict.", "the Wired has finished eating the Real. "+n+" was in the Real."] ];
const DOOM_LINES = [
  ["someone you don't follow just quote-posted you.", "the notifications tab has a number on it. you didn't post anything.", "a screenshot is going around. you haven't seen it yet.",
   "the timeline is happening. you are in it.", "a groupchat you aren't in has gone quiet all at once."],
  ["people are being asked to \"address\" you.", "your mentions are loading slowly. there are a lot of them.", "a document has been compiled. it has headings.",
   "someone is flooding the search results with your name. it isn't burying anything.", "the consensus is still forming. it is forming quickly.", "nobody credentialed has weighed in. nobody needs to."],
  ["the thread has a part two.", "it's trending.", "everyone you know has seen it.",
   "the consensus has reached a verdict.", "the Wired has finished eating the Real. you were in the Real.", "the curse is real. it has stopped being about other people."] ];
let doomLevel = 0, doomTimer = 0;
function setDoom(){
  const live = G && !G.over && !G.endless && G.bossesBeaten<3 && !$("screen-title").classList.contains("active") && !$("screen-avatar").classList.contains("active");
  const lvl = live ? clamp(G.day-6, 0, 3) : 0;
  if(lvl===doomLevel) return;
  doomLevel = lvl;
  for(let i=1;i<=3;i++) document.body.classList.toggle("doom-"+i, lvl===i);
  clearInterval(doomTimer);
  if(lvl>=2 && !META.calm) doomTimer = setInterval(()=>{ // now and then the whole screen tears for a moment
    if(!doomLevel || document.hidden || Math.random() > (doomLevel===3 ? 0.6 : 0.3)) return;
    const a = $("app"); a.classList.add("tear"); setTimeout(()=>a.classList.remove("tear"), 160+Math.random()*160);
  }, 2600);
}
function doomWhisper(){ // something is said in the feed at each dawn and dusk of the last three days
  if(!doomLevel || !G || G.over) return;
  const n = callName(), lines = n && Math.random()<0.6 ? DOOM_NAMED[doomLevel-1](esc(n)) : DOOM_LINES[doomLevel-1];
  mlog("<i class='whisper'>"+lines[Math.floor(Math.random()*lines.length)]+"</i>", "bad");
}
/* Leave the game alone and your character stops standing to attention: she looks about, yawns, and eventually nods off.
   Anything you do wakes her. */
let lastInput = Date.now();
function stirred(){ // any input at all, from anything: she is awake
  lastInput = Date.now();
  const t = $("you-tok"); if(t && t.classList.contains("asleep")){ t.classList.remove("asleep"); const z = t.querySelector(".zzz"); if(z) z.remove(); }
}
for(const ev of ["keydown","pointerdown","pointermove","wheel","touchstart"]) document.addEventListener(ev, stirred, {passive:true, capture:true});
setInterval(()=>{
  const t = $("you-tok"), img = $("you-img");
  if(!t || !img || META.calm || !G || G.over || setupStep || document.hidden || !$("screen-map").classList.contains("active") || !$("modal").classList.contains("hidden")) return;
  const idle = Date.now()-lastInput;
  if(idle>55000){ if(!t.classList.contains("asleep")){ t.classList.add("asleep"); t.insertAdjacentHTML("beforeend", "<span class='zzz'>z<i>z</i><b>z</b></span>"); } return; }
  if(idle>16000){ const a = ["idle-look","idle-yawn","idle-sway"][Math.floor(Math.random()*3)]; img.classList.remove("idle-look","idle-yawn","idle-sway"); void img.offsetWidth; img.classList.add(a); setTimeout(()=>img.classList.remove(a), 2600); }
}, 6000);
function mapFloat(text, cls){ // a line of text that rises off the player's tile
  const t = $("you-tok"), d = document.createElement("div"); d.className = "map-float "+(cls||""); d.textContent = text;
  d.style.left = t.style.left; d.style.top = t.style.top; d.style.width = t.style.width;
  $("map-inner").appendChild(d); setTimeout(()=>d.remove(), 1500);
}
function centerMap(){
  const w = $("map-wrap"), m = $("map-inner"), ts = m.scrollWidth/W;
  if(!ts) return;
  w.scrollTo({ left: m.offsetLeft+(G.px+0.5)*ts-w.clientWidth/2, top: m.offsetTop+(G.py+0.5)*ts-w.clientHeight/2, behavior: camSnap ? "auto" : "smooth" });
  camSnap = false;
}
const MINI = { [T.CHEST]:"#ff79c6", [T.GRAVE]:"#7c8a90", [T.MON]:"#ff5555", [T.ELITE]:"#f1fa8c", [T.SHOP]:"#8be9fd",
  [T.SHRINE]:"#f1fa8c", [T.FIRE]:"#ffb86c", [T.EVENT]:"#bd93f9", [T.GATE]:"#ff5555", [T.FORGE]:"#50fa7b", [T.KEY]:"#f1fa8c", [T.VAULT]:"#ffb86c",
  [T.FOUNTAIN]:"#8be9fd", [T.ONNO]:"#50fa7b", [T.FANG]:"#50fa7b", [T.SCEARPO]:"#ff5555", [T.ALTAR]:"#bd93f9", [T.RIVERGOD]:"#e0263a", [T.ETHCHAN]:"#a6b8ff", [T.TENX]:"#39ff9c", [T.DRBABY]:"#7fd4ff", [T.RIFT]:"#ff2a3d" };
function renderMinimap(){
  const cv = $("minimap"), k = 4, cx = cv.getContext("2d");
  cv.width = W*k; cv.height = H*k;
  for(let y=0;y<H;y++) for(let x=0;x<W;x++){
    if(G.fog[y][x]) continue;
    const t = G.map[y][x];
    cx.fillStyle = t===T.WALL ? "#061014" : "#1d3a44";
    cx.fillRect(x*k, y*k, k, k);
    if(MINI[t]){ cx.fillStyle = MINI[t]; cx.fillRect(x*k+1, y*k+1, k-2, k-2); }
  }
  cx.strokeStyle = "#fff"; cx.lineWidth = 1;
  for(const key of Object.keys(G.pins||{})){ const [x,y] = key.split(",").map(Number); cx.strokeRect(x*k-1.5, y*k-1.5, k+3, k+3); } // pins ring their tile
  cx.fillStyle = "#ff5555"; for(const h of G.hunters) if(!G.fog[h.y][h.x]) cx.fillRect(h.x*k, h.y*k, k, k);
  cx.fillStyle = "#50fa7b"; cx.fillRect(G.px*k-2, G.py*k-2, k+4, k+4);
}
const TOUCH = !window.matchMedia("(hover:hover)").matches;
const T_DESC = { [T.CHEST]:"<b>Chest</b> — mint 1 of 3 relics.", [T.GRAVE]:"<b>Grave</b> — a relic mint, or some $CULT.",
  [T.SHOP]:"<b>Remilio Mart</b> — buy relics, or a patch-up: 25 HP early, 50 from day 5, one per shop. Closes once you've shopped. Prices rise 25% with every boss you beat.", [T.SHRINE]:"<b>Degen Shrine</b> — coin flip: double your bet and mint a relic.",
  [T.FIRE]:"<b>Campfire</b> — at night only: sleep to heal to full and skip to dawn. One use. <i>Terminally Online: heals you, and the night goes on.</i>", [T.EVENT]:"<b>???</b> — something is happening here.",
  [T.FORGE]:"<b>Remilia Jackson</b> — fuses two of the same relic into one slot: normal → gold → diamond. One visit.",
  [T.KEY]:"<b>Key</b> — opens one vault.", [T.VAULT]:"<b>Vault</b> — needs a key. 100 $CULT and a mint of better relics.",
  [T.FOUNTAIN]:"<b>Fountain</b> — throw in $CULT. Give enough, across any fountains, and it gives something back. It won't say how much.",
  [T.ONNO]:"<b>onno</b> — hand over any relic and get a random one of the same tier back. One trade.",
  [T.FANG]:"<b>Charlotte Fang</b> — give two relics of the same tier and one of the two comes back a tier higher. She picks which. One trade.",
  [T.ALTAR]:"<b>Cursed altar</b> — a legendary relic, free, if you accept a curse of your choosing. <b class='bad'>Walking away costs "+150+" $CULT</b>: step up without it and you take the curse.",
  [T.SCEARPO]:"<b>Scearpo</b> — scorched earth policy. Hand him a relic: a coin flip doubles it to the next tier or burns it. One flip.",
  [T.RIVERGOD]:"<b>Rivergod</b> — made the Schizoposters. Sells guns, and nothing else. Nobody else sells guns. <b>At night only.</b>",
  [T.ETHCHAN]:"<b>ETH Chan</b> — for $CULT she strengthens one of your synergies for good: it counts one more relic. One blessing, then she's gone.",
  [T.TENX]:"<b>10x</b> — dev for the Radbros and the Schizoposters. Deposit $CULT and he names a number of Schizoposters to kill before your next boss fight. Do it and you're paid back with interest. Miss and he rugs you.",
  [T.DRBABY]:"<b>Dr. Remilio Baby</b> — a full restore, or one curse lifted, for 250 $CULT or a relic of your choosing. One treatment, then it's his nap time.",
  [T.RIFT]:"<b>Rift</b> — a way down: a fresh maze, deeper and worse. You keep everything you carry." };
function foeLine(def, elite, opts){
  const f = foeInstance(def);
  return "<b>"+def.name+"</b>"+(elite?" · elite":"")+" — "+si("❤️ "+f.hp+" ⚔️ "+f.atk+" 🛡️ "+f.arm+" 💨 "+f.spd)+" · "+oddsText(fightOdds(def, opts))
    + (def.regen ? " · <span class='bad' title='it heals "+Math.round(def.regen*100)+"% of its health every tick. relics that cut healing stop it'>✨ mends itself</span>" : "")
    + (f.adapt ? " · <span class='adapt' title='your build would walk through this, so the timeline raised it. it pays more'>📈 pushed back +"+Math.round(f.adapt*100)+"%</span>" : "");
}
/* Pins: a mark on a tile you mean to come back to. Right-click (or long-press, or P while pointing at it) to
   toggle one; a vault you had no key for and an NPC you left without trading pin themselves. A pin goes when
   whatever was there is gone. */
function pinKey(x,y){ return x+","+y; }
function canPin(x,y){ return !G.fog[y][x] && G.map[y][x]!==T.WALL && G.map[y][x]!==T.EMPTY; }
function setPin(x,y,on){
  G.pins = G.pins || {};
  if(on && canPin(x,y)) G.pins[pinKey(x,y)] = 1; else delete G.pins[pinKey(x,y)];
}
function togglePin(x,y){
  if(!G || G.over) return;
  if(!canPin(x,y)){ $("tile-info").innerHTML = "Nothing here to pin."; return; }
  const on = !(G.pins||{})[pinKey(x,y)];
  setPin(x,y,on); sfx("click"); renderMap();
  $("tile-info").innerHTML = (on ? PIN_SVG+" Pinned: " : "Unpinned: ")+pinName(x,y);
}
function pinName(x,y){
  const t = G.map[y][x], foe = G.foes[x+","+y];
  return foe && (t===T.MON || t===T.ELITE) ? foe.def.name : (T_NAME[t]||"tile");
}
/* Places you have seen and not used up, by kind, with the walk to the nearest. Click one to go there. */
const PLACE_KINDS = [T.RIFT, T.SHOP, T.FIRE, T.FORGE, T.ONNO, T.FANG, T.SCEARPO, T.RIVERGOD, T.ETHCHAN, T.TENX, T.DRBABY, T.FOUNTAIN, T.SHRINE, T.ALTAR, T.VAULT, T.KEY];
function placesHTML(){
  // the walk a click would take (pathTo): through anything in the way when going round is too far, so nothing drops off
  // the list because a foe or a Schizoposter is standing in a corridor. One search from you prices every tile the way
  // pathTo does (a thing or a Schizoposter costs extra to walk through, never to arrive at); the nearest of each kind
  // is then walked out with pathTo itself, so the number shown is the number of steps the click will take
  const cost = {[G.px+","+G.py]:0}, buckets = [[[G.px,G.py]]], found = {};
  for(let c=0; c<buckets.length; c++) for(const [x,y] of buckets[c]||[]){
    if(cost[x+","+y]!==c) continue;
    const here = x===G.px && y===G.py, pass = here ? 0 : (G.map[y][x]!==T.EMPTY ? PATH_COST.thing : 0) + (G.hunters.some(h=>h.x===x&&h.y===y) ? PATH_COST.hunter : 0);
    for(const [dx,dy] of DIRS4){ const nx = x+dx, ny = y+dy, k = nx+","+ny, nc = c+1+pass;
      if(!isFloor(nx,ny) || G.fog[ny][nx] || (cost[k]!=null && cost[k]<=nc)) continue;
      cost[k] = nc; (buckets[nc] = buckets[nc]||[]).push([nx,ny]); } }
  for(let y=0;y<H;y++) for(let x=0;x<W;x++){
    const t = G.map[y][x]; if(G.fog[y][x] || !PLACE_KINDS.includes(t) || (x===G.px && y===G.py)) continue;
    const c = cost[x+","+y]; if(c==null) continue;
    const f = found[t] = found[t] || {n:0, c:1e9, k:""}; f.n++; if(c<f.c){ f.c = c; f.k = x+","+y; }
  }
  for(const t in found){ const [x,y] = found[t].k.split(",").map(Number), path = pathTo(x,y); found[t].d = path ? path.length : found[t].c; }
  const rows = PLACE_KINDS.filter(t=>found[t]).sort((a,b)=>found[a].d-found[b].d);
  if(!rows.length) return "";
  return "<div class='box-h' style='margin-top:10px'>PLACES YOU KNOW</div><div class='places'>"+rows.map(t=>{ const f = found[t];
    const ico = t===T.FORGE ? "<img class='npc' src='"+localFile(REMILIA_LOGO)+"' alt=''>" : NPC_ART[t] ? "<img class='npc' src='"+localFile(NPC_ART[t])+"' alt=''>" : POI_SVG[t] || "";
    return "<div class='obj place' data-pin='"+f.k+"' title='walk to the nearest'><i>"+ico+"</i><span>"+T_NAME[t]+(f.n>1 ? " <small>×"+f.n+"</small>" : "")+"</span><em>"+f.d+" step"+(f.d===1?"":"s")+"</em></div>"; }).join("")+"</div>";
}
function pinsHTML(){
  const pins = Object.keys(G.pins||{}); if(!pins.length) return "";
  return "<div class='box-h' style='margin-top:10px'>PINS</div>"+pins.map(k=>{ const [x,y] = k.split(",").map(Number), path = x===G.px && y===G.py ? [] : pathTo(x,y), d = path ? path.length : null; // the steps the walk there will take
    return "<div class='obj pin' data-pin='"+k+"' title='walk there'><i>"+PIN_SVG+"</i><span>"+pinName(x,y)+"</span><em>"+(d==null ? "?" : d+" steps")+"</em></div>"; }).join("");
}
function tileInfo(x,y){
  if(G.fog[y][x]) return "Unexplored.";
  if(G.map[y][x]===T.WALL) return "A wall.";
  if(G.hunters.some(h=>h.x===x&&h.y===y)) return foeLine(ENEMIES.find(e=>e.tier==="hunter"), false, {})+" · hunting you";
  if(x===G.px && y===G.py) return "📍 "+DISTRICTS[districtAt(x,y)].name+" — "+DISTRICTS[districtAt(x,y)].rule+" · "+(TOUCH ? "tap a foe once to scout it" : "hover a tile to scout it, click any explored tile to walk there");
  const t = G.map[y][x], foe = G.foes[x+","+y];
  if(foe && (t===T.MON || t===T.ELITE)) return foeLine(foe.def, t===T.ELITE, {elite:t===T.ELITE});
  if(t===T.GATE) return G.bossUnlocked<0 ? "<b>Boss gate</b> — sealed until a boss day." : foeLine(runBoss(G.bossUnlocked), false, {boss:runBoss(G.bossUnlocked)});
  if(t===T.EMPTY && G.seed && !G.seedDug && x===G.seed[0] && y===G.seed[1]) return G.seedKnown ? "<b>⛏️ The seed phrase is buried here.</b>" : "The ground looks disturbed here…";
  return T_DESC[t] || DISTRICTS[districtAt(x,y)].name+" district.";
}
function show(id){
  document.querySelectorAll(".screen").forEach(s=>s.classList.remove("active"));
  $(id).classList.add("active");
  if(id==="screen-title" || id==="screen-avatar") delete document.body.dataset.phase; // the day and night grade belongs to a run
  if(id!=="screen-combat") document.body.classList.remove("bossfight"); // and comes back once a boss fight is left
  document.body.classList.toggle("on-title", id==="screen-title");
  setTimeout(setDoom, 0);
  if(id==="screen-map") camSnap = true; // a hidden screen loses its scroll position: jump, don't glide
  window.scrollTo(0,0); $(id).scrollTop = 0; // the home screen scrolls in its own box past phone width
  if(id==="screen-avatar") navBegin = true;
  navRefresh();
}

/* THE CANCEL IS COMING — engine part 2: movement, time, encounters */
/* Everything a move triggers (ambush, tile, nightfall, boss) goes through G.queue so only
   one modal or fight is ever on screen; pump() runs the next one when the map is idle. */
function busy(){
  return !$("modal").classList.contains("hidden") || !$("screen-map").classList.contains("active");
}
function pump(){
  if(!G || G.over) return;
  while(G.queue.length && !busy()) G.queue.shift()();
  if(!busy()){ checkObjectives(); renderMap(); saveRun(); if(travelGoal && !travelTimer) travelTimer = setTimeout(walkOn, 260); } // a walk interrupted along the way carries on
}
/* Side objectives. true = done, false = can no longer be done, undefined = still open. */
const OBJ_TEST = {
  elite_early: ()=> G.flags.eliteEarly ? true : G.day>=3 ? false : undefined,
  gate_boss:   ()=> G.flags.gateBoss || undefined,
  no_rest:     ()=> G.flags.rested ? false : G.day>=4 ? true : undefined,
  full_slots:  ()=> G.relics.length>=G.maxSlots || undefined,
  fuse:        ()=> G.flags.fused || undefined,
  vault:       ()=> G.flags.vault || undefined,
  night_wins:  ()=> (G.flags.nightWins||0)>=3 || undefined,
  synergy:     ()=> setRows(G.relics).some(r=>r.on.length) || undefined,
  rich:        ()=> G.cult>=400 || undefined,
  explorer:    ()=> G.tilesSeen>=260 || undefined,
  slayer:      ()=> G.kills>=10 || undefined,
  seed:        ()=> G.seedDug || undefined,
};
function checkObjectives(){
  for(const o of (G.objectives||[])){
    if(o.state) continue;
    const def = OBJECTIVES.find(x=>x.id===o.id), r = OBJ_TEST[o.id]();
    if(r===true){
      o.state = "done"; G.cult += def.cult; sfx("fanfare"); burst("🎯✨");
      mlog("🎯 <b>Objective done:</b> "+def.text+". <b>+"+def.cult+" $CULT</b> now, +25 DRIP at the end.", "gold");
      mapFloat("🎯 +"+def.cult, "loot");
    } else if(r===false){ o.state = "failed"; mlog("🎯 Objective lost: "+def.text+".", ""); }
  }
}
function objectivesHTML(){
  return (G.objectives||[]).map(o=>{ const def = OBJECTIVES.find(x=>x.id===o.id);
    return "<div class='obj "+(o.state||"")+"'><i>"+(o.state==="done"?"✓":o.state==="failed"?"✕":"○")+"</i><span>"+def.text+"</span><em>+"+def.cult+"</em></div>"; }).join("");
}
function tryMove(x,y){
  if(!G || G.over || setupStep || busy() || G.queue.length) return;
  if(x<0||y<0||x>=W||y>=H) return;
  if(Math.abs(x-G.px)+Math.abs(y-G.py)!==1) return;
  if(G.fog[y][x] || !isFloor(x,y)) return;
  const was = districtAt(G.px,G.py);
  if(x!==G.px) youLeft = x<G.px; // she looks the way she walks; a step up or down keeps the way she was looking
  G.px=x; G.py=y; G.sel="";
  if(districtAt(x,y)!==was){ const dd = DISTRICTS[districtAt(x,y)]; // a line across the screen: where you are now, and the rule it bends
    splash("<span style='color:"+dd.color+"'>"+dd.name+"</span><small>"+dd.rule+"</small>", "district"); }
  if(districtAt(x,y)!==was && (G.stats.sets.grass||0)>=2 && G.stats.hp<G.stats.maxhp){ const h = Math.min(4, G.stats.maxhp-G.stats.hp); G.stats.hp += h; mapFloat("🌿 +"+h, "loot"); }
  sfx("step");
  updateFog();
  // hunter collision
  const h = G.hunters.findIndex(h=>h.x===x&&h.y===y);
  if(h>=0){ G.hunters.splice(h,1); G.queue.push(fightJob(()=>ambush("You walk straight into a Schizoposter!"))); }
  { const t = G.map[y][x], job = ()=>enterTile(t); G.queue.push(t===T.MON || t===T.ELITE ? fightJob(job) : job); }
  advanceTime();
  renderMap();
  pump();
}
/* click any explored tile to walk there. The route goes through whatever is in the way (a shop, a foe, a Schizoposter)
   if going round would be too far: each thing on the way happens as you reach it, and once it is dealt with the walk
   carries on. A new night, or a step that doesn't go where it should, ends the walk. */
const PATH_COST = { thing:6, hunter:10 }; // extra steps a detour may take to keep clear of something on the tile, or of a Schizoposter
let travelTimer = null, travelGoal = null;
function stopTravel(){ clearTimeout(travelTimer); travelTimer = null; travelGoal = null; }
function pathTo(tx, ty){
  if(G.fog[ty][tx] || !isFloor(tx,ty)) return null;
  const from = G.px+","+G.py, cost = {[from]:0}, prev = {[from]:null}, buckets = [[[G.px,G.py]]];
  for(let c=0; c<buckets.length; c++) for(const [x,y] of buckets[c]||[]){
    const k = x+","+y;
    if(cost[k]!==c) continue; // reached cheaper another way
    if(x===tx && y===ty){
      const path = []; let p = [x,y];
      while(prev[p[0]+","+p[1]]){ path.unshift(p); p = prev[p[0]+","+p[1]]; }
      return path;
    }
    for(const [dx,dy] of DIRS4){
      const nx=x+dx, ny=y+dy, nk=nx+","+ny;
      if(!isFloor(nx,ny) || G.fog[ny][nx]) continue;
      const end = nx===tx && ny===ty; // the destination itself costs no more than a step
      const nc = c + 1 + (end ? 0 : (G.map[ny][nx]!==T.EMPTY ? PATH_COST.thing : 0) + (G.hunters.some(h=>h.x===nx&&h.y===ny) ? PATH_COST.hunter : 0));
      if(cost[nk]!=null && cost[nk]<=nc) continue;
      cost[nk] = nc; prev[nk] = [x,y]; (buckets[nc] = buckets[nc]||[]).push([nx,ny]);
    }
  }
  return null;
}
function travelTo(tx, ty){
  if(!G || G.over || busy() || G.queue.length) return;
  const path = pathTo(tx,ty);
  if(!path){ $("tile-info").innerHTML = "<span class='bad'>No way there through what you've explored.</span>"; sfx("bad"); return; } // say so, rather than nothing happening
  if(!path.length) return;
  travelGoal = { x:tx, y:ty, when:G.day+G.phase };
  walkOn();
}
function walkOn(){ // one step toward travelGoal, worked out afresh from where you stand: the Schizoposters have moved, and what you passed is gone
  travelTimer = null;
  const g = travelGoal;
  if(!g || !G || G.over) return stopTravel();
  if(busy() || G.queue.length) return; // something on the way is being dealt with: pump() picks the walk back up
  if(G.day+G.phase!==g.when || (G.px===g.x && G.py===g.y)) return stopTravel();
  const path = pathTo(g.x, g.y);
  if(!path || !path.length) return stopTravel();
  const [nx,ny] = path[0];
  tryMove(nx,ny);
  if(G.px!==nx || G.py!==ny) return stopTravel();
  if(!busy() && !G.queue.length && travelGoal){ clearTimeout(travelTimer); travelTimer = setTimeout(walkOn, 110); } // tryMove's pump() may have queued one already
}
function advanceTime(){
  G.movesLeft--;
  if(G.phase==="night" && hasRelic("hikki_hoodie") && G.stats.hp<G.stats.maxhp){ G.stats.hp = Math.min(G.stats.maxhp, G.stats.hp+tm("hikki_hoodie")); pulseRelic("hikki_hoodie"); }
  // hunters stalk at night
  if(G.phase==="night" && [G.movesLeft%2===0, G.movesLeft%3!==0, G.movesLeft%4!==0][nightTier()]){ // every 2nd step, then 2 of every 3, then 3 of every 4
    const dist = walkDist(G.px,G.py);
    for(const h of [...G.hunters]){
      // one step along the shortest way through the maze
      const step = DIRS4.map(([dx,dy])=>[h.x+dx,h.y+dy]).filter(([x,y])=>dist[x+","+y]!=null)
        .sort((a,b)=>dist[a[0]+","+a[1]]-dist[b[0]+","+b[1]])[0];
      if(step){ h.x=step[0]; h.y=step[1]; }
      if(h.x===G.px && h.y===G.py){
        G.hunters = G.hunters.filter(k=>k!==h);
        G.queue.push(fightJob(()=>ambush("A Schizoposter runs you down!")));
      }
    }
  }
  if(G.movesLeft<=0) G.queue.push(endPhase);
}
/* A queued job that is a fight. One step can set off more than one (two Schizoposters closing in at once, or one
   standing on a foe's tile): a won fight doesn't move on by itself while another is waiting, so they aren't seen as one. */
const fightJob = fn => (fn.fight = true, fn);
const fightQueued = () => !!(G && G.queue.some(f=>f.fight));
function ambush(msg){
  mlog(msg, "bad");
  startCombat(foeInstance(ENEMIES.find(e=>e.tier==="hunter")), {label:"AMBUSH"});
}
function endPhase(){
  if(G.endless){
    if(G.tenx && G.tenx.until && G.day>=G.tenx.until) tenxRug(); // the night his position ran to is over
    G.day++; G.nightPts = (G.nightPts||0) + ENDLESS.pts.night*depthOf(); // banked at the depth it was reached
    dawnDue(); startNight(); // no dawn down here: the next night starts where this one ended
    if(BOSS_DAYS.includes(G.day)) endlessTribute();
    endlessAch();
    return;
  }
  if(G.phase==="day") return startNight();
  if(G.bossUnlocked>=0) return bossArrives(); // you didn't go to it, so it comes to you
  G.day++; startDay();
}
/* The endless achievements: how many Schizoposters (this run, and in every endless run), how many nights, how deep. */
const E_KILLS = [[25,"e_kills25"],[100,"e_kills100"],[250,"e_kills250"]], E_TOTAL = [[500,"e_total500"],[1000,"e_total1000"]];
function endlessKill(){
  if(!G.endless) return;
  META.endlessKills = (META.endlessKills||0)+1; saveMeta();
  for(const [n,id] of E_KILLS) if(G.fudKills>=n) achieve(id);
  for(const [n,id] of E_TOTAL) if(META.endlessKills>=n) achieve(id);
  if(G.hunters.length >= ENDLESS.cap-1) achieve("e_dogpile"); // the one you just beat had left the trail to fight you
}
function endlessAch(){ // as each night starts, and on the way down a rift
  if(!G.endless) return;
  if(G.day>=15) achieve("e_night15");
  if(G.day>=25) achieve("e_night25");
  if(G.day>=9 && !G.flags.rested) achieve("e_norest");
  if(depthOf()>=3){ achieve("e_depth3"); if(G.day<6) achieve("e_speedrun"); }
  if(depthOf()>=6) achieve("e_depth6");
}
/* endless has no bosses, so the nights they would come on pay what beating one does: a relic slot and a tribute mint.
   Nights 3, 6 and 9, like the timeline; after that the build is what you made it. */
function endlessTribute(){
  G.maxSlots++; recalcStats();
  mlog("🎁 <b>Night "+G.day+" pays tribute.</b> +1 relic slot"+(G.day>=BOSS_DAYS[2] ? ", the last one down here." : "."), "gold");
  renderMap();
  G.queue.unshift(()=>openDraft("The night yields tribute.", richRoll));
}
function startDay(){
  if(G.hunters.length && !META.calm && !matchMedia("(prefers-reduced-motion:reduce)").matches) $("map-inner").querySelectorAll(".hunter-tok,.hunter-eyes").forEach(el=>{ // the light finds them and they go
    el.classList.add("flee"); el.style.animationDelay = Math.round(Math.random()*240)+"ms"; setTimeout(()=>el.remove(), 1300); });
  G.phase="day"; G.movesLeft=dayMoves(); G.hunters=[];
  mlog("☀️ <b>DAY "+G.day+"</b> dawns over the timeline.", "gold");
  dawnDue();
  if(G.day>=9) achieve("day9");
  const bi = BOSS_DAYS.indexOf(G.day);
  if(bi>=0 && bi>=G.bossesBeaten){ // one you already beat early doesn't come
    const b = runBoss(bi);
    G.bossUnlocked = bi;
    mlog("⚠️ <b>"+b.name+" IS COMING.</b> "+b.intro+(callName() ? " It has <b>"+esc(callName())+"</b>'s name on it." : "")+"<br><i>"+b.mechanic+"</i>", "bad");
    sfx("boss"); quake(); splash("⚠️ "+b.name+"<small>is coming</small>", "boss");
  } else splash("☀️ DAY "+G.day, "day");
  showBanner();
  renderMap();
  doomWhisper();
}
function dawnDue(){ // what happens as a day begins: in endless, as each new night does
  if(G.curses && G.curses.dawn && G.stats.hp>1){ // the altar's price
    const d = Math.min(G.curses.dawn, G.stats.hp-1); G.stats.hp -= d;
    mlog("🩸 The curse takes its due: <b>−"+d+" HP</b>.", "bad");
  }
  recalcStats(); // some relics only work in the dark, and some grow with the map
  if(hasRelic("sleepyhead") && G.stats.hp<G.stats.maxhp){ const h = Math.min(G.stats.maxhp-G.stats.hp, Math.round(8*tm("sleepyhead"))); G.stats.hp += h; mlog("😴 Sleepyhead: you slept anyway. <b>+"+h+" HP</b>.", "good"); pulseRelic("sleepyhead"); }
  if(hasRelic("sandwich") && G.stats.hp < G.stats.maxhp/2){
    G.stats.hp = G.stats.maxhp; mlog("🥪 <b>Sandwich.</b> Eaten for breakfast: back to full health.", "good"); pulseRelic("sandwich");
    if((G.stats.sets.food||0)>=3 && rnd()<0.4) mlog("🥪 Half of it is still there.", "good");
    else { dropRelicAt(G.relics.indexOf("sandwich")); recalcStats(); if((G.flags.meals = (G.flags.meals||0)+1) >= 2) achieve("meals"); mlog("🍴 The <b>Sandwich</b> is gone. The slot is free again.", "gold"); setTimeout(()=>mapFloat("🥪 eaten: full health", "loot"), 600); }
  }
}
function showBanner(){
  const bb = $("boss-banner"), b = runBoss(G.bossUnlocked);
  bb.classList.toggle("hidden", !b);
  if(b) bb.innerHTML = "⚠️ "+b.name+" IS COMING<small>"+b.mechanic+"<br>face it at the ⛩️ gate — or it finds you at dawn</small>";
}
const huntersOn = day => G.endless ? endlessWave(day) : Math.max(1, (day<2 ? 1 : day<4 ? 2 : 3) + (G.heat>=3 ? 1 : 0) + (nightTier()>=2 ? 1 : 0) - ((G.perks||{}).night||0)); // how many Schizoposters a night sends
// endless: two on the first night and one more every second night, more the deeper you are, and the ones still out keep coming
const endlessWave = day => Math.min(Math.max(1, 2 + Math.floor((day-1)/2) + (depthOf()-1) - ((G.perks||{}).night||0)), Math.max(0, ENDLESS.cap - G.hunters.length));
function startNight(){
  G.phase="night"; G.movesLeft=nightMoves();
  recalcStats();
  if(G.endless){
    const out = G.hunters.length;
    mlog("📡 <b>NIGHT "+G.day+"</b>"+(depthOf()>1 ? " · depth "+depthOf() : "")+". "+["They're out there.", "They're bolder now: tougher, and quicker.", "They're everywhere, and they are fast."][nightTier()]
      +(out ? " <b>"+out+"</b> still on your trail." : ""), "bad");
    if(G.day===ENDLESS.press.from+1) mlog("📈 <b>The night stops being a slope.</b> From here every night is "+Math.round(ENDLESS.press.rate*100)+"% worse than the last, and it compounds. Nothing down here pays more for it.", "bad");
    else if(G.day>ENDLESS.press.from+1 && (G.day-ENDLESS.press.from)%10===0) mlog("📈 They are <b>"+pressText()+"</b> what they were on night "+ENDLESS.press.from+".", "bad");
    splash("NIGHT "+G.day+"<small>"+NIGHT.mood[nightTier()]+"</small>", "night");
  } else {
    mlog("<b>NIGHT falls.</b> "+["Schizoposters are hunting.", "The schizoposters are bolder tonight: tougher, and quicker.", "The schizoposters are everywhere, and they are fast."][nightTier()]+" Find a campfire.", "bad");
    splash("NIGHT FALLS<small>"+NIGHT.mood[nightTier()]+"</small>", "night");
    setTimeout(doomWhisper, 50);
  }
  sfx("night");
  // they come out of the maze a little way off: close enough to matter, far enough to see coming
  const dist = walkDist(G.px,G.py);
  const spots = shuffle(Object.keys(dist).filter(k=>dist[k]>=7 && dist[k]<=14 && !G.hunters.some(h=>h.x+","+h.y===k)));
  for(const k of spots.slice(0, huntersOn(G.day))){ const [x,y]=k.split(",").map(Number); G.hunters.push({x,y}); }
  renderMap();
}
function clearTile(){ // what was here leaves a mark on the ground
  const t = G.map[G.py][G.px];
  if(t!==T.EMPTY){ G.marks = G.marks||{}; G.marks[G.px+","+G.py] = t; }
  G.map[G.py][G.px]=T.EMPTY;
}

/* ---------- encounters ---------- */
function enterTile(t){
  if(t===T.EMPTY && G.seed && !G.seedDug && G.px===G.seed[0] && G.py===G.seed[1]){
    G.seedDug = true; G.cult += 120; achieve("seed");
    mlog("⛏️ You dig where the ground looks disturbed… <b>a seed phrase.</b> The wallet is real. <b>+120 $CULT.</b>", "gold");
    sfx("fanfare"); burst("⛏️💎✨");
    return;
  }
  switch(t){
    case T.CHEST: { clearTile(); const n = (districtAt(G.px,G.py)===0 ? 4 : 3) + ((G.perks||{}).chest||0); openDraft("You crack open a chest.", n>3 ? ()=>rollRelics(n) : null); break; }
    case T.GRAVE:
      clearTile();
      if(rnd()<0.55) openDraft("You scavenge the grave of a past milady.");
      else { const c=randi(40,90); G.cult+=c; mlog("Found <b>"+c+" $CULT</b> in a grave.", "gold"); }
      break;
    case T.MON: case T.ELITE: {
      const foe = G.foes[G.px+","+G.py];
      clearTile(); startCombat(foeInstance(foe.def), {elite:t===T.ELITE, portrait:foeArt(foe)});
      break;
    }
    case T.EVENT: openEvent(); break;
    case T.FORGE: openForge(); break;
    case T.FOUNTAIN: openFountain(); break;
    case T.ONNO: openOnno(); break;
    case T.FANG: openFang(); break;
    case T.SCEARPO: openScearpo(); break;
    case T.RIVERGOD: openRivergod(); break;
    case T.ETHCHAN: openEthChan(); break;
    case T.TENX: openTenx(); break;
    case T.DRBABY: openDrBaby(); break;
    case T.ALTAR: openAltar(); break;
    case T.KEY: clearTile(); G.keys = (G.keys||0)+1; sfx("coin"); mapFloat("🗝️ +1", "loot"); mlog("🗝️ You pocket a <b>key</b>. Somewhere in the maze a vault is waiting.", "gold"); break;
    case T.VAULT:
      if(!G.keys){ mlog("🔐 A vault door. It wants a <b>key</b>, and you don't have one. 📌 Pinned.", "bad"); setPin(G.px, G.py, true); break; }
      { const pay = (G.perks||{}).vault || 100;
        G.keys--; clearTile(); G.cult += pay; G.flags.vault = true; achieve("vault"); sfx("fanfare"); burst("🔐💎✨");
        mlog("🔐 The key turns. <b>+"+pay+" $CULT</b>, and something better than usual.", "gold"); }
      openDraft("The vault opens.", richRoll);
      break;
    case T.RIFT: openRift(); break;
    case T.SHOP: openShop(); break;
    case T.SHRINE: openShrine(); break;
    case T.FIRE: openFire(); break;
    case T.GATE:
      if(G.bossUnlocked<0){ mlog("The gate is sealed. Something is coming…", "bad"); }
      else openBossGate();
      break;
  }
}
/* Foes grow every day, and faster late: +10% HP and ATK per day plus a little more each day after that (about
   +22% on day 3, +65% on day 6, x2.2 on day 9), a point of ARM every three days, and they pay out more $CULT to
   match. Bosses grow +8.5% per day. */
let BOSS_ATK_PER_DAY = 0.085;
/* The timeline pushes back. When a build would beat an elite, a hunter or a boss nearly every time, it meets a
   tougher version: the game finds how much stronger the foe would need to be for the fight to be in doubt, and
   raises it by about two thirds of that (so a better build still has better odds, just never a free pass). There is a limit
   (+75% on an elite or hunter, +60% on a boss), it only applies to builds that win with health to spare,
   ordinary monsters are left alone, nothing is raised before the first boss falls, and a raised foe pays more. */
const ADAPT = { step:0.1, foe:1.1, boss:0.9, share:0.68, win:0.9, hpLeft:0.38, trials:14, pay:0.5 };
let adaptCache = {};
function adaptLevel(def){
  if(!G || !G.stats) return 0;
  const boss = BOSSES.find(b=>b.id===def.id) || null, s = G.stats;
  if(!boss && def.tier!=="elite" && def.tier!=="hunter") return 0;
  if(!G.bossesBeaten && !(G.endless && G.day>BOSS_DAYS[2])) return 0; // not until the first boss is down: the opening days are for finding your feet. In endless, once the tributes are paid
  const key = [def.id, G.day, G.phase, G.heat, G.relics.join(), (G.tiers||[]).join(), s.maxhp, s.atk, s.arm, s.spd, Math.round(s.crit), Math.round(s.dodge), Math.min(10,G.kills), G.bossesBeaten, Math.min(8,Math.floor(G.cult/40)), G.calling||0, G.calls||0].join("|");
  if(key in adaptCache) return adaptCache[key];
  const keepSeed = SEED, hp = s.hp, base = foeBase(def), cap = boss ? ADAPT.boss : ADAPT.foe;
  let need = 0;
  SEED = seedFrom("adapt|"+key); s.hp = s.maxhp; // judged on the build at full health, not on how hurt you are right now. Its own dice, seeded by the state it judges: the same build asks the same question and gets the same answer, so a boss can't change between its dialog and its fight
  try{
    for(; need < cap-1e-9; need = Math.round((need+ADAPT.step)*100)/100){ // how much tougher before the fight is in doubt
      const foe = raised(base, need); let wins = 0, left = 0;
      for(let i=0; i<ADAPT.trials; i++){ const F = trialFight(foe, boss ? {boss} : {}); if(F.win){ wins++; left += Math.max(0, F.you.hp); } }
      if(wins < ADAPT.trials*ADAPT.win || left/Math.max(1,wins) < s.maxhp*ADAPT.hpLeft) break;
    }
  } finally { SEED = keepSeed; s.hp = hp; }
  return adaptCache[key] = Math.round(need*ADAPT.share*20)/20; // to the nearest 5%
}
const raised = (f, lvl) => !lvl ? f : { ...f, hp:Math.round(f.hp*(1+lvl)), maxhp:Math.round(f.hp*(1+lvl)), atk:Math.round(f.atk*(1+lvl)),
  cult:f.cult.map(c=>Math.round(c*(1+lvl*ADAPT.pay))), adapt:lvl };
function foeInstance(def){ return raised(foeBase(def), adaptLevel(def)); }
/* The night gets worse every time a boss falls: the hunters come back tougher, quicker and in greater number. */
const NIGHT = { power:0.35, names:["Schizoposter","Unhinged Schizoposter","Terminal Schizoposter","Terminal Schizoposter"],
  mood:["the schizoposters are hunting", "they are bolder tonight", "they are everywhere, and they are fast"] };
const nightTier = () => !G ? 0 : G.endless ? clamp(Math.floor((G.day-1)/3) + depthOf()-1, 0, 2) : clamp(G.bossesBeaten || 0, 0, 2); // endless: worse every third night, and with every depth
const CALL = { boss:0.2, day:0.05, world:0.08 }; // per boss called out early: that boss, per day early, and everything afterward
function foeBase(def){
  if(def.tier==="hunter" && nightTier() && !def.night){ // a hunter, raised for the bosses already beaten, then grown by the day like anything else
    const t = nightTier();
    return foeBase({ ...def, night:t, name:NIGHT.names[t], hp:Math.round(def.hp*(1+NIGHT.power*t)), atk:Math.round(def.atk*(1+NIGHT.power*t)), arm:def.arm+t, spd:def.spd+t,
      cult:def.cult.map(c=>Math.round(c*(1+0.3*t))) });
  }
  const boss = BOSSES.some(b=>b.id===def.id), d = G.day-1;
  const lvl = boss ? 1 + d*0.085 : 1 + d*0.1 + d*d*0.006;
  // rushing has a price: every boss called out early leaves the whole timeline tougher, and the boss being called
  // out is tougher again, by how many have been called and by how many days early this one is
  const ck = tribeIs("harajuku") ? 0.5 : 1; // ACCELERATIONIST: rushing costs half
  const rush = (1 + CALL.world*ck*(G.calls||0)) * (boss && G.calling ? 1 + ck*(CALL.boss*((G.calls||0)+1) + CALL.day*G.calling) : 1);
  const deep = 1 + ENDLESS.deep*(depthOf()-1); // endless: every maze down is worse
  const press = pressOf(), pd = Math.min(d, ENDLESS.press.from-1), pay = G.endless ? 1 + pd*0.1 + pd*pd*0.006 : lvl; // endless, past press.from: compounding, and the pay stops climbing
  const hpx = lvl * rush * deep * press * (boss ? (G.heat>=4?1.2:1) : (G.heat>=1?1.15:1));
  const atx = (boss ? 1 + d*BOSS_ATK_PER_DAY : lvl) * rush * deep * press * (boss && G.heat>=4 ? 1.2 : 1);
  return { ...def, hp:Math.round(def.hp*hpx), maxhp:Math.round(def.hp*hpx),
    atk:Math.round(def.atk*atx), arm:def.arm + (boss ? 0 : Math.floor(d/3)), spd:def.spd, lck:def.lck,
    cult:def.cult.map(c=>Math.round(c*pay*deep)) };
}

/* ---------- relic mint ---------- */
function relicExtras(r, preview){ // what taking r would do: stat changes and set progress, or what a duplicate is for
  if(preview && hasRelic(r.id)){ // a copy stacks with the one you hold
    const d = statDelta(r), worth = tm(r.id);
    return "<div class='delta'>"+(d || "<i class='up'>its numbers ×"+(worth+1)+(worth>1 ? " (now ×"+worth+")" : "")+"</i>")+"</div>"
      + "<div class='sets'><i style='--sc:#50fa7b'>stacks with yours</i><i style='--sc:#50fa7b'>takes a slot until fused</i></div>";
  }
  return (preview ? "<div class='delta'>"+statDelta(r)+"</div>" : "")+setChips(r, preview);
}
function relicCard(r, attr, delta, tier){ // tier: when the card stands for a relic you hold, that item's tier
  const spent = tier && !delta && /data-j=/.test(attr) && isSpent(r.id); if(spent) r = shown(r); // only the copy in your slots, not one being offered
  const rar = rarity(r);
  return "<div class='card "+rar+" "+tierCls(tier)+(spent?" corrupt":"")+"' data-rid='"+r.id+"' data-tier='"+(tier||1)+"' "+attr+">"+(rar!=="common"?"<em>"+rar+"</em>":"")+"<img"+(spent?" class='corrupt'":"")+" src='"+ICONS[r.id]+"' alt=''><b>"+r.name+tierLabel(tier||1)+"</b><span>"+relicText(r, TIERS[tier||1].mult)+"</span>"
    + relicExtras(r, delta)+(META.seen[r.id] ? (delta && hasRelic(r.id) ? "<u class='dup'>stacks</u>" : "") : "<u>new!</u>")+"</div>";
}
function setChips(r, preview){ // which sets a relic feeds, and whether taking it would switch a tier on
  const n = setCounts(G.relics.filter(id=>id!==r.id));
  return "<div class='sets'>"+r.set.map(k=>{
    const t = SETS.find(x=>x.id===k), c = (n[k]||0)+1, hit = t.tiers.find(([q])=>q===c), next = t.tiers.find(([q])=>c<q);
    return "<i style='--sc:"+t.color+"'"+(preview && hit ? " class='hit' title='"+hit[1]+"'" : "")+">"+setIco(t)+" "+t.name
      + (preview ? " "+c+(hit ? " ✓" : next ? "/"+next[0] : "") : "")+"</i>"
      + (preview && hit ? "<span class='syn-hit'>"+hit[1]+"</span>" : "");
  }).join("")+"</div>";
}
/* A short diary of the run, one entry a day, for the strip on the summary screen. */
function jot(k, v){
  if(!G || G.setup) return;
  const j = G.journal = G.journal || {}, d = j[G.day] = j[G.day] || {};
  if(k==="relic") (d.relics = d.relics||[]).push(v); else if(k==="kill") d.kills = (d.kills||0)+1; else d[k] = v;
}
function gotRelic(r){ jot("relic", r.id); discover(r.id); sfx("relic"); burst(rarity(r)==="common" ? "✨" : "✨💖🌸"); flyRelic(r.id); }
function flyRelic(id){ // the relic leaps from the middle of the screen onto your Milady
  if(META.calm) return;
  const to = $("hud-avatar").getBoundingClientRect();
  if(!to.width) return;
  const im = document.createElement("img"); im.className = "fly-relic "+tierClass(id); im.src = ICONS[id]; im.alt = "";
  document.body.appendChild(im);
  const sx = innerWidth/2-48, sy = innerHeight/2-48, ex = to.left+to.width/2-48, ey = to.top+to.height/2-48;
  const a = im.animate([
    { transform:"translate("+sx+"px,"+sy+"px) scale(.4) rotate(-20deg)", opacity:0 },
    { transform:"translate("+sx+"px,"+(sy-36)+"px) scale(2) rotate(8deg)", opacity:1, offset:0.3 },
    { transform:"translate("+sx+"px,"+(sy-36)+"px) scale(1.8) rotate(-4deg)", opacity:1, offset:0.5 },
    { transform:"translate("+ex+"px,"+ey+"px) scale(.3) rotate(360deg)", opacity:0.9 },
  ], { duration:900, easing:"cubic-bezier(.5,0,.3,1)" });
  a.onfinish = ()=>{ im.remove(); const h = $("hud-avatar"); h.classList.remove("equip"); void h.offsetWidth; h.classList.add("equip"); };
}
function dropRelic(id){ // the relic you let go of slips off your Milady, greys out and falls away, as the new one flies in
  sfx("drop");
  if(META.calm) return;
  const at = $("hud-avatar").getBoundingClientRect();
  if(!at.width) return;
  const im = document.createElement("img"); im.className = "fly-relic drop-relic"; im.src = ICONS[id]; im.alt = "";
  document.body.appendChild(im);
  const x = at.left+at.width/2-48, y = at.top+at.height/2-48;
  const a = im.animate([
    { transform:"translate("+x+"px,"+y+"px) scale(.5)", opacity:1, filter:"none" },
    { transform:"translate("+(x+6)+"px,"+(y-10)+"px) scale(.8) rotate(-8deg)", opacity:1, filter:"none", offset:0.18 },
    { transform:"translate("+(x-4)+"px,"+(y-6)+"px) scale(.8) rotate(6deg)", opacity:1, filter:"grayscale(1) brightness(.8)", offset:0.32 },
    { transform:"translate("+(x+28)+"px,"+(y+150)+"px) scale(.55) rotate(70deg)", opacity:0, filter:"grayscale(1) brightness(.4) blur(1px)" },
  ], { duration:800, easing:"cubic-bezier(.5,0,.8,.4)" });
  a.onfinish = ()=>im.remove();
}
/* Equip r, asking which relic to drop when slots are full. onDone(dropped) / onBack(). */
/* What swapping the relic in slot j for r would do: the change to each stat, and any synergies it switches off or on. */
function swapEffect(r, j){
  const was = G.stats, relics = G.relics.slice(), tiers = G.tiers.slice(), on = l => setRows(l).filter(x=>x.on.length);
  const before = on(G.relics).map(x=>[x.t.id, x.on.length]);
  G.relics[j] = r.id; G.tiers[j] = 1;
  const now = computeStats(G.relics), after = on(G.relics).map(x=>[x.t.id, x.on.length]);
  G.relics = relics; G.tiers = tiers;
  const lvl = (l, id) => (l.find(x=>x[0]===id)||[0,0])[1], name = id => { const t = SETS.find(x=>x.id===id); return t.icon+" "+t.name; };
  const delta = [["maxhp","HP"],["atk","ATK"],["arm","ARM"],["spd","SPD"],["crit","% crit"],["dodge","% dodge"]].map(([k,label])=>{
    const d = Math.round(now[k]-was[k]);
    return d ? "<i class='"+(d>0?"up":"down")+"'>"+(d>0?"+":"−")+Math.abs(d)+(label[0]==="%"?label:" "+label)+"</i>" : "";
  }).join("");
  return { delta, lost: before.filter(([id,n])=>lvl(after,id)<n).map(([id])=>name(id)), gained: after.filter(([id,n])=>lvl(before,id)<n).map(([id])=>name(id)) };
}
function acquireRelic(r, onDone, onBack){
  if(G.relics.length < G.maxSlots){ addRelic(r.id); recalcStats(); gotRelic(r); return onDone(null); }
  // the relic coming in, then every relic you hold with what dropping it for the new one would do to the build
  let h = "<h2>SLOTS FULL — DROP ONE</h2><div class='incoming'><u>to make room for</u>"+relicCard(r, "", false, 1)+"</div>"
    + "<div class='note'>each relic below shows what your build gains or loses if you swap it for "+r.name+"</div><div class='draft-cards drop-cards'>";
  G.relics.forEach((id,j)=>{
    const e = swapEffect(r, j);
    const held = relicById(id);
    h += relicCard(held, "data-j='"+j+"'", false, tierAt(j)).replace(setChips(held, false), setChips(held, true)).replace(/<\/div>$/, "") // with how far along each of its sets is
      + "<div class='delta swap-if'><small>if dropped</small>"+(e.delta || "<i>no stat change</i>")+"</div>"
      + (e.lost.length ? "<div class='swap-warn bad'>switches off "+e.lost.join(", ")+"</div>" : "")
      + (e.gained.length ? "<div class='swap-warn good'>switches on "+e.gained.join(", ")+"</div>" : "")+"</div>";
  });
  h += "</div><div class='row'><button class='btn small' id='drop-back'>← back</button></div>";
  openModal(h);
  document.querySelectorAll("#modal-panel .card[data-j]").forEach(c=>{ c.onclick=()=>{ sfx("click"); confirmSwap(r, +c.dataset.j, onDone, ()=>acquireRelic(r, onDone, onBack)); };});
  $("drop-back").onclick = onBack;
}
/* "are you sure": a dropped relic is gone for good, so show exactly what leaves, what arrives and what it does to the build */
function confirmSwap(r, j, onDone, onBack){
  const old = relicById(G.relics[j]), t = tierAt(j);
  const was = G.stats, relics = G.relics.slice(), tiers = G.tiers.slice();
  G.relics[j] = r.id; G.tiers[j] = 1;
  const now = computeStats(G.relics), setsNow = setRows(G.relics).filter(x=>x.on.length).map(x=>x.t.id);
  G.relics = relics; G.tiers = tiers;
  const delta = [["maxhp","HP"],["atk","ATK"],["arm","ARM"],["spd","SPD"],["crit","% crit"],["dodge","% dodge"]].map(([k,label])=>{
    const d = Math.round(now[k]-was[k]);
    return d ? "<i class='"+(d>0?"up":"down")+"'>"+(d>0?"+":"−")+Math.abs(d)+(label[0]==="%"?label:" "+label)+"</i>" : "";
  }).join("");
  const lost = setRows(G.relics).filter(x=>x.on.length && !setsNow.includes(x.t.id)).map(x=>x.t.icon+" "+x.t.name);
  const warn = (t>1 ? "<div class='note bad'>"+TIERS[t].icon+" this is a "+TIERS[t].name+" relic: the fused copies go with it</div>" : "")
    + (lost.length ? "<div class='note bad'>switches off "+lost.join(", ")+"</div>" : "");
  openModal("<h2>ARE YOU SURE?</h2><div class='note'>a dropped relic is gone for good</div>"
    + "<div class='swap'><div><u>drop</u>"+relicCard(old, "", false, t)+"</div><b class='swap-arrow'>→</b><div><u>take</u>"+relicCard(r, "", false, 1)+"</div></div>"
    + "<div class='delta swap-delta'>"+(delta || "<i>no change to your stats</i>")+"</div>"
    + warn
    + "<div class='row'><button class='btn small' id='swap-no'>← pick another</button><button class='btn danger' id='swap-yes'>drop "+old.name+"</button></div>");
  $("swap-no").onclick = ()=>{ sfx("click"); onBack(); };
  $("swap-yes").onclick = ()=>{ dropRelic(G.relics[j]); G.relics[j] = r.id; G.tiers[j] = 1; recalcStats(); gotRelic(r); onDone(old); };
}
/* pool: the relics on offer, or a function that rolls them (so a reroll offers the same kind of mint again).
   A reroll costs $CULT and the price doubles every time you use one in a run. */
const REROLL_BASE = 30;
const rerollCost = () => { // Inside Man: the first one of a run is on the house, and the price starts climbing after it
  const p = G.perks||{}, n = G.rerolls||0;
  return p.freeRoll && !n ? 0 : REROLL_BASE * (p.reroll ? 0.5 : 1) * Math.pow(2, p.freeRoll ? n-1 : n);
};
/* Banishing. A relic you banish from a mint is out of the pool for the rest of the run: no mint, shop or drop will
   offer it again. It is used in place of taking something, a run starts with a few charges (a Collector, who can't
   reroll, gets more), and shops sell more. Legendary and cursed relics can't be banished, nor can one you are holding. */
const BANISH_START = 3, BANISH_COLLECTOR = 5, BANISH_PRICE = 500;
const canBanish = r => r.rar!=="legendary" && r.rar!=="cursed" && !hasRelic(r.id);
function openDraft(flavor, pool, luck, gen, banishing){
  if(typeof pool==="function"){ gen = pool; pool = gen(); }
  const n = pool && pool.length || 3;
  gen = gen || (()=>rollRelics(n, luck));
  pool = pool && pool.length ? pool : gen();
  if(!pool.length){ mlog("Nothing new here. You already hold everything.", "bad"); return false; }
  const cost = rerollCost();
  const left = G.banishes||0;
  if(banishing){ // the same cards, but the one you pick is thrown out of the run
    openModal("<h2>BANISH A RELIC</h2><div class='stat-line'><span>pick one. it is gone from this run for good: no mint, shop or drop will offer it again</span><b>"+left+" banish"+(left===1?"":"es")+" left</b></div>"
      + "<div class='draft-cards banish-mode"+(pool.length>3?" four":"")+"'>"+pool.map((r,i)=>relicCard(r, "data-i='"+i+"'"+(canBanish(r) ? "" : " data-no='1'"), true)).join("")+"</div>"
      + "<div class='note'>banishing uses this mint: you won't take a relic from it. legendary and cursed relics, and ones you hold, can't be banished</div>"
      + "<div class='row'><button class='btn small' id='draft-skip'>← back to the mint</button></div>");
    document.querySelectorAll("#modal-panel .card").forEach(c=>{ c.onclick = ()=>{
      const r = pool[+c.dataset.i]; if(c.dataset.no || !(G.banishes>0)) return;
      G.banishes--; G.banished = (G.banished||[]).concat(r.id); sfx("bad");
      for(const k in G.shops) G.shops[k].stock = G.shops[k].stock.filter(it=>it.id!==r.id); // and off every shelf
      mlog("🚫 Banished <b>"+r.name+"</b>. It won't be offered again this run. <i>("+G.banishes+" banish"+(G.banishes===1?"":"es")+" left)</i>", "");
      closeModal(); renderMap(); saveRun();
    }; });
    $("draft-skip").onclick = ()=>{ sfx("click"); openDraft(flavor, pool, luck, gen); };
    navSet($("draft-skip"));
    return true;
  }
  let html = "<h2>MINT A NEW RELIC</h2><div class='stat-line'><span>"+flavor+"</span><b>"+G.relics.length+" / "+G.maxSlots+" slots</b></div><div class='draft-cards"+(pool.length>3?" four":"")+"'>";
  pool.forEach((r,i)=>{ html += relicCard(r, "data-i='"+i+"' style='animation-delay:"+(i*90)+"ms'", true); });
  html += "</div><div class='row'><button class='btn small' id='draft-skip'>leave it</button>"
    + "<button class='btn small danger' id='draft-banish'"+(left>0 && pool.some(canBanish) ? "" : " disabled")+" title='throw one of these out of the run for good, instead of taking one'>🚫 banish <small>"+left+"</small></button>"
    + "<button class='btn small price' id='draft-reroll'"+(G.cult<cost || tribeIs("collector")?" disabled":"")+" title='"+(tribeIs("collector") ? "a Collector takes what is offered: no rerolls" : "a new set of relics. the price doubles each time")+"'>🎲 reroll <img class='cult-coin' src='"+coinSrc()+"' alt='$CULT'>"+cost+"</button></div>"
    + "<div class='note reroll-note'>you hold "+G.cult+" $CULT"+(G.rerolls ? " · the reroll after this one will cost "+cost*2 : " · each reroll doubles the price of the next")+(TOUCH ? "<br>press and hold a relic to see its gold and diamond versions" : "")+"</div>";
  // every mint is titled the same, so the highlight would come back wherever it was left in the last one (often on
  // reroll). A new mint starts on its first card; only a reroll of this one keeps its place
  if(!openDraft.keep) navAt = { scope:"", index:-1 };
  openDraft.keep = false;
  openModal(html);
  // A mint often opens straight after a fight ends on its own. The click or Enter aimed at the fight's button must not
  // land on a card that has only just appeared: cards take a beat before they can be picked.
  const armed = performance.now() + 450;
  let picked = false;
  document.querySelectorAll("#modal-panel .card").forEach(c=>{
    c.onclick = ()=>{
      if(performance.now() < armed || picked) return;
      picked = true; // one pick: a second click during the beat below doesn't take two
      const r = pool[+c.dataset.i];
      c.classList.add("picked"); c.parentNode.classList.add("chosen"); sfx("click");
      setTimeout(()=>acquireRelic(r, old=>{
        closeModal();
        mlog("Took <b>"+r.name+"</b> — "+r.desc+(old?" <i>(dropped "+old.name+")</i>":""), "good"); renderMap();
      }, ()=>openDraft(flavor, pool, luck, gen)), META.calm ? 0 : 280);
    };
  });
  // the buttons wait the same beat as the cards: an Enter meant for the fight's button must not reroll or leave the mint
  $("draft-skip").onclick=()=>{ if(performance.now() < armed) return; closeModal(); renderMap(); };
  $("draft-banish").onclick=()=>{ if(performance.now() < armed || !(G.banishes>0)) return; sfx("click"); openDraft(flavor, pool, luck, gen, true); };
  $("draft-reroll").onclick=()=>{
    if(performance.now() < armed || G.cult<cost || tribeIs("collector")) return;
    G.cult -= cost; G.rerolls = (G.rerolls||0)+1; sfx("coin"); renderHUD();
    mlog("🎲 Rerolled the mint for "+cost+" $CULT.", "");
    openDraft.keep = true; openDraft(flavor, gen, luck);
  };
  return true;
}

/* ---------- shop ---------- */
const coinSrc = () => document.querySelector(".cult-coin").src;
function relicRow(r, extra, tail, tier, copy){
  const spent = tier && isSpent(r.id); if(spent) r = shown(r); // a relic as a row: art, name, text, then whatever goes on the right
  return "<div class='shop-row "+r.rar+" "+tierCls(tier)+(spent?" corrupt":"")+"' data-rid='"+r.id+"' data-tier='"+(tier||1)+"'><img"+(spent?" class='corrupt'":"")+" src='"+ICONS[r.id]+"' alt=''><div class='sinfo'><b class='"+r.rar+"'>"+r.name+tierLabel(tier||1)
    + (r.rar!=="common" ? " <small class='rar-tag'>"+r.rar+"</small>" : "")+"</b><span>"+relicText(r, TIERS[tier||1].mult, false, copy)+"</span>"+(extra||"")+"</div>"+(tail||"")+"</div>";
}
const SHOP_INFLATION = 0.25; // per boss beaten
const SHOP_HEAL = { hp:25, price:40, late:5 }; // what a shop's patch-up heals and costs; both double from day `late`
function openShop(note){
  if(G.curses && G.curses.shunned){ mlog("🚫 The shutters come down as you walk up. <b>The shops won't serve you.</b>", "bad"); mapFloat("🚫 shunned", "loot"); sfx("bad"); return; }
  const key = G.px+","+G.py;
  const shop = G.shops[key] || (G.shops[key] = { stock: rollRelics(3, 0.5).map(r=>({id:r.id, base:RARITY[r.rar].price})) });
  if(tribeIs("hypebeast") && !shop.dupe && G.relics.length){ // HYPEBEAST: there is always another one of something you're wearing
    shop.dupe = true;
    if(!shop.stock.some(it=>G.relics.includes(it.id))){ const r = relicById(choice(G.relics)); shop.stock[0] = {id:r.id, base:RARITY[r.rar].price}; }
  }
  const cheap = districtAt(G.px,G.py)===2, infl = 1 + SHOP_INFLATION*marketUps(); // the market notices you winning
  const disc = G.stats.shopDisc * (cheap ? 0.8 : 1) * ((G.perks||{}).shopMul || ((G.perks||{}).shop ? 0.9 : 1)) * infl;
  // a shop patches you up, it doesn't make you whole: one dose each, small early and twice the size (and the price) from SHOP_HEAL.late on
  const dose = SHOP_HEAL.hp * (G.day>=SHOP_HEAL.late ? 2 : 1), healCost = Math.round(SHOP_HEAL.price * (G.day>=SHOP_HEAL.late ? 2 : 1) * disc), hurt = G.stats.hp < G.stats.maxhp && !shop.healed, coin = "<img class='cult-coin' src='"+coinSrc()+"' alt='$CULT'>";
  let html = "<h2>🏪 REMILIO MART</h2><div class='shop-sign'>"+spotLine(SHOP_LINES, "shop")+"</div><div class='sheet-top'><span class='chip cult'>"+coin+"<b>"+G.cult+"</b></span>"
    + "<span class='chip'>🎒 "+G.relics.length+" / "+G.maxSlots+" slots</span>"
    + (disc<1 ? "<span class='chip sale'>"+Math.round((1-disc)*100)+"% off</span>" : disc>1 ? "<span class='chip markup'>+"+Math.round((disc-1)*100)+"% prices</span>" : "")
    + (infl>1 ? (G.endless ? "<span class='chip markup' title='shop prices rise "+Math.round(SHOP_INFLATION*100)+"% for every maze down'>📈 depth "+depthOf()+"</span>"
                           : "<span class='chip markup' title='shop prices rise "+Math.round(SHOP_INFLATION*100)+"% for every boss you beat'>📈 "+G.bossesBeaten+" boss"+(G.bossesBeaten>1?"es":"")+" down</span>") : "")+"</div>";
  shop.stock.forEach((it,i)=>{
    const r = relicById(it.id), p = Math.round(it.base*disc);
    html += relicRow(r, relicExtras(r, true),
      "<button class='btn small price' data-i='"+i+"'"+(G.cult<p?" disabled":"")+">"+coin+p+"</button>");
  });
  if(!shop.stock.length) html += "<div class='note'>sold out. thank u for shopping.</div>";
  html += "<div class='shop-row'><div class='heal-ico'>💖</div><div class='sinfo'><b>Patch up: +"+dose+" HP</b><span>"+G.stats.hp+" / "+G.stats.maxhp+" HP"+(shop.healed ? " · this shop has patched you up already" : " · one per shop")+"</span>"
    + "<div class='bar hp'><div style='width:"+clamp(100*G.stats.hp/G.stats.maxhp,0,100)+"%'></div></div></div>"
    + "<button class='btn small price' id='shop-heal'"+(G.cult<healCost||!hurt?" disabled":"")+">"+coin+healCost+"</button></div>";
  html += "<div class='shop-row'><div class='heal-ico'>🚫</div><div class='sinfo'><b>Banish charge</b><span>you have "+(G.banishes||0)+". use one on any mint to throw a relic out of the run for good</span></div>"
    + "<button class='btn small price' id='shop-banish'"+(G.cult<BANISH_PRICE?" disabled":"")+">"+coin+BANISH_PRICE+"</button></div>";
  if(note) html += "<div class='note good'>"+note+"</div>";
  html += "<div class='row'><button class='btn small' id='shop-leave'>leave</button></div>";
  openModal(html);
  document.querySelectorAll("#modal-panel .shop-row .btn[data-i]").forEach(b=>{ b.onclick=()=>{
    const it=shop.stock[+b.dataset.i], r=relicById(it.id), p=Math.round(it.base*disc);
    if(G.cult<p) return;
    acquireRelic(r, old=>{
      G.cult-=p; shop.stock.splice(shop.stock.indexOf(it), 1); shop.used = true;
      mlog("Bought <b>"+r.name+"</b> for "+p+" $CULT."+(old?" <i>(dropped "+old.name+")</i>":""), "good");
      renderMap(); openShop("Bought "+r.name+".");
    }, ()=>openShop());
  };});
  $("shop-heal").onclick=()=>{
    if(G.cult<healCost || !hurt) return;
    const got = Math.min(dose, G.stats.maxhp-G.stats.hp);
    G.cult-=healCost; G.stats.hp += got; sfx("heal"); shop.used = true; shop.healed = true;
    mlog("💖 Patched up at the shop: +"+got+" HP for "+healCost+" $CULT.", "good"); renderMap(); openShop("Patched up: +"+got+" HP.");
  };
  $("shop-banish").onclick=()=>{
    if(G.cult<BANISH_PRICE) return;
    G.cult-=BANISH_PRICE; G.banishes = (G.banishes||0)+1; sfx("coin"); shop.used = true;
    mlog("Bought a banish charge for "+BANISH_PRICE+" $CULT. You have "+G.banishes+".", "good"); renderMap(); openShop("Bought a banish charge.");
  };
  $("shop-leave").textContent = shop.used ? "leave (the mart closes)" : "leave";
  $("shop-leave").onclick=()=>{ // one visit's worth of business, then it shutters
    if(shop.used){ clearTile(); delete G.shops[key]; mlog("🏪 The mart pulls its shutters down behind you.", ""); renderMap(); }
    closeModal();
  };
}

/* ---------- shrine (the gambler's corner) ---------- */
const watchReady = () => hasRelic("game_watch") && G.watchDay!==G.day;
const watchNote = () => !hasRelic("game_watch") ? "" : watchReady() ? "🎮 Game & Watch: your first flip today can't lose" : "🎮 Game & Watch: used today. this flip is a real one";
function openShrine(){
  let flipping = false;
  let html = "<h2>🎰 DEGEN SHRINE</h2><div class='stat-line'><span>your $CULT</span><b id='shrine-cult'>"+G.cult+"</b></div>"
    + "<div class='note'>Bet $CULT on a coin flip.<br>Win → double your bet and mint a relic. Lose → the void keeps it.<br>The shrine goes dark once it pays out.</div>"
    + "<div class='note "+(watchReady()?"good":"")+"' id='watch-note'>"+watchNote()+"</div>"
    + "<div class='coinflip' id='coinflip'>🪙</div><div class='bet-row'>"
    + [25,50,100].map(b=>"<button class='btn small' data-b='"+b+"'>"+b+"</button>").join("")
    + "<button class='btn small' data-b='all'>ALL IN</button></div>"
    + "<div class='row'><button class='btn small' id='shrine-leave'>walk away</button></div>";
  openModal(html);
  const bets = [...document.querySelectorAll("#modal-panel .bet-row .btn")];
  const refresh = ()=>{
    $("shrine-cult").textContent = G.cult;
    $("watch-note").textContent = watchNote(); $("watch-note").classList.toggle("good", watchReady());
    bets.forEach(b=>{ b.disabled = flipping || G.cult<=0 || (b.dataset.b!=="all" && G.cult < +b.dataset.b); });
    $("shrine-leave").disabled = flipping;
  };
  bets.forEach(b=>{ b.onclick=()=>{
    const bet = b.dataset.b==="all" ? G.cult : +b.dataset.b;
    if(flipping || bet<=0 || G.cult<bet) return;
    flipping = true; G.cult-=bet;
    const cf=$("coinflip"); cf.textContent="🪙"; cf.classList.add("spin");
    refresh(); renderHUD();
    setTimeout(()=>{
      const sure = watchReady(); // Game & Watch: the first flip of each day can't lose
      if(sure) G.watchDay = G.day;
      const win = sure || rnd() < (districtAt(G.px,G.py)===3 ? 0.65 : 0.5);
      cf.classList.remove("spin");
      cf.textContent = win?"🌸":"💀";
      sfx(win?"win":"bad");
      if(win && b.dataset.b==="all" && bet>=100) achieve("allin");
      if(win){
        const again = tribeIs("gyaru") && !(G.flags.shrineTwice||{})[G.px+","+G.py]; // DEGEN TRADER: a shrine pays out twice
        G.cult+=bet*2; if(again) (G.flags.shrineTwice = G.flags.shrineTwice||{})[G.px+","+G.py] = 1; else clearTile();
        mlog("Shrine flip: WIN. +"+bet+" $CULT. "+(again ? "It has one more payout in it for a Degen Trader." : "The shrine goes dark."), "good");
        $("shrine-cult").textContent = G.cult; renderHUD();
        setTimeout(()=>{ if(!openDraft("The shrine provides.", null, 1)) closeModal(); },800);
      } else {
        mlog("Shrine flip: lost "+bet+" $CULT.", "bad");
        flipping = false; refresh(); renderHUD();
      }
    },700);
  };});
  $("shrine-leave").onclick=()=>{ if(!flipping) closeModal(); };
  refresh();
}

/* ---------- events ---------- */
function openEvent(){
  const ok = EVENTS.filter(e=>(e.after||0) <= (G.endless ? Math.floor(G.day/3) : G.bossesBeaten)); // some only turn up once a boss is down (in endless, as the nights pile up)
  const fresh = ok.filter(e=>!G.seen.includes(e.id));
  const ev = choice(fresh.length ? fresh : ok);
  G.seen.push(ev.id); clearTile();
  let html = "<h2>"+ev.icon+" "+ev.name+"</h2><div class='note'><i>"+ev.text+"</i></div>";
  ev.choices.forEach((c,i)=>{
    const dressed = G.relics.some(id=>["Shirt","Hat","Costume"].includes(relicById(id).icon[1]));
    const off = (c.cost && G.cult<c.cost) || (c.need==="relic" && !G.relics.length) || (c.need==="dressed" && !dressed)
      || (c.need && c.need!=="relic" && c.need!=="dressed" && !setCounts(G.relics)[c.need]);
    html += "<button class='choice' data-i='"+i+"'"+(off?" disabled":"")+"><b>"+c.label+"</b><span>"+c.hint+"</span></button>";
  });
  openModal(html);
  document.querySelectorAll("#modal-panel .choice").forEach(b=>{ b.onclick=()=>{
    const c = ev.choices[+b.dataset.i];
    if(c.cost) G.cult -= c.cost;
    const good = c.odds==null || rnd()<c.odds;
    const out = applyFx(good ? c.fx : c.bad);
    if(ev.id==="exhibit") achieve("exhibit");
    if(ev.id==="ball" && c.need==="squad") achieve("ball");
    const msg = out.length ? out.join(" · ") : "Nothing happens.";
    mlog(ev.icon+" <b>"+ev.name+"</b> — "+msg, good?"good":"bad");
    sfx(good?"heal":"bad");
    renderMap();
    openModal("<h2>"+ev.icon+" "+ev.name+"</h2><div class='note "+(good?"good":"bad")+"'>"+msg+"</div><div class='row'><button class='btn' id='ev-ok'>ok</button></div>");
    $("ev-ok").onclick=()=>closeModal();
  };});
}
function applyFx(list){
  const out = [];
  for(const [k,v] of list){
    switch(k){
      case "cult": G.cult+=v; out.push("+"+v+" $CULT"); break;
      case "cultpct": { const c=Math.floor(G.cult*Math.abs(v)/100); G.cult += v<0 ? -c : c; out.push((v<0?"−":"+")+c+" $CULT"); break; }
      case "hp": {
        const before = G.stats.hp;
        G.stats.hp = clamp(G.stats.hp+v, 1, G.stats.maxhp);
        out.push(v>0 ? "+"+(G.stats.hp-before)+" HP" : "−"+(before-G.stats.hp)+" HP"); break;
      }
      case "maxhp": G.bonus.maxhp+=v; G.stats.hp=Math.max(1, G.stats.hp+v); G.stats.maxhp+=v; recalcStats(); out.push((v<0?"−":"+")+Math.abs(v)+" max HP"); break;
      case "paydouble": G.flags.payDouble = (G.flags.payDouble||0)+v; out.push("your next "+v+" fights pay double"); break;
      case "scout": { let n = 0; // the maze within v tiles is uncovered
        for(let y=Math.max(0,G.py-v); y<=Math.min(H-1,G.py+v); y++) for(let x=Math.max(0,G.px-v); x<=Math.min(W-1,G.px+v); x++) if(G.fog[y][x] && Math.hypot(x-G.px,y-G.py)<=v){ G.fog[y][x] = false; G.tilesSeen++; n++; }
        out.push(n ? n+" tiles of the maze revealed" : "you had already seen all of it"); break; }
      case "dupe": { const mine = [...new Set(G.relics)].map(relicById).filter(r=>!v || r.rar===v);
        if(!mine.length){ G.cult += 40; out.push("nothing to copy: +40 $CULT instead"); break; }
        const r = choice(mine);
        G.queue.unshift(()=>acquireRelic(r, old=>{ closeModal(); mlog("A copy of <b>"+r.name+"</b>"+(old?" <i>(dropped "+old.name+")</i>":"")+".", "good"); renderMap(); }, ()=>closeModal()));
        out.push("a copy of "+r.name); break; }
      case "giveset": { const pool = RELICS.filter(r=>r.set.includes(v) && !hasRelic(r.id) && r.rar!=="legendary" && r.rar!=="cursed" && !r.tags.includes("blackmarket"));
        if(!pool.length){ out.push("nobody answers"); break; }
        const r = choice(pool);
        G.queue.unshift(()=>acquireRelic(r, old=>{ closeModal(); mlog("Took <b>"+r.name+"</b> — "+r.desc+(old?" <i>(dropped "+old.name+")</i>":""), "good"); renderMap(); }, ()=>closeModal()));
        out.push(r.name+" is real now"); break; }
      case "atk": case "spd": G.bonus[k]+=v; recalcStats(); out.push("+"+v+" "+k.toUpperCase()); break;
      case "atkboss": { const n=1+G.bossesBeaten; G.bonus.atk+=n; recalcStats(); out.push("+"+n+" ATK"); break; }
      case "moves":
        G.movesLeft = Math.max(0, G.movesLeft+v); out.push("−"+(-v)+" moves");
        if(G.movesLeft<=0 && !G.queue.includes(endPhase)) G.queue.push(endPhase);
        break;
      case "relic": G.queue.unshift(()=>openDraft("The timeline provides.", null, v||0)); out.push("a relic mint"); break;
      case "give": { const r = relicById(v);
        if(hasRelic(v)) out.push("you already hold "+r.name);
        else { G.queue.unshift(()=>acquireRelic(r, old=>{ closeModal(); mlog("Took <b>"+r.name+"</b> — "+r.desc+(old?" <i>(dropped "+old.name+")</i>":""), "good"); renderMap(); }, ()=>closeModal())); out.push(r.name); }
        break; }
      case "ps1": G.base.ps1 = true; refreshAvatar(); out.push("you are low-poly now"); break;
      case "seed":
        if(G.seedDug) out.push("someone already dug it up. it was you");
        else { G.seedKnown = true; out.push("the seed phrase is marked on your map"); }
        break;
      case "burn": {
        const gi = Math.floor(rnd()*G.relics.length), gone = G.relics[gi]; dropRelicAt(gi); recalcStats();
        if(v) G.cult+=v;
        out.push("burned "+relicById(gone).name+(v?" for +"+v+" $CULT":"")); break;
      }
      case "reveal": for(const row of G.fog) row.fill(false); out.push("the whole map is revealed"); break;
      case "fight": { let def = ENEMIES.find(e=>e.id===v);
        if(G.endless){ G.queue.unshift(fightJob(()=>ambush("A Schizoposter was waiting for you."))); out.push("a Schizoposter attacks"); break; } // nothing else lives down here
        if(clashes(def)) def = choice(foePool("elite", 3));
        G.queue.unshift(()=>startCombat(foeInstance(def), {elite:true})); out.push(def.name+" attacks"); break; }
    }
  }
  return out;
}

/* ---------- campfire ---------- */
function openFire(){
  const day = G.phase==="day";
  if(day){ // a fire is for sleeping, and you only sleep at night
    mlog("🔥 A campfire. It isn't dark yet: <b>you can only sleep here at night.</b>", ""); mapFloat("🔥 night only", "loot"); sfx("click"); tip("night");
    return;
  }
  if(G.endless) return openEndlessFire();
  openModal("<h2>🔥 CAMPFIRE</h2><div class='note'>Sleep until dawn? "+(tribeIs("schizoposter") ? "A Schizoposter doesn't heal here, but you" : "You heal to full and")+" skip the rest of this night safely — no loot, no fights. The fire burns out once you've used it."
    + (!day && G.bossUnlocked>=0 ? "<br><b class='bad'>"+runBoss(G.bossUnlocked).name+" arrives at dawn.</b>" : "")
    + "</div><div class='row'><button class='btn' id='fire-yes'>SLEEP</button><button class='btn small' id='fire-no'>keep moving</button></div>");
  $("fire-yes").onclick=()=>{
    if(tribeIs("schizoposter")){ clearTile(); G.flags.rested = true; mlog("You sit by the fire and don't sleep. The night passes. <i>A Schizoposter doesn't rest.</i>", ""); sfx("click"); }
    else { G.stats.hp=G.stats.maxhp; clearTile(); G.flags.rested = true; mlog("Rested. HP restored. The fire burns out behind you.", "good"); sfx("heal"); }
    G.queue = G.queue.filter(f=>f!==endPhase); G.queue.push(endPhase);
    closeModal();
  };
  $("fire-no").onclick=()=>closeModal();
}

function openEndlessFire(){ // no dawn to sleep to: a fire down here is a recharge. They keep coming, and the night goes on
  const out = G.hunters.length;
  openModal("<h2>🔥 CAMPFIRE</h2><div class='note'>Rest a moment? "+(tribeIs("schizoposter") ? "A Schizoposter doesn't heal here." : "You heal to full.")
    + " <b class='bad'>The night doesn't stop for it"+(out ? ", and the "+out+" on your trail keep coming" : "")+".</b> The fire burns out once you've used it.</div>"
    + "<div class='row'><button class='btn' id='fire-yes'>REST</button><button class='btn small' id='fire-no'>keep moving</button></div>");
  $("fire-yes").onclick=()=>{
    clearTile(); G.flags.rested = true;
    if(tribeIs("schizoposter")){ mlog("You sit by the fire and don't rest. <i>A Schizoposter doesn't.</i>", ""); sfx("click"); }
    else { G.stats.hp=G.stats.maxhp; mlog("🔥 Recharged. HP restored. The fire burns out, and they're still out there.", "good"); sfx("heal"); mapFloat("🔥 full health", "loot"); }
    closeModal(); renderMap();
  };
  $("fire-no").onclick=()=>closeModal();
}
/* ---------- endless: the rift ----------
   Every maze in endless has a rift in each district. Through one is a fresh maze, with everything you carry: new
   loot, new people, and Schizoposters ENDLESS.deep tougher. The night goes on. */
function openRift(){
  const next = depthOf()+1;
  openModal("<h2>🌀 THE RIFT</h2><div class='note'><i>The maze has a hole in it. It goes down.</i></div>"
    + "<div class='note'>Go through and you come out in a <b>new maze</b>, depth "+next+": fresh loot, fresh shops, fresh people. You keep everything you carry, and the ones hunting you here stay here.</div>"
    + "<div class='note bad'>Everything down there is <b>"+Math.round(ENDLESS.deep*100*(next-1))+"% tougher</b> than on the first maze, shops charge more, and more of them come every night.</div>"
    + "<div class='note good'>Every night and every kill down there scores <b>×"+next+"</b>.</div>"
    + "<div class='row'><button class='btn big' id='rift-go'>GO DEEPER</button><button class='btn small' id='rift-no'>not yet</button></div>");
  $("rift-go").onclick=()=>{ closeModal(); descend(); };
  $("rift-no").onclick=()=>closeModal();
}
function descend(){
  stopTravel(); // wherever you were walking is in the maze above
  G.depth = depthOf()+1;
  for(const k of ["foes","shops","armory","altars","marks","pins","lit"]) G[k] = {};
  G.hunters = []; G.late = []; G.seedDug = false; G.seedKnown = false; G.sel = "";
  genMap();
  G.px = SX; G.py = SY; youLeft = false; camSnap = true;
  updateFog();
  sfx("boss"); quake();
  mlog("🌀 <b>DEPTH "+G.depth+".</b> A new maze, and it already knows you're here.", "bad");
  splash("🌀 DEPTH "+G.depth+"<small>deeper, and worse</small>", "boss");
  startNight(); // a new maze is a new night
  endlessAch();
}

/* ---------- boss gate ---------- */
function bossModal(b, title, fightLabel, canWait, foe){
  foe = foe || foeInstance(b); // the very numbers it will fight with
  const face = G.bossLook[G.bossIds.indexOf(b.id)].face;
  openModal("<h2>"+title+"</h2>"+(face?"<img class='boss-face' src='"+face+"' alt=''>":"")+"<div class='note'><i>"+b.intro+"</i></div><div class='stat-line'><span>mechanic</span><b>"+b.mechanic+"</b></div>"
    + "<div class='stat-line'><span>"+b.name+"</span><b>"+si("❤️ "+foe.hp+" · ⚔️ "+foe.atk+" · 🛡️ "+foe.arm+" · 💨 "+foe.spd)+"</b></div>"
    + (hasRelic("modelo") ? "<div class='note good'>🍺 your <b>Modelo</b> gets drunk in this fight: +"+Math.round(60*tm("modelo"))+"% ATK, and then it's gone</div>" : "")
    + (foe.adapt ? "<div class='note adapt'>📈 the timeline is pushing back: it is "+Math.round(foe.adapt*100)+"% stronger against a build like yours</div>" : "")
    + "<div class='stat-line'><span>your odds right now</span><b>"+oddsText(fightOdds(b, {boss:b}))+"</b></div>"
    + "<div class='row'><button class='btn big' id='boss-fight'>"+fightLabel+"</button>"+(canWait?"<button class='btn small' id='boss-wait'>not yet</button>":"")+"</div>");
}
function openBossGate(){
  const b = runBoss(G.bossUnlocked), foe = foeInstance(b);
  bossModal(b, "⛩️ "+b.name, "FIGHT", true, foe);
  $("boss-fight").onclick=()=>{ closeModal(); startCombat(foe, {boss:b, portrait:G.bossLook[G.bossUnlocked].portrait}); };
  $("boss-wait").onclick=()=>closeModal();
}
/* Don't want to wait for it? Clicking the next boss on the timeline starts the fight now. It fights at the strength
   it would have on the day it was due. Beat it and it simply never comes: the days until then are still yours. */
function skipToBoss(){
  if(!G || G.over || G.endless || busy() || !$("screen-map").classList.contains("active")) return;
  const bi = G.bossesBeaten, b = runBoss(bi); if(!b) return;
  const to = BOSS_DAYS[bi], early = to>G.day, was = G.day;
  G.day = Math.max(G.day, to); G.calling = to-was > 0 ? to-was : 0; oddsCache = {}; adaptCache = {}; // show its numbers, and your odds, as they will be in the fight
  let foe;
  try{ foe = foeInstance(b); bossModal(b, "CALL OUT<br>"+b.name+"?", "FACE IT NOW", true, foe); } finally { G.day = was; G.calling = 0; oddsCache = {}; adaptCache = {}; }
  const ck = tribeIs("harajuku") ? 0.5 : 1, up = Math.round(100*ck*(CALL.boss*((G.calls||0)+1) + CALL.day*(to-was)));
  $("modal-panel").querySelector(".note").insertAdjacentHTML("afterend", "<div class='note'>"
    + (early ? "it fights at its day-"+to+" strength, and <b class='bad'>+"+up+"% stronger</b> for being called out "+(to-was)+" day"+(to-was>1?"s":"")+" early"+(G.calls ? " (your "+["second","third"][G.calls-1]+" call-out)" : "")
               + ". win, and it never comes, but everything left in the timeline gets <b class='bad'>"+Math.round(CALL.world*ck*100)+"% tougher</b>"
             : "you fight it right here, without walking to the gate")+"</div>");
  $("boss-wait").onclick=()=>closeModal();
  $("boss-fight").onclick=()=>{
    closeModal();
    mlog("📣 You call out <b>"+b.name+"</b>"+(early ? " "+(to-G.day)+" day"+(to-G.day>1?"s":"")+" early." : "."), "bad");
    if(early){ G.calls = (G.calls||0)+1; oddsCache = {}; adaptCache = {}; } // from here on the timeline remembers
    startCombat(foe, {boss:b, called:true, portrait:G.bossLook[bi].portrait});
  };
}
function bossArrives(){
  const b = runBoss(G.bossUnlocked);
  mlog("⛩️ <b>"+b.name+" HAS ARRIVED.</b> There is nowhere left to post.", "bad");
  quake();
  const foe = foeInstance(b);
  bossModal(b, b.name+"<br>HAS ARRIVED", "FACE IT", false, foe);
  $("boss-fight").onclick=()=>{ closeModal(); startCombat(foe, {boss:b, forced:true, portrait:G.bossLook[G.bossUnlocked].portrait}); };
}

/* ---------- build inspector ---------- */
function openBuild(){
  if(!G || G.over || busy()) return;
  const s = G.stats, tr = TRIBES.find(t=>t.id===G.tribe), cell = (k,v) => "<div><span>"+k+"</span><b>"+v+"</b></div>";
  let html = "<h2>YOUR BUILD</h2><div class='build-top'><canvas id='build-ava'></canvas><div class='stat-grid'>"
    + cell("HP", s.hp+" / "+s.maxhp)+cell("ATK", s.atk)+cell("ARM", s.arm)+cell("SPD", s.spd)
    + cell("CRIT", s.crit+"%")+cell("DODGE", s.dodge+"%")+cell("$CULT", "×"+(Math.round(s.cultMult*100)/100))+cell("SLOTS", G.relics.length+" / "+G.maxSlots)
    + "</div></div><div class='sheet-top'>"+"<span class='chip' title='"+((G.banished||[]).length ? "banished this run: "+esc(G.banished.map(id=>relicById(id).name).join(", ")) : "use one on a mint to throw a relic out of the run")+"'>🚫 "+(G.banishes||0)+" banish"+((G.banishes||0)===1?"":"es")+((G.banished||[]).length ? " · "+G.banished.length+" out" : "")+"</span>"
    + (tr ? "<span class='chip tribe-chip' title='"+esc(tr.rule+" "+tr.sig+" "+tr.cost)+"'>"+tr.icon+" "+tr.name+" · "+tr.desc+"</span>" : "")
    + (thornsOf(G.stats.arm) ? "<span class='chip' title='every enemy swing that reaches you costs it a quarter of your ARM'>🛡️ thorns "+thornsOf(G.stats.arm)+"</span>" : "")
    + (G.stats.crit>100 ? "<span class='chip' title='crit chance past 100% becomes crit damage'>✨ crits deal +"+Math.round((G.stats.crit-100)*BAL.critOver*100)+"% more</span>" : "")
    + (G.day>1 ? "<span class='chip' title='burn, bleed, poison, shocks and companions grow "+Math.round(BAL.growth*100)+"% a day'>🔥🧸 statuses and companions +"+Math.round(BAL.growth*(G.day-1)*100)+"%</span>" : "")
    + (heftOf(G.stats.maxhp) ? "<span class='chip' title='every 12 max HP above 50 adds 1 to your hits'>💪 heft +"+heftOf(G.stats.maxhp)+"</span>" : "")
    + (G.stats.dodge ? "<span class='chip' title='every dodge hits back for half your ATK'>💨 "+Math.round(G.stats.dodge)+"% dodge"+(G.stats.dodge>=DODGE_CAP?" (max)":"")+" · counters for "+Math.max(1,Math.round(G.stats.atk/2))+"</span>" : "")
    + (G.heat ? "<span class='chip markup'>🔥 heat "+G.heat+"</span>" : "")+(G.daily ? "<span class='chip'>📅 "+G.daily+"</span>" : "")
    + (G.bonus.atk||G.bonus.maxhp||G.bonus.spd ? "<span class='chip sale'>events: "+[G.bonus.atk&&"+"+G.bonus.atk+" ATK", G.bonus.maxhp&&"+"+G.bonus.maxhp+" HP", G.bonus.spd&&"+"+G.bonus.spd+" SPD"].filter(Boolean).join(", ")+"</span>" : "")+"</div>";
  G.relics.forEach((id,i)=>{ const r = relicById(id); html += relicRow(r, G.relics.indexOf(id)!==i ? "<div class='delta'><i class='up'>a copy: stacks with the other, fuse the pair to free a slot</i></div>" : setChips(r, false), "", tierAt(i), G.relics.indexOf(id)!==i); });
  if(!G.relics.length) html += "<div class='note'>no relics yet. go loot something.</div>";
  html += "<div class='box-h' style='margin-top:12px'>SYNERGIES</div><div class='syn-list'>"+setsHTML(G.relics, true)+"</div>";
  html += "<div class='row'><button class='btn small' id='build-close'>close</button></div>";
  openModal(html);
  paint($("build-ava"), G.avatar);
  $("build-close").onclick=()=>closeModal();
}

/* ---------- Remilia Jackson: fuses copies of a relic into its next tier ----------
   He only fuses. Copies have to be found (mints, shops, drops); he never sells them. */
function openForge(note){
  let html = "<h2>REMILIA JACKSON</h2><img class='npc-face jackson' src='"+localFile(REMILIA_LOGO)+"' alt=''>"
    + "<div class='note'><i>\"Two of a kind, baby. Hand them over and I'll make them shine.\"</i><br>copies already stack. fusing two puts both in one slot: 🥇 GOLD is worth two, 💎 DIAMOND (two GOLD) is worth four"
    + "<br>he doesn't sell copies, and he moves on once he has fused for you</div>";
  const used = new Set(); let pairs = 0;
  G.relics.forEach((id,i)=>{
    const r = relicById(id), t = tierAt(i), next = TIERS[t+1];
    // a partner is another copy of the same relic at the same tier
    const j = next && !used.has(i) ? G.relics.findIndex((x,k)=>k>i && x===id && tierAt(k)===t && !used.has(k)) : -1;
    let prog, btn = "";
    if(used.has(i)) prog = "<div class='delta'><i class='up'>goes into the fuse above</i></div>";
    else if(!next) prog = "<div class='delta'><i class='up'>fully fused</i></div>";
    else if(j>=0){ used.add(i); used.add(j); pairs++; prog = "<div class='delta'><i class='up'>you hold two: ready</i></div><span class='after'>"+next.icon+" fused: "+relicText(r, next.mult)+"</span>"; btn = "<button class='btn small fuse' data-a='"+i+"' data-b='"+j+"'>fuse → "+next.icon+"</button>"; }
    else prog = "<div class='delta'><i>needs a second "+(t>1 ? TIERS[t].name+" " : "")+r.name+"</i></div>";
    html += relicRow(r, prog, btn, t, G.relics.indexOf(id)!==i);
  });
  if(!G.relics.length) html += "<div class='note'>\"You've got nothing for me to work with.\"</div>";
  else if(!pairs) html += "<div class='note'>\"No pairs. Come back when you've found a second one.\"</div>";
  if(note) html += "<div class='note good'>"+note+"</div>";
  html += "<div class='row'><button class='btn small' id='forge-leave'>leave</button></div>";
  openModal(html);
  $("modal-panel").querySelectorAll("[data-a]").forEach(b=>{ b.onclick=()=>{
    const i = +b.dataset.a, j = +b.dataset.b, id = G.relics[i], r = relicById(id), t = tierAt(i)+1;
    G.tiers[i] = t; dropRelicAt(j); recalcStats(); G.flags.fused = true; // two become one: a slot comes free
    G.forged = G.px+","+G.py; // he works once per spot: he leaves when you do
    sfx("fanfare"); burst("✨💎🥇"); flyRelic(id);
    mlog("✨ Remilia Jackson fused two <b>"+r.name+"</b> into "+TIERS[t].icon+" <b>"+TIERS[t].name+"</b> — "+relicText(r, TIERS[t].mult)+"", "gold");
    renderMap(); openForge(r.name+" is now "+TIERS[t].name+". A slot is free.");
  };});
  const done = G.forged===G.px+","+G.py;
  $("forge-leave").textContent = done ? "leave (he moves on)" : "leave";
  $("forge-leave").onclick=()=>{
    if(done){ G.forged = ""; clearTile(); mlog("🙂 Remilia Jackson moonwalks off into the maze.", ""); } else setPin(G.px, G.py, true);
    renderMap();
    closeModal();
  };
}

/* ---------- the fountain: a $CULT sink with a secret ----------
   Donations add up across every fountain in the run. Past a hidden amount (fixed by the map's seed, so a daily's
   is the same for everyone) it pays out a mint of rare relics, then wants twice as much for the next one. */
function wellNeed(){
  const w = G.well = G.well || {given:0, paid:0};
  const base = 180 + Math.abs(seedFrom("fountain|"+(G.daily||G.seedCode||""))) % 341; // 180..520
  return base * Math.pow(2, w.paid);
}
function rarePull(){ // three relics, nothing common
  const good = shuffle(relicPool().filter(r=>r.rar==="rare")), best = shuffle(relicPool().filter(r=>r.rar==="legendary"));
  const out = good.slice(0,3);
  if(best.length && rnd()<0.35) out[out.length ? out.length-1 : 0] = best[0];
  return out;
}
const JADE = ["jade water lantern hour, coin sleeping carp, nobody's wish", "silk fog pavilion, thousand small moons in the basin", "plum rain, cold copper, the patient dragon counts",
  "white crane leaving, wet stone remembering", "tea gone cold beside the well, the well not minding", "lacquer dusk, one coin, ten thousand ripples"];
const SHOP_LINES = ["minted fresh. no royalties. artist-owned.", "everything here is a derivative of something. that's the point.", "abundance mindset. prices as marked.", "open late. it's always late.",
  "no refunds. the timeline doesn't do refunds.", "proliferate responsibly."];
const spotLine = (list, salt) => list[Math.abs(seedFrom(salt+"|"+G.px+","+G.py+"|"+(G.daily||G.seedCode||""))) % list.length]; // a place always says the same thing
function openFountain(note, cls){
  const w = G.well = G.well || {given:0, paid:0}, need = wellNeed(), f = w.given/need;
  const mood = f<=0 ? "The water is still." : f<0.34 ? "A ripple. It's listening." : f<0.67 ? "The water has started to glow." : "It hums. It is very close to something.";
  openModal("<h2>THE FOUNTAIN</h2><div class='npc-face well'>⛲</div>"
    + "<div class='note'><span class='jade'>"+spotLine(JADE, "jade")+"</span><br><i>Coins on the bottom, none of them yours. Nobody remembers who built it, or what it wants.</i><br>"+mood+"</div>"
    + (note ? "<div class='note "+(cls||"good")+"'>"+note+"</div>" : "")
    + "<div class='stat-line'><span>you hold</span><b>"+G.cult+" $CULT</b></div>"
    + ((G.stats.sets.agency||0)>=2 ? "<div class='stat-line'><span>🕶️ the file on this fountain</span><b>"+Math.max(0, need-w.given)+" $CULT more</b></div>" : "")
    + "<div class='row'>"+[25,100,250].map(n=>"<button class='btn small' data-give='"+n+"'"+(G.cult<n?" disabled":"")+">throw in "+n+"</button>").join("")+"</div>"
    + "<div class='row'><button class='btn small' id='well-leave'>leave</button></div>");
  $("modal-panel").querySelectorAll("[data-give]").forEach(b=>{ b.onclick=()=>{
    const n = +b.dataset.give; if(G.cult<n) return;
    G.cult -= n; w.given += n; sfx("coin"); renderMap();
    if(w.given >= wellNeed()){
      w.given -= wellNeed(); w.paid++; G.flags.well = true;
      sfx("fanfare"); burst("⛲✨💎");
      mlog("⛲ The fountain overflows. <b>It gives something back.</b>", "gold");
      achieve("fountain");
      if(!openDraft("The fountain gives something back.", rarePull)) openFountain("The water settles.");
      return;
    }
    openFountain(choice(["The coins sink without a sound.", "Plink.", "The water takes it.", "Nothing happens. Probably."]), "");
  };});
  $("well-leave").onclick=()=>closeModal();
}
/* a random relic the player could loot, weighted like any other drop, other than the ones named */
function randomRelic(not){ return rollRelics(60, 0).find(r=>!not.includes(r.id)) || null; }
/* ---------- onno: any relic for a random one of the same tier ---------- */
function openOnno(note){
  const here = G.px+","+G.py, done = G.traded===here;
  let html = "<h2>ONNO</h2><img class='npc-face' src='"+localFile(NPC_ART[T.ONNO])+"' alt=''>"
    + "<div class='note'><i>\"Give me one. I'll give you one back. Same grade, different relic. No, you don't get to pick.\"</i><br>one trade, then he's gone</div>";
  if(note) html += "<div class='note good'>"+note+"</div>";
  if(!done) G.relics.forEach((id,i)=>{ const r = relicById(id), t = tierAt(i);
    html += relicRow(r, "", "<button class='btn small' data-swap='"+i+"'>hand over</button>", t, G.relics.indexOf(id)!==i); });
  if(!G.relics.length) html += "<div class='note'>\"You're not holding anything.\"</div>";
  html += "<div class='row'><button class='btn small' id='npc-leave'>"+(done ? "leave (he moves on)" : "leave")+"</button></div>";
  openModal(html);
  $("modal-panel").querySelectorAll("[data-swap]").forEach(b=>{ b.onclick=()=>{
    if(!b.dataset.sure){ b.dataset.sure = 1; b.textContent = "sure?"; b.classList.add("danger"); sfx("click"); return; } // it can't be undone
    const i = +b.dataset.swap, old = relicById(G.relics[i]), t = tierAt(i), got = randomRelic([old.id]);
    if(!got) return;
    G.relics[i] = got.id; recalcStats(); G.traded = here; gotRelic(got);
    mlog("🔁 onno took your <b>"+old.name+"</b> and handed back "+(t>1 ? TIERS[t].icon+" " : "")+"<b>"+got.name+"</b> — "+relicText(got, TIERS[t].mult), "gold");
    renderMap(); openOnno("He hands you "+(t>1 ? "a "+TIERS[t].name+" " : "")+"<b>"+got.name+"</b>: "+relicText(got, TIERS[t].mult));
  };});
  $("npc-leave").onclick=()=>{ if(done){ G.traded = ""; clearTile(); mlog("onno wanders off with your old relic.", ""); } else setPin(G.px, G.py, true); renderMap(); closeModal(); };
}
/* ---------- Charlotte Fang: two relics of one tier for a random relic of the next ---------- */
function openFang(note, picked){
  const here = G.px+","+G.py, done = G.traded===here; picked = picked || [];
  const tier = picked.length ? tierAt(picked[0]) : 0, next = TIERS[tier+1];
  let html = "<h2>CHARLOTTE FANG</h2><img class='npc-face' src='"+localFile(NPC_ART[T.FANG])+"' alt=''>"
    + "<div class='note'><i>\"Two of the same grade. Any two. One of them comes back a grade higher. Which one is not up to you.\"</i><br>you get back one of the pair, upgraded: two normal → one 🥇 GOLD · two GOLD → one 💎 DIAMOND · one trade</div>";
  if(note) html += "<div class='note good'>"+note+"</div>";
  if(!done) G.relics.forEach((id,i)=>{ const r = relicById(id), t = tierAt(i), on = picked.includes(i);
    const ok = !!TIERS[t+1] && (on || picked.length<2) && (!picked.length || t===tier);
    html += relicRow(r, !TIERS[t+1] ? "<div class='delta'><i>already the top grade</i></div>" : "",
      "<button class='btn small"+(on?" on":"")+"' data-pick='"+i+"'"+(ok?"":" disabled")+">"+(on ? "✓ offered" : "offer")+"</button>", t, G.relics.indexOf(id)!==i); });
  if(!done && G.relics.length<2) html += "<div class='note'>\"Come back with two.\"</div>";
  html += "<div class='row'><button class='btn small' id='npc-leave'>"+(done ? "leave (she moves on)" : "leave")+"</button>"
    + (!done && picked.length===2 ? "<button class='btn danger' id='fang-go'>give both → one "+next.icon+" "+next.name+"</button>" : "")+"</div>";
  openModal(html);
  $("modal-panel").querySelectorAll("[data-pick]").forEach(b=>{ b.onclick=()=>{ sfx("click");
    const i = +b.dataset.pick; openFang("", picked.includes(i) ? picked.filter(x=>x!==i) : picked.concat(i)); };});
  if($("fang-go")) $("fang-go").onclick=()=>{
    const [a, b] = [...picked].sort((x,y)=>x-y), gave = [relicById(G.relics[a]), relicById(G.relics[b])], got = gave[rnd()<0.5 ? 0 : 1]; // one of the two you handed over comes back a tier higher; which one is her call
    if(!got) return;
    G.relics[a] = got.id; G.tiers[a] = tier+1; dropRelicAt(b); recalcStats(); G.traded = here; G.flags.fused = true; // two become one: a slot comes free
    sfx("fanfare"); burst("✨💎🥇"); gotRelic(got);
    const kept = gave[0]===got ? gave[1] : gave[0];
    mlog("✨ Charlotte Fang took <b>"+gave[0].name+"</b> and <b>"+gave[1].name+"</b>. She kept "+(gave[0].id===gave[1].id ? "one" : "the "+kept.name)+" and returned "+next.icon+" <b>"+next.name+" "+got.name+"</b> — "+relicText(got, next.mult), "gold");
    renderMap(); openFang("She returns a "+next.icon+" "+next.name+" <b>"+got.name+"</b>: "+relicText(got, next.mult)+" A slot is free.");
  };
  $("npc-leave").onclick=()=>{ if(done){ G.traded = ""; clearTile(); mlog("Charlotte Fang is already somewhere else.", ""); } else setPin(G.px, G.py, true); renderMap(); closeModal(); };
}

/* ---------- the cursed altar: the best relic on the map, for a price you pick ----------
   Curses last the rest of the run. sealed: one relic slot is gone. dawn: you lose HP every morning.
   shunned: no shop will serve you. frail: your max HP drops for good. */
const CURSES = [
  { id:"sealed",  icon:"🔒", name:"a slot seals shut",   text:"lose one relic slot for the rest of the run",
    can:()=> G.relics.length <= G.maxSlots-2 ? "" : "needs a free slot to seal as well as one for the relic",
    take:()=>{ G.maxSlots--; G.curses.sealed = (G.curses.sealed||0)+1; } },
  { id:"dawn",    icon:"🩸", name:"it bleeds you at dawn", text:"lose 6 HP every morning (it won't take your last)",
    can:()=>"", take:()=>{ G.curses.dawn = (G.curses.dawn||0)+6; } },
  { id:"shunned", icon:"🚫", name:"the shops shun you",   text:"no shop will serve you again this run",
    can:()=> G.curses.shunned ? "they already won't serve you" : "", take:()=>{ G.curses.shunned = 1; } },
  { id:"frail",   icon:"💔", name:"it takes your health",  text:"−15 max HP, for good",
    can:()=> G.stats.maxhp > 30 ? "" : "there isn't enough of you left to take", take:()=>{ G.bonus.maxhp -= 15; G.curses.frail = (G.curses.frail||0)+15; } },
];
/* Walking up to a cursed altar is a commitment: leaving what is on it costs ALTAR_PASS $CULT. If you can't pay, you take
   it, curse and all. (If no curse can be taken either, the altar lets you go: there has to be a way out.) */
const ALTAR_PASS = 150;
let altarHold = false; // an altar is open and hasn't been answered
function openAltar(note){
  G.curses = G.curses || {}; G.altars = G.altars || {};
  const key = G.px+","+G.py;
  if(!G.altars[key]){ // what it offers is fixed the first time you look, so walking away and back doesn't reroll it
    const best = shuffle(relicPool().filter(r=>r.rar==="legendary")), good = shuffle(relicPool().filter(r=>r.rar==="rare"));
    G.altars[key] = (best[0] || good[0] || {}).id || "";
  }
  const r = relicById(G.altars[key]);
  if(!r){ altarHold = false; clearTile(); mlog("🕯️ The altar is bare. Whatever it held is gone.", ""); return; }
  let html = "<h2>THE CURSED ALTAR</h2><div class='npc-face well altar'>🕯️</div>"
    + "<div class='note'><i>Something is lying on the stone, and nobody is guarding it. That is the part that should worry you.</i><br>take it, and carry one curse of your choosing for the rest of the run</div>"
    + (note ? "<div class='note bad'>"+note+"</div>" : "")
    + "<div class='draft-cards altar-offer'>"+relicCard(r, "", true)+"</div><div class='curses'>";
  CURSES.forEach((c,i)=>{ const no = c.can();
    html += "<button class='choice' data-curse='"+i+"'"+(no?" disabled":"")+"><b>"+c.icon+" "+c.name+"</b><span>"+c.text+(no ? " — <i>"+no+"</i>" : "")+"</span></button>"; });
  const coin = "<img class='cult-coin' src='"+coinSrc()+"' alt='$CULT'>", canPay = G.cult>=ALTAR_PASS, stuck = CURSES.every(c=>c.can());
  html += "</div><div class='note "+(canPay || stuck ? "" : "bad")+"'>"+(stuck && !canPay ? "there is no curse left that you could carry. the altar lets you go"
      : canPay ? "leaving it costs <b>"+ALTAR_PASS+" $CULT</b>. the altar doesn't like being looked at for nothing"
      : "you have "+G.cult+" $CULT. walking away costs "+ALTAR_PASS+". <b>you can't afford to leave: choose a curse</b>")+"</div>"
    + "<div class='row'><button class='btn small"+(stuck && !canPay ? "" : " price")+"' id='altar-leave'"+(canPay || stuck ? "" : " disabled")+">"+(stuck && !canPay ? "back away" : "leave it on the stone · "+coin+ALTAR_PASS)+"</button></div>";
  altarHold = true;
  openModal(html);
  $("modal-panel").querySelectorAll("[data-curse]").forEach(b=>{ b.onclick=()=>{
    const c = CURSES[+b.dataset.curse]; if(c.can()) return;
    acquireRelic(r, old=>{
      altarHold = false;
      c.take(); recalcStats(); achieve("altar"); clearTile(); delete G.altars[key]; sfx("boss"); burst("🕯️🩸");
      mlog("🕯️ You took <b>"+r.name+"</b> from the altar"+(old?" <i>(dropped "+old.name+")</i>":"")+". The price: <b>"+c.icon+" "+c.name+"</b>.", "bad");
      closeModal(); renderMap();
    }, ()=>openAltar());
  };});
  $("altar-leave").onclick=()=>{
    if(!(canPay || stuck)) return;
    altarHold = false;
    if(canPay){ G.cult -= ALTAR_PASS; clearTile(); delete G.altars[key]; sfx("coin");
      mlog("🕯️ You left the altar's offering where it lay. It cost you <b>"+ALTAR_PASS+" $CULT</b>, and the altar went dark.", "bad"); }
    else mlog("🕯️ The altar has nothing you could pay it with. It lets you back away.", "");
    closeModal(); renderMap();
  };
}
/* ---------- ETH Chan: pay her, and one of your synergies counts one more relic for the rest of the run ----------
   She speaks Ethereum: the infinite garden, ultrasound money, the tribes. One blessing, then she moves on. */
const ETH_PRICE = 250;
const ETH_LINES = [
  "\"welcome to the infinite garden~ it isn't finished. it's never finished. that's why it's a garden.\"",
  "\"ultrasound money, anon. every block a little less of it. hold still and you get rarer.\"",
  "\"ethereum is tribes. the cypherpunks, the regens, the degens. you're one of them. i can tell which.\"",
  "\"i don't sell relics. i make the ones you have agree with each other. that's called social consensus.\"",
  "\"the merge already happened. you just haven't finalized yet. come here.\"",
  "\"credible neutrality means i'd do this for anyone. it still costs gas.\"" ];
function openEthChan(){
  const coin = "<img class='cult-coin' src='"+coinSrc()+"' alt='$CULT'>", price = Math.round(ETH_PRICE * (1 + SHOP_INFLATION*marketUps()));
  const n = setCounts(G.relics), held = SETS.filter(t=>n[t.id]);
  // the synergies you have started, nearest to their next tier first; with fewer than three, she suggests some
  const gap = t => { const next = t.tiers.find(([k])=>n[t.id]<k); return next ? next[0]-n[t.id] : 99; };
  const extra = SETS.filter(t=>!n[t.id]).sort((a,b)=>seedFrom("eth|"+a.id+G.px+","+G.py)-seedFrom("eth|"+b.id+G.px+","+G.py));
  const offer = held.sort((a,b)=>gap(a)-gap(b)).slice(0,6).concat(held.length<3 ? extra.slice(0, 3-held.length) : []);
  let html = "<h2>ETH CHAN</h2><img class='npc-face eth' src='"+localFile(NPC_ART[T.ETHCHAN])+"' alt=''>"
    + "<div class='note eth-say'><i>"+spotLine(ETH_LINES, "ethchan")+"</i><br>pick a synergy: it counts <b>one more relic</b> for the rest of the run · one blessing, then she's gone</div>"
    + "<div class='sheet-top'><span class='chip cult'>"+coin+"<b>"+G.cult+"</b></span><span class='chip price'>"+coin+price+" per blessing</span></div>";
  offer.forEach((t,i)=>{
    const c = n[t.id]||0, hit = t.tiers.find(([k])=>k===c+1), next = t.tiers.find(([k])=>c+1<k);
    html += "<button class='choice eth-pick' data-eth='"+i+"' style='--sc:"+t.color+"'"+(G.cult<price?" disabled":"")+"><b>"+setIco(t)+" "+t.name+" <small>"+c+" → "+(c+1)+"</small></b><span>"
      + (hit ? "<i class='good'>switches on: "+hit[1]+"</i>" : next ? "one closer: "+(c+1)+" / "+next[0]+" for "+next[1] : "already at its top tier: nothing more to switch on")+"</span></button>";
  });
  if(G.cult<price) html += "<div class='note bad'>\"you can't afford the gas. come back with "+price+".\"</div>";
  html += "<div class='row'><button class='btn small' id='npc-leave'>leave</button></div>";
  openModal(html);
  $("modal-panel").querySelectorAll("[data-eth]").forEach(b=>{ b.onclick=()=>{
    const t = offer[+b.dataset.eth]; if(G.cult<price) return;
    G.cult -= price; G.setBoost = G.setBoost||{}; G.setBoost[t.id] = (G.setBoost[t.id]||0)+1;
    recalcStats(); clearTile(); sfx("fanfare"); burst("◆✨💠");
    const row = setRows(G.relics).find(r=>r.t.id===t.id);
    mlog("◆ ETH Chan blessed <b>"+t.name+"</b>: it counts one more relic for the rest of the run"+(row && row.on.length ? " — "+row.on[row.on.length-1][1] : "")+". <i>She's already in the next block.</i>", "gold");
    closeModal(); renderMap();
  };});
  $("npc-leave").onclick = ()=>{ setPin(G.px, G.py, true); closeModal(); renderMap(); };
}
/* ---------- Dr. Remilio Baby: a doctor, and also a baby ----------
   One treatment each: a full restore, or one curse lifted. The fee is DOC_FEE $CULT or any relic you choose to hand
   over. Then it is his nap time and he is gone. */
const DOC_FEE = 250;
const DOC_LINES = [
  "\"hi im doctor. i am literally a baby. this is a stethoscope i think. sit down\"",
  "\"ok so ur cooked. like medically. but its fine i watched a video about this one time\"",
  "\"no cap u look so dead rn. thats my professional opinion. i have a coat\"",
  "\"i went to med school for like one nap. trust. open ur mouth and say skibidi\"",
  "\"its giving sepsis. its giving plague. slay tho. 250 or a toy pls\"",
  "\"i cant read yet but ur chart is NOT bussin. fr fr. on god. goo goo\"" ];
const DOC_CURSE = { // what lifting each curse gives back
  sealed:  { icon:"🔒", name:"sealed slot", text:n=>"your "+n+" sealed relic slot"+(n===1?"":"s")+" open again", lift:n=>{ G.maxSlots += n; } },
  dawn:    { icon:"🩸", name:"dawn bleed",  text:n=>"no more losing "+n+" HP every morning", lift:()=>{} },
  shunned: { icon:"🚫", name:"shunned",     text:()=>"the shops will serve you again", lift:()=>{} },
  frail:   { icon:"💔", name:"frailty",     text:n=>"your "+n+" max HP come back", lift:n=>{ G.bonus.maxhp += n; } } };
function openDrBaby(pick){
  const coin = "<img class='cult-coin' src='"+coinSrc()+"' alt='$CULT'>", face = "<h2>DR. REMILIO BABY</h2><img class='npc-face baby' src='"+localFile(NPC_ART[T.DRBABY])+"' alt=''>";
  const leave = ()=>{ setPin(G.px, G.py, true); closeModal(); renderMap(); };
  const curses = Object.keys(DOC_CURSE).filter(id=>G.curses && G.curses[id]), hurt = G.stats.hp < G.stats.maxhp;
  if(!pick){ // first: what is wrong with you
    let html = face + "<div class='note doc-say'><i>"+spotLine(DOC_LINES, "drbaby")+"</i><br>a full restore, or one curse lifted · the fee is <b>"+DOC_FEE+" $CULT or a relic</b> · one treatment, then it's his nap time</div>"
      + "<div class='sheet-top'><span class='chip cult'>"+coin+"<b>"+G.cult+"</b></span><span class='chip'>❤️ "+Math.round(G.stats.hp)+" / "+G.stats.maxhp+"</span></div>";
    html += "<button class='choice doc-pick' data-doc='heal'"+(hurt?"":" disabled")+"><b>💊 full restore</b><span>"+(hurt ? "heal to full: +"+Math.round(G.stats.maxhp-G.stats.hp)+" HP" : "you're at full health")+"</span></button>";
    for(const id of curses){ const c = DOC_CURSE[id]; html += "<button class='choice doc-pick' data-doc='"+id+"'><b>"+c.icon+" lift the curse: "+c.name+"</b><span>"+c.text(G.curses[id])+"</span></button>"; }
    if(!curses.length) html += "<div class='note dim'>you carry no curses for him to lift</div>";
    if(!hurt && !curses.length) html += "<div class='note'>\"ur literally fine?? stop wasting my screen time\"</div>";
    else if(G.cult<DOC_FEE && !G.relics.length) html += "<div class='note bad'>\"u got no money AND no toys?? broke behavior. get well soon i guess\"</div>";
    html += "<div class='row'><button class='btn small' id='npc-leave'>leave</button></div>";
    openModal(si(html));
    $("modal-panel").querySelectorAll("[data-doc]").forEach(b=>{ b.onclick=()=>{ sfx("click"); openDrBaby(b.dataset.doc); }; });
    $("npc-leave").onclick = leave; return;
  }
  // then: how you are paying
  const heal = pick==="heal", c = heal ? null : DOC_CURSE[pick], what = heal ? "a full restore" : "lifting "+c.name;
  const treat = paid => {
    if(heal){ const n = Math.round(G.stats.maxhp-G.stats.hp); G.stats.hp = G.stats.maxhp; mlog("💊 Dr. Remilio Baby restored you to full (+"+n+" HP) for "+paid+". <i>\"ok ur fixed. i did a surgery on u while u blinked. nap time now bye\"</i>", "gold"); }
    else { const n = G.curses[pick]; c.lift(n); delete G.curses[pick]; recalcStats(); mlog("💊 Dr. Remilio Baby lifted your curse ("+c.name+") for "+paid+": "+c.text(n)+". <i>\"i ate the curse. it tasted like pennies. dont tell my mom\"</i>", "gold"); }
    clearTile(); sfx("heal"); burst("💊🍼✨"); closeModal(); renderMap();
  };
  let html = face + "<div class='note doc-say'><i>\"ok "+(heal ? "full restore" : "curse removal")+". thats "+DOC_FEE+" or a toy. i take both kinds of insurance\"</i><br>paying for <b>"+what+"</b></div>"
    + "<div class='sheet-top'><span class='chip cult'>"+coin+"<b>"+G.cult+"</b></span></div>"
    + "<button class='choice doc-pay' id='doc-cult'"+(G.cult<DOC_FEE?" disabled":"")+"><b>pay "+DOC_FEE+" $CULT</b><span>"+(G.cult<DOC_FEE ? "you have "+G.cult : "keep your relics")+"</span></button>"
    + (G.relics.length ? "<div class='note'>or hand him a relic. he keeps it</div>" : "");
  G.relics.forEach((id,i)=>{ const r = relicById(id), t = tierAt(i);
    html += relicRow(r, "", "<button class='btn small' data-give='"+i+"'>hand over</button>", t, G.relics.indexOf(id)!==i); });
  html += "<div class='row'><button class='btn small' id='doc-back'>← back</button></div>";
  openModal(html);
  $("doc-cult").onclick = ()=>{ if(G.cult<DOC_FEE) return; G.cult -= DOC_FEE; treat(DOC_FEE+" $CULT"); };
  $("modal-panel").querySelectorAll("[data-give]").forEach(b=>{ b.onclick=()=>{
    if(!b.dataset.sure){ b.dataset.sure = 1; b.textContent = "sure?"; b.classList.add("danger"); sfx("click"); return; } // it can't be undone
    const i = +b.dataset.give, r = relicById(G.relics[i]);
    dropRelicAt(i); recalcStats();
    if(heal) G.stats.hp = Math.min(G.stats.hp, G.stats.maxhp);
    treat("your <b>"+r.name+"</b> <i>(\"ooh shiny. mine now. thats called a copay\")</i>");
  };});
  $("doc-back").onclick = ()=>{ sfx("click"); openDrBaby(); };
}
/* ---------- 10x: dev for the Radbros and the Schizoposters, and he has a liquidity experiment ----------
   Deposit 50, 100 or 500 $CULT and he names how many Schizoposters (3 to 7) you have to kill before your next boss
   fight. Hit the number and the experiment works: the deposit comes back with interest, and a bigger ask pays more.
   Walk into the boss short of it and he is gone with the money. One position at a time. */
const TENX_DEPOSITS = [50, 100, 500], TENX_RATE = { 3:1.3, 4:1.5, 5:1.8, 6:2.2, 7:2.75 };
const tenxPay = c => Math.round(c.dep * TENX_RATE[c.goal]);
const tenxUntil = () => G.day + ENDLESS.tenxNights; // endless: the last night a position opened now can be closed in
const tenxDue = c => c && c.until ? "the end of night "+c.until : runBoss(clamp(G.bossesBeaten, 0, 2)) ? runBoss(clamp(G.bossesBeaten, 0, 2)).name : "the next boss"; // what a position has to be closed before
function tenxLeft(){ // how many Schizoposters can still be met before the next boss: the ones out now, and every night still to come
  const end = G.endless ? tenxUntil() : BOSS_DAYS[clamp(G.bossesBeaten, 0, 2)]; let n = (G.hunters||[]).length;
  for(let d = G.phase==="day" ? G.day : G.day+1; d<=end; d++) n += huntersOn(d);
  return n;
}
const TENX_LINES = [
  "\"bro. bro. i'm running a liquidity experiment. it's not a ponzi, it's a flywheel. the posters are the flywheel.\"",
  "\"i shipped the radbros. i shipped the schizoposters. i have never once shipped a roadmap. deposit below.\"",
  "\"funds are safu. funds are, at this moment, safu. that's all anyone can say about funds.\"",
  "\"it's a simple arb. you remove posters from circulation, floor goes up, i pay you out of the floor. 10x. minimum.\"",
  "\"dev is here. dev is based. dev needs you to thin the supply before the next unlock. don't ask what unlocks.\"",
  "\"this is not financial advice. this is a number, and a deadline, and my wallet address.\"" ];
function tenxKill(log){ // a Schizoposter died with a position open
  const c = G.tenx; if(!c) return;
  c.got++;
  if(c.got < c.goal){ log("🧪 10x: <b>"+c.got+" / "+c.goal+"</b> Schizoposters. \"keep thinning the supply, bro.\"", "gold"); return; }
  const pay = tenxPay(c); G.cult += pay; G.tenx = null; G.tenxWon = (G.tenxWon||0)+1;
  log("🧪 <b>The liquidity experiment worked.</b> 10x pays out <b>"+pay+" $CULT</b> on your "+c.dep+" (+"+(pay-c.dep)+"). \"told you. flywheel.\"", "crit");
  if(log!==mlog) mlog("🧪 10x paid out <b>"+pay+" $CULT</b> on a "+c.dep+" deposit: "+c.goal+" Schizoposters, done before "+(c.until ? "the deadline" : "the boss")+".", "gold");
  sfx("fanfare"); burst("🧪💸📈");
}
function tenxRug(){ // the boss fight is starting and the number wasn't hit
  const c = G.tenx; if(!c) return;
  G.tenx = null; G.tenxRugged = (G.tenxRugged||0)+1;
  mlog("🧪 <b>RUGGED.</b> "+c.got+" / "+c.goal+" Schizoposters wasn't the number. 10x has pulled the liquidity and left with your <b>"+c.dep+" $CULT</b>. <i>The site is a parked domain now.</i>", "bad");
  sfx("bad");
}
function openTenx(){
  const coin = "<img class='cult-coin' src='"+coinSrc()+"' alt='$CULT'>", c = G.tenx;
  const bn = c ? tenxDue(c) : G.endless ? "the end of night "+tenxUntil() : tenxDue(null);
  let html = "<h2>10X</h2><img class='npc-face tenx' src='"+localFile(NPC_ART[T.TENX])+"' alt=''>"
    + "<div class='note tenx-say'><i>"+spotLine(TENX_LINES, "tenx")+"</i></div>";
  if(c){ // one position at a time: every 10x knows about the one you have open
    html += "<div class='note'>\"you're already in, bro. <b>"+c.got+" / "+c.goal+"</b> Schizoposters. "+c.dep+" $CULT locked, <b class='good'>"+tenxPay(c)+"</b> if you hit the number before "+esc(bn)+". i'm not taking a second deposit while the first one is live.\"</div>"
      + "<div class='row'><button class='btn small' id='npc-leave'>leave</button></div>";
    openModal(html); $("npc-leave").onclick = ()=>{ setPin(G.px, G.py, true); closeModal(); renderMap(); }; return;
  }
  const left = tenxLeft();
  if(left<3){ // he never asks for more than can be found, and there aren't three left to find
    html += "<div class='note'>\"window's closed, bro. "+(G.endless ? "there aren't enough posters out there right now to run the experiment. find me later." : esc(bn)+" is almost here and there aren't enough posters left out there to run the experiment."+(G.bossesBeaten<2 ? " find me after." : " it was a good run, bro."))+"\"</div>"
      + "<div class='row'><button class='btn small' id='npc-leave'>leave</button></div>";
    openModal(html); $("npc-leave").onclick = ()=>{ setPin(G.px, G.py, true); closeModal(); renderMap(); }; return;
  }
  const top = Math.min(7, left);
  html += "<div class='note'>deposit $CULT in his liquidity experiment. he then names a number of <b>Schizoposters</b>, from 3 to "+top+", to kill before "+(G.endless ? "" : "your fight with ")+"<b>"+esc(bn)+"</b>. "
    + "hit it and the deposit comes back with interest; a bigger ask pays more. <b class='bad'>miss it and he rugs you.</b> they hunt at night: about <b>"+left+"</b> more will come before then.</div>"
    + "<div class='tenx-rates'>"+Object.keys(TENX_RATE).filter(g=>+g<=top).map(g=>"<span><u>kill "+g+"</u><b>+"+Math.round((TENX_RATE[g]-1)*100)+"%</b></span>").join("")+"</div>"
    + "<div class='sheet-top'><span class='chip cult'>"+coin+"<b>"+G.cult+"</b></span></div><div class='tenx-deps'>";
  for(const d of TENX_DEPOSITS) html += "<button class='choice tenx-dep' data-dep='"+d+"'"+(G.cult<d?" disabled":"")+"><b>deposit "+d+"</b><span>back as "+Math.round(d*TENX_RATE[3])+(top>3 ? " to "+Math.round(d*TENX_RATE[top]) : "")+"</span></button>";
  html += "</div>"+(G.cult<TENX_DEPOSITS[0] ? "<div class='note bad'>\"minimum buy-in is "+TENX_DEPOSITS[0]+", bro. this is a serious experiment.\"</div>" : "")
    + "<div class='row'><button class='btn small' id='npc-leave'>leave</button></div>";
  openModal(html);
  $("modal-panel").querySelectorAll("[data-dep]").forEach(b=>{ b.onclick=()=>{
    const dep = +b.dataset.dep; if(G.cult<dep || G.tenx) return;
    const goal = Math.min(top, 3 + Math.abs(seedFrom("tenx|"+G.px+","+G.py+"|"+dep+"|"+(G.daily||G.seedCode||""))) % 5); // the same ask for everyone who deposits this much here, and never more than are left to find
    G.cult -= dep; G.tenx = { dep, goal, got:0 }; if(G.endless) G.tenx.until = tenxUntil();
    clearTile(); sfx("coin");
    mlog("🧪 Deposited <b>"+dep+" $CULT</b> with 10x. The ask: kill <b>"+goal+" Schizoposters</b> before "+esc(bn)+". Pays <b>"+tenxPay(G.tenx)+"</b>, or nothing.", "gold");
    openModal("<h2>10X</h2><img class='npc-face tenx' src='"+localFile(NPC_ART[T.TENX])+"' alt=''>"
      + "<div class='note tenx-say'><i>\"deposit confirmed. here's the number.\"</i></div>"
      + "<div class='tenx-ask'><u>the ask</u><b>"+goal+"</b><span>Schizoposters, before "+esc(bn)+"</span></div>"
      + "<div class='note'>hit it: <b class='good'>"+tenxPay(G.tenx)+" $CULT</b> back on your "+dep+" (+"+Math.round((TENX_RATE[goal]-1)*100)+"%). miss it: <b class='bad'>nothing</b>. they come out at night, and your count is under your health.</div>"
      + "<div class='row'><button class='btn' id='npc-leave'>wagmi</button></div>");
    $("npc-leave").onclick = ()=>{ closeModal(); renderMap(); }; navSet($("npc-leave"));
    renderMap();
  };});
  $("npc-leave").onclick = ()=>{ setPin(G.px, G.py, true); closeModal(); renderMap(); };
}
/* ---------- Rivergod: made the Schizoposters, and deals the only guns in the maze ----------
   He talks like a file with half of it blacked out. Each of the four keeps its own stock of three; a sale doesn't close him. */
const BLK = n => "<span class='redact' aria-label='redacted'>"+"█".repeat(n)+"</span>";
const RIVER_LINES = [
  ()=>"\"You didn't see me. This "+BLK(7)+" was never here. The Schizoposters were a "+BLK(9)+" program and I am not at liberty to say whose.\"",
  ()=>"\"Asset is in position. I made them to post. What they do at night is "+BLK(11)+". Buy something or keep walking.\"",
  ()=>"\"Per directive "+BLK(4)+"-"+BLK(2)+", sidearms are no longer distributed through "+BLK(6)+". You want one, you see me. That's the whole memo.\"",
  ()=>"\"The posters aren't hunting you. They're "+BLK(8)+". There's a difference, and it's classified.\"",
  ()=>"\"I can neither confirm nor deny that I drew sixteen of them. The other "+BLK(5)+" are still out there. Cash only.\"",
  ()=>"\"Operation "+BLK(10)+" is ongoing. You are a line item. This is the armory. Don't touch the "+BLK(6)+".\"" ];
const gunPool = () => RELICS.filter(r=>r.tags.includes("gun") && !(G.banished||[]).includes(r.id)
  && !(r.tags.includes("blackmarket") && !(perk("blackmarket") && !G.daily)) && !(LOCKED[r.id] && !META.ach[LOCKED[r.id]] && !G.daily));
function openRivergod(note){
  if(G.phase==="day"){ // he deals after dark, the way a fire is only for sleeping at night
    mlog("🔫 Rivergod. \"Not in daylight. "+BLK(9)+" has eyes on this corner until dark.\" <b>He only sells at night.</b>", ""); mapFloat("🔫 night only", "loot"); sfx("click");
    return;
  }
  const key = G.px+","+G.py, coin = "<img class='cult-coin' src='"+coinSrc()+"' alt='$CULT'>";
  G.armory = G.armory || {};
  const shop = G.armory[key] || (G.armory[key] = { stock: shuffle(gunPool()).slice(0,3).map(r=>({id:r.id, base:Math.round(RARITY[r.rar].price*1.15)})) }); // the only dealer charges like it
  const cheap = districtAt(G.px,G.py)===2, infl = 1 + SHOP_INFLATION*marketUps();
  const disc = G.stats.shopDisc * (cheap ? 0.8 : 1) * ((G.perks||{}).shopMul || ((G.perks||{}).shop ? 0.9 : 1)) * infl;
  let html = "<h2>RIVERGOD</h2><img class='npc-face river' src='"+localFile(NPC_ART[T.RIVERGOD])+"' alt=''>"
    + "<div class='note river-say'><i>"+spotLine(RIVER_LINES, "river")()+"</i><br>the only guns in the maze · open at night only, and he stays open all night</div>"
    + "<div class='sheet-top'><span class='chip cult'>"+coin+"<b>"+G.cult+"</b></span><span class='chip'>🎒 "+G.relics.length+" / "+G.maxSlots+" slots</span></div>";
  if(G.curses && G.curses.shunned) html += "<div class='note bad'>\"Your file is flagged. "+BLK(8)+". I don't sell to flagged.\"</div>";
  else shop.stock.forEach((it,i)=>{ const r = relicById(it.id), p = Math.round(it.base*disc);
    html += relicRow(r, relicExtras(r, true), "<button class='btn small price' data-gun='"+i+"'"+(G.cult<p?" disabled":"")+">"+coin+p+"</button>"); });
  if(!shop.stock.length) html += "<div class='note'>\"Inventory is "+BLK(6)+". That means empty.\"</div>";
  if(note) html += "<div class='note good'>"+note+"</div>";
  html += "<div class='row'><button class='btn small' id='npc-leave'>leave</button></div>";
  openModal(html);
  $("modal-panel").querySelectorAll("[data-gun]").forEach(b=>{ b.onclick=()=>{
    const it = shop.stock[+b.dataset.gun], r = relicById(it.id), p = Math.round(it.base*disc);
    if(G.cult<p) return;
    acquireRelic(r, old=>{
      G.cult -= p; shop.stock.splice(shop.stock.indexOf(it), 1); sfx("coin");
      mlog("🔫 Rivergod sold you <b>"+r.name+"</b> for "+p+" $CULT."+(old?" <i>(dropped "+old.name+")</i>":"")+" <i>This transaction did not occur.</i>", "good");
      renderMap(); openRivergod("\"Pleasure doing "+BLK(8)+" with you.\"");
    }, ()=>openRivergod());
  };});
  $("npc-leave").onclick = ()=>{ setPin(G.px, G.py, true); closeModal(); renderMap(); };
}
/* ---------- Scearpo: scorched earth policy. One relic, one coin flip: doubled, or ash ---------- */
function openScearpo(note, cls){
  const here = G.px+","+G.py, done = G.traded===here;
  let html = "<h2>SCEARPO</h2><img class='npc-face scorch' src='"+localFile(NPC_ART[T.SCEARPO])+"' alt=''>"
    + "<div class='note'><i>\"Scorched earth policy. Hand me one. It comes back worth double, or it doesn't come back.\"</i><br>50 / 50 · doubled means the next tier: normal → 🥇 GOLD → 💎 DIAMOND · one flip</div>";
  if(note) html += "<div class='note "+(cls||"good")+"'>"+note+"</div>";
  if(!done) G.relics.forEach((id,i)=>{ const r = relicById(id), t = tierAt(i);
    html += relicRow(r, TIERS[t+1] ? "" : "<div class='delta'><i>already the top tier</i></div>",
      TIERS[t+1] ? "<button class='btn small' data-burn='"+i+"'>flip for "+TIERS[t+1].icon+"</button>" : "", t, G.relics.indexOf(id)!==i); });
  if(!G.relics.length) html += "<div class='note'>\"Nothing to burn. Come back with something you love.\"</div>";
  html += "<div class='row'><button class='btn small' id='npc-leave'>"+(done ? "leave (he moves on)" : "leave")+"</button></div>";
  openModal(html);
  $("modal-panel").querySelectorAll("[data-burn]").forEach(b=>{ b.onclick=()=>{
    if(!b.dataset.sure){ b.dataset.sure = 1; b.textContent = "sure?"; b.classList.add("danger"); sfx("click"); return; } // it can't be undone
    const i = +b.dataset.burn, r = relicById(G.relics[i]), t = tierAt(i);
    G.traded = here;
    if(rnd()<0.5){
      G.tiers[i] = t+1; recalcStats(); achieve("scearpo"); sfx("fanfare"); burst("🔥✨"+TIERS[t+1].icon); flyRelic(r.id);
      mlog("🔥 Scearpo's flip came up yours: <b>"+r.name+"</b> is now "+TIERS[t+1].icon+" <b>"+TIERS[t+1].name+"</b> — "+relicText(r, TIERS[t+1].mult), "gold");
      renderMap(); openScearpo("Doubled. "+TIERS[t+1].icon+" "+TIERS[t+1].name+" <b>"+r.name+"</b>: "+relicText(r, TIERS[t+1].mult));
    } else {
      dropRelicAt(i); recalcStats(); refreshAvatar(); sfx("hurt"); burst("🔥💨");
      mlog("🔥 Scearpo's flip came up ash: your "+(t>1 ? TIERS[t].name+" " : "")+"<b>"+r.name+"</b> is gone.", "bad");
      renderMap(); openScearpo("Ash. Your "+(t>1 ? TIERS[t].name+" " : "")+"<b>"+r.name+"</b> is gone.", "bad");
    }
  };});
  $("npc-leave").onclick=()=>{ if(done){ G.traded = ""; clearTile(); mlog("Scearpo leaves. The ground where he stood is still warm.", ""); } else setPin(G.px, G.py, true); renderMap(); closeModal(); };
}

/* Giving up is allowed; rerolling the start until it comes up lucky isn't. Two runs given up inside QUIT_WINDOW and the
   next run waits QUIT_LOCK. Throwing away a saved run to start another counts as giving it up. A signed-in player's
   cooldown is on the account, so another device or a cleared browser doesn't skip it. */
const QUIT_WINDOW = 10*60e3, QUIT_LOCK = 30*60e3;
const quitsRecent = () => (META.quits||[]).filter(t=>Date.now()-t < QUIT_WINDOW);
const lockLeft = () => Math.max(0, (META.quitLock||0) - Date.now());
function noteQuit(){
  const q = quitsRecent().concat(Date.now());
  if(q.length>=2){ META.quitLock = Date.now()+QUIT_LOCK; META.quits = []; } else META.quits = q;
  saveMeta(); syncProfile(true);
}
const quitWarn = () => { const q = quitsRecent(); return q.length ? "<br><br>You gave up a run "+agoText(q[q.length-1])+". Give this one up too and <b>you'll wait 30 minutes</b> before your next run." : ""; };
function lockedOut(){ // true, and says so, while the cooldown runs
  const ms = lockLeft(); if(!ms) return false;
  const m = Math.ceil(ms/60000);
  openModal("<h2>⏳ COOLING OFF</h2><div class='note'>two runs given up in a few minutes. the timeline isn't a slot machine.<br>your next run can start in <b>"+m+" minute"+(m===1?"":"s")+"</b>.</div>"
    + "<div class='row'><button class='btn' id='lock-ok'>ok</button></div>");
  $("lock-ok").onclick = ()=>{ sfx("click"); closeModal(); };
  navSet($("lock-ok"));
  return true;
}
/* ---------- settings ---------- */
function openSettings(){
  if(G && !G.over && $("screen-combat").classList.contains("active")) return;
  const inRun = G && !G.over && $("screen-map").classList.contains("active") && !G.queue.length;
  const row = (label, hint, ctl) => "<div class='set-row'><div><b>"+label+"</b><span>"+hint+"</span></div>"+ctl+"</div>";
  const tog = (k, on) => "<button class='tog"+(on?" on":"")+"' data-k='"+k+"'>"+(on?"on":"off")+"</button>";
  openModal("<h2>⚙️ SETTINGS</h2>"
    + row("Sound", "synth effects, no music", tog("sound", !META.mute))
    + row("Fight speed", "how fast fights play out", "<div class='seg'>"+[1,2,4].map(v=>"<button class='tog"+(META.speed===v?" on":"")+"' data-speed='"+v+"'>"+v+"×</button>").join("")+"</div>")
    + row("Auto-continue", "ordinary wins move on by themselves", tog("auto", META.auto!==false))
    + row("Skip easy fights", "settle fights you can't lose on the map", tog("quick", META.quick!==false))
    + row("Calm mode", "no screen shake, flashing or confetti", tog("calm", !!META.calm))
    + row("Animated backdrop", "the drifting field behind the game. it follows where you are, not your mouse", tog("bg3d", META.bg3d!==false))
    + (framesOwned() ? row("Frame", "the frame on your map token and portrait. any you've unlocked, or none", framePick()) : "")
    + (inRun ? "<div class='row'><button class='btn small danger' id='set-quit'>abandon this run</button></div>" : "")
    + "<div class='row'><button class='btn' id='set-close'>done</button></div>");
  const p = $("modal-panel");
  p.querySelectorAll(".tog[data-k]").forEach(b=>{ b.onclick=()=>{
    const k = b.dataset.k;
    if(k==="sound") setMute(!META.mute); else { META[k] = !(k==="calm" ? META.calm : META[k]!==false); saveMeta(); }
    applyCalm(); applyBackground(); sfx("click"); openSettings();
  };});
  p.querySelectorAll(".tog[data-speed]").forEach(b=>{ b.onclick=()=>{ META.speed = +b.dataset.speed; saveMeta(); sfx("click"); openSettings(); }; });
  p.querySelectorAll(".tog[data-frame]").forEach(b=>{ b.onclick=()=>{ setFrame(+b.dataset.frame); sfx("click"); openSettings(); }; });
  $("set-close").onclick=()=>{ sfx("click"); closeModal(); };
  if(inRun) $("set-quit").onclick=()=>{ sfx("click");
    confirmBox({ title:"ABANDON THIS RUN?", yes:"abandon the run",
      body:"<b>"+esc(G.name)+"</b>, day "+G.day+", "+G.relics.length+" relic"+(G.relics.length===1?"":"s")+". The run ends here and counts as cancelled"+(G.daily && !G.practice ? ", and <b>today's daily attempt is used</b>" : "")+". This can't be undone."+quitWarn() },
      ()=>{ noteQuit(); G.killedBy = "giving up"; G.diedToBoss = false; endRun(false); }, openSettings);
  };
}
function applyCalm(){ document.body.classList.toggle("calm", !!META.calm); }
/* ---------- the backdrop ----------
   The game's own: one canvas, no libraries, nothing loaded from anywhere. A field of posts drifting on the timeline,
   threads between the ones near each other, and now and then a signal running down a thread. It takes its color from
   where you are (each district's own, cooler at night), turns red as THE CANCEL closes in, and flinches when a hit
   lands. It never looks at the mouse. */
const BG = { cv:null, cx:null, nodes:[], pulses:[], w:0, h:0, last:0, raf:0, col:[139,233,253], kick:0, nextPulse:0, frame:0 };
const BG_TITLE = ["#ff79c6","#bd93f9","#50fa7b","#f1fa8c","#8be9fd"];
function bgMood(){
  const on = id => $(id).classList.contains("active");
  let c = [139,233,253], energy = 1, mixed = true;
  if(G && !G.over && (on("screen-map") || on("screen-combat"))){
    mixed = false; c = hexRgb(DISTRICTS[districtAt(G.px,G.py)].color);
    if(G.phase==="night"){ c = c.map((v,i)=>v*0.45+[110,120,255][i]*0.55); energy = 0.75; }
    if(doomLevel){ const k = doomLevel*0.3; c = c.map((v,i)=>v*(1-k)+[255,50,50][i]*k); energy = 1+doomLevel*0.45; }
    if(on("screen-combat")) energy *= 1.5;
  }
  return { c, energy, mixed };
}
function bgSize(){
  const d = Math.min(1.5, window.devicePixelRatio||1), cv = BG.cv;
  const ow = BG.w, oh = BG.h;
  BG.w = window.innerWidth; BG.h = window.innerHeight; BG.d = d;
  cv.width = Math.round(BG.w*d); cv.height = Math.round(BG.h*d);
  if(ow && oh) for(const n of BG.nodes){ n.x *= BG.w/ow; n.y *= BG.h/oh; } // the window changed size (fullscreen, a wider monitor): the field spreads to fill it
  const want = clamp(Math.round(BG.w*BG.h/16000), 44, 260);
  while(BG.nodes.length<want) BG.nodes.push({ x:Math.random()*BG.w, y:Math.random()*BG.h, z:0.35+Math.random()*0.65, vx:(Math.random()-0.5)*5, vy:(Math.random()-0.5)*5,
    tint:hexRgb(BG_TITLE[BG.nodes.length%BG_TITLE.length]), ph:Math.random()*6.28 });
  BG.nodes.length = want;
}
function bgKick(n){ BG.kick = Math.min(1.6, BG.kick+(n||1)); } // a hit lands: the field flinches
function bgFrame(now){
  BG.raf = requestAnimationFrame(bgFrame);
  if(document.hidden || META.bg3d===false) return;
  if(++BG.frame%2) return; // thirty frames a second is plenty for something this slow
  const dt = Math.min(0.1, (now-BG.last)/1000 || 0.033); BG.last = now;
  const calm = !!META.calm, m = bgMood(), cx = BG.cx, d = BG.d, W = BG.w, H = BG.h, t = now/1000;
  for(let i=0;i<3;i++) BG.col[i] += (m.c[i]-BG.col[i])*Math.min(1, dt*1.5); // color eases to wherever you are
  BG.kick *= Math.pow(0.02, dt);
  const sp = (calm ? 0.25 : 1)*m.energy, base = BG.col, link = Math.min(170, Math.max(110, W/9));
  cx.setTransform(d,0,0,d,0,0); cx.clearRect(0,0,W,H);
  // two soft clouds of the place's color, wandering
  for(let i=0;i<2;i++){
    const gx = W*(0.5+0.38*Math.sin(t*0.05+i*2.4)), gy = H*(0.5+0.36*Math.cos(t*0.04+i*1.7)), r = Math.max(W,H)*0.42;
    const g = cx.createRadialGradient(gx,gy,0,gx,gy,r);
    g.addColorStop(0, "rgba("+base.map(Math.round).join(",")+","+(0.085+0.05*BG.kick)+")"); g.addColorStop(1, "rgba(0,0,0,0)");
    cx.fillStyle = g; cx.fillRect(0,0,W,H);
  }
  const ns = BG.nodes, rgb = n => m.mixed ? n.tint : base.map((v,i)=>v*0.8+n.tint[i]*0.2);
  for(const n of ns){ // everything drifts up and to the left, like a feed scrolling by; nearer posts move faster
    n.x += (n.vx-7*n.z)*sp*dt + (Math.random()-0.5)*BG.kick*5; n.y += (n.vy-3.5*n.z)*sp*dt + (Math.random()-0.5)*BG.kick*5;
    if(n.x<-20) n.x += W+40; else if(n.x>W+20) n.x -= W+40;
    if(n.y<-20) n.y += H+40; else if(n.y>H+20) n.y -= H+40;
  }
  cx.lineWidth = 1;
  for(let i=0;i<ns.length;i++) for(let j=i+1;j<ns.length;j++){ // threads between posts that are close
    const a = ns[i], b = ns[j], dx = a.x-b.x, dy = a.y-b.y, q = dx*dx+dy*dy;
    if(q>link*link) continue;
    const al = (1-Math.sqrt(q)/link)*0.32*Math.min(a.z,b.z)*(1+BG.kick);
    cx.strokeStyle = "rgba("+rgb(a).map(Math.round).join(",")+","+al.toFixed(3)+")";
    cx.beginPath(); cx.moveTo(a.x,a.y); cx.lineTo(b.x,b.y); cx.stroke();
  }
  for(const n of ns){
    const c = rgb(n).map(Math.round).join(","), tw = 0.75+0.25*Math.sin(t*0.8+n.ph), r = 1.1+1.9*n.z;
    cx.fillStyle = "rgba("+c+","+(0.13*n.z*tw).toFixed(3)+")"; cx.beginPath(); cx.arc(n.x,n.y,r*4.2,0,7); cx.fill();
    cx.fillStyle = "rgba("+c+","+(0.92*n.z*tw).toFixed(3)+")"; cx.beginPath(); cx.arc(n.x,n.y,r,0,7); cx.fill();
  }
  // a signal runs from one post to a neighbor: something being said, passed on
  if(!calm && t>BG.nextPulse){
    BG.nextPulse = t + (0.5+Math.random()*1.1)/m.energy;
    const a = ns[Math.floor(Math.random()*ns.length)], near = ns.filter(b=>b!==a && Math.hypot(a.x-b.x,a.y-b.y)<link);
    if(near.length) BG.pulses.push({ a, b:near[Math.floor(Math.random()*near.length)], p:0 });
  }
  BG.pulses = BG.pulses.filter(pl=>{
    pl.p += dt*1.5*m.energy; if(pl.p>=1) return false;
    const x = pl.a.x+(pl.b.x-pl.a.x)*pl.p, y = pl.a.y+(pl.b.y-pl.a.y)*pl.p, c = base.map(v=>Math.round(v*0.5+127)).join(",");
    cx.strokeStyle = "rgba("+c+","+(0.5*(1-pl.p)).toFixed(3)+")"; cx.beginPath(); cx.moveTo(pl.a.x,pl.a.y); cx.lineTo(x,y); cx.stroke();
    cx.fillStyle = "rgba("+c+",.95)"; cx.beginPath(); cx.arc(x,y,2,0,7); cx.fill();
    cx.fillStyle = "rgba("+c+",.18)"; cx.beginPath(); cx.arc(x,y,7,0,7); cx.fill();
    return true;
  });
}
function applyBackground(){
  const want = META.bg3d!==false;
  document.body.classList.toggle("bg3d", want);
  if(!BG.cv){
    const cv = document.createElement("canvas"); cv.id = "bg-canvas"; cv.setAttribute("aria-hidden", "true");
    document.body.insertBefore(cv, document.body.firstChild);
    BG.cv = cv; BG.cx = cv.getContext("2d");
    if(!BG.cx) return; // no canvas: the plain backdrop stays
    bgSize(); window.addEventListener("resize", bgSize);
    BG.raf = requestAnimationFrame(bgFrame);
  }
  if(!want && BG.cx) BG.cx.clearRect(0,0,BG.cv.width,BG.cv.height);
}

/* ---------- modal helpers ---------- */
/* One way of asking "are you sure", used wherever something can't be taken back: what will happen, a plain way out, and
   the action itself named on the button. `back` puts whatever was on screen before back again. */
function confirmBox(o, onYes, back){
  openModal("<h2>"+o.title+"</h2><div class='note confirm-body'>"+o.body+"</div>"
    + "<div class='row'><button class='btn small' id='cf-no'>"+(o.no || "← never mind")+"</button><button class='btn "+(o.safe ? "" : "danger")+"' id='cf-yes'>"+o.yes+"</button></div>");
  $("cf-no").onclick = ()=>{ sfx("click"); back ? back() : closeModal(); };
  $("cf-yes").onclick = ()=>{ sfx("click"); onYes(); };
  navSet($("cf-no")); // the safe answer is the one already under your thumb
}
function openModal(html){
  const p=$("modal-panel"); p.innerHTML=html; p.scrollTop=0;
  // a narrow screen has no side column to read from while you choose, so the dialog carries your numbers with it
  if(G && !G.over && !setupStep && G.stats && window.innerWidth<900 && $("screen-map").classList.contains("active") && !/^<h2>(⚙️ SETTINGS|YOUR BUILD|HOW TO|leaderboard|CODEX)/.test(html)) p.insertAdjacentHTML("afterbegin", runStrip());
  $("modal").classList.remove("hidden");
  placeModal();
  navRefresh();
  // the map doesn't redraw while a dialog is up, so the header would still show the numbers from before it (a fight
  // just won, a relic just taken): bring it up to date now, since it is what the choice in this dialog is made by
  if(G && !G.over && G.stats && !setupStep && $("screen-map").classList.contains("active")) renderHUD();
}
function runStrip(){
  const s = G.stats;
  return si("<div class='mstats'><div class='mnum'><span>❤️ "+Math.round(s.hp)+"/"+s.maxhp+"</span><span>⚔️ "+s.atk+"</span><span>🛡️ "+s.arm+"</span><span>💨 "+s.spd+"</span><span>✨ "+Math.round(s.crit)+"%</span><span>🌀 "+Math.round(s.dodge)+"%</span></div>"
    + "<div class='mrel'>"+G.relics.map((id,i)=>ICONS[id] ? "<img class='relic-ico "+tierCls(tierAt(i))+"' src='"+ICONS[id]+"' alt='' data-rid='"+id+"' data-tier='"+tierAt(i)+"'>" : "").join("")
    + setRows(G.relics).map(r=>"<i class='"+(r.on.length?"on":"")+"' style='--sc:"+r.t.color+"' title='"+esc(r.t.name)+"'>"+setIco(r.t)+" "+r.c+(r.next ? "/"+r.next[0] : "")+"</i>").join("")+"</div></div>");
}
/* During a run on a wide screen, a mint, shop or event opens over the map and leaves the right-hand column in view:
   your stats, relics and synergies are what the decision is made from. Everywhere else it is centered as before. */
function placeModal(){
  const m = $("modal"), b = document.querySelector("#screen-map .board");
  const r = b && G && !G.over && $("screen-map").classList.contains("active") && window.innerWidth>=900 ? b.getBoundingClientRect() : null;
  const on = !!r && r.width>=500;
  m.classList.toggle("inboard", on);
  if(on){ // the map's own rectangle, top and bottom as well: it must not spill over the banner or the day strip
    const top = Math.max(0, Math.round(r.top)-6), bottom = Math.min(window.innerHeight, Math.round(r.bottom)+6);
    m.style.setProperty("--bl", Math.max(0, Math.round(r.left)-8)+"px"); m.style.setProperty("--bw", Math.round(r.width)+16+"px");
    m.style.setProperty("--bt", top+"px"); m.style.setProperty("--bh", Math.max(320, bottom-top)+"px");
  }
}
window.addEventListener("resize", ()=>{ if(!$("modal").classList.contains("hidden")) placeModal(); });
function closeModal(){ $("modal").classList.add("hidden");
  if(altarHold) setTimeout(()=>{ if(altarHold && G && !G.over && $("modal").classList.contains("hidden") && $("screen-map").classList.contains("active") && G.map[G.py][G.px]===T.ALTAR) openAltar(); }, 0); // an altar isn't walked away from for free
  if(setupStep) setTimeout(()=>{ if(setupStep && $("modal").classList.contains("hidden") && $("screen-map").classList.contains("active")) setupStep(); }, 0); setTimeout(pump,0); setTimeout(navRefresh,0); }

/* THE CANCEL IS COMING — engine part 3: combat, endings, avatar/title screens, init */
/* The fight log is a conversation: what goes your way sits on the left in your colors, what goes the enemy's way on
   the right in theirs, and the fight's own beats (rounds, turn order, the summary) in the middle. A line can say which
   side it belongs to; otherwise its color decides. Lines and pieces marked dbg are the working (the rolls, the armor,
   the math) and only show with "details" on; they are always in what "copy" takes, for a bug report. */
const logSide = c => /\b(rnd|sum)\b/.test(c) ? "sys" : /\bbad\b/.test(c) ? "foe" : /\b(good|heal|crit|gold)\b/.test(c) ? "you" : "sys"; // a line that doesn't say whose it is
function clog(msg, cls, side){
  const el=$("combat-log"); const d=document.createElement("div"), c = cls||"";
  side = side || logSide(c);
  d.className = (c ? c+" " : "")+"L-"+side; d.innerHTML=si(msg).replace(/🗝️/g, KEY_ICO).replace(/📌/g, PIN_SVG);
  const stick = el.scrollTop+el.clientHeight >= el.scrollHeight-30; // reading back up the log isn't yanked down by every new line
  el.appendChild(d); if(stick) el.scrollTop=el.scrollHeight;
}
const roundHead = (n, a, b) => { const hp = f => Math.max(0, Math.round(f.hp))+"/"+f.maxhp;
  return "<span>❤️ "+hp(a)+"</span><b>round "+n+"</b><span>"+hp(b)+" ❤️</span>"; };
function clogClear(){ // an empty log, with its two buttons pinned to the top
  const el = $("combat-log"); el.innerHTML = "<div class='log-bar'><span class='lb-k'><i>◂ you</i><i>them ▸</i></span><button class='lb-v' aria-pressed='"+!!META.logv+"' title='show the rolls and the math behind every line'>🔍 details</button><button class='lb-c' title='copy the whole fight log, details included'>📋 copy</button></div>";
  el.classList.toggle("verbose", !!META.logv);
  const v = el.querySelector(".lb-v"), c = el.querySelector(".lb-c");
  v.onclick = ()=>{ sfx("click"); META.logv = !META.logv; saveMeta(); v.setAttribute("aria-pressed", META.logv); el.classList.toggle("verbose", META.logv); if(META.logv) el.scrollTop = el.scrollHeight; };
  c.onclick = ()=>{ sfx("click");
    const mark = {you:"  YOU  |", foe:"  FOE  |", sys:"       |"};
    const txt = [...el.children].filter(d=>!d.classList.contains("log-bar")).map(d=>{
      if(d.classList.contains("rnd")) return "---- "+[...d.children].map(x=>x.textContent.trim()).join("  ·  ")+" ----";
      const side = (d.className.match(/L-(\w+)/)||[])[1] || "sys", t = d.cloneNode(true);
      t.querySelectorAll(".dbg").forEach(x=>x.textContent = " ["+x.textContent.trim()+"]"); t.querySelectorAll("img").forEach(x=>x.replaceWith(x.alt||""));
      return mark[side]+" "+t.textContent.replace(/\s+/g," ").trim(); }).join("\n");
    const head = "the cancel is coming · fight log · "+$("combat-title").textContent+(G && G.day ? " · day "+G.day : "")+(BUILD ? " · build "+BUILD : "")+"\n";
    const ok = ()=>{ c.textContent = "✓ copied"; setTimeout(()=>{ c.textContent = "📋 copy"; }, 1400); };
    try{ navigator.clipboard.writeText(head+txt).then(ok, ()=>{ c.textContent = "can't copy"; }); }catch(e){ c.textContent = "can't copy"; } };
}
function combatBars(you, foe, lead){
  for(const [id, c] of [["you",you],["foe",foe]]){
    const w = clamp(100*c.hp/c.maxhp,0,100)+"%";
    $("chp-"+id).style.width = w; $("chp-"+id+"-g").style.width = w; // the pale ghost bar catches up a moment later
    const sh = $("chp-"+id+"-s"); // a shield is drawn on the bar it protects, and is seen going down
    if(sh){ const v = Math.max(0, c.shield||0); sh.style.width = clamp(100*v/c.maxhp,0,100)+"%"; sh.classList.toggle("on", v>0);
      if(v < (+sh.dataset.v||0) - 0.5 && !META.calm){ sh.classList.remove("chip"); void sh.offsetWidth; sh.classList.add("chip"); } sh.dataset.v = v; }
  }
  STAGE.sets("you", you.sets); STAGE.sets("foe", foe.sets);
  if(!STAGE.led){ STAGE.led = true; const who = lead || (you.spd>=foe.spd ? "you" : "foe"); setTimeout(()=>{ if($("screen-combat").classList.contains("active")) ptag(who, "strikes first", "first", 2200); }, 350); }
  $("chp-you-t").textContent=Math.max(0,Math.round(you.hp))+" / "+you.maxhp+(you.shield>0?" 🕯️"+you.shield:"");
  { // health coming back is worth seeing: the bar lights green for a moment whenever it goes up
    const bar = $("chp-you").parentElement, was = +bar.dataset.hp;
    if(was===was && you.hp > was+0.5 && !META.calm){ bar.classList.remove("healed"); void bar.offsetWidth; bar.classList.add("healed"); }
    bar.dataset.hp = you.hp;
  }
  $("chp-foe-t").textContent=Math.max(0,Math.round(foe.hp))+" / "+foe.maxhp+(foe.shield>0?" 🕯️"+foe.shield:"");
  { // the match-up in numbers, both sides, kept current as the fight changes them
    const chip = (ico, label, v, extra, cls) => "<span data-k='"+ico+"' title='"+label+"'"+(cls ? " class='"+cls+"'" : "")+">"+si(ico)+" <b>"+v+"</b>"+(extra||"")+"</span>";
    const nd = (you.hx||{}).noDodge, fnd = (foe.hx||{}).noDodge;
    const hard = you.hard||0, heft = heftOf(you.maxhp);
    $("you-stats").innerHTML = chip("⚔️","attack"+(heft ? " (plus "+heft+" from heft on every hit)" : ""), Math.round(you.atk)+(hard ? "<i>+"+hard+"</i>" : ""), "", hard ? "up" : "")
      + chip("🛡️","armor", you.arm) + chip("💨","speed: the faster side strikes first", you.spd, "", you.spd>=foe.spd ? "lead" : "")
      + chip("✨","crit chance", Math.round(you.crit)+"%") + (nd ? chip("🌀","dodge is switched off by the other side", Math.round(you.dodge||0)+"%", "", "off") : chip("🌀","dodge chance", Math.round(you.dodge||0)+"%"))
      + (you.shield>0 ? chip("🕯️","shield", you.shield, "", "up") : "");
    $("foe-stats").innerHTML = chip("⚔️","attack", Math.round(foe.atk), "", foe.chill>0 ? "down" : "")
      + chip("🛡️","armor", Math.max(0, foe.arm)) + chip("💨","speed: the faster side strikes first", foe.spd, "", foe.spd>you.spd ? "lead" : "")
      + chip("✨","crit chance", Math.round(5+(foe.lck||0)/2)+"%")
      + (foe.dodge>0 ? chip("🌀", fnd ? "dodge is switched off by your build" : "dodge chance", Math.round(foe.dodge)+"%", "", fnd ? "off" : "") : "")
      + (foe.shield>0 ? chip("🕯️","shield", foe.shield, "", "up") : "")
      + (foe.adapt ? chip("📈","the timeline pushed back: this one was raised to meet your build", "+"+Math.round(foe.adapt*100)+"%", "", "down") : "");
  }
  // a number that moves says so: an arrow on the chip, green when it helps you and red when it doesn't
  for(const side of ["you","foe"]) for(const el of $(side+"-stats").querySelectorAll("span[data-k]")){
    const k = side+el.dataset.k, v = parseFloat(el.querySelector("b").textContent), was = STAGE.prev[k]; STAGE.prev[k] = v;
    if(was==null || v!==v || v===was || META.calm) continue;
    const up = v>was; el.classList.add("moved", (up===(side==="you")) ? "mgood" : "mbad"); el.dataset.d = (up ? "▲" : "▼")+Math.abs(Math.round((v-was)*10)/10);
  }
  { // the fight at a glance: whose share of health is holding up
    const a = clamp(you.hp/you.maxhp,0,1), b = clamp(foe.hp/foe.maxhp,0,1), t = $("tug");
    if(t){ t.style.setProperty("--tug", (a+b>0 ? 100*a/(a+b) : 50).toFixed(1)+"%"); t.classList.toggle("ahead", a>b+0.02); t.classList.toggle("behind", b>a+0.02);
      $("tug-you").textContent = Math.round(a*100)+"%"; $("tug-foe").textContent = Math.round(b*100)+"%"; }
  }
  // the portraits wear what is happening to them
  const pf = $("port-foe"), py = $("port-you");
  for(const [c,on] of [["burning",foe.burn>0],["bleeding",foe.bleed>0],["chilled",foe.chill>0],["poisoned",foe.poison>0],["stunned",foe.stun>0]]) pf.classList.toggle(c, !!on);
  for(const [c,on] of [["burning",you.burn>0],["bleeding",you.bleed>0],["chilled",you.chill>0],["poisoned",you.poison>0]]) py.classList.toggle(c, !!on); // in a hill fight you wear what the king's build does to you
  pf.classList.toggle("shielded", foe.shield>0);
  py.classList.toggle("hurt", you.hp>0 && you.hp<=you.maxhp*0.3); py.classList.toggle("shielded", you.shield>0); py.classList.toggle("stunned", (you.stun||0)>0);
  // what is being done to each side's healing, in words: there is no hover on a phone
  const hxChips = h => { if(!h) return ""; const o = [];
    if(h.mult===0) o.push(["can't heal", "no", "nothing heals this fighter right now"]);
    else if(h.mult!=null && h.mult<1) o.push(["heals −"+Math.round((1-h.mult)*100)+"%", "", "healing is cut"]);
    if(h.block) o.push(["next heal blocked", "no", "the next heal will not happen"]);
    if(h.noProc) o.push(["no lifesteal", "", "nothing heals off a hit, a dodge or being hit"]);
    if(h.reflect) o.push(["overheal hurts", "back", "healing past full health comes back as damage"]);
    return o.map(x=>"<span class='hx "+x[1]+"' title='"+x[2]+"'>"+x[0]+"</span>").join(""); };
  const hxBar = (id, h) => { const b = $("chp-"+id).parentElement, none = !!(h && (h.mult===0 || h.block)); b.classList.toggle("noheal", none); b.classList.toggle("cutheal", !!h && !none && h.mult!=null && h.mult<1); };
  hxBar("foe", foe.hx); hxBar("you", you.hx);
  const worn = c => [["🔥",c.burn,"burning"],["🩸",c.bleed,"bleeding"],["🧊",c.chill,"chilled"],["🐍",c.poison,"poisoned"],["🚬",c.ratio,"ratio'd: heals half as well"],["💫",c.stun,"stunned"]]
    .filter(x=>x[1]>0).map(x=>"<span title='"+x[2]+"'>"+x[0]+x[1]+"</span>").join("");
  // what this enemy does, said before it does it
  const traits = f => { const o = [], pc = n => Math.round(n*100);
    if(f.id==="cancel"){ const sn = f.mech.split(/\.\s+/), left = 5-((f.tk||0)%5); // two things, so two badges
      o.push(["📵 cancels a relic", (f.tk||0)>0 ? "spent" : "", sn[0]+"."]); o.push(["📉 ratio'd in "+left, left===1 ? "soon" : "", sn[1]||""]); }
    else if(f.mech) for(const part of (/^[A-Z' ]+:/.test(f.mech) ? [f.mech] : f.mech.split(/\.\s+/).filter(Boolean))) // a named mechanic is one badge; anything else is a badge per sentence
      o.push(["⚠️ "+(/^[A-Z' ]+:/.test(part) ? part.split(":")[0] : part.replace(/\.$/,"")).toLowerCase(), "", part]);
    if(f.regen) o.push(["✨ mends "+pc(f.regen)+"% a tick", f.hx && f.hx.mult===0 ? "spent" : "", "it heals itself every tick. something that stops healing would help"]);
    if(f.trait==="revive") o.push(f.revived ? ["💀 got back up", "spent", "it has used its one revive"] : ["💀 gets up once", "", "the first time it dies it comes back at half health"]);
    if(f.trait==="hard") o.push(["🧀 +1 ATK a round", "", "it hits harder the longer the fight lasts"]);
    if(f.trait==="creeper") o.push(["💥 blows up on death", "", "it explodes when it dies, but can't finish you"]);
    if(f.trait==="bomber") o.push(["🎈 bomb in "+(4-((f.tk||0)%4)), (f.tk||0)%4===3 ? "soon" : "", "8 damage every 4th tick, whatever your armor"]);
    if(f.trait==="mirror") o.push(["🪞 copied your attack", "", "it hits at least 60% as hard as you do"]);
    if(f.trait==="smoker") o.push(["🚬 secondhand smoke", "", "you heal half as well while it stands. a Face Mask keeps the smoke out"]);
    if(f.trait==="thief") o.push(["💸 steals $CULT"+(f.stolen ? " · holds "+f.stolen : ""), "", "every hit takes $CULT. kill it to get it back"]);
    return o.map(x=>"<span class='trait "+x[1]+"' title='"+esc(x[2])+"'>"+x[0]+"</span>").join(""); };
  $("foe-status").innerHTML = traits(foe) + worn(foe) + hxChips(foe.hx);
  if($("you-status")) $("you-status").innerHTML = worn(you) + hxChips(you.hx);
}
/* Every kind of damage has its own look. The fight log already says what happened, so the effect is read from it:
   [which portrait, which effect]. */
const LOG_FX = [ [/\(guarded\)/, "foe", "guard"], [/^🔥/, "foe", "burn"], [/^🩸 The curse/, "", ""], [/^🩸/, "foe", "bleed"], [/^🐍/, "foe", "poison"], [/^⚡/, "foe", "shock"],
  [/freezes solid/, "foe", "frost"], [/^🛡️ Your armor/, "foe", "thorns"], [/^🧿/, "foe", "eye"], [/^🪖 War Room/, "foe", "warroom"], [/^🕷️/, "foe", "bleed"], [/^📍/, "foe", "guard"], [/caught off guard/, "foe", "vibe"], [/^💨 You (dodge|slip)/, "you", "dodge"],
  [/^🕯️/, "you", "ward"], [/^(🧸|🦊|🦖|📮)/, "foe", "pounce"], [/^💥|^🎈/, "you", "blast"], [/^📉/, "you", "ratio"], [/^📢/, "you", "fud"], [/^🏦|^💸 .* pockets/, "you", "drain"], [/^🌀/, "you", "vibe"], [/^📵/, "you", "xout"], [/^⚖️/, "you", "gavel"] ];
function logFx(m){ const t = m.replace(/<[^>]+>/g,""); for(const [rx, side, kind] of LOG_FX) if(rx.test(t)) return side ? [side, kind] : null; return null; }
function hitFx(side, kind){
  if(META.calm) return;
  const port = $("port-"+side); if(!port) return;
  const d = document.createElement("div"); d.className = "hitfx fx-"+kind;
  if(kind==="slash" || kind==="crit") d.style.setProperty("--rot", (-50+Math.random()*100).toFixed(0)+"deg");
  if(["bleed","burn","poison","frost","pounce","blast","drain","gbreak","warroom"].includes(kind)) d.innerHTML = Array.from({length:kind==="frost"?7:6}, (_,i)=>"<i style='--a:"+Math.round(i*360/6+Math.random()*30)+"deg;--d:"+(30+Math.round(Math.random()*40))+"px'></i>").join("");
  port.appendChild(d); setTimeout(()=>d.remove(), 700);
}
function critFlash(){ if(META.calm) return; const s = $("screen-combat"); s.classList.remove("critflash"); void s.offsetWidth; s.classList.add("critflash"); setTimeout(()=>s.classList.remove("critflash"), 260); }
function clash(side, crit){ // the middle of the stage reacts to every blow
  if(META.calm) return;
  const v = document.querySelector("#screen-combat .vs"); if(!v) return;
  v.classList.remove("clash-you","clash-foe","clash-crit"); void v.offsetWidth;
  v.classList.add(side==="foe" ? "clash-you" : "clash-foe"); if(crit) v.classList.add("clash-crit");
}
function lunge(side){ // the attacker jabs toward the other portrait
  const c = $("port-"+side), cls = side==="you" ? "lunge-r" : "lunge-l";
  c.classList.remove(cls); void c.offsetWidth; c.classList.add(cls);
}
function floatText(side, text, cls){
  const d=document.createElement("div"); d.className="float "+(cls||""); d.textContent=text;
  d.style.left=(25+Math.random()*50)+"%";
  const hk = /hblock/.test(cls) ? "noheal" : /hback/.test(cls) ? "backheal" : /hcut/.test(cls) ? "cutheal" : /gbreak/.test(cls) ? "gbreak" : ""; // healing stopped, turned back or cut: the portrait shows which
  if(hk){ d.style.left = "50%"; hitFx(side, hk); if(hk!=="cutheal") sfx("click"); }
  $("port-"+side).appendChild(d); setTimeout(()=>d.remove(), 900);
}
function shake(side){
  const c=$("port-"+side); c.classList.remove("hit"); void c.offsetWidth; c.classList.add("hit");
  setTimeout(()=>c.classList.remove("hit"), 300); // back to breathing
  if(side==="you") shutEyes(240); // she flinches
}

/* The fight itself: no DOM and no writes to G, so the same rules can be played on screen
   (startCombat) or run silently many times to estimate the odds (fightOdds).
   io = { log(msg,cls), hit(side,dmg,crit), float(side,text,cls), strip(F) }. */
const NOIO = { log(){}, hit(){}, float(){}, strip(){} };
const dbg = a => a.length ? " <span class='dbg'>"+a.join(" ")+"</span>" : ""; // the working behind a line, for the log's details
function fightEngine(foeDef, opts, io){
  const boss = opts.boss || null;
  const st = { relics:[...G.relics], tiers:G.relics.map((_,i)=>tierAt(i)), cult:G.cult, memUsed:!!G.memUsed };
  const lose = i => { st.relics.splice(i,1); st.tiers.splice(i,1); }; // one item goes; a duplicate of it would stay // what the fight may change; the caller writes it back
  let base = G.stats;
  // THE CANCEL: cancels one relic at fight start
  if(boss && boss.id==="cancel" && st.relics.length){
    const gi = Math.floor(rnd()*st.relics.length), gone = st.relics[gi];
    lose(gi);
    const s = computeStats(st.relics);
    base = {...s, hp: clamp(Math.round(G.stats.hp/G.stats.maxhp*s.maxhp), 1, s.maxhp)};
    io.log("📵 THE CANCEL has cancelled <b>"+relicById(gone).name+"</b>. It is gone.", "bad");
  }
  const tribe = G.tribe; // the class fighting this fight (the king's, on their side of a duel)
  const you = {...base, stun:0, wartime:true, blunt:true, compTick:0, shield:0, suppressed:new Set()};
  const foe = {...foeDef, poison:0, stun:0, stolen:0, burn:0, bleed:0, chill:0};
  const F = { you, foe, st, tick:0, over:false, win:false, fxDelay:0, dodges:0, dealt:{}, took:0, hurt:{}, guarded:0 };
  const credit = (what, n) => { if(!(n>0)) return; F.dealt[what] = (F.dealt[what]||0) + n; // who did the damage, for the summary after the fight
    if(foe.puppet && what!=="✨ crits" && what!=="⚔️ hits") (foe.direct = foe.direct||{})[what] = (foe.direct[what]||0) + n; }; // in a duel, what didn't come from a swing lands as it happens (see F.take)
  const hurtBy = (what, n) => { if(n>0) F.hurt[what] = (F.hurt[what]||0) + n; };   // and what did it to you
  const act = id => st.relics.includes(id) && !you.suppressed.has(id);
  const set = (id,n) => (you.sets[id]||0) >= n;
  const done = win => {
    if(win && foe.trait==="revive" && !foe.revived){ // Death Knights get up once
      foe.revived = true; foe.hp = 0;
      if(!mend(foe.maxhp*0.5) || foe.hp<=0){ io.log("💀 "+foe.name+" tries to get back up, and can't.", "good"); F.over = true; F.win = true; return; } // nothing left to stand up with
      foe.poison = 0;
      io.log("💀 "+foe.name+" was burned once already. It gets back up.", "bad"); io.float("foe","revived","psn");
      return;
    }
    if(win && foe.trait==="creeper" && !F.over){ // goes off when it dies, but can't finish you
      const d = Math.min(8, Math.round(you.hp)-1);
      if(d>0){ you.hp-=d; hurtBy("💥 the blast", d); io.log("💥 "+foe.name+" blows up in your face for "+d+".", "bad"); io.hit("you",d,false); }
    }
    F.over=true; F.win=win;
  };
  /* What the other side is doing to this fighter's healing. In an ordinary fight nothing sets it (enemies don't carry
     relics); in a duel the other build's anti-heal is handed across each round: {mult, noProc, reflect, block, noDodge}. */
  you.hx = {};
  const syn = id => { if(io.syn) io.syn(id); }; // a synergy doing something, for the stage to show
  const hxAt = {}; // a heal that is stopped every tick says so every other tick, not every time
  const stopped = (side, text) => { if(hxAt[side]!=null && F.tick-hxAt[side]<2) return; hxAt[side] = F.tick; io.float(side, text, "hblock"); };
  const cutTag = m => m!=null && m<1 ? " ▼"+Math.round((1-m)*100)+"%" : "";
  /* Every heal is written to the fight log with what it came from and what it gave. `why` is that source ("💚 Cult
     Robe"); the lines are phrased "for you" so a king's side of a hill fight reads right when it is retold. Returns
     what happened, for the few callers that write their own line. */
  const nm = id => "💚 "+relicById(id).name;
  const heal = (n, proc, why) => { // proc: healing that comes off the enemy (a hit, a dodge, being hit)
    const hx = you.hx || {}, say = (t, c) => { if(why) io.log(why+": "+t, c||"heal"); return t; };
    if(proc && hx.noProc){ stopped("you", "NO LIFESTEAL"); return say("your heal is blocked.", "sub bad"); }
    if(hx.block){ hx.block = false; io.float("you","HEAL BLOCKED","hblock"); return say("your heal is blocked.", "sub bad"); }
    if(hx.mult!=null){ n *= hx.mult; if(n<=0){ stopped("you", "CAN'T HEAL"); return say("you can't heal right now.", "sub bad"); } }
    if(tribe==="lolita") n *= 1.5; // LOVEBOMBER
    n = grow(n); // healing keeps pace with the days, like burn and companions do: a heal sized for day 1 was a rounding error by day 6
    let amt = n*(act("heart_tattoo")?2:1);
    const before = you.hp, want = you.hp + amt;
    if(hx.reflect && want>you.maxhp){ const back = Math.round(want-you.maxhp); you.hp = Math.min(you.maxhp, want); you.hp -= back; hurtBy("⛓️ healing turned back", back); io.log("⛓️ Too much. "+back+" of that healing comes back as damage.", "bad"); io.float("you","↩ -"+back,"hback"); return "turned back."; }
    you.hp = Math.min(you.maxhp, want);
    const got = Math.round(you.hp-before); let over = 0;
    if(you.hp>before) io.float("you", "+"+(you.hp-before)+cutTag(hx.mult), cutTag(hx.mult) ? "heal hcut" : "heal");
    if(want>you.maxhp && (set("grass",3) || tribe==="lolita")){ if(set("grass",3)) syn("grass"); over = Math.round(want-you.maxhp); you.shield += over; io.float("you","+"+over+" shield","heal"); } // TOUCH GRASS: nothing healed is wasted
    if(!got && !over) return ""; // already at full health: nothing happened, so nothing is said
    return say((got ? "+"+got+" HP" : "")+(got && over ? " and " : "")+(over ? "+"+over+" shield" : "")+" for you"+(act("heart_tattoo") ? " (doubled)" : "")+(cutTag(hx.mult) ? " (cut "+Math.round((1-hx.mult)*100)+"%)" : "")+".");
  };
  const foeHeal = () => { // how much of its healing the enemy keeps, given what you carry and what is on it
    let m = 1;
    if(foe.ratio>0) m *= 0.5;
    if(act("lab_coat") && foe.poison>0) m *= 0.25;
    if(act("cigar") && foe.burn>0) m = 0;
    return m;
  };
  Object.defineProperty(foe, "hx", { configurable:true, get:()=>({ mult:foeHeal(), block:!!foe.denied, reflect:act("prison_uniform") && !!foe.regen }) }); // for the stage to show
  if(boss && boss.mechanic) foe.mech = boss.mechanic;
  F.hexOut = () => { // handed to the other side of a duel
    const o = { mult:foeHeal(), noProc:act("face_mask"), reflect:act("prison_uniform"), noDodge:act("vr_goggles"), block:!!foe.denied, strip:!!foe.stripped };
    foe.denied = false; foe.stripped = false;
    return o;
  };
  const mend = (amt, why) => { // an enemy healing itself, in an ordinary fight
    if(foe.denied){ foe.denied = false; io.log("🥊 "+foe.name+" tries to recover. Not this time.", "good"); io.float("foe","HEAL BLOCKED","hblock"); return 0; }
    const m = foeHeal();
    amt = Math.round(amt*m);
    if(amt<=0){ io.log("🚬 "+foe.name+" can't heal.", "good"); stopped("foe", "CAN'T HEAL"); return 0; }
    const want = foe.hp+amt, back = act("prison_uniform") && want>foe.maxhp ? Math.round(want-foe.maxhp) : 0;
    foe.hp = Math.min(foe.maxhp, want) - back;
    if(back){ credit("⛓️ Prison Uniform", back); io.log("⛓️ Prison Uniform: "+back+" of its healing turns on it.", "good"); io.float("foe","↩ TURNED BACK","hback"); io.hit("foe", back, false); }
    else { io.float("foe", "+"+amt+cutTag(m), cutTag(m) ? "heal hcut" : "heal"); io.log("✨ "+foe.name+" mends "+amt+"."+(cutTag(m) ? " <i class='nt'>(cut "+Math.round((1-m)*100)+"%)</i>" : ""), "sub bad"); }
    return amt;
  };
  const eat = id => { // a meal is used up when it is eaten, unless FAST FOOD keeps it on the plate
    if(set("food",3) && rnd()<0.4){ syn("food"); io.log("🍔 Still some left. <b>"+relicById(id).name+"</b> stays.", "good"); return; }
    lose(st.relics.indexOf(id)); io.strip(F);
  };
  const companion = (dmg, msg) => { // every companion hit goes through here so SQUAD applies to all of them
    dmg += set("squad",2) ? 3 : 0; if(set("squad",2)) syn("squad");
    foe.hp-=dmg; credit(msg.replace(/ (strikes|spins in|bites)$/, ""), dmg); io.log(msg+" for "+dmg+"."+dbg(set("squad",2) ? ["includes +3 SQUAD"] : []), "good"); io.hit("foe",dmg,false);
    if(set("squad",3)) heal(3, true, "💚 SQUAD");
  };
  you.swings = 0; you.block = act("hobbes") ? 1 : 0; you.sure = false; you.hard = 0;
  you.guard = tribe==="prep" ? 1 : 0; you.opener = tribe==="harajuku"; you.bail = tribe==="gyaru";
  const hunter = foe.id==="fud";
  you.helmet = act("bike_helmet"); you.stored = 0; you.bat = act("bat");
  if(set("agency",3)) you.sure = true;
  if(set("night",2) && G && G.phase==="night") syn("night");
  if(G && G.phase==="night" && (act("crescent") || set("night",2))) io.log("🌙 Night: "+[act("crescent") && "Crescent +4 ATK", set("night",2) && "NIGHT SHIFT +3 ATK, +10% dodge"].filter(Boolean).join(" · ")+" for you.", "heal");
  if(set("agency",3)) io.log("🕶️ THREE LETTER AGENCY: your first hit is a sure crit.", "heal");
  if(act("atf_agent") && (opts.elite || hunter)) io.log("🕶️ ATF Agent: "+foe.name+" deals 15% less to you.", "heal");
  if(hunter && act("airtag")){ foe.stun = 1; io.log("📍 Airtag: you knew it was coming. "+foe.name+" is caught flat.", "good"); }
  if(hunter && act("spider_tattoo")){ foe.bleed = 3; io.log("🕷️ "+foe.name+" walked through the web. It is already bleeding.", "good"); }
  if(boss && act("modelo")){ { const pc = Math.round(60*tm("modelo")); you.brew = 1+pc/100; you.atk = Math.round(you.atk*you.brew); io.log("🍺 <b>Modelo.</b> Down in one. +"+pc+"% ATK for this fight.", "good"); } eat("modelo"); }
  // burn: damage every tick. bleed: hurts the enemy each time it attacks. chill: saps its ATK, and can freeze it
  const bleedMax = () => set("blood",2) ? 6 : 4, chillMax = () => set("ice",2) ? 5 : 3;
  if(foe.trait==="hard") io.log("🧀 "+foe.name+" goes harder the longer this lasts.", "bad");
  if(foe.trait==="creeper") io.log("💥 "+foe.name+" will blow up when it dies.", "bad");
  if(foe.trait==="revive") io.log("💀 "+foe.name+" will get back up once.", "bad");
  if(foe.trait==="bomber") io.log("🎈 "+foe.name+" bombs you from a blimp every 4th tick.", "bad");
  io.strip(F);
  if(boss && boss.id==="lawsuit" && st.relics.length){ // injunction: the first relic is frozen all fight
    for(const id of st.relics.slice(0,1)) you.suppressed.add(id);
    const s2 = computeStats(st.relics.filter(r=>!you.suppressed.has(r)));
    you.atk=Math.round(s2.atk*(you.brew||1)); you.arm=s2.arm; you.spd=s2.spd; you.dodge=s2.dodge; you.crit=s2.crit; you.sets=s2.sets; // a Modelo already drunk still counts
    io.log("⚖️ INJUNCTION: "+relicById(st.relics[0]).name+" frozen.", "bad");
    io.strip(F);
  }
  if(!foe.puppet){ const line = (f, d, c) => "❤️ "+Math.round(f.hp)+"/"+f.maxhp+" · ⚔️ "+Math.round(f.atk)+" · 🛡️ "+f.arm+" · SPD "+f.spd+" · 💨 "+d+"% · crit "+c+"%";
    io.log("<span class='dbg'>you: "+line(you, you.dodge||0, you.crit||0)+"</span>", "dbg", "you");
    io.log("<span class='dbg'>"+foe.name+": "+line(foe, 0, act("airpods") ? 0 : 5+(foe.lck||0)/2)+(opts.elite ? " · elite" : "")+(foe.trait ? " · "+foe.trait : "")+"</span>", "dbg", "foe"); }
  if(boss && (boss.id==="allegations" || boss.id==="cancel") && act("tinfoil")) io.log("🧢 Tinfoil Hat: "+(boss.id==="allegations" ? "FUD can't suppress your relics." : "the ratio only cuts for 2."), "good");
  if(foe.trait==="mirror"){ foe.atk = Math.max(foe.atk, Math.round(you.atk*0.6)); io.log("🪞 "+foe.name+" copies your style.", "bad"); }
  if(foe.trait==="thief") io.log("💸 "+foe.name+" steals $CULT with every hit. Kill it to get it back.", "bad");
  if(foe.trait==="smoker"){ // secondhand smoke: you heal half as well while it stands. a Face Mask keeps it out
    if(act("face_mask")) io.log("😷 Face Mask: "+foe.name+"'s smoke doesn't reach you.", "good");
    else { you.hx = { mult:0.5 }; io.log("🚬 "+foe.name+" is smoking. In its smoke <b>you heal half as well</b>.", "bad"); }
  }
  const tv = (id, n) => Math.round(n*tm(id)); // a relic's number at its tier
  you.shield = (act("network_spirituality")?tv("network_spirituality",16):0) + (act("jesus_tank")?tv("jesus_tank",12):0) + (set("cult",2)?8:0);
  if(you.shield) io.log("🕯️ You start shielded for "+you.shield+".", "good");
  if(set("cult",2)) syn("cult");
  if(act("cookie") && you.hp<you.maxhp) heal(tv("cookie",14), false, "🍪 Cookie");
  if(act("vibe_shift")){ foe.stun=1; io.log("🌀 Vibe shift. "+foe.name+" is caught off guard.", "good"); }
  if(act("flame_emoji") && G){ const n = (G.hunters||[]).length + (hunter ? 1 : 0); // the one you're fighting has already left the trail
    if(n){ const b = tv("flame_emoji",2)*n; you.atk += b; io.log("🔥 Flame Emoji: "+n+" Schizoposter"+(n>1?"s":"")+" after you. <b>+"+b+" ATK</b> this fight.", "good"); } }

  let notes = [], math = []; // what changed the blow being worked out, for its line in the log; and all the working, for its details
  function dmgCalc(att, def, isYou){
    notes = []; math = [];
    let atk = !isYou && att.puppet ? att.nextDmg : att.atk; // in a duel the foe's swing carries what the other build dealt this round
    const pm = (n, what) => { if(n) math.push((n>0 ? "+" : "−")+Math.abs(Math.round(n*10)/10)+" "+what); };
    math.push((!isYou && att.puppet ? "landed " : "ATK ")+Math.round(atk));
    if(boss && boss.id==="bonkler911"){ const r = 0.5+rnd(); atk *= r; notes.push("chaos ×"+r.toFixed(2)); } // chaos
    if(isYou && you.hp < you.maxhp/2 && act("blood_splatter")){ atk += tv("blood_splatter",5); notes.push("+"+tv("blood_splatter",5)+" Blood Splatter"); }
    if(isYou && act("scarface")){ const b = Math.min(8, Math.floor(st.cult/40)); atk += b; pm(b, "Scarface"); }
    if(isYou && tribe==="gyaru"){ const b = Math.min(8, Math.floor(st.cult/100)); atk += b; pm(b, "DEGEN TRADER"); } // DEGEN TRADER: money hits
    if(isYou){ const h = heftOf(you.maxhp); atk += you.hard + (set("blood",3) ? foe.bleed : 0) + h; pm(you.hard, "going hard"); pm(h, "heft"); }
    if(isYou && set("blood",3) && foe.bleed>0) notes.push("+"+foe.bleed+" BLOODSPORT");
    if(!isYou && def===you){ atk *= 1 - 0.08*foe.chill; if(foe.chill>0) notes.push("chilled −"+8*foe.chill+"%"); if(foe.burn>0 && set("flame",3)){ atk *= 0.8; notes.push("burning −20%"); } }
    if(!isYou && act("beetleposting")){ atk *= 0.8; math.push("−20% Beetleposting"); }
    if(!isYou && act("atf_agent") && (opts.elite || hunter)){ atk *= 0.85; math.push("−15% ATF Agent"); }
    if(!isYou && act("bp_vest") && hunter){ atk *= 0.75; math.push("−25% Bulletproof Vest"); }
    if(!isYou && att.puppet){ // already past armor and crits on the other side: only what you carry can soften it now
      const cap = Math.ceil(you.maxhp * BAL.guardDuel);
      let d = Math.min(Math.max(1, Math.round(atk)), cap); // guarded: a duel is never one round long
      if(Math.round(atk) > cap) math.push("guard cap "+cap);
      if(def===you && act("fbi_cap")){ d = Math.max(1, d-tv("fbi_cap",3)); math.push("−"+tv("fbi_cap",3)+" FBI Cap"); }
      if(def===you && you.hp < you.maxhp/2 && act("hodl")){ d = Math.max(1, Math.round(d*0.7)); notes.push("HODL −30%"); }
      return {dmg:d, crit:false};
    }
    const critC = isYou ? you.crit : (act("airpods") ? 0 : 5 + att.lck/2);
    const arm = isYou && act("energy_sword") ? 0 : def.arm;
    math.push("− ARM "+arm+(isYou && act("energy_sword") && def.arm ? " (Energy Sword ignores "+def.arm+")" : ""));
    // your armor stops at most about two thirds of a hit: a wall of ARM is very hard to kill, not impossible
    const roll = randi(-1,1), floor = (!isYou && def===you) || (isYou && foe.king) ? Math.max(1, Math.ceil(atk*0.35)) : 1, raw = Math.round(atk - arm + roll); // a king's armor has the same limit
    let dmg = Math.max(floor, raw);
    math.push("roll "+(roll>0 ? "+" : roll<0 ? "−" : "±")+Math.abs(roll)); if(floor>raw) math.push("→ "+floor+" (armor stops at most 65%)");
    if(!isYou && def===you && set("war",4)){ const kept = Math.min(you.arm, Math.max(0, Math.round(atk) - dmg)); you.stored += kept; if(kept>0) notes.push("WAR ROOM stores "+kept); }
    let crit = false;
    const cr = rnd()*100;
    if(cr < critC || (isYou && you.sure)){ // crit chance past 100% isn't wasted: it becomes crit damage
      const x = (isYou && set("hype",4) ? 3 : 2) + (isYou ? Math.max(0, you.crit-100)*BAL.critOver : 0);
      dmg = Math.round(dmg * x); crit=true; math.push("· crit ×"+Math.round(x*100)/100+(isYou && you.sure ? " (sure)" : " (rolled "+Math.floor(cr)+" < "+Math.round(critC)+"%)")); }
    else math.push(!isYou && act("airpods") ? "· no crit (AirPods: it can't crit)" : "· no crit (rolled "+Math.floor(cr)+", needed < "+Math.round(critC)+"%)");
    if(isYou && crit){ if(you.sure) notes.push("sure crit"); if(set("hype",4)) notes.push("×3 HYPEBEAST"); }
    if(isYou){ if(crit && you.sure && set("agency",3) && !you.agencyDone){ you.agencyDone = true; syn("agency"); } if(crit && set("hype",4)) syn("hype"); if(set("blood",3) && foe.bleed>0) syn("blood"); you.sure = false; }
    if(isYou && crit && act("cigarette")){ dmg += tv("cigarette",4); notes.push("+"+tv("cigarette",4)+" Cigarette"); }
    if(isYou && act("bugatti") && foe.chill>=chillMax()){ dmg = Math.round(dmg*1.3); notes.push("×1.3 Bugatti"); }
    if(!isYou && def===you && act("fbi_cap")){ dmg = Math.max(1, dmg-tv("fbi_cap",3)); math.push("· −"+tv("fbi_cap",3)+" FBI Cap"); }
    if(!isYou && def===you && you.hp < you.maxhp/2 && act("hodl")){ dmg = Math.max(1, Math.round(dmg*0.7)); notes.push("HODL −30%"); }
    if(isYou && you.blunt && act("blunt")){ dmg*=3; you.blunt=false; crit=true; notes.push("×3 Blunt"); }
    return {dmg, crit};
  }
  function strike(att, def, isYou){
    const an = isYou?"You":foe.name, dn = isYou?foe.name:"you";
    // bonkler redirect
    if(!isYou && act("bonkler") && rnd()<0.15*tm("bonkler")){
      const {dmg,crit}=dmgCalc(foe,foe,false);
      foe.hp-=dmg; credit("🌀 Bonkler chaos", dmg); io.log("🌀 Bonkler chaos! "+foe.name+" hits itself for "+dmg+"."+dbg(math), crit?"crit":"good", "you");
      io.hit("foe", dmg, crit);
      return;
    }
    if(!isYou && foe.bleed>0){ // a bleeding enemy pays for every swing
      const d = grow(2*foe.bleed); foe.hp-=d; credit("🩸 bleed", d); io.log("🩸 "+foe.name+" bleeds for "+d+"."+dbg([foe.bleed+" stack"+(foe.bleed>1?"s":"")+" × 2, scaled by day"]), "good"); io.float("foe","-"+d,"psn");
      if(act("vampire")) heal(2, true, nm("vampire"));
      if(foe.hp<=0) return;
    }
    if(!isYou && you.guard){ you.guard=0; io.log("🪖 Dug in. The first one doesn't land.", "good"); io.float("you","blocked","heal"); return; }
    if(!isYou && you.block){ you.block=0; io.log("🐯 Hobbes takes the hit for you.", "good"); io.float("you","blocked","heal"); return; }
    // dodge
    const dr = !isYou && !(you.hx||{}).noDodge ? rnd()*100 : null; // the dodge roll, kept for the hit line's details
    if(dr!=null && dr < (you.dodge||0)){
      io.log("💨 You dodge."+dbg(["rolled "+Math.floor(dr)+" < "+(you.dodge||0)+"% dodge"]), "good"); io.float("you","dodge","heal"); F.dodges++;
      if(act("cat_ears")) heal(tv("cat_ears",5), true, nm("cat_ears"));
      if(act("matrix") || tribe==="schizoposter") you.sure = true;
      if(set("schizo",4)){ syn("schizo"); const d = Math.max(1, you.atk-foe.arm); foe.hp-=d; credit("📡 strike back", d); io.log("📡 You strike back for "+d+".", "good"); io.hit("foe",d,false); }
      else { const d = counterDmg(you, foe); foe.hp-=d; credit("💨 counters", d); io.log("💨 You slip it and counter for "+d+".", "good"); io.hit("foe",d,false); } // every dodge answers back
      if(act("deal_with_it")){ const d = Math.max(1, Math.round((foe.puppet ? foe.nextDmg||0 : foe.atk)/2)); foe.hp-=d; credit("😎 Deal With It", d); io.log("😎 Deal with it. The hit goes back for "+d+".", "good"); io.hit("foe",d,false); }
      return;
    }
    if(!isYou){ // armor bites back: a swing that reaches you costs the attacker a quarter of your ARM
      const th = thornsOf(you.arm) * (act("cactus_shirt") ? 2 : 1) * (tribe==="prep" ? 2 : 1);
      if(th>0){ foe.hp-=th; credit("🛡️ thorns", th); io.log("🛡️ Your armor bites back for "+th+"."+dbg(["thorns from "+you.arm+" ARM"+(act("cactus_shirt") ? " ×2 Cactus Shirt" : "")+(tribe==="prep" ? " ×2 prep" : "")]), "good"); io.float("foe","-"+th,"psn"); if(foe.hp<=0) return; }
    }
    let {dmg,crit}=dmgCalc(att,def,isYou);
    const why = notes; // dmgCalc's notes for this blow; more are added below
    if(dr!=null && you.dodge>0) math.unshift("dodge missed (rolled "+Math.floor(dr)+", needed < "+(you.dodge||0)+"%) ·"); else if(!isYou && (you.hx||{}).noDodge) math.unshift("can't dodge (VR Goggles) ·");
    if(!isYou && you.shield>0){
      const soak = Math.min(you.shield, dmg); you.shield-=soak; dmg-=soak;
      if(!dmg){ io.log("🕯️ Your shield absorbs "+soak+"."+dbg(math.concat("· "+you.shield+" shield left")), "good"); io.float("you","shield","heal"); return; }
      why.push("shield took "+soak);
    }
    if(!isYou && you.helmet){ you.helmet = false; if(dmg>1){ dmg = 1; io.log("🚲 Bike Helmet takes the first one.", "good"); } }
    if(!isYou && act("firefighter")){ const cap = Math.max(1, Math.ceil(you.maxhp*0.25)); if(dmg>cap){ dmg = cap; why.push("Firefighter caps it"); } }
    let guarded = false;
    if(isYou && !foe.puppet){ // guard: no single blow takes more than a share of an enemy's health, so a fight is never one swing long
      const lim = Math.max(1, Math.ceil(foe.maxhp * (boss ? BAL.guardBoss : BAL.guardFoe)));
      if(dmg > lim){ math.push("· guard caps "+dmg+" at "+lim+" ("+Math.round((boss ? BAL.guardBoss : BAL.guardFoe)*100)+"% of max HP)"); dmg = lim; guarded = true; }
    }
    def.hp-=dmg;
    if(isYou && crit) F.crits = (F.crits||0)+1;
    if(isYou) credit(crit ? "✨ crits" : "⚔️ hits", dmg); else { F.took += dmg; hurtBy(crit ? "✨ its crits" : "⚔️ its hits", dmg); }
    if(guarded) F.guarded++;
    io.log((crit?"✨ CRIT! ":"")+an+" hit "+dn+" for <b>"+dmg+"</b>."+(guarded ? " <i>(guarded)</i>" : "")+(why.length ? " <i class='nt'>"+why.join(" · ")+"</i>" : "")+dbg(math.concat("→ "+dmg, "· "+Math.max(0, Math.round(def.hp))+"/"+def.maxhp+" left")), crit?"crit":(isYou?"good":"bad"), isYou?"you":"foe");
    if(!(isYou && foe.puppet)) io.hit(isYou?"foe":"you", dmg, crit); // a swing at a duel's stand-in is shown where it lands, on the other side
    const was = isYou ? { burn:foe.burn, bleed:foe.bleed, chill:foe.chill, poison:foe.poison } : null; // what the blow leaves on the enemy is said on the line under it
    if(!isYou && act("plaster") && you.hp>0) heal(2, true, nm("plaster"));
    if(isYou && set("cheese",3)){ st.cult+=3; syn("cheese"); }
    if(isYou){
      const extra = act("juul") ? 2 : 0;
      if(act("fire_glasses")) foe.burn = Math.max(foe.burn, 2+extra);
      if(crit && act("laser_eyes")) foe.burn = Math.max(foe.burn, 4+extra);
      const bleed = (act("claw")||act("vampire") ? 1 : 0) + (crit && act("desert_eagle") ? 2 : 0) + (act("teardrops") && you.hp < you.maxhp/2 ? 1 : 0);
      if(bleed) foe.bleed = Math.min(bleedMax(), foe.bleed+bleed);
      if(act("chain_earrings")||act("square_diamond")||act("super_soaker")){
        foe.chill = Math.min(chillMax(), foe.chill+1);
        if(set("ice",3) && foe.chill>=chillMax() && !foe.stun){ syn("ice"); foe.stun = 1; foe.chill = 0; io.log("🧊 "+foe.name+" freezes solid.", "good"); io.float("foe","frozen","psn"); }
      }
    }
    if(isYou && crit && act("trucker")) heal(tv("trucker",7), true, nm("trucker"));
    if(isYou && you.bat){ you.bat = false; if(!def.stun){ def.stun = 1; io.log("🏏 Bat: "+dn+" is stunned!", "good"); } }
    if(isYou && crit && act("golden_axe") && !def.stun){ def.stun=1; io.log("🪓 "+dn+" is stunned!", "good"); }
    if(!isYou && act("evil_eye")){ const e = tv("evil_eye",3); foe.hp-=e; credit("🧿 Evil Eye", e); io.log("🧿 Evil Eye reflects "+e+".", "good"); }
    if(!isYou && foe.trait==="thief" && st.cult>0){ const n=Math.min(st.cult,8); st.cult-=n; foe.stolen+=n; io.log("💸 "+foe.name+" pockets "+n+" $CULT.", "bad"); }
    // stun
    if(isYou && act("balenciaga_bat") && rnd()<0.12){ def.stun=1; io.log("🦇 "+dn+" is stunned!", "good"); }
    // poison
    if(isYou && act("snakebites")){ def.poison = 3 + (act("lab_coat") ? 2 : 0); }
    if(isYou && act("newports")){ if(!(foe.ratio>0)) io.log("🚬 Newports. "+dn+" is ratio'd: it heals half as well.", "good"); foe.ratio = 2; }
    if(was){ const on = [], src = [];
      if(foe.burn>was.burn) src.push([act("fire_glasses") && "Fire Glasses", crit && act("laser_eyes") && "Laser Eyes", act("juul") && "Juul +2"].filter(Boolean).join(" + ")+" → burn");
      if(foe.bleed>was.bleed) src.push([(act("claw")||act("vampire")) && (act("claw") ? "Claw" : "Vampire"), crit && act("desert_eagle") && "Desert Eagle +2", act("teardrops") && you.hp < you.maxhp/2 && "Teardrops"].filter(Boolean).join(" + ")+" → bleed (max "+bleedMax()+")");
      if(foe.chill>was.chill) src.push("chill (max "+chillMax()+")");
      if(foe.poison>was.poison) src.push("Snakebites"+(act("lab_coat") ? " + Lab Coat" : "")+" → poison");
      if(foe.burn>was.burn) on.push("🔥 burning "+foe.burn); if(foe.bleed>was.bleed) on.push("🩸 bleed "+foe.bleed); if(foe.chill>was.chill) on.push("🧊 chill "+foe.chill); if(foe.poison>was.poison) on.push("🐍 poisoned "+foe.poison);
      if(on.length || set("cheese",3)) io.log("↳ "+(on.length ? dn+": "+on.join(" · ") : "")+(set("cheese",3) ? (on.length ? " · " : "")+"+3 $CULT for you" : "")+dbg(src.length ? [src.join(" · ")] : []), "sub", "you"); }
    if(isYou && crit && act("tyson_tattoo")){ foe.denied = true; foe.stripped = true; if(foe.shield>0){ foe.shield = 0; io.float("foe","GUARD BROKEN","gbreak"); } io.log("🥊 Tyson Tribal: "+dn+"'s guard is down and its next heal won't come.", "good"); }
  }
  function lethalCheck(){
    if(you.hp>0) return false;
    if(act("burger_earring")){ // falling below 30% includes falling all the way: a blow that would kill you is when it gets eaten
      you.hp = 0; const got = heal(tv("burger_earring",40));
      io.log("🍔 <b>Burger Earring.</b> Eaten as you go down"+(got ? ": "+got : "."), "good"); eat("burger_earring");
      if(you.hp>0) return false;
    }
    if(you.bail && st.cult>=150){ // DEGEN TRADER: everything has a price
      you.bail = false; st.cult -= 150; you.hp = 1;
      io.log("📈 <b>Bought the dip.</b> 150 $CULT, and you're still here.", "good"); io.float("you","−150 $CULT","heal");
      return false;
    }
    if(you.wartime && act("wartime_pfp")){
      you.wartime=false; you.hp=1; io.log("🕊️ <b>WARTIME PFP</b> saves you!", "good");
      io.float("you","saved!","heal");
      return false;
    }
    if(act("memcard") && !st.memUsed){
      st.memUsed = true; you.hp = Math.ceil(you.maxhp/2);
      io.log("💾 <b>MEMORY CARD.</b> Save state loaded. That was your only one: the card is corrupted now.", "good");
      io.float("you","reloaded!","heal"); io.strip(F);
      return false;
    }
    if(act("reserve")){
      lose(st.relics.indexOf("reserve")); you.hp=you.maxhp; io.strip(F);
      io.log("🔥 <b>BURN TO REDEEM.</b> The Bonkler Reserve is gone. You are whole.", "good");
      io.float("you","redeemed!","heal");
      return false;
    }
    return true;
  }
  /* A duel: what the other build dealt this fighter without swinging (burn, poison, bleed, thorns, companions...) lands
     straight away. Its own lines and numbers were already shown; nothing dodges, soaks or caps it, as nothing does a tick. */
  F.take = function(by){
    for(const [what, n] of Object.entries(by||{})){ if(F.over) return; you.hp -= n; F.took += n; hurtBy(what, n); if(lethalCheck()) return done(false); }
  };
  F.step = function(){
    if(F.over) return;
    F.tick++; F.fxDelay=0; foe.tk = F.tick;
    if(!foe.puppet) io.log(roundHead(F.tick, you, foe), "rnd", "sys"); // a duel writes its own, with both real fighters
    if(foe.ratio>0) foe.ratio--;
    if(foe.regen && !foe.puppet && foe.hp>0 && foe.hp<foe.maxhp && F.tick>1){ if(mend(Math.max(1, foe.maxhp*foe.regen)) > 0 && F.tick===2) io.log("✨ "+foe.name+" mends itself every tick. Something that stops healing would help.", "bad"); }
    // boss: allegations suppression (a suppressed relic gives nothing this tick, stats included)
    if(boss && boss.id==="allegations"){
      you.suppressed.clear();
      if(rnd()<0.25 && st.relics.length && !st.relics.includes("tinfoil")){
        const s = choice(st.relics); you.suppressed.add(s);
        io.log("📢 FUD suppresses your "+relicById(s).name+"!", "bad");
      }
      const s2 = computeStats(st.relics.filter(r=>!you.suppressed.has(r)));
      you.atk=Math.round(s2.atk*(you.brew||1)); you.arm=s2.arm; you.spd=s2.spd; you.dodge=s2.dodge; you.crit=s2.crit; you.sets=s2.sets; // a Modelo already drunk still counts
      io.strip(F);
    }
    if(boss && boss.id==="drain" && st.cult>0){
      const n = Math.min(st.cult, 15); st.cult-=n; foe.stolen+=n; foe.atk = foeDef.atk + Math.floor(foe.stolen/60);
      io.log("🏦 DRAINED: "+n+" $CULT gone. ("+foe.stolen+" so far)", "bad");
    }
    if(boss && boss.id==="shift" && F.tick%4===0){
      const t = you.atk; you.atk = foe.atk; foe.atk = t;
      io.log("🌀 VIBE SHIFT: you now hit for "+you.atk+", it hits for "+foe.atk+".", "bad");
    }
    // cancel ratio
    if(boss && boss.id==="cancel" && F.tick%5===0){ const r = act("tinfoil") ? 2 : 5; you.hp-=r; hurtBy("📉 RATIO'D", r); io.log("📉 RATIO'D — "+r+" pure damage.", "bad"); io.hit("you",r,false); }
    // regen
    if(F.tick%3===0){
      if(foe.trait==="hard"){ foe.atk+=1; io.log("🧀 "+foe.name+" goes harder. ATK "+foe.atk+".", "bad"); }
      if(set("cheese",2)){ syn("cheese"); you.hard+=1; io.float("you","+1 ATK","heal"); io.log("🧀 Going hard: +1 ATK for you (+"+you.hard+" this fight).", "heal"); }
    }
    if(foe.trait==="bomber" && F.tick%4===0){ you.hp-=8; hurtBy("🎈 bombs", 8); io.log("🎈 Blimp bombing! 8 damage.", "bad"); io.hit("you",8,false); }
    const regen = (act("cult_robe")?tv("cult_robe",4):0) + (act("lollipop")?tv("lollipop",2):0) + (set("kawaii",4)?4:0);
    if(set("kawaii",4) && you.hp<you.maxhp) syn("kawaii");
    if(regen) heal(regen, false, "💚 "+[act("cult_robe") && relicById("cult_robe").name, act("lollipop") && relicById("lollipop").name, set("kawaii",4) && "KAWAII"].filter(Boolean).join(" + "));
    if(set("cult",3) && F.tick%4===0){ syn("cult"); you.shield+=4; io.float("you","+4 shield","heal"); io.log("🕯️ CULT: +4 shield for you.", "heal"); }
    if(tribe==="lolita" && F.tick%4===0 && you.hp>0){ // LOVEBOMBER: 8% of max HP, whatever the day (undoing the multipliers every other heal gets)
      heal(Math.max(1, you.maxhp*0.08/1.5/(1+BAL.growth*Math.max(0,((G&&G.day)||1)-1))), false, "💌 Love bomb"); }
    // poison ticks
    if(foe.burn>0){ if(set("flame",2)) syn("flame"); const d = grow(3 + (set("flame",2)?2:0) + (act("laser_eyes")?1:0) + (act("cigar")?1:0)); foe.burn--; foe.hp-=d; credit("🔥 burn", d); io.log("🔥 "+foe.name+" burns for "+d+"."+dbg(["3"+(set("flame",2) ? " +2 FLAMEWAR" : "")+(act("laser_eyes") ? " +1 Laser Eyes" : "")+(act("cigar") ? " +1 Cigar" : "")+", scaled by day ·", foe.burn ? foe.burn+" more tick"+(foe.burn>1?"s":"") : "burn is out"]), "good"); io.float("foe","-"+d,"psn"); }
    if(foe.poison>0){ const d = grow(tv("snakebites",2) * (act("milady_pilled") ? 3 : 1)); foe.poison--; foe.hp-=d; credit("🐍 poison", d); io.log("🐍 Poison bites "+foe.name+" for "+d+"."+dbg([(act("milady_pilled") ? "×3 Milady Pilled, " : "")+"scaled by day ·", foe.poison ? foe.poison+" more tick"+(foe.poison>1?"s":"") : "poison is out"]), "good"); io.float("foe","-"+d,"psn"); }
    if(act("pikachu") && F.tick%4===0){ const z = grow(tv("pikachu",8)); foe.hp-=z; credit("⚡ Pikachu Suit", z); io.log("⚡ Pikachu Suit shocks "+foe.name+" for "+z+".", "good"); io.hit("foe",z,false); }
    if(act("gnome") && F.tick%4===0) heal(tv("gnome",6), false, "🍄 Gnome patches you up");
    if(act("juicebox") && F.tick%3===0) heal(tv("juicebox",4), false, "🧃 Juicebox");
    if(act("burger_earring") && you.hp>0 && you.hp < you.maxhp*0.3){ const got = heal(tv("burger_earring",40)); io.log("🍔 <b>Burger Earring.</b> Eaten"+(got ? ": "+got : "."), "good"); eat("burger_earring"); }
    if(you.stored>0 && F.tick%5===0){ syn("war"); const d = Math.round(you.stored); you.stored = 0; foe.hp-=d; credit("🪖 War Room", d); io.log("🪖 War Room: everything your armor stopped comes back. <b>"+d+"</b>.", "good"); io.hit("foe",d,false); }
    // companions
    you.compTick++;
    for(let k = act("gold_sonic") ? 2 : 1; k>0 && foe.hp>0; k--){
      if(act("remilio_friend") && you.compTick%3===0) companion(grow(tv("remilio_friend",5)), "🧸 Remilio Friend strikes");
      if(act("tails") && rnd()<0.3) companion(grow(tv("tails",4)), "🦊 Tails spins in");
      if(act("dino") && you.compTick%2===0) companion(grow(tv("dino",3)), "🦖 Dino bites");
      if(act("hunter_friend") && you.compTick%2===0) companion(grow(tv("hunter_friend",4))*(hunter ? 2 : 1), "🏹 Hunter strikes");
      if(act("cia") && you.compTick%2===0){ companion(grow(tv("cia",4)), "🕴️ CIA strikes"); if(foe.arm>0){ foe.arm--; io.log("<span class='dbg'>🕴️ CIA: "+foe.name+" ARM "+(foe.arm+1)+" → "+foe.arm+"</span>", "dbg", "you"); } }
      if(act("amogus") && !boss && !foe.king && foe.hp>0 && rnd()<0.2){
        foe.hp=0; io.log("👽 AMOGUS was the impostor. Instant kill.", "crit");
      }
    }
    if(foe.hp<=0) return done(true);
    if(lethalCheck()) return done(false);
    const order = tribe==="harajuku" || (hunter && act("dont_dial")) || you.spd >= foe.spd-(act("square_diamond") ? foe.chill : 0) ? [true,false] : [false,true]; // ACCELERATIONIST always goes first
    if(!foe.puppet && F.first!==order[0]){ // who swings first, said when the fight opens and whenever it changes
      const why = tribe==="harajuku" ? "ACCELERATIONIST" : hunter && act("dont_dial") ? "We Don't Dial 911" : "SPD "+you.spd+" vs "+foe.spd+(act("square_diamond") && foe.chill ? " (−"+foe.chill+" chill)" : "")+(you.spd===foe.spd ? ", ties go to you" : "");
      io.log((order[0] ? "⏩ You move first" : "⏩ "+foe.name+" moves first")+(F.first!=null ? " now" : "")+". <i class='nt'>"+why+"</i>", "sub", "sys"); F.first = order[0]; }
    for(const isYou of order){
      const att = isYou?you:foe, def = isYou?foe:you;
      F.fxDelay = isYou===order[0] ? 0 : 270; // the second striker's visuals land a beat later
      if(att.stun>0 && !(!isYou && foe.puppet)){ att.stun--; io.log((isYou?"You are":foe.name+" is")+" stunned."+dbg(["turn lost"]), isYou ? "bad" : "good"); continue; } // a duel's stand-in keeps its stun for the fighter it stands for
      if(!isYou && foe.puppet && !(foe.nextDmg>0)) continue; // nothing to land this round
      const critsBefore = F.crits||0;
      strike(att,def,isYou);
      if(foe.hp<=0) return done(true);
      if(lethalCheck()) return done(false);
      if(isYou && you.opener){ you.opener = false; io.log("⚡ Already there. Your first hit lands twice.", "good"); strike(you,foe,true); if(foe.hp<=0) return done(true); }
      else if(isYou && tribe==="hypebeast" && (F.crits||0)>critsBefore && rnd()<0.3){ io.log("👟 Another one. The crit chains.", "crit"); strike(you,foe,true); if(foe.hp<=0) return done(true); }
      const a3 = isYou && set("armed",3) && ++you.swings%3===0, b4 = isYou && !a3 && set("bonkler",4) && rnd()<0.25;
      if(a3 || b4){
        syn(a3 ? "armed" : "bonkler");
        io.log("⚡ You strike again!", "good");
        strike(you,foe,true);
        if(foe.hp<=0) return done(true);
      }
    }
  };
  return F;
}
/* One silent fight, start to finish. A boss fight stops at half health and asks for a call, so the trial makes
   the call a careful player would: clap back when it can be paid for, otherwise heal when hurt, otherwise push. */
function trialFight(foe, opts){
  const F = fightEngine(foe, opts, NOIO), you = F.you, f = F.foe;
  let asked = !opts.boss;
  for(let n=0; !F.over && n<3000; n++){
    F.step();
    if(!asked && !F.over && f.hp<=f.maxhp/2){
      asked = true;
      if(F.st.cult>=50){ F.st.cult-=50; f.hp = Math.max(1, f.hp-22); }
      else if(you.hp < you.maxhp*0.5){ you.hp = Math.min(you.maxhp, you.hp+18); f.atk += 2; }
      else { you.hard += 3; you.hp = Math.max(1, you.hp-6); }
    }
  }
  return F;
}
/* Balance dials. guard: the most of an enemy's max HP one of your hits can take (a duel uses guardDuel on what lands
   in a round). critOver: how much crit damage each point of crit chance past 100 becomes. */
const BAL = { guardFoe:0.5, guardBoss:0.25, guardDuel:0.35, critOver:0.01, dripExtra:0.2, growth:0.15 };
/* Burn, bleed, poison, shocks and companions deal fixed numbers, and enemies get tougher every day: without this they
   were strong on day 2 and useless by day 7. They grow 15% a day, about as fast as what they are hitting. */
const grow = n => Math.round(n * (1 + BAL.growth * Math.max(0, ((G && G.day) || 1) - 1)));
const TIPS = {
  guard:   ["🛡️", "Guarded", "One hit can take at most half an enemy's health, a quarter of a boss's. Past that, more attack is wasted: fights have to be survived."],
  thorns:  ["🛡️", "Thorns", "Your armor just hurt the thing that hit you. Every enemy swing that lands costs it a quarter of your ARM."],
  counter: ["💨", "Counter", "A dodge isn't just a miss. Every one hits back for half your ATK."],
  heft:    ["💪", "Heft", "A big health pool puts weight behind your hits: +1 damage for every 12 max HP above 50."],
  crit:    ["✨", "Crit overflow", "Crit chance past 100% isn't wasted. Every extra point makes your crits hit 1% harder."],
  growth:  ["🔥", "They keep up", "Burn, bleed, poison, shocks and companions grow 15% stronger every day, like the enemies do."],
  adapt:   ["📈", "The timeline pushes back", "Your build would have walked through this one, so it arrived stronger. It pays more. Ordinary monsters are never raised."],
  night:   ["🔥", "Campfires", "A campfire only works after dark: sleep there to heal and skip to dawn."],
};
const tipQueue = []; let tipUp = null;
function tip(id){ // each rule explains itself once, the first time it actually happens
  META.tips = META.tips || {};
  if(META.tips[id] || !TIPS[id]) return;
  META.tips[id] = 1; saveMeta();
  tipQueue.push(id); nextTip();
}
function nextTip(){ // one at a time, and never over a boss making its entrance
  if(tipUp || !tipQueue.length) return;
  if($("boss-intro").classList.contains("show") || $("win-seq") || !META.tut){ setTimeout(nextTip, 600); return; } // nor on top of the first-run instructions
  const [icon, title, text] = TIPS[tipQueue.shift()], t = document.createElement("div");
  t.className = "toast tip";
  t.innerHTML = "<i>"+icon+"</i><div><em>HOW IT WORKS</em><b>"+title+"</b><span>"+text+"</span></div>";
  const gone = ()=>{ if(tipUp!==t) return; tipUp = null; t.remove(); setTimeout(nextTip, 400); };
  t.onclick = gone; tipUp = t;
  $("toasts").appendChild(t); setTimeout(gone, 7500);
}
function fightTips(F, foeDef){
  if(F.guarded) tip("guard");
  if(F.dealt["🛡️ thorns"]) tip("thorns");
  if(F.dealt["💨 counters"]) tip("counter");
  if(G.day>1 && Object.keys(F.dealt).some(k=>/^(🔥|🩸|🐍|⚡|🧸|🦊|🦖)/u.test(k))) tip("growth");
}
/* Defense that fights back, so armor, dodge and health are builds of their own and not just a slower death:
   thorns: every enemy swing that reaches you costs it a quarter of your ARM. counter: every dodge hits back for half your ATK.
   heft: every 12 max HP above 50 adds 1 to your hits. Armor never stops more than about two thirds of a hit. */
const heftOf = maxhp => Math.max(0, Math.floor(((maxhp||0)-50)/12));
const DODGE_CAP = 65;
const thornsOf = arm => Math.max(0, Math.floor((arm||0)/4));
const counterDmg = (you, foe) => Math.max(1, Math.round(you.atk/2) - (foe.arm||0));
/* win chance and typical HP left against a foe, from silent trial fights with the current build */
let oddsCache = {};
function fightOdds(def, opts={}){
  const s = G.stats;
  const key = [def.id, G.day, G.phase, G.relics.join(), (G.tiers||[]).join(), s.hp, s.maxhp, s.atk, s.arm, s.spd, Math.round(s.dodge), Math.round(s.crit), G.kills, G.cult>0, G.calling||0, G.calls||0, opts.elite?1:0].join("|");
  if(oddsCache[key]) return oddsCache[key];
  const foe = foeInstance(def), N = 40;
  let wins=0, hp=0;
  const keep = SEED; SEED = seedFrom("odds|"+key); // trial fights must not use up the run's own luck; seeded by what they judge, so opening the same dialog twice says the same thing
  for(let i=0;i<N;i++){
    const F = trialFight(foe, opts);
    if(F.win){ wins++; hp+=Math.max(1,F.you.hp); }
  }
  SEED = keep;
  const p = wins/N;
  return oddsCache[key] = { p, hp: wins ? Math.round(hp/wins) : 0, tag: p>=0.85?"easy":p>=0.6?"fair":p>=0.35?"risky":"deadly" };
}
function oddsText(o){
  if(Math.round(o.p*100)<=0) return "<span class='odds doom'>OBLITERATION IMMINENT</span>"; // not one trial fight was won: no number needed
  return "<span class='odds "+o.tag+"'>"+o.tag+" · win "+Math.round(o.p*100)+"%"+(o.p?" · ~"+o.hp+" HP left if you win":"")+"</span>";
}

/* everything a won fight changes: loot, post-fight heals, achievements. log(msg, cls) receives the lines. */
/* After a death: what happened in the fight that ended the run, in plain numbers, and the one thing most worth knowing. */
function deathRecap(d){
  if(!d) return "";
  const list = o => { const rows = Object.entries(o).sort((a,b)=>b[1]-a[1]), t = rows.reduce((a,r)=>a+r[1],0);
    return rows.slice(0,4).map(([k,n])=>k+" <b>"+n+"</b> <small>"+Math.round(100*n/Math.max(1,t))+"%</small>").join(" · ") || "nothing"; };
  const pct = Math.round(100*d.left/Math.max(1,d.max)), top = Object.entries(d.hurt).sort((a,b)=>b[1]-a[1])[0];
  const did = Object.values(d.dealt).reduce((a,n)=>a+n,0);
  const lesson = pct<=15 ? "It was close: "+esc(d.foe)+" had "+d.left+" health left, a hit or two from dead."
    : top && !/its (hits|crits)/.test(top[0]) ? "Most of the damage wasn't its attacks, it was "+top[0].replace(/^\S+ /,"")+". Plan around the mechanic, not the stat line."
    : d.guarded>=2 ? d.guarded+" of your hits were cut short by its guard. Past that point more attack does nothing: it had to be outlasted."
    : pct>=60 ? "It wasn't close. It kept "+pct+"% of its health; this build wasn't ready for it."
    : d.arm<=2 && d.foeAtk>=d.hp/5 ? "With "+d.arm+" armor, every one of its hits landed in full. You fell in "+d.rounds+" rounds."
    : "It had "+pct+"% left after "+d.rounds+" rounds. A little more of anything would have turned it.";
  return "<div class='recap'><div class='box-h'>HOW IT ENDED</div>"
    + "<div class='stat-line'><span>"+esc(d.foe)+(d.adapt ? " <small class='adapt'>📈 pushed back +"+Math.round(d.adapt*100)+"%</small>" : "")+"</span><b>"+d.left+" / "+d.max+" left</b></div>"
    + "<div class='bar'><div style='width:"+pct+"%'></div></div>"
    + "<div class='recap-row'><u>what hit you</u><span>"+list(d.hurt)+"</span></div>"
    + "<div class='recap-row'><u>what you did"+(did?" ("+did+")":"")+"</u><span>"+list(d.dealt)+"</span></div>"
    + "<div class='note lesson'>"+lesson+"</div></div>";
}
function fightSummary(F){ // what did the work, biggest first
  const rows = Object.entries(F.dealt).sort((a,b)=>b[1]-a[1]), total = rows.reduce((a,r)=>a+r[1], 0);
  if(!total) return "";
  return rows.slice(0,5).map(([k,n])=>k+" <b>"+n+"</b> <small>"+Math.round(100*n/total)+"%</small>").join(" · ")+(F.took ? " · took <b>"+F.took+"</b>" : "");
}
function settleWin(F, opts, log){
  const you = F.you, foe = F.foe, boss = opts.boss || null;
  for(const id of Object.keys(MEALS)){ // a meal that went in the fight is called out, in the fight log and in the feed
    const gone = G.relics.filter(x=>x===id).length - F.st.relics.filter(x=>x===id).length;
    if(gone>0){ if((G.flags.meals = (G.flags.meals||0)+gone) >= 2) achieve("meals"); const m = "🍴 <b>"+relicById(id).name+"</b> was "+(id==="modelo" ? "drunk" : "eaten")+" in that fight. The slot is free again."; log(m, "gold"); mlog(m, "gold"); }
  }
  G.relics = [...F.st.relics]; G.tiers = [...F.st.tiers]; G.cult = F.st.cult; G.memUsed = F.st.memUsed;
  G.kills++; jot("kill"); if(G.endless) G.killPts = (G.killPts||0) + ENDLESS.pts.kill*depthOf(); if(boss) jot("boss", boss.name); if(opts.elite) jot("elite", (((G.journal||{})[G.day]||{}).elite||0)+1);
  if(you.hp>0 && you.hp<=you.maxhp*0.2) jot("close", 1);
  if(opts.elite && G.day<3) G.flags.eliteEarly = true;
  if(G.phase==="night" && (G.flags.nightWins = (G.flags.nightWins||0)+1) >= 4) achieve("night_owl");
  if(you.hp>0 && you.hp<=3) achieve("clutch");
  if(boss && !F.took) achieve("flawless");
  if(opts.elite && (G.flags.elites = (G.flags.elites||0)+1) >= 5) achieve("elites");
  achieve("first");
  if(foe.id==="kumicho") achieve("shark");
  if(F.dodges>=5) achieve("dodge");
  if(foe.id==="fud"){ G.fudKills=(G.fudKills||0)+1; if(G.fudKills>=3) achieve("fud"); tenxKill(log); endlessKill(); }
  if(boss) achieve(["allegations","bonkler911","win"][G.bossIds.indexOf(boss.id)]);
  let c = randi(foe.cult[0], foe.cult[1]);
  const dbl = G.flags.payDouble>0; if(dbl) G.flags.payDouble--; // ABUNDANCE MINDSET: what you gave comes back
  c = Math.round(c * (dbl ? 2 : 1) * (tribeIs("schizoposter") && foe.id==="fud" ? 2 : 1) * (hasRelic("info_wars") && foe.id==="fud" ? 2 : 1) * (G.stats.cultMult||1) * (districtAt(G.px,G.py)===1 ? 1.5 : 1) * (opts.elite?1.5:1) * ((opts.elite||boss) && hasRelic("remilionaire") ? 2 : 1));
  if(hasRelic("no_meme") && rnd()<0.2){ c*=3; log("💌 There is no meme. I love you. The floor triples.", "crit"); }
  G.cult += c + foe.stolen;
  if(dbl) log("🌾 Abundance: this one paid double."+(G.flags.payDouble ? " "+G.flags.payDouble+" more to come." : ""), "good");
  log("🏆 Victory! +"+c+" $CULT."+(foe.stolen?" Recovered "+foe.stolen+" stolen.":""), "good");
  if(hasRelic("silver_coin")){ const sc = Math.round(15*tm("silver_coin")); G.cult+=sc; log("🪙 Silver Coin: +"+sc+" $CULT.", "good"); pulseRelic("silver_coin"); }
  const hm = hasRelic("heart_tattoo") ? 2 : 1;
  for(const [id,n,label] of [["birthday_hat",18,"🎂 Birthday Hat"],["maid",10,"🧹 Maid Outfit"],["strawberry",6,"🍓 Strawberry Earring"],["flower_clip",5,"🌸 Flower Clip"]]
      .concat(hasRelic("mcdonalds") && rnd()<0.3 ? [["mcdonalds",12,"🍟 McDonalds"]] : []))
    if(hasRelic(id)){ const h = grow(Math.round(n*hm*tm(id)*(tribeIs("lolita") ? 1.5 : 1))), was = you.hp; you.hp=Math.min(you.maxhp,you.hp+h);
      const got = Math.round(you.hp-was); // what it actually gave: nothing, at full health
      if(got>0){ log(label+": +"+got+" HP.", "good"); (F.after = F.after||[]).push({ id, name:relicById(id).name, got }); pulseRelic(id); } }
  const hp = clamp(Math.round(you.hp),1,you.maxhp);
  recalcStats(); // kills and burned relics change the build
  G.stats.hp = Math.min(hp, G.stats.maxhp);
  return c;
}
/* A fight you cannot lose and that barely scratches you is settled on the map, without the fight screen. */
function trivial(foeDef, opts){
  if(opts.boss || META.quick===false) return false;
  const def = ENEMIES.find(e=>e.id===foeDef.id);
  if(!def) return false;
  const o = fightOdds(def, opts);
  return o.p===1 && o.hp >= G.stats.hp*0.85;
}
const dropOdds = (foe, opts) => foe.id==="fud" && ((G.stats.sets||{}).night||0)>=4 ? 1 : opts.elite ? (tribeIs("prep") ? 1 : 0.6) : 0.25; // NIGHT SHIFT: a beaten hunter always drops something
function quickFight(foeDef, opts){
  const keep = SEED, F = fightEngine(foeDef, opts, NOIO);
  for(let n=0; !F.over && n<3000; n++) F.step();
  if(!F.win){ SEED = keep; return false; } // not so easy after all: rewind the luck and play it out on screen
  const before = G.stats.hp, c = settleWin(F, opts, ()=>{}), lost = before-G.stats.hp;
  mlog("⚔️ Stomped <b>"+foeDef.name+"</b>"+(lost>0 ? ", took "+lost : "")+". <b>+"+c+" $CULT.</b>", "good");
  renderMap();
  mapFloat("⚔️ +"+c+(lost>0 ? "  −"+lost+" HP" : ""), "loot");
  sfx("win");
  if(rnd() < dropOdds(foeDef, opts)) G.queue.unshift(()=>openDraft("The fallen drops something.", null, opts.elite?1:0));
  return true;
}
const BOSS_ENTRANCE = { // title: what the big line says, when it isn't the boss's own name (THE CANCEL's reads as a sentence)
  default:     { cls:"plain",  ms:2100, warn:"⚠ WARNING ⚠" },
  lawsuit:     { cls:"served", ms:2400, warn:"⚖️ YOU HAVE BEEN SERVED", rain:["📄","📃","📑"], line:"case no. 9-11 · filed against you, personally" },
  allegations: { cls:"thread", ms:2400, warn:"📢 A THREAD IS GOING AROUND", rain:["💬","🧵","❗"], line:"1/47 · \"i wasn't going to say anything, but\"" },
  drain:       { cls:"drain",  ms:2400, warn:"🏦 WITHDRAWAL PENDING", rain:["🪙","💸","🪙"], line:"the treasury is being moved somewhere safer" },
  shift:       { cls:"shift",  ms:2500, warn:"🌀 THE VIBE IS SHIFTING", line:"what worked a minute ago doesn't any more" },
  bonkler911:  { cls:"bonk",   ms:2400, warn:"🔨 NEVER FORGET", rain:["🔨","💥","🧱"], line:"the reserve cannot save you" },
  cancel:      { cls:"cancel", ms:3400, warn:"📵 YOU ARE ABOUT TO BE", title:"CANCELLED", line:"everyone you know has seen the post" },
};
/* Each boss fights in its own weather: a scene painted on a canvas behind the stage, in place of the night shade an
   ordinary fight after dark gets. Every scene is { make(W,H) -> state, draw(c,W,H,t,dt,state) }, t and dt in seconds. */
const AMB = (()=>{
  const R = (a,b)=>a+Math.random()*(b-a), TAU = Math.PI*2;
  const many = (n, f)=>Array.from({length:n}, (_,i)=>f(i));
  const rr = (c,x,y,w,h,r)=>{ c.beginPath(); c.roundRect(x,y,w,h,r); };
  const wash = (c,W,H,stops,vert)=>{ const g = vert ? c.createLinearGradient(0,0,0,H) : c.createLinearGradient(0,0,W,0); stops.forEach(([o,col])=>g.addColorStop(o,col)); c.fillStyle = g; c.fillRect(0,0,W,H); };
  const glow = (c,x,y,r,col)=>{ const g = c.createRadialGradient(x,y,0,x,y,r); g.addColorStop(0,col); g.addColorStop(1,"rgba(0,0,0,0)"); c.fillStyle = g; c.fillRect(x-r,y-r,r*2,r*2); };
  return {
    /* THE LAWSUIT: cold light through tall windows, paper coming down, and now and then the stamp */
    lawsuit: { gain:.9,
      make:(W,H)=>({ papers:many(30, ()=>({x:R(0,W), y:R(-H,H), vy:R(26,70), vx:R(-14,14), rot:R(0,TAU), vr:R(-1.2,1.2), fl:R(0,TAU), vf:R(1,3), s:R(.7,1.5), seal:Math.random()<.22})), stamps:[], next:1.2 }),
      draw:(c,W,H,t,dt,S)=>{
        wash(c,W,H,[[0,"rgba(150,185,235,.20)"],[.55,"rgba(40,60,110,.14)"],[1,"rgba(8,12,30,.34)"]],true);
        c.globalCompositeOperation = "lighter";
        for(let i=0;i<6;i++){ const x = W*(.08+i*.17)+Math.sin(t*.25+i)*W*.02, w = W*.07; const g = c.createLinearGradient(0,0,0,H*.95); g.addColorStop(0,"rgba(190,215,255,.13)"); g.addColorStop(1,"rgba(190,215,255,0)"); c.fillStyle = g;
          c.beginPath(); c.moveTo(x,0); c.lineTo(x+w,0); c.lineTo(x+w*2.6+W*.04,H); c.lineTo(x+W*.04-w*.8,H); c.fill(); }
        c.globalCompositeOperation = "source-over";
        for(const p of S.papers){ p.y += p.vy*dt; p.x += (p.vx+Math.sin(t+p.fl)*18)*dt; p.rot += p.vr*dt; p.fl += p.vf*dt; if(p.y>H+60){ p.y = -60; p.x = R(0,W); }
          const w = 34*p.s, h = 44*p.s; c.save(); c.translate(p.x,p.y); c.rotate(p.rot); c.scale(Math.cos(p.fl)*.9+.1,1); c.globalAlpha = .5;
          c.fillStyle = "#eef3fb"; c.fillRect(-w/2,-h/2,w,h); c.fillStyle = "rgba(60,80,120,.75)"; for(let k=0;k<5;k++) c.fillRect(-w*.36,-h*.34+k*h*.14,w*(k===4?.4:.72),h*.045);
          if(p.seal){ c.strokeStyle = "rgba(220,40,50,.95)"; c.lineWidth = 2*p.s; c.beginPath(); c.arc(w*.18,h*.26,w*.17,0,TAU); c.stroke(); } c.restore(); }
        S.next -= dt; if(S.next<=0){ S.next = R(1.8,3.4); S.stamps.push({x:R(W*.12,W*.88), y:R(H*.14,H*.86), a:R(-.4,.4), life:0, word:["SERVED","FILED","EXHIBIT A","OBJECTION","GUILTY"][Math.floor(R(0,5))]}); }
        c.textAlign = "center"; c.textBaseline = "middle";
        S.stamps = S.stamps.filter(s=>(s.life += dt) < 1.9);
        for(const s of S.stamps){ const k = Math.min(1, s.life/.14), sc = 2.2-1.2*k, al = (s.life<.14 ? k : Math.max(0, 1-(s.life-.14)/1.76))*.5, fs = Math.max(18, W*.034);
          c.save(); c.translate(s.x,s.y); c.rotate(s.a); c.scale(sc,sc); c.globalAlpha = al; c.font = "900 "+fs+"px Impact, 'Arial Black', sans-serif"; const w = c.measureText(s.word).width+fs*.9;
          c.strokeStyle = "#ff3b47"; c.lineWidth = fs*.12; rr(c,-w/2,-fs*.78,w,fs*1.56,fs*.16); c.stroke(); c.fillStyle = "#ff3b47"; c.fillText(s.word,0,fs*.05); c.restore(); }
      } },
    /* THE ALLEGATIONS: a thread going round. Replies rising, strung together, and eyes in the dark watching you read it */
    allegations: {
      make:(W,H)=>({ bub:many(20, ()=>({x:R(0,W), y:R(0,H*1.3), vy:R(18,46), w:R(60,150), ph:R(0,TAU), hot:Math.random()<.3, n:Math.floor(R(2,99))})), eyes:many(9, i=>({x:i%2 ? R(W*.9,W*.99) : R(W*.01,W*.1), y:R(H*.06,H*.94), s:R(16,34), ph:R(0,9)})).concat(many(5, ()=>({x:R(W*.1,W*.9), y:R(H*.01,H*.08), s:R(14,26), ph:R(0,9)}))) }),
      draw:(c,W,H,t,dt,S)=>{
        const pulse = .8+.2*Math.sin(t*1.9);
        glow(c,W*.5,H*1.1,Math.max(W,H)*.95,"rgba(190,90,255,"+(.30*pulse).toFixed(3)+")"); wash(c,W,H,[[0,"rgba(30,0,60,.34)"],[.5,"rgba(30,0,60,.06)"],[1,"rgba(30,0,60,.0)"]],true);
        for(const b of S.bub){ b.y -= b.vy*dt; b.x += Math.sin(t*.7+b.ph)*10*dt; if(b.y<-70){ b.y = H+70; b.x = R(0,W); } }
        c.strokeStyle = "rgba(210,160,255,.16)"; c.lineWidth = 1.2; c.beginPath(); const srt = [...S.bub].sort((a,b)=>a.y-b.y); srt.forEach((b,i)=>{ i ? c.lineTo(b.x,b.y) : c.moveTo(b.x,b.y); }); c.stroke(); // the thread itself
        for(const b of S.bub){ const h = b.w*.44; c.globalAlpha = .5; c.fillStyle = b.hot ? "rgba(255,90,150,.26)" : "rgba(190,140,255,.22)"; c.strokeStyle = b.hot ? "rgba(255,120,170,.75)" : "rgba(210,170,255,.6)"; c.lineWidth = 1.4;
          rr(c,b.x-b.w/2,b.y-h/2,b.w,h,h*.3); c.fill(); c.stroke(); c.beginPath(); c.moveTo(b.x-b.w*.3,b.y+h/2); c.lineTo(b.x-b.w*.36,b.y+h*.82); c.lineTo(b.x-b.w*.16,b.y+h/2); c.fill();
          c.fillStyle = "rgba(240,225,255,.7)"; c.fillRect(b.x-b.w*.38,b.y-h*.2,b.w*.7,h*.1); c.fillRect(b.x-b.w*.38,b.y+h*.04,b.w*.46,h*.1);
          if(b.hot){ c.globalAlpha = .8; c.fillStyle = "#ff3355"; c.beginPath(); c.arc(b.x+b.w/2,b.y-h/2,9,0,TAU); c.fill(); c.fillStyle = "#fff"; c.font = "700 9px monospace"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(b.n,b.x+b.w/2,b.y-h/2+.5); } }
        for(const e of S.eyes){ const bl = (t+e.ph)%5.5, open = bl<.16 ? Math.abs(bl-.08)/.08 : 1, dx = W*.24-e.x, dy = H*.42-e.y, d = Math.hypot(dx,dy)||1; // they look at you
          c.save(); c.translate(e.x,e.y); c.globalAlpha = .5; c.fillStyle = "rgba(235,220,255,.9)"; c.beginPath(); c.ellipse(0,0,e.s,e.s*.48*open+.5,0,0,TAU); c.fill();
          c.fillStyle = "#b040ff"; c.beginPath(); c.arc(dx/d*e.s*.36,dy/d*e.s*.14,e.s*.3*Math.min(1,open+.2),0,TAU); c.fill(); c.fillStyle = "#12001f"; c.beginPath(); c.arc(dx/d*e.s*.36,dy/d*e.s*.14,e.s*.14*open,0,TAU); c.fill(); c.restore(); }
      } },
    /* THE TREASURY DRAIN: everything gold in the room being pulled across it and down a hole on the boss's side */
    drain: {
      make:(W,H)=>({ coins:many(90, ()=>({x:R(0,W), y:R(0,H), sp:R(0,TAU), vs:R(4,9), r:R(4,10), a:R(.35,.8)})) }),
      draw:(c,W,H,t,dt,S)=>{
        const cx = W*.8, cy = H*.44;
        wash(c,W,H,[[0,"rgba(10,8,0,.30)"],[.55,"rgba(120,80,0,.10)"],[1,"rgba(255,190,40,.20)"]],false);
        c.globalCompositeOperation = "lighter"; glow(c,cx,cy,Math.max(W,H)*.5,"rgba(255,200,70,.22)");
        c.lineCap = "round"; for(let a=0;a<5;a++){ c.beginPath(); for(let k=0;k<=60;k++){ const th = a*TAU/5 - t*1.3 + k*.11, r = k*Math.max(W,H)*.0085; const x = cx+Math.cos(th)*r, y = cy+Math.sin(th)*r*.62; k ? c.lineTo(x,y) : c.moveTo(x,y); } c.strokeStyle = "rgba(255,215,110,.16)"; c.lineWidth = 3; c.stroke(); }
        c.globalCompositeOperation = "source-over"; c.fillStyle = "rgba(0,0,0,.55)"; c.beginPath(); c.ellipse(cx,cy,W*.022,W*.014,0,0,TAU); c.fill();
        for(const p of S.coins){ const dx = cx-p.x, dy = cy-p.y, d = Math.hypot(dx,dy)||1, pull = 60+26000/(d+60);
          p.x += (dx/d*pull - dy/d*pull*.75)*dt; p.y += (dy/d*pull + dx/d*pull*.75)*dt*.7; p.sp += p.vs*dt;
          if(d<W*.03){ p.x = R(-W*.1,W*.5); p.y = Math.random()<.5 ? R(-40,0) : R(H,H+40); if(Math.random()<.5){ p.x = -20; p.y = R(0,H); } }
          const k = Math.min(1, d/(W*.3)), rx = Math.abs(Math.cos(p.sp))*p.r*k+.6, ry = p.r*k;
          c.globalAlpha = p.a*(.4+.6*k); c.fillStyle = "#ffcf4a"; c.beginPath(); c.ellipse(p.x,p.y,rx,ry,0,0,TAU); c.fill(); c.fillStyle = "#fff4c2"; c.beginPath(); c.ellipse(p.x-rx*.25,p.y-ry*.3,rx*.35,ry*.3,0,0,TAU); c.fill(); }
      } },
    /* THE VIBE SHIFT: ribbons of colour that won't hold still, shapes that keep changing what they are, and the ripple when it turns */
    shift: {
      make:(W,H)=>({ sh:many(16, ()=>({x:R(0,W), y:R(0,H), r:R(12,38), ph:R(0,TAU), vx:R(-16,16), vy:R(-12,12), vr:R(-.8,.8)})) }),
      draw:(c,W,H,t,dt,S)=>{
        const hue = t*46;
        c.globalCompositeOperation = "lighter";
        for(let i=0;i<7;i++){ const y0 = H*(.1+i*.14), amp = H*(.07+.03*Math.sin(t*.4+i)), h = (hue+i*52)%360; c.beginPath();
          for(let x=0;x<=W;x+=24){ const y = y0+Math.sin(x*.006+t*(.7+i*.13)+i)*amp+Math.sin(x*.013-t*.9+i*2)*amp*.4; x ? c.lineTo(x,y) : c.moveTo(x,y); }
          for(let x=W;x>=0;x-=24){ const y = y0+H*.07+Math.sin(x*.006+t*(.7+i*.13)+i+.6)*amp+Math.sin(x*.011-t*.8+i)*amp*.5; c.lineTo(x,y); }
          c.closePath(); c.fillStyle = "hsla("+h+",95%,60%,.13)"; c.fill(); }
        for(const s of S.sh){ s.x = (s.x+s.vx*dt+W)%W; s.y = (s.y+s.vy*dt+H)%H; s.ph += s.vr*dt; const sides = 3+Math.floor(((t*.5+s.ph)%4+4)%4), m = ((t*.5+s.ph)%1+1)%1, r = s.r*(1+.25*Math.sin(m*Math.PI)); // each one is always becoming the next shape
          c.strokeStyle = "hsla("+((hue*1.4+s.ph*60)%360)+",95%,70%,.5)"; c.lineWidth = 2; c.beginPath(); for(let k=0;k<=sides;k++){ const a = s.ph+k*TAU/sides; k ? c.lineTo(s.x+Math.cos(a)*r,s.y+Math.sin(a)*r) : c.moveTo(s.x+Math.cos(a)*r,s.y+Math.sin(a)*r); } c.stroke(); }
        const rp = (t%4)/4; c.strokeStyle = "hsla("+(hue%360)+",100%,75%,"+(.38*(1-rp)).toFixed(3)+")"; c.lineWidth = 6*(1-rp)+1; c.beginPath(); c.ellipse(W/2,H*.45,rp*W*.75,rp*H*.75,0,0,TAU); c.stroke();
        c.globalCompositeOperation = "source-over";
      } },
    /* BONKLER 9/11: smoke going up, ash coming down, embers, falling masonry, and a flash behind it all every few seconds */
    bonkler911: {
      make:(W,H)=>({ smoke:many(26, ()=>({x:R(0,W), y:R(0,H*1.2), r:R(60,170), vy:R(14,38), ph:R(0,TAU)})), emb:many(80, ()=>({x:R(0,W), y:R(0,H), vy:R(40,130), ph:R(0,TAU), r:R(1,3.2)})), ash:many(50, ()=>({x:R(0,W), y:R(0,H), vy:R(12,34), ph:R(0,TAU), r:R(1.2,3)})), brick:many(9, ()=>({x:R(0,W), y:R(-H,0), vy:R(240,420), rot:R(0,TAU), vr:R(-4,4), s:R(8,18)})), flash:0, next:2 }),
      draw:(c,W,H,t,dt,S)=>{
        S.next -= dt; if(S.next<=0){ S.next = R(3.5,6.5); S.flash = 1; S.fx = R(W*.2,W*.8); } S.flash = Math.max(0, S.flash-dt*1.6);
        wash(c,W,H,[[0,"rgba(22,22,26,.42)"],[.5,"rgba(60,28,12,.14)"],[1,"rgba(255,100,10,"+(.30+.07*Math.sin(t*2.6)).toFixed(3)+")"]],true);
        if(S.flash>0){ c.globalCompositeOperation = "lighter"; glow(c,S.fx,H*.5,Math.max(W,H)*.7,"rgba(255,170,60,"+(S.flash*.34).toFixed(3)+")"); c.globalCompositeOperation = "source-over"; }
        for(const s of S.smoke){ s.y -= s.vy*dt; s.x += Math.sin(t*.3+s.ph)*12*dt; if(s.y<-s.r){ s.y = H+s.r; s.x = R(0,W); } glow(c,s.x,s.y,s.r,"rgba(18,16,18,.20)"); }
        c.globalCompositeOperation = "lighter";
        for(const e of S.emb){ e.y -= e.vy*dt; e.x += Math.sin(t*2+e.ph)*26*dt; if(e.y<-10){ e.y = H+10; e.x = R(0,W); } const f = .5+.5*Math.sin(t*9+e.ph); c.fillStyle = "rgba(255,"+Math.round(120+90*f)+",40,"+(.35+.5*f).toFixed(2)+")"; c.beginPath(); c.arc(e.x,e.y,e.r,0,TAU); c.fill(); }
        c.globalCompositeOperation = "source-over";
        for(const a of S.ash){ a.y += a.vy*dt; a.x += Math.sin(t*.8+a.ph)*20*dt; if(a.y>H+6){ a.y = -6; a.x = R(0,W); } c.fillStyle = "rgba(205,200,195,.42)"; c.fillRect(a.x,a.y,a.r,a.r*.7); }
        for(const b of S.brick){ b.y += b.vy*dt; b.rot += b.vr*dt; if(b.y>H+40){ b.y = R(-H*1.5,-40); b.x = R(0,W); } c.save(); c.translate(b.x,b.y); c.rotate(b.rot); c.globalAlpha = .55; c.fillStyle = "#7a4a3a"; c.fillRect(-b.s,-b.s*.5,b.s*2,b.s); c.strokeStyle = "rgba(0,0,0,.6)"; c.strokeRect(-b.s,-b.s*.5,b.s*2,b.s); c.restore(); }
      } },
    /* THE CANCEL: the feed turning on you. Red static, the picture tearing, notifications piling down, and the word itself going past */
    cancel: { gain:.9,
      make:(W,H)=>({ notes:many(18, ()=>({x:R(0,W), y:R(-H,H), vy:R(50,150), w:R(90,170), n:Math.floor(R(2,999))})), tears:[], tt:0 }),
      draw:(c,W,H,t,dt,S)=>{
        const pulse = .75+.25*Math.sin(t*3.4);
        const g = c.createRadialGradient(W/2,H*.45,Math.min(W,H)*.2,W/2,H*.45,Math.max(W,H)*.75); g.addColorStop(0,"rgba(255,0,30,.03)"); g.addColorStop(1,"rgba(150,0,14,"+(.52*pulse).toFixed(3)+")"); c.fillStyle = g; c.fillRect(0,0,W,H);
        const fs = H*.34; c.font = "900 "+fs+"px Impact, 'Arial Black', sans-serif"; c.textBaseline = "middle"; c.textAlign = "left"; const word = "CANCELLED   ", ww = c.measureText(word).width, off = -((t*90)%ww);
        for(const [dx,col] of [[-6,"rgba(0,255,255,.09)"],[6,"rgba(255,0,60,.13)"],[0,"rgba(255,255,255,.05)"]]){ c.fillStyle = col; for(let x=off; x<W; x+=ww) c.fillText(word, x+dx+(Math.random()<.03 ? R(-30,30) : 0), H*.5); }
        for(const n of S.notes){ n.y += n.vy*dt; if(n.y>H+50){ n.y = -50; n.x = R(0,W); n.n = Math.floor(R(2,999)); } const h = 34; c.globalAlpha = .5;
          c.fillStyle = "rgba(20,4,6,.85)"; rr(c,n.x-n.w/2,n.y-h/2,n.w,h,7); c.fill(); c.strokeStyle = "rgba(255,60,80,.7)"; c.lineWidth = 1.2; c.stroke(); c.fillStyle = "#ff3350"; c.fillRect(n.x-n.w/2,n.y-h/2+4,3,h-8);
          c.fillStyle = "rgba(255,220,225,.75)"; c.fillRect(n.x-n.w/2+12,n.y-7,n.w*.56,4); c.fillRect(n.x-n.w/2+12,n.y+3,n.w*.36,4);
          c.fillStyle = "#ff2040"; c.beginPath(); c.arc(n.x+n.w/2-2,n.y-h/2+2,10,0,TAU); c.fill(); c.fillStyle = "#fff"; c.font = "700 9px monospace"; c.textAlign = "center"; c.fillText(n.n>99 ? "99+" : n.n, n.x+n.w/2-2, n.y-h/2+2.5); }
        c.globalAlpha = 1; c.fillStyle = "rgba(255,40,60,.05)"; for(let y=(t*60)%6; y<H; y+=6) c.fillRect(0,y,W,2);
        S.tt -= dt; if(S.tt<=0){ S.tt = R(.06,.22); S.tears = many(Math.floor(R(1,5)), ()=>({y:R(0,H), h:R(3,26), x:R(-40,40)})); }
        for(const r of S.tears){ c.fillStyle = "rgba(255,0,50,.13)"; c.fillRect(r.x,r.y,W,r.h); c.fillStyle = "rgba(0,255,255,.07)"; c.fillRect(-r.x,r.y+r.h,W,2); }
        c.fillStyle = "rgba(255,255,255,.10)"; for(let i=0;i<140;i++) c.fillRect(Math.random()*W, Math.random()*H, 2, 2);
      } },
    /* the hill: light coming down from above, and gold rising to meet it */
    king: {
      make:(W,H)=>({ motes:many(60, ()=>({x:R(0,W), y:R(0,H), vy:R(14,50), ph:R(0,TAU), r:R(1,2.8)})), stars:many(16, ()=>({x:R(0,W), y:R(0,H*.8), ph:R(0,TAU), s:R(6,16)})) }),
      draw:(c,W,H,t,dt,S)=>{
        c.globalCompositeOperation = "lighter"; glow(c,W/2,-H*.15,Math.max(W,H)*.95,"rgba(255,215,110,.30)");
        for(let i=0;i<14;i++){ const a = Math.PI*.5 + (i-6.5)*.19 + Math.sin(t*.22+i)*.05, L = Math.max(W,H)*1.4, w = .045+.02*Math.sin(t*.6+i*1.7); c.fillStyle = "rgba(255,225,140,"+(.045+.03*Math.sin(t*.9+i)).toFixed(3)+")";
          c.beginPath(); c.moveTo(W/2,-H*.15); c.lineTo(W/2+Math.cos(a-w)*L,-H*.15+Math.sin(a-w)*L); c.lineTo(W/2+Math.cos(a+w)*L,-H*.15+Math.sin(a+w)*L); c.fill(); }
        for(const m of S.motes){ m.y -= m.vy*dt; m.x += Math.sin(t+m.ph)*10*dt; if(m.y<-6){ m.y = H+6; m.x = R(0,W); } c.fillStyle = "rgba(255,220,120,"+(.3+.4*Math.abs(Math.sin(t*2+m.ph))).toFixed(2)+")"; c.beginPath(); c.arc(m.x,m.y,m.r,0,TAU); c.fill(); }
        for(const s of S.stars){ const k = Math.max(0, Math.sin(t*1.6+s.ph)); c.strokeStyle = "rgba(255,240,190,"+(k*.7).toFixed(2)+")"; c.lineWidth = 1.6; c.beginPath(); c.moveTo(s.x-s.s*k,s.y); c.lineTo(s.x+s.s*k,s.y); c.moveTo(s.x,s.y-s.s*k); c.lineTo(s.x,s.y+s.s*k); c.stroke(); }
        c.globalCompositeOperation = "source-over";
      } },
  };
})();
let ambRun = 0;
function bossAmbient(id){
  const sc = $("screen-combat"), old = $("boss-amb"); if(old) old.remove(); ambRun++;
  const scene = id && AMB[id]; if(!scene) return;
  const cv = document.createElement("canvas"); cv.id = "boss-amb"; cv.className = "amb-"+id; cv.setAttribute("aria-hidden", "true");
  sc.insertBefore(cv, sc.firstChild);
  const c = cv.getContext("2d"), run = ambRun; let W = 0, H = 0, S = null, last = 0, t = 0;
  const size = ()=>{ const k = Math.min(1, 1400/Math.max(innerWidth, innerHeight)); W = cv.width = Math.round(innerWidth*k); H = cv.height = Math.round(innerHeight*k); S = scene.make(W, H); }; // capped, so a huge monitor doesn't pay for pixels nobody can tell apart
  size();
  const frame = now => {
    if(run!==ambRun || !cv.isConnected) return;
    if(!sc.classList.contains("active")){ cv.remove(); return; }
    if(Math.abs(cv.width/cv.height - innerWidth/innerHeight) > .02) size(); // the window changed shape
    const dt = Math.min(.05, last ? (now-last)/1000 : .016); last = now; t += dt;
    c.setTransform(1,0,0,1,0,0); c.globalAlpha = 1; c.globalCompositeOperation = "source-over"; c.clearRect(0,0,W,H);
    c.save(); scene.draw(c, W, H, t, dt, S); c.restore();
    c.globalCompositeOperation = "source-over"; c.globalAlpha = scene.gain==null ? .75 : scene.gain; c.drawImage(cv, 0, 0); c.globalAlpha = 1; // the scene laid over itself once more: it sits behind the whole stage, so it can afford to be strong
    if(!META.calm) requestAnimationFrame(frame); // calm mode paints the scene once and leaves it still
  };
  requestAnimationFrame(frame);
}
/* How each boss addresses you as it arrives: its own paperwork, with your name on it. One is picked each time. */
const BOSS_TO = {
  lawsuit:     n=>["in the matter of "+n, "the people v. "+n, "attn: "+n+", defendant", "served to: "+n, n+", you are hereby notified", "exhibit a: "+n],
  allegations: n=>["re: "+n, "cc: "+n, "a thread about "+n+" 🧵", "i need to talk about "+n, n+", care to comment?", "not naming names. it's "+n, "people are asking about "+n],
  drain:       n=>["account holder: "+n, "payable by "+n, "withdrawal authorized by "+n+" (it wasn't)", "pay to the order of: not "+n, "final notice: "+n, n+", your balance is being reviewed"],
  shift:       n=>[n+" is out", "we're past "+n+" now", n+" was last season", "nobody told "+n, "the room has moved on from "+n, "replacing: "+n],
  bonkler911:  n=>[n+" was there", "last seen: "+n, "ask "+n+" where they were", n+" knows what happened", "never forget what "+n+" did", "the reserve remembers "+n],
  cancel:      n=>["everyone, re: "+n, "it's about "+n, n+" is over", "this is the end of "+n, "we need to talk about "+n, "has anyone checked on "+n+"? don't", "unfollow "+n],
  default:     n=>["re: "+n, "attn: "+n, "for "+n],
};
const bossTo = (id, n) => { const l = (BOSS_TO[id] || BOSS_TO.default)(n); return l[Math.floor(Math.random()*l.length)]; };
let combatTok = 0;
function startCombat(foeDef, opts={}){
  if(opts.boss) tenxRug();
  if(trivial(foeDef, opts) && quickFight(foeDef, opts)) return;
  const boss = opts.boss || null, tok = ++combatTok;
  show("screen-combat");
  $("btn-combat-done").classList.add("hidden");
  $("combat-ctl").classList.remove("hidden");
  navSet($("btn-skip"));
  clogClear();
  $("combat-title").textContent = opts.label || (boss ? boss.name : (opts.elite ? "ELITE " : "WILD ")+foeDef.name.toUpperCase());
  $("screen-combat").classList.toggle("night", G.phase==="night" && !boss); // a boss brings its own weather
  bossAmbient(boss ? boss.id : null);
  document.body.classList.toggle("bossfight", !!boss); // no night grade over a boss either: the whole screen is the boss's
  if(foeDef.adapt) tip("adapt");
  $("foe-name").textContent = foeDef.name.toUpperCase()+(foeDef.adapt ? "  📈+"+Math.round(foeDef.adapt*100)+"%" : "");
  $("you-name").textContent = G.name.toUpperCase(); $("foe-relics").innerHTML = "";
  $("port-foe").classList.toggle("boss", !!boss); $("port-foe").classList.toggle("elite", !!opts.elite && !boss);
  for(const s of ["you","foe"]) $("port-"+s).classList.remove("hit","dead");
  if(opts.elite && !boss && !META.calm){ // an elite arrives: not a boss's entrance, but not nothing
    const pf = $("port-foe"); pf.classList.remove("slam"); void pf.offsetWidth; pf.classList.add("slam");
    setTimeout(()=>{ if(tok===combatTok){ quake(); sfx("boss"); ptag("foe", "elite", "elite", 1900); } }, 380);
    setTimeout(()=>{ if(tok===combatTok) pf.classList.remove("slam"); }, 700);
  }
  paint($("combat-you"), G.avatar); delete $("chp-you").parentElement.dataset.hp;
  const fc = $("combat-foe"); fc.width=4; fc.height=5;
  (opts.portrait || foePortrait(foeDef, cosmetic(()=>pinnedPicks(foeDef)), foeDef.nft ? 1+Math.floor(Math.random()*NFT[foeDef.nft].max) : 0)).then(cv=>{ if(tok===combatTok) paint(fc, towardYou(cv, foeDef)); });
  sfx(boss ? "boss" : "fight");

  let quiet=false, timer=null, F=null, stall=0; // stall: extra time before the next round, bought by a crit's hit-stop
  STAGE.reset(G.tribe);
  STAGE.led = true; // who strikes first is said by the fight itself, when it decides (io.log below), not guessed from SPD
  const fx = fn => {
    if(quiet) return;
    const run = ()=>{ if(tok===combatTok) fn(); }, d = F ? F.fxDelay/META.speed : 0;
    d ? setTimeout(run, d) : run();
  };
  const io = {
    log: (m,c,s)=>{ clog(m,c,s); if(c==="rnd" || c==="dbg") return;
      if(/^⏩ /.test(m)) fx(()=>ptag(/^⏩ You /.test(m) ? "you" : "foe", "strikes first", "first", 2200)); /* the same call the turn order makes: ACCELERATIONIST, We Don't Dial 911, chill and all */
      m = m.replace(/ <span class='dbg'>.*?<\/span>/g, ""); const e = logFx(m); if(e) fx(()=>hitFx(e[0], e[1])); if(F) fx(()=>STAGE.proc(m, F.st.relics)); fx(()=>STAGE.cue(m)); },
    hit: (side,dmg,crit)=>fx(()=>{ STAGE.hit(side, crit); if(crit) stall += 110; clash(side, crit); floatText(side, "-"+dmg, crit?"crit":"dmg"); lunge(side==="you"?"foe":"you"); shake(side); sfx(crit?"crit":side==="you"?"hurt":"hit");
      hitFx(side, crit ? "crit" : "slash"); if(crit){ quake(); critFlash(); } }),
    float: (side,text,cls)=>fx(()=>{ floatText(side,text,cls); if(side==="you" && cls==="heal" && /^\+\d/.test(text)) STAGE.healed(); }),
    syn: id=>fx(()=>STAGE.syn("you", id)),
    strip: f=>{
      // relics can vanish mid-fight (cancelled, burned): keep the build and the portrait in step
      if(G.relics.join()!==f.st.relics.join()){ G.relics=[...f.st.relics]; G.tiers=[...f.st.tiers]; G.worn=G.relics.join(); refreshAvatar(); }
      $("combat-relics").innerHTML = f.st.relics.map((id,n)=>{ const r=relicById(id);
        return "<img data-rid='"+id+"' data-tier='"+(f.st.tiers[n]||1)+"' class='relic-ico "+tierCls(f.st.tiers[n])+(f.you.suppressed.has(id)?" off":"")+(id==="memcard" && f.st.memUsed ? " corrupt" : "")+"' src='"+ICONS[id]+"' alt='"+r.name+"' title='"+r.name+" — "+relicText(r, TIERS[f.st.tiers[n]||1].mult, true, f.st.relics.indexOf(id)!==n).replace(/'/g,"&#39;")+"'>"; }).join("");
    },
  };
  F = fightEngine(foeDef, opts, io);
  const you = F.you, foe = F.foe;
  combatBars(you, foe);
  const speedBtn = $("btn-speed");
  speedBtn.textContent = META.speed+"X";
  speedBtn.onclick=()=>{ META.speed = META.speed>=4 ? 1 : META.speed*2; speedBtn.textContent=META.speed+"X"; saveMeta(); sfx("click"); };
  $("btn-skip").onclick=()=>{
    if(F.over) return;
    quiet=true; clearTimeout(timer);
    for(let n=0; !F.over && n<5000; n++) F.step();
    finish();
  };
  function finish(){
    clearTimeout(timer);
    combatBars(you,foe); STAGE.peril({hp:0,maxhp:1}, {hp:0,maxhp:1});
    if(STAGE.best>=4) clog("🔥 best combo: <b>×"+STAGE.best+"</b>", "sum");
    $("combat-ctl").classList.add("hidden"); $("combat-choice").classList.add("hidden");
    $("boss-intro").className = ""; $("port-foe").classList.remove("slam");
    const win = F.win;
    $("port-"+(win?"foe":"you")).classList.add("dead");
    const btn=$("btn-combat-done"); btn.classList.remove("hidden");
    navSet(btn);
    if(win){
      const c = settleWin(F, opts, clog);
      mlog("🏆 Beat <b>"+foe.name+"</b>. <b>+"+c+" $CULT</b>"+(foe.stolen ? ", and "+foe.stolen+" stolen back" : "")+".", "good"); // the payout belongs in the feed, not only in the fight log
      const sum = fightSummary(F);
      if(sum){ clog("📊 "+sum, "sum"); mlog("📊 <i>vs "+foe.name+":</i> "+sum, "sum"); }
      floatText("foe", "+"+c+" $CULT", "loot");
      (F.after||[]).forEach((h, i)=>setTimeout(()=>{ if(tok!==combatTok) return; if(i===0) combatBars(you, foe); floatText("you", "+"+h.got, "heal"); ptag("you", h.name, "good", 1400); STAGE.healed(); sfx("heal"); }, 420+i*380)); // what you heal for winning is seen here, not only back on the map
      if(foe.stolen>0){ setTimeout(()=>{ if(tok!==combatTok) return; floatText("you", "+"+foe.stolen+" $CULT back", "loot"); hitFx("you", "drain"); ptag("you", "got it back", "good", 1500); sfx("coin"); }, 350); } // what it took comes home
      sfx("win"); if(boss) burst("👑✨🌸💖");
      btn.textContent="CONTINUE →";
      let auto = null;
      const next = !boss && fightQueued();
      if(next){ clog("⚠️ <b>It isn't over.</b> Another one is right behind it.", "bad"); btn.textContent = "NEXT FIGHT →"; }
      if(!boss && !next && META.auto!==false){ // ordinary wins move on by themselves; a click or Enter is just faster
        btn.classList.add("auto");
        auto = setTimeout(()=>{ if(tok===combatTok && $("screen-combat").classList.contains("active")) btn.click(); }, 1700);
      }
      btn.onclick=()=>{
        clearTimeout(auto); btn.classList.remove("auto");
        show("screen-map");
        if(boss) onBossDown(boss, opts.forced, opts.called);
        else if(rnd() < dropOdds(foeDef, opts)) openDraft("The fallen drops something.", null, opts.elite?1:0);
        pump();
      };
    } else {
      G.stats.hp = 0;
      G.killedBy = foe.name; G.diedToBoss = !!boss;
      G.death = { foe:foe.name, left:Math.max(0,Math.round(foe.hp)), max:foe.maxhp, adapt:foeDef.adapt||0, rounds:F.tick, guarded:F.guarded, boss:!!boss,
                  hurt:{...F.hurt}, dealt:{...F.dealt}, hp:you.maxhp, atk:you.atk, arm:you.arm, foeAtk:foe.atk };
      G.relics = [...F.st.relics]; G.tiers = [...F.st.tiers]; G.cult = F.st.cult;
      clog("💀 You died.", "bad");
      if(fightSummary(F)) clog("📊 "+fightSummary(F), "sum");
      sfx("lose"); quake();
      btn.classList.remove("auto");
      btn.textContent="LOG OFF 💀";
      btn.onclick=()=>endRun(false);
    }
  }
  let asked = false;
  const choiceBox = $("combat-choice");
  choiceBox.classList.add("hidden");
  function ask(){ // once per boss, at half health: the fight stops and waits for you
    asked = true;
    const opts2 = [
      ["CLAP BACK", "spend 50 $CULT: hit it for 22", F.st.cult>=50, ()=>{ F.st.cult-=50; F.dealt["📣 clap back"] = (F.dealt["📣 clap back"]||0) + Math.min(22, foe.hp-1); foe.hp=Math.max(1,foe.hp-22); clog("📣 You clap back for 22.", "crit"); floatText("foe","-22","crit"); shake("foe"); }],
      ["TOUCH GRASS", "heal 18 HP, but it gains +2 ATK", true, ()=>{ you.hp=Math.min(you.maxhp,you.hp+18); foe.atk+=2; clog("🌱 You touch grass. +18 HP. It gets angrier.", "good"); floatText("you","+18","heal"); }],
      ["POST THROUGH IT", "+3 ATK for the rest of the fight, lose 6 HP", true, ()=>{ you.hard+=3; you.hp=Math.max(1,you.hp-6); clog("⌨️ You post through it. +3 ATK.", "good"); floatText("you","+3 ATK","heal"); }],
    ];
    choiceBox.innerHTML = "<div class='kicker'>"+boss.name+" is at half health — your move</div>"
      + opts2.map((o,i)=>"<button class='choice' data-i='"+i+"'"+(o[2]?"":" disabled")+"><b>"+o[0]+"</b><span>"+o[1]+"</span></button>").join("");
    choiceBox.classList.remove("hidden"); $("combat-ctl").classList.add("hidden");
    navSet(choiceBox.querySelector(".choice:not(:disabled)"));
    sfx("boss");
    choiceBox.querySelectorAll(".choice").forEach(b=>{ b.onclick=()=>{
      opts2[+b.dataset.i][3](); sfx("click");
      choiceBox.classList.add("hidden"); $("combat-ctl").classList.remove("hidden"); navSet($("btn-skip"));
      combatBars(you,foe); timer=setTimeout(loop, 500);
    };});
  }
  function loop(){
    stall = 0;
    F.step(); combatBars(you,foe); fightTips(F, foeDef);
    if(F.over){ timer = setTimeout(()=>STAGE.finisher(F.win, F.win ? (boss ? "CANCELLED" : "DOWN") : "RATIO'D", finish), 300/META.speed); return; }
    if(boss && !asked && foe.hp<=foe.maxhp/2) return ask();
    timer=setTimeout(loop, (600*STAGE.peril(you, foe)+stall)/META.speed);
  }
  const intro = $("boss-intro");
  intro.className = "";
  const entrance = boss && !META.calm ? (BOSS_ENTRANCE[boss.id] || BOSS_ENTRANCE.default) : null;
  if(entrance){ // every boss arrives its own way, before the first blow
    const rain = Array.from({length:entrance.rain ? 22 : 0}, (_,i)=>"<i style='left:"+Math.round(Math.random()*96)+"%;animation-delay:"+(Math.random()*0.9).toFixed(2)+"s;font-size:"+(18+Math.round(Math.random()*20))+"px'>"+entrance.rain[i%entrance.rain.length]+"</i>").join("");
    intro.innerHTML = "<div class='bi-rain'>"+rain+"</div><div class='bi-warn'>"+entrance.warn+"</div>"+(callName() ? "<div class='bi-to'>"+bossTo(boss.id, esc(callName()))+"</div>" : "")+"<div class='bi-name'>"+(entrance.title || boss.name)+"</div>"
      + (entrance.line ? "<div class='bi-line'>"+entrance.line+"</div>" : "")+"<div class='bi-mech'>"+boss.mechanic+"</div>";
    intro.className = "show bi-"+entrance.cls;
    intro.style.animationDuration = entrance.ms+"ms";
    $("port-foe").classList.add("slam");
    if(entrance.cls==="shift") $("app").classList.add("vibeshift");
    setTimeout(()=>{ if(tok===combatTok){ quake(); sfx(entrance.sfx||"hurt"); } }, 520);
    setTimeout(()=>{ $("app").classList.remove("vibeshift"); if(tok===combatTok){ intro.className = ""; $("port-foe").classList.remove("slam"); } }, entrance.ms);
  }
  timer = setTimeout(loop, entrance ? entrance.ms+100 : 500);
}

/* ---------- boss down / endings ---------- */
function richRoll(){ // three relics tilted hard toward the good stuff, with at least one above common
  const pool = rollRelics(3, 3);
  if(pool.length && pool.every(r=>r.rar==="common")){ const up = rollRelics(40, 0).find(r=>r.rar!=="common"); if(up) pool[0] = up; }
  return pool;
}
function onBossDown(boss, forced, called){
  if(called && G.calls) achieve("caller");
  G.bossesBeaten++;
  G.bossUnlocked=-1; // the gate seals again until the next one
  G.maxSlots++;
  recalcStats();
  G.stats.hp=G.stats.maxhp;
  $("boss-banner").classList.add("hidden");
  mlog("👑 <b>"+boss.name+" defeated!</b> +1 relic slot, HP restored.", "gold");
  renderMap(); // show the new slot and the full health bar now, before the tribute is offered over them
  if(G.bossesBeaten===1) wakeElites();
  if(boss.id!=="cancel") mlog("🌑 The nights will be worse now. <b>The schizoposters come back "+(G.bossesBeaten>=2 ? "in greater number, and faster still" : "tougher and quicker")+".</b>", "bad");
  if(boss.id==="cancel"){ endRun(true); return; }
  if(!forced && !called) G.flags.gateBoss = true; // calling it out from across the map isn't beating it at its gate
  G.queue.unshift(()=>openDraft("The timeline yields tribute.", richRoll)); // boss tribute always offers at least one relic above common
  if(forced) G.queue.push(()=>{ G.day++; startDay(); });
}
function buildRow(){
  return G.relics.length ? "<div class='build-row'>"+G.relics.map((id,i)=>"<img class='relic-ico "+tierCls(tierAt(i))+"' src='"+ICONS[id]+"' alt='' data-rid='"+id+"' data-tier='"+tierAt(i)+"'>").join("")+"</div>" : "";
}
function countUp(el, from, to, ms, unit){ // unit: what follows the number, like "%"
  const t0 = performance.now(), tok = el._count = (el._count||0)+1, u = unit||""; // a newer count on the same element takes over
  const f = now => { if(el._count!==tok) return; const k = Math.min(1,(now-t0)/ms); el.textContent = Math.round(from+(to-from)*(1-Math.pow(1-k,3)))+u; if(k<1) requestAnimationFrame(f); };
  requestAnimationFrame(f);
  el._counting = true;
  setTimeout(()=>{ if(el._count===tok){ el.textContent = to+u; el._counting = false; } }, ms+60); // lands on the real number even if the tab was in the background
}
/* the end-of-run screen: what the run was worth, and how close the next unlock is */
function winSequence(then){ // THE CANCEL is down: a few seconds that belong to the player, before the stats
  const run = G, el = document.createElement("div"); el.id = "win-seq";
  el.innerHTML = "<div class='ws-rays'></div><canvas id='ws-ava' width='4' height='5'></canvas>"
    + "<div class='ws-kicker'>THE CANCEL HAS BEEN CANCELLED</div><div class='ws-title'>timeline<br><span>saved_</span></div>"
    + "<div class='ws-line'>"+esc(run.name)+" · day "+run.day+" · "+run.kills+" kills · "+run.relics.length+" relics</div><div class='ws-skip'>click to continue</div>";
  document.body.appendChild(el);
  if(run.avatar) paint(el.querySelector("canvas"), run.avatar);
  sfx("fanfare");
  const pops = [300, 1100, 1900, 2800].map((ms,i)=>setTimeout(()=>burst(["🌸✨💖","👑✨🎀","🌸💖🎀","✨👑🌸"][i]), ms));
  let done = false;
  const go = ()=>{ if(done) return; done = true; pops.forEach(clearTimeout); clearTimeout(auto); el.classList.add("out"); setTimeout(()=>{ el.remove(); then(); }, 350); };
  const auto = setTimeout(go, 4600);
  setTimeout(()=>{ el.onclick = go; document.addEventListener("keydown", function k(e){ if(e.key==="Enter"||e.key===" "||e.key==="Escape"){ document.removeEventListener("keydown", k); go(); } }); }, 700); // not skippable by the click that ended the fight
}
/* Money counts toward the score, but it can't carry it: 1 DRIP per 25 $CULT for the first 1,000, then 1 per 100,
   and never more than 100 in all. A clean win is worth about 700 before this. */
const CULT_DRIP_MAX = 100;
const EARLY_WIN = 80; // points for each day THE CANCEL was beaten ahead of day 9: more than a day of looting would have added
const chartCandles = run => (run.candles||[]).slice(run.endless ? -9 : 0, run.endless ? undefined : 9);
const cultDrip = c => Math.min(CULT_DRIP_MAX, Math.floor(Math.min(c, 1000)/25) + Math.floor(Math.max(0, c-1000)/100));
function runStripHTML(run, win){ // nine days in a row: what you picked up, who you beat, when it nearly ended, and where it did. In endless, the last nine nights
  const j = run.journal || {}, from = run.endless ? Math.max(1, run.day-8) : 1;
  return "<div class='run-strip'>"+Array.from({length:9}, (_,i)=>{ const day = from+i, d = j[day] || {}, last = !win && day===run.day, gone = day>run.day;
    const rel = (d.relics||[]).filter(id=>ICONS[id]);
    return "<div class='rs-day"+(gone?" gone":"")+(last?" died":"")+(d.boss?" boss":"")+(win && day===run.day ? " won" : "")+"'><u>"+(run.endless ? "night " : "day ")+day+"</u>"
      + (d.boss ? "<b class='rs-boss' title='beat "+esc(d.boss)+"'>☠ "+esc(d.boss)+"</b>" : "")
      + (rel.length ? "<span class='rs-rel'>"+rel.slice(0,4).map(id=>"<img class='relic-ico "+relicById(id).rar+"' src='"+ICONS[id]+"' alt='' data-rid='"+id+"' data-tier='1'>").join("")+(rel.length>4 ? "<small>+"+(rel.length-4)+"</small>" : "")+"</span>" : "")
      + (d.kills ? "<span class='rs-k'>"+d.kills+" kill"+(d.kills===1?"":"s")+(d.elite ? " · "+d.elite+" elite" : "")+"</span>" : "")
      + (d.close ? "<span class='rs-close' title='a fight ended with a fifth of your health or less'>⚠ close call</span>" : "")
      + (last ? "<span class='rs-end'>💀 "+esc(run.killedBy||"cancelled")+"</span>" : "")
      + (win && day===run.day ? "<span class='rs-win'>👑 saved</span>" : "")
      + (gone ? "" : !d.boss && !rel.length && !d.kills && !last ? "<span class='rs-quiet'>quiet</span>" : "")+"</div>"; }).join("")+"</div>";
}
let endChartT = 0, endChartFn = ()=>{};
function endRun(win){
  trackCult();
  if(win && !G.celebrated && !META.calm){ G.celebrated = true; G.over = true; clearRun(); return winSequence(()=>endRun(true)); }
  G.over=true; clearRun();
  if(win){ achieve("win"); if(G.day<9) achieve("early"); if(!G.flags.rested) achieve("norest"); if(G.heat>=3) achieve("heat3"); }
  document.body.classList.remove("danger"); setDoom();
  const banked = [G.cult+" $CULT banked"+(cultDrip(G.cult)>=CULT_DRIP_MAX ? " (max)" : ""), cultDrip(G.cult)];
  const deepNote = depthOf()>1 ? " <small>×depth</small>" : ""; // a save from before depth counted holds no tallies: score it the old way
  const parts = G.endless ? [["night "+G.day+" reached"+deepNote, G.nightPts!=null ? G.nightPts : G.day*ENDLESS.pts.night], [G.kills+" Schizoposters"+deepNote, G.killPts!=null ? G.killPts : G.kills*ENDLESS.pts.kill],
      ["depth "+depthOf(), (depthOf()-1)*ENDLESS.pts.depth], banked]
    : [["day "+G.day+" reached", G.day*15], [G.bossesBeaten+" / 3 bosses", G.bossesBeaten*60], [G.kills+" kills", G.kills*2], banked];
  if(win) parts.push(["timeline saved", 300]);
  if(win && G.day<9) parts.push(["saved "+(9-G.day)+" day"+(9-G.day>1?"s":"")+" early", (9-G.day)*EARLY_WIN]); // calling THE CANCEL out and winning beats waiting for it
  const objDone = (G.objectives||[]).filter(o=>o.state==="done").length;
  if(objDone) parts.push([objDone+" objective"+(objDone>1?"s":""), objDone*25]);
  if(G.heat) parts.push(["heat "+G.heat+" bonus", Math.round(parts.reduce((a,p)=>a+p[1],0)*0.25*G.heat)]);
  const d = parts.reduce((a,p)=>a+p[1], 0);
  if(win && G.heat>=(META.heat||0) && G.heat<HEAT.length){ META.heat = G.heat+1; G.heatUp = true; }
  let dailyNote = "";
  if(G.daily && G.daily!==today()) dailyNote = "<div class='note'>📅 daily map for "+G.daily+" (not today's, so it doesn't count toward today's best)</div>";
  else if(G.daily){
    const old = META.daily && META.daily.date===G.daily ? META.daily.score : 0;
    if(d>old) META.daily = {date:G.daily, score:d, day:G.day, win};
    dailyNote = "<div class='note good'>📅 DAILY "+G.daily+" — "+(d>old ? "new best: "+d : "your best today: "+old)+"</div>";
  }
  const eb = META.endlessBest || {night:0, depth:1, score:0};
  const best = G.endless ? G.day>eb.night && META.runs>0 : !win && G.day>META.best && META.runs>0;
  META.drip+=d; META.runs++;
  if(G.endless){ if(G.day>eb.night || (G.day===eb.night && d>eb.score)) META.endlessBest = {night:G.day, depth:depthOf(), score:d}; } // endless has a best of its own: the nine-day record is about the timeline
  else if(win){ META.wins++; META.best=9; } else META.best=Math.max(META.best,G.day);
  if(META.runs>=25) achieve("veteran"); if(META.wins>=5) achieve("wins5");
  saveMeta(); syncProfile(true);
  const next = UNLOCKS.filter(u=>!META.unlocks[u.id] && !(u.req && !META.unlocks[u.req])).sort((a,b)=>a.cost-b.cost)[0];
  let html = "<h2>"+(G.endless ? "📡 RUN DOWN" : win?"🌸 TIMELINE SAVED":"💀 CANCELLED")+"</h2><div class='note'>"
    + (G.endless ? G.name+" lasted "+G.day+" night"+(G.day===1?"":"s")+(depthOf()>1 ? " and went "+depthOf()+" mazes deep" : "")+".<br>The Schizoposters post through it."
       : win ? G.name+" survived THE CANCEL.<br>The Miladys post through it." : G.name+" has been ratio'd off the timeline.")+"</div>"
    + "<div class='end-cols'><div class='end-left'><canvas id='end-avatar' class='end-avatar"+(win?"":" dead")+"'></canvas>"+buildRow()
    + (win ? "<div id='end-king' class='end-king'></div>" : "") // straight under the character: the one thing left to do
    + "<div class='row end-actions'><button class='btn big' id='end-again'>"+(win?"RUN IT BACK":"ONE MORE RUN")+"</button><button class='btn small' id='end-title'>main menu"
      +"</button></div></div><div class='end-right'>"
    + dailyNote
    + (G.heatUp ? "<div class='note good'>🔥 HEAT "+META.heat+" unlocked — "+HEAT[META.heat-1]+"</div>" : "")
    + (best ? "<div class='note good'>✨ NEW BEST — "+(G.endless ? "night " : "day ")+G.day+"</div>" : "")
    + (G.newAch ? "<div class='note good'>🏆 "+G.newAch+" achievement"+(G.newAch>1?"s":"")+" unlocked</div>" : "")
    + (G.newSeen ? "<div class='note good'>📖 "+G.newSeen+" new relic"+(G.newSeen>1?"s":"")+" discovered</div>" : "")
    + runStripHTML(G, win)
    + (chartCandles(G).length ? "<canvas id='end-chart' class='end-chart' width='1040' height='300'></canvas>" : "")
    + parts.map((p,i)=>"<div class='stat-line end-part' style='animation-delay:"+(META.calm ? 0 : 300+i*160)+"ms'><span>"+p[0]+"</span><b>+"+p[1]+"</b></div>").join("")
    + "<div class='drip-total'>DRIP EARNED <b id='end-drip'>0</b></div>";
  const signed = !!rnUser();
  if(next && !signed) html += "<div class='next-unlock note'>🔒 you have <b>"+META.drip+" DRIP</b>. sign in on the title screen (Remilia SSO or Urbit ID) to spend it on unlocks</div>";
  else if(next){
    const can = META.drip>=next.cost;
    html += "<div class='next-unlock'><div class='stat-line'><span>"+(can?"you can afford":"next unlock")+"</span><b>"+next.name+" · "+Math.min(META.drip,next.cost)+" / "+next.cost+"</b></div>"
      + "<div class='bar'><div style='width:"+clamp(100*META.drip/next.cost,0,100)+"%'></div></div></div>";
  }
  if(!win) html += deathRecap(G.death);
  html += ""
    + "<div id='end-rank' class='end-rank'></div>"
    + "<div class='share'><pre id='end-text'></pre><div class='row'><button class='btn small' id='end-copy'>copy result 📋</button><button class='btn small' id='end-x'>share to 𝕏</button><button class='btn small' id='end-card'>save card 📸</button><button class='btn small' id='end-meme'>make a meme 🧀</button><button class='btn small' id='end-board'>leaderboard 🏆</button></div></div></div></div>";
  openModal(html);
  const run = G; let txt = resultText(run, win, d);
  { const step = META.calm ? 0 : 160, at = META.calm ? 0 : 300; // each line ticks in, then the total climbs
    if(step) parts.forEach((_,i)=>setTimeout(()=>sfx("tick"), at+i*step));
    const total = $("end-drip"); setTimeout(()=>{ if(total.isConnected) countUp(total, 0, d, 900); }, at+parts.length*step); } // not if you've moved on: coming back shows the total
  if(win){ sfx("fanfare"); burst("🌸✨💖🎀👑"); }
  const wireEnd = first => { // also called when coming back from the meme maker
    paint($("end-avatar"), win ? run.avatar : (run.lossLook = run.lossLook || cancelledPortrait(run)));
    const chart = ()=>{ const cv = $("end-chart"), cs = chartCandles(run); if(!cv || !cs.length) return; // as wide as the nine days above it, so each candle stands under its day
      const w = Math.max(240, Math.round(cv.clientWidth*2)); cv.width = w; cv.height = 300; drawCandles(cv.getContext("2d"), 1, 1, w-2, 298, cs, 2, true); };
    chart(); clearTimeout(endChartT); window.removeEventListener("resize", endChartFn); endChartFn = ()=>{ clearTimeout(endChartT); endChartT = setTimeout(chart, 120); }; window.addEventListener("resize", endChartFn);
    if(!first) $("end-drip").textContent = d;
    $("end-text").textContent = txt;
    $("end-rank").innerHTML = rankHtml;
    if(win) kingPanel(run, ()=>{ openModal(html); wireEnd(false); });
    $("end-board").onclick=()=>{ sfx("click"); openBoard(run.endless ? "endless" : run.daily ? "daily" : run.linked ? "seed" : "all", ()=>{ openModal(html); wireEnd(false); }, run.daily || run.endless ? "" : run.seedCode); };
    $("end-again").onclick=()=>{ sfx("click"); if(lockedOut()) return; leaveRun(); $("btn-begin").disabled=true; show("screen-avatar"); genAvatar(run.base.nft, run.base.nft ? null : META.last); };
    $("end-title").onclick=()=>{ sfx("click"); leaveRun(); renderTitle(); show("screen-title"); };
    $("end-copy").onclick=async()=>{
      sfx("click");
      let ok = false;
      try{ await navigator.clipboard.writeText(txt); ok = true; }
      catch(e){ // older browsers and non-secure pages: fall back to selecting a hidden field
        const ta = document.createElement("textarea"); ta.value = txt; ta.style.position="fixed"; ta.style.opacity="0";
        document.body.appendChild(ta); ta.select(); try{ ok = document.execCommand("copy"); }catch(e2){} ta.remove();
      }
      $("end-copy").textContent = ok ? "copied ✓" : "select the text above";
    };
    $("end-x").onclick=()=>{ sfx("click"); window.open("https://twitter.com/intent/tweet?text="+encodeURIComponent(txt), "_blank", "noopener"); };
    $("end-card").onclick=async()=>{ sfx("click"); saveImage(await shareCard(run, win, d), run.name+"-card", txt); };
    $("end-meme").onclick=()=>{ sfx("click"); openMeme(run, win, ()=>{ openModal(html); wireEnd(false); }); };
  };
  let rankHtml = online() ? "<div class='dim'>posting your score…</div>" : "";
  wireEnd(true);
  submitRun(run, win, d).then(res=>{ // fills in when the service answers; the end screen doesn't wait for it
    if(res) res.sent = d;
    if(res && /^https:\/\/[a-z0-9.-]+\/r\/[a-z0-9]{8}$/.test(res.share||"") || (res && res.share && res.share.startsWith(apiBase()+"/r/"))){ // links now carry this run's card
      run.shareUrl = res.share; txt = resultText(run, win, d);
      if($("end-text")) $("end-text").textContent = txt;
    }
    rankHtml = res && res.refused ? "<div class='dim'>the leaderboard didn't accept this run ("+esc(res.refused)+")</div>"
      : res ? rankLines(res) : online() ? "<div class='dim'>the leaderboard can't be reached right now. this run is saved and will be sent when it's back</div>" : "";
    if(res && res.share){ syncProfile(true); run.cardId = res.share.split("/").pop(); if(win && $("end-king")) kingPanel(run, ()=>{ openModal(html); wireEnd(false); }); }
    if($("end-rank")) $("end-rank").innerHTML = rankHtml;
  });
}
/* hand an image to the phone's share sheet when there is one, otherwise download it */
function saveImage(cv, name, text){
  cv.toBlob(async b=>{
    if(!b) return;
    const file = new File([b], "the-cancel-is-coming-"+name.replace(/\W+/g,"-")+".png", {type:"image/png"});
    if(TOUCH && navigator.canShare && navigator.canShare({files:[file]})){
      try{ await navigator.share({files:[file], text:text||""}); return; }catch(e){ if(e && e.name==="AbortError") return; }
    }
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = file.name; a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href), 4000);
  });
}
/* ---------- meme maker: top text, bottom text, deep fry ---------- */
/* ---------- the meme maker's deep fryer ----------
   A proper fry is a stack of abuse: the colors pushed past what the picture can hold, sharpened until edges ring,
   grain, then saved as a terrible JPEG several times over so it breaks into blocks. On top: glowing eyes, a bulge,
   and the emoji. Captions go on before the last pass so they come out crunchy too. */
const FRY_LEVELS = [
  { name:"raw" },
  { name:"fried",      sat:2.0, con:1.35, warm:0.10, sharp:0.9, grain:16, jpeg:[[0.22,1]] },
  { name:"deep fried", sat:3.0, con:1.75, warm:0.20, sharp:1.7, grain:28, jpeg:[[0.10,0.62],[0.10,1]] },
  { name:"nuked",      sat:4.2, con:2.3,  warm:0.32, sharp:2.6, grain:42, jpeg:[[0.05,0.42],[0.04,0.6],[0.05,1]], crush:40 },
];
function fryPixels(cv, L){ // color, contrast, a push toward orange, grain, and at the top level the colors crushed into bands
  const cx = cv.getContext("2d", {willReadFrequently:true}), im = cx.getImageData(0,0,cv.width,cv.height), d = im.data;
  for(let i=0;i<d.length;i+=4){
    let r=d[i], g=d[i+1], b=d[i+2]; const y = 0.299*r+0.587*g+0.114*b, n = (Math.random()-0.5)*2*L.grain;
    r = ((y+(r-y)*L.sat)-128)*L.con+128; g = ((y+(g-y)*L.sat)-128)*L.con+128; b = ((y+(b-y)*L.sat)-128)*L.con+128;
    r = r*(1+L.warm)+n; g = g*(1+L.warm*0.35)+n; b = b*(1-L.warm)+n;
    if(L.crush){ r = Math.round(r/L.crush)*L.crush; g = Math.round(g/L.crush)*L.crush; b = Math.round(b/L.crush)*L.crush; }
    d[i]=r; d[i+1]=g; d[i+2]=b; // a clamped array: out-of-range values pin at 0 and 255, which is the look
  }
  cx.putImageData(im,0,0);
}
function frySharpen(cv, amt){ // an unsharp kernel run hot, so every edge grows a halo
  const w = cv.width, h = cv.height, cx = cv.getContext("2d", {willReadFrequently:true}), src = cx.getImageData(0,0,w,h), s = src.data, out = cx.createImageData(w,h), o = out.data;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const i = (y*w+x)*4, up = y ? i-w*4 : i, dn = y<h-1 ? i+w*4 : i, lf = x ? i-4 : i, rt = x<w-1 ? i+4 : i;
    for(let c=0;c<3;c++) o[i+c] = s[i+c] + amt*(4*s[i+c]-s[up+c]-s[dn+c]-s[lf+c]-s[rt+c]);
    o[i+3] = 255;
  }
  cx.putImageData(out,0,0);
}
function fryBulge(cv, px, py, radius, power){ // a fisheye swelling out from one point
  const w = cv.width, h = cv.height, cx = cv.getContext("2d", {willReadFrequently:true}), src = cx.getImageData(0,0,w,h), s = src.data, out = cx.createImageData(w,h), o = out.data;
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const dx = x-px, dy = y-py, r = Math.hypot(dx,dy); let sx = x, sy = y;
    if(r<radius){ const k = Math.pow(r/radius, power); sx = px+dx*k; sy = py+dy*k; }
    const i = (y*w+x)*4, j = ((sy|0)*w+(sx|0))*4;
    o[i]=s[j]; o[i+1]=s[j+1]; o[i+2]=s[j+2]; o[i+3]=255;
  }
  cx.putImageData(out,0,0);
}
function fryJpeg(cv, q, scale){ // save it badly, load it back
  return new Promise(res=>{
    const t = document.createElement("canvas"); t.width = Math.max(64, Math.round(cv.width*scale)); t.height = Math.max(64, Math.round(cv.height*scale));
    t.getContext("2d").drawImage(cv, 0, 0, t.width, t.height);
    const im = new Image();
    im.onload = ()=>{ const cx = cv.getContext("2d"); cx.imageSmoothingEnabled = scale>=1; cx.drawImage(im, 0, 0, cv.width, cv.height); res(); };
    im.onerror = ()=>res();
    try{ im.src = t.toDataURL("image/jpeg", q); }catch(e){ res(); }
  });
}
/* A cancelled run's portrait, on its cards: how hard it is cooked depends on how far the run got. Gone before the first
   boss is nuked, gone before the second is fried, and anyone who reached the last three days keeps their face. Every
   one of them is stamped. (The server's card.py does the same from the same numbers.) */
const lossFry = run => run.bossesBeaten>=2 || run.day>=7 ? 0 : run.bossesBeaten>=1 ? 1 : 3;
function cancelledLook(src, level){
  const cv = document.createElement("canvas"); cv.width = src.width; cv.height = src.height;
  const cx = cv.getContext("2d", {willReadFrequently:true}); cx.drawImage(src, 0, 0);
  const L = FRY_LEVELS[level];
  if(L && L.sat){
    const alpha = cx.getImageData(0,0,cv.width,cv.height).data.filter((_,i)=>i%4===3); // the fryer flattens transparency: keep the cut-out
    fryPixels(cv, L); frySharpen(cv, L.sharp*0.5);
    const im = cx.getImageData(0,0,cv.width,cv.height); for(let i=0;i<alpha.length;i++) im.data[i*4+3] = alpha[i]; cx.putImageData(im,0,0);
  }
  return cv;
}
function stampCancelled(cx, x, y, w, h){ // a red rubber stamp, struck diagonally across a w×h picture at x,y
  const fs = Math.round(w/6.4), word = "CANCELLED";
  cx.save(); cx.translate(x+w/2, y+h/2); cx.rotate(-20*Math.PI/180);
  cx.font = "bold "+fs+"px 'JetBrains Mono','Fira Mono','Menlo','Consolas',monospace"; cx.textAlign = "center"; cx.textBaseline = "middle";
  const tw = cx.measureText(word).width, pad = fs*0.32, bw = Math.max(3, fs/9);
  cx.fillStyle = "rgba(40,0,0,.47)"; cx.strokeStyle = "#ff3030"; cx.lineWidth = bw;
  cx.beginPath(); cx.roundRect(-tw/2-pad, -fs/2-pad, tw+pad*2, fs+pad*2, fs/6); cx.fill(); cx.stroke();
  cx.fillStyle = "#ff3030"; cx.fillText(word, 0, fs*0.04);
  cx.restore();
}
function cancelledPortrait(run){ const cv = cancelledLook(run.avatar, lossFry(run)); stampCancelled(cv.getContext("2d"), 0, 0, cv.width, cv.height); return cv; }
const BULGE_R = 430, BULGE_P = 0.55; // how far the swelling reaches, and how hard it pushes
async function eyeSpots(run){ // where her eyes are on the 864x1080 portrait as it sits on the meme, or [] if they can't be found
  try{
    const b = run.base, tk = b.token, cfg = tk ? tk.cfg : "Milady", file = tk ? tk.layers.Eyes : b.nft ? null : b.Eyes;
    if(!file) return [];
    const url = assetURL(cfg, "Eyes", file), im = await loadImg(url), [bx,by,bw,bh] = traitBounds(im, url);
    const k = cfg==="Remilio" ? 762/im.naturalWidth : 600/im.naturalWidth, ox = cfg==="Remilio" ? -70 : 0, oy = cfg==="Remilio" ? -32 : 0, s = 864/600;
    return [0.24, 0.76].map(f=>[108+(ox+(bx+bw*f)*k)*s, (oy+(by+bh*0.5)*k)*s, bw*k*s*0.2]);
  }catch(e){ return []; }
}
async function memeImage(run, o){ // o: top, bottom, level 0..3, eyes, emoji, bulge
  const L = FRY_LEVELS[o.level] || FRY_LEVELS[0], S = 1080;
  const cv = document.createElement("canvas"); cv.width = S; cv.height = S;
  const cx = cv.getContext("2d");
  if(o.level){ // a fried meme sits on a sunburst
    cx.fillStyle = "#ffd400"; cx.fillRect(0,0,S,S);
    cx.save(); cx.translate(S/2, S*0.46);
    for(let i=0;i<24;i+=2){ cx.fillStyle = "#ff3b1d"; cx.beginPath(); cx.moveTo(0,0); cx.arc(0,0,S, i*Math.PI/12, (i+1)*Math.PI/12); cx.closePath(); cx.fill(); }
    cx.restore();
    const v = cx.createRadialGradient(S/2,S*0.46,S*0.15,S/2,S/2,S*0.75); v.addColorStop(0,"rgba(255,255,255,.35)"); v.addColorStop(1,"rgba(120,0,0,.55)"); cx.fillStyle = v; cx.fillRect(0,0,S,S);
  } else {
    const bg = cx.createRadialGradient(540,400,40,540,540,760);
    bg.addColorStop(0,"#1f5663"); bg.addColorStop(0.45,"#0c2a33"); bg.addColorStop(0.8,"#031014"); bg.addColorStop(1,"#000000");
    cx.fillStyle = bg; cx.fillRect(0,0,S,S);
  }
  cx.drawImage(run.avatar, 108, 0, 864, 1080);
  const eyes = (o.eyes || o.bulge) ? await eyeSpots(run) : [];
  const face = eyes.length ? [(eyes[0][0]+eyes[1][0])/2, (eyes[0][1]+eyes[1][1])/2+40] : [540, 430];
  if(o.bulge) fryBulge(cv, face[0], face[1], BULGE_R, BULGE_P);
  if(o.emoji){ // the usual crowd, at the edges, so they fry with everything else
    const spots = [[150,250,-20,"😂"],[930,220,18,"👌"],[120,640,14,"💯"],[950,620,-16,"🔥"],[230,860,-10,"😂"],[860,880,12,"💯"],[540,120,0,"🅱️"]];
    cx.textAlign = "center"; cx.textBaseline = "middle";
    for(const [x,y,rot,e] of spots){ cx.save(); cx.translate(x,y); cx.rotate(rot*Math.PI/180); cx.font = (120+((x*7+y)%50))+"px serif"; cx.fillText(e,0,0); cx.restore(); }
    cx.textBaseline = "alphabetic";
  }
  if(o.level){
    fryPixels(cv, L);
    frySharpen(cv, L.sharp);
    for(const [q,sc] of L.jpeg.slice(0,-1)) await fryJpeg(cv, q, sc);
  }
  if(o.eyes && eyes.length){ // glowing eyes, added light on light, with the long horizontal streak
    cx.save(); cx.globalCompositeOperation = "lighter";
    for(const [ex0,ey0,er] of eyes){
      let ex = ex0, ey = ey0;
      if(o.bulge){ // follow the swelling: a point at radius r in the picture ends up at R*(r/R)^(1/(1+p))
        const dx = ex0-face[0], dy = ey0-face[1], r = Math.hypot(dx,dy), k = r>0 && r<BULGE_R ? BULGE_R*Math.pow(r/BULGE_R, 1/(1+BULGE_P))/r : 1; ex = face[0]+dx*k; ey = face[1]+dy*k; }
      const R = Math.max(60, er*3.2);
      const gl = cx.createRadialGradient(ex,ey,0,ex,ey,R); gl.addColorStop(0,"rgba(255,255,255,1)"); gl.addColorStop(0.18,"rgba(255,90,60,.95)"); gl.addColorStop(0.5,"rgba(255,0,0,.45)"); gl.addColorStop(1,"rgba(255,0,0,0)");
      cx.fillStyle = gl; cx.fillRect(ex-R,ey-R,R*2,R*2);
      for(const [len,th,rot] of [[R*4.2,7,0],[R*1.8,5,Math.PI/2],[R*1.6,3,Math.PI/4],[R*1.6,3,-Math.PI/4]]){
        cx.save(); cx.translate(ex,ey); cx.rotate(rot);
        const st = cx.createLinearGradient(-len,0,len,0); st.addColorStop(0,"rgba(255,40,40,0)"); st.addColorStop(0.5,"rgba(255,255,255,.95)"); st.addColorStop(1,"rgba(255,40,40,0)");
        cx.fillStyle = st; cx.fillRect(-len,-th,len*2,th*2); cx.restore();
      }
    }
    cx.restore();
  }
  const caption = (text, yTop, fromBottom) => {
    text = text.trim().toUpperCase(); if(!text) return;
    let fs = 120, lines;
    const wrap = () => { // at most two lines; shrink the type until it fits
      cx.font = "900 "+fs+"px Impact, Haettenschweiler, 'Arial Narrow Bold', 'Arial Black', sans-serif";
      const words = text.split(/\s+/); lines = [""];
      for(const w of words){ const t = (lines[lines.length-1]+" "+w).trim(); if(cx.measureText(t).width<=1000 || !lines[lines.length-1]) lines[lines.length-1]=t; else lines.push(w); }
      return lines.length<=2 && lines.every(l=>cx.measureText(l).width<=1000);
    };
    while(!wrap() && fs>44) fs-=8;
    cx.textAlign="center"; cx.lineJoin="round"; cx.lineWidth=fs/6; cx.strokeStyle="#000"; cx.fillStyle="#fff";
    lines.forEach((l,i)=>{
      const y = fromBottom ? 1080-36-(lines.length-1-i)*fs*1.05 : yTop+fs+i*fs*1.05;
      cx.strokeText(l,540,y); cx.fillText(l,540,y);
    });
  };
  caption(o.top||"", 20, false); caption(o.bottom||"", 0, true);
  cx.font = "bold 22px 'Courier New', monospace"; cx.textAlign="right"; cx.fillStyle="rgba(255,255,255,.75)"; cx.strokeStyle="rgba(0,0,0,.7)"; cx.lineWidth=4;
  cx.strokeText("THE CANCEL IS COMING", 1064, 30); cx.fillText("THE CANCEL IS COMING", 1064, 30);
  if(o.level){ const [q,sc] = L.jpeg[L.jpeg.length-1]; await fryJpeg(cv, Math.min(0.3, q*1.6), sc); } // the last save crunches the type too, a little more gently so it stays readable
  return cv;
}
/* ---------- king of the hill ----------
   Beat THE CANCEL and you may fight the week's king, 1v1: your final build against theirs, every relic on both
   sides doing what it does. Win and the hill is yours until someone takes it or the week ends (Sunday night,
   Eastern). One challenge per winning run. */
/* Both fighters bring their whole build. The engine only knows "a build against a foe", so a duel runs two of
   them side by side: yours against a stand-in for the king, and the king's against a stand-in for you. Each round,
   whatever one build did to its stand-in (hits, burn, companions, thorns, counters) is carried across and landed on
   the real opponent, who gets everything their own relics do about being hit: dodges, shields, FBI Cap, revives. */
const DUEL_HP = 1e7;
function kingContext(k){ // the king as a run of their own, so stats and relic tiers are read from their build, not yours
  const st = k.stats, ids = [], tiers = [];
  for(const [id,t] of k.relics) if(relicById(id)){ ids.push(id); tiers.push(t||1); }
  const ctx = { relics:ids, tiers, cult:k.cult||0, memUsed:false, bonus:{atk:st.batk||0, maxhp:st.bhp||0, spd:st.bspd||0}, tribe:k.tribe,
                kills:k.kills||0, bossesBeaten:3, heat:0, day:9, flags:{}, queue:[], over:true };
  inRun(ctx, ()=>{ ctx.stats = computeStats(ids); ctx.stats.hp = ctx.stats.maxhp; });
  return ctx;
}
function inRun(ctx, fn){ const mine = G; G = ctx; try{ return fn(); } finally { G = mine; } } // do something as another run
const standIn = (name, s) => ({ id:"duel", king:true, puppet:true, name, hp:DUEL_HP, maxhp:DUEL_HP, atk:0, arm:s.arm, spd:s.spd, lck:0, cult:[0,0], nextDmg:0 });
function makeDuel(run, k, log, V){ // V, when given, is shown what lands on each side: {hit(side,dmg,crit), float(side,text,cls)} with "foe" meaning the king
  const kg = kingContext(k), kn = "👑 "+esc(k.name);
  G.stats.hp = G.stats.maxhp;
  const raw = m => /^(✨ CRIT! )?You hit /.test(m.replace(/<[^>]+>/g,"")); // a swing at a stand-in: the landed hit is reported on the other side
  const ioA = { log:(m,c,s)=>{ if(!raw(m)) log(m, c, "you", s); }, hit:(s,d,c)=>{ if(V) V.hit(s, d, c); }, float:(s,t,c)=>{ if(V) V.float(s, t, c); }, syn:id=>{ if(V && V.syn) V.syn("you", id); }, strip(){} };
  const flip = c => (c||"").replace(/\b(good|bad)\b/g, w => w==="good" ? "bad" : "good");
  const ioB = { log:(m,c,s)=>{ if(raw(m)) return; // the same lines, told from your side of the fight: the king's heals, crits and procs sit on the king's side
      const side = s || logSide(c||"");
      log(m.replace(/\bYou are\b/g, kn+" is").replace(/\bYou\b/g, kn).replace(/\bYour\b/g, kn+"'s").replace(/\byour\b/g, kn+"'s").replace(/\byou\b/g, kn), flip(c), "foe", {you:"foe", foe:"you"}[side]||side); },
    hit:(s,d,c)=>{ if(V) V.hit(s==="you" ? "foe" : "you", d, c); }, float:(s,t,c)=>{ if(V) V.float(s==="you" ? "foe" : "you", t, c); }, syn:id=>{ if(V && V.syn) V.syn("foe", id); }, strip(){} };
  const A = fightEngine(standIn(k.name, kg.stats), {}, ioA);
  const B = inRun(kg, ()=>fightEngine(standIn(run.name, G.stats), {}, ioB));
  let fromKing = 0, fromYou = 0;
  // the faster build moves first each round and its damage lands that same round; a tie in speed is a coin toss
  const youFirst = A.you.spd!==B.you.spd ? A.you.spd > B.you.spd : Math.random()<0.5;
  /* A stun lands on the stand-in, but it is the real fighter on the other side who has to lose the turn. Left on the
     stand-in it threw away everything that fighter had dealt that round (a king who stunned on every hit never lost
     a point of health). So it is carried across; and nobody is stunned two rounds running, or a duel could be locked. */
  let round = 0; const stunAt = new Map();
  const carryStun = (from, to) => {
    if(!(from.foe.stun>0)) return;
    from.foe.stun = 0;
    if(round - (stunAt.has(to) ? stunAt.get(to) : -9) > 1){ to.you.stun = 1; stunAt.set(to, round); }
  };
  carryStun(A, B); carryStun(B, A); // anything that stuns as the fight opens
  const hand = (from, to) => { const h = from.hexOut(); to.you.hx = h; if(h.strip && to.you.shield>0){ to.you.shield = 0; if(V) V.float(to===B ? "foe" : "you", "GUARD BROKEN", "gbreak"); } }; // what one build does to the other's healing, shield and dodging
  // only a swing is carried to the other side's turn, to be dodged or soaked there; the rest lands now (F.take)
  const landed = (from, to, ctx) => { const by = from.foe.direct || {}; from.foe.direct = null;
    const swing = Math.max(0, Math.round(DUEL_HP - from.foe.hp - Object.values(by).reduce((a,n)=>a+n, 0))); from.foe.hp = DUEL_HP;
    ctx ? inRun(ctx, ()=>to.take(by)) : to.take(by); return swing; };
  const yours = ()=>{ A.foe.nextDmg = fromKing; fromKing = 0; A.step(); hand(A, B); fromYou += landed(A, B, kg); carryStun(A, B); };
  const theirs = ()=>{ B.foe.nextDmg = fromYou; fromYou = 0; inRun(kg, ()=>B.step()); hand(B, A); fromKing += landed(B, A); carryStun(B, A); };
  const D = { A, B, you:A.you, king:B.you, kg, rounds:0, over:false, win:false, youFirst,
    step(){
      if(D.over) return;
      D.rounds++; round = D.rounds;
      log(roundHead(D.rounds, A.you, B.you), "rnd", "", "sys");
      for(const turn of (youFirst ? [yours, theirs] : [theirs, yours])){
        turn();
        // both can fall in one turn: the mover's burn, poison and companions land before the other side's swing does
        const kingFirst = turn===yours ? B.over : B.over && !A.over;
        if(kingFirst){ D.over = true; D.win = true; return; } // the king fell
        if(A.over){ D.over = true; D.win = false; return; }   // you fell
      }
      if(D.rounds>=300){ D.over = true; D.win = false; log("⏳ Neither falls. The hill stays with its king.", ""); }
    } };
  return D;
}
const untilReset = at => { const t = Math.max(0, at - Math.floor(Date.now()/1000)), d = Math.floor(t/86400), h = Math.floor(t%86400/3600), m = Math.floor(t%3600/60), s = t%60;
  return d ? d+"d "+h+"h "+String(m).padStart(2,"0")+"m" : (h ? h+"h " : "")+String(m).padStart(h?2:1,"0")+"m "+String(s).padStart(2,"0")+"s"; };
async function kingPanel(run, back){
  const el = $("end-king"); if(!el || !online()) return;
  if(!run.cardId){ el.innerHTML = "<div class='dim'>👑 king of the hill: waiting for your run to post…</div>"; return; }
  if(run.kingDone){ el.innerHTML = run.kingDone; return; }
  const r = await api("/api/king?player="+playerId());
  if(!$("end-king") || !r) return;
  const k = r.king, box = $("end-king");
  if(r.you){ box.innerHTML = run.kingDone = "<div class='king-line'>👑 <b>you hold the hill.</b> "+(k.defences ? k.defences+" challenger"+(k.defences>1?"s":"")+" turned away. " : "")+"<span class='dim'>resets in "+untilReset(r.resets)+"</span></div>"; return; }
  // a win earns one shot at the hill: this is the loudest thing on the page until it is used
  box.innerHTML = "<div class='king-call'><div class='king-shout'>"+(k ? "⚔️ YOU'VE EARNED A SHOT AT THE KING" : "👑 THE HILL IS EMPTY")+"</div>"
    + (k ? "<div class='king-vs'><canvas class='bpfp big' width='4' height='4'></canvas><div><b>"+esc(k.name)+"</b><span>"+si("❤️ "+k.stats.hp+" · ⚔️ "+k.stats.atk+" · 🛡️ "+k.stats.arm+" · 🌀 "+k.stats.dodge+"%")+"</span><span class='dim'>"+beaten(k.defences)+"</span></div></div>"
         : "<div class='king-vs'><div><span>you beat THE CANCEL. nobody is up there. walk up and it's yours.</span></div></div>")
    + "<button class='btn big' id='king-go'>"+(k ? "⚔️ CHALLENGE THE KING" : "👑 CLAIM THE HILL")+"</button>"
    + "<div class='dim king-terms'>"+(k ? "your build against theirs · one shot · " : "")+"hill resets in "+untilReset(r.resets)+"</div></div>";
  if(!run.kingSeen){ run.kingSeen = true; sfx("fanfare"); box.scrollIntoView({block:"center", behavior:"smooth"}); }
  if(k) drawLook(box.querySelector("canvas"), k.look, k.relics).catch(()=>{});
  $("king-go").onclick = ()=>{ sfx("click"); k ? kingDuel(run, k, back) : kingReport(run, true, null, back); };
}
async function kingReport(run, won, k, back){
  const r = await api("/api/king/challenge", { player:playerId(), card:run.cardId, won, session: rnUser() ? rnUser().token : undefined });
  const res = r && r.result;
  run.kingDone = "<div class='king-line'>👑 "+(res==="claimed" ? "<b>the hill is yours.</b> hold it until Sunday night, if you can"
    : res==="took" ? "<b>you took the hill from "+esc(k.name)+".</b> long live the king"
    : res==="lost" ? "<b>"+esc(k.name)+" keeps the hill.</b> that's "+beaten(r.king.defences)+" now"
    : res==="already" ? "<b>you already hold the hill.</b>" : "the hill couldn't be reached. your run still stands")+"</div>";
  if(res==="claimed" || res==="took"){ achieve("king"); sfx("fanfare"); burst("👑✨🌸"); }
  if(res==="took" && mySlain && mySlain.pid===playerId()) mySlain.n++; // a king just fell to you
  if((res==="took" || res==="claimed") && mySlain && mySlain.pid===playerId()) loadSlain(); // and the crown count may have moved
  if(back) back(); else if($("end-king")) $("end-king").innerHTML = run.kingDone;
}
const beaten = n => n ? n+" challenger"+(n===1?"":"s")+" beaten" : "unchallenged so far"; // how a king's record reads (not their armor)
const relicStrip = relics => "<div class='duel-relics'>"+relics.filter(r=>ICONS[r[0]]).map(r=>"<img class='relic-ico "+tierCls(r[1])+"' src='"+ICONS[r[0]]+"' alt='' data-rid='"+r[0]+"' data-tier='"+(r[1]||1)+"'>").join("")+"</div>"; // hover (or press and hold) one for what it does at each tier
/* ---------- what makes a fight worth watching ----------
   Shared by every fight on the stage (ordinary ones and the hill). None of it changes a number.
   - a crit stops everything for a moment, and the killing blow gets a beat of its own
   - a relic's icon lights up when it does its thing
   - hits landed in a row without being hit back are counted
   - when either side is nearly gone the stage tightens and slows down */
const TRAIT_REGEN = "mends itself every tick";
const HEALERS = ["cult_robe","lollipop","cookie","strawberry","maid","birthday_hat","cat_ears","trucker","vampire","gnome","juicebox","plaster","flower_clip","burger_earring","mcdonalds","heart_tattoo"];
const TRIBE_SIG = { hypebeast:/crit chains/i, gyaru:/Bought the dip/i, lolita:/Love bomb/i, harajuku:/first hit lands twice/i, prep:/Dug in|armor bites back/i, schizoposter:/You dodge|slip it and counter/i, collector:null };
const PROC_WORDS = [ [/burns? for/i, ["fire_glasses","laser_eyes"]], [/bleeds? for|already bleeding/i, ["claw","vampire","desert_eagle","spider_tattoo","teardrops"]], [/poison/i, ["snakebites"]],
  [/shield/i, ["network_spirituality","jesus_tank"]], [/is stunned!/i, ["golden_axe","balenciaga_bat"]], [/freezes solid/i, ["chain_earrings","square_diamond"]], [/armor bites back/i, ["cactus_shirt"]],
  [/strike again/i, ["bonkler"]], [/shocks/i, ["pikachu"]], [/hits itself/i, ["bonkler"]], [/takes the hit for you/i, ["hobbes"]], [/patches you up/i, ["gnome"]], [/caught (off guard|flat)/i, ["vibe_shift","airtag"]] ];
/* A ribbon across the foot of a portrait, naming what just happened to (or came from) that fighter. */
function ptag(side, text, cls, ms){
  if(META.calm) return;
  const port = $("port-"+side); if(!port) return;
  let box = port.querySelector(".ptags"); if(!box){ box = document.createElement("div"); box.className = "ptags"; port.appendChild(box); }
  while(box.children.length>=3) box.firstChild.remove();
  const d = document.createElement("div"); d.className = "ptag "+(cls||""); d.textContent = text; d.style.animationDuration = (ms||1250)+"ms";
  box.appendChild(d); setTimeout(()=>d.remove(), ms||1250);
}
/* What a line in the fight log looks like on stage: [line, whose portrait, ribbon text, look, extra].
   In a hill fight the king's lines are the same lines, so the sides swap. $1 is whatever the line names. */
const CUES = [
  [/You strike again!|strike again!/, "you", "strikes again", "gold"], [/crit chains/, "you", "crit chain", "gold"], [/first hit lands twice/, "you", "double opener", "gold"],
  [/slip it and counter|slips? it and counters?|strike back for|strikes? back for/, "you", "counter", "gold"], [/takes the hit for/, "you", "hobbes takes it", "good", "hobbes"],
  [/patches .* up/, "you", "gnome", "good", "gnome"], [/^🍪 Cookie/, "you", "cookie", "good"], [/^🧃 Juicebox/, "you", "juicebox", "good"], [/^💌 Love bomb/, "you", "love bomb", "good"],
  [/^👑 .* is stunned\./, "you", "loses a turn", "bad"], [/^You are stunned/, "you", "you lose a turn", "bad"], [/ is stunned\.$/, "foe", "loses its turn", "ice"],
  [/^🪖 War Room/, "you", "war room unleashed", "gold"], [/^🧿/, "you", "evil eye reflects", "fud"], [/^⚡ Pikachu/, "foe", "shocked", "gold"],
  [/caught flat/, "foe", "caught flat", "good"], [/caught off guard/, "foe", "caught off guard", "good"], [/walked through the web/, "foe", "webbed", "bad"],
  [/blows up in/, "you", "boom", "kill", "boom"], [/Dug in\./, "you", "dug in", "good"], [/Bike Helmet takes/, "you", "helmet takes it", "good"], [/knew it was coming/, "you", "saw it coming", "good"],
  [/Instant kill/, "foe", "instant kill", "kill"], [/freezes solid/, "foe", "frozen", "ice"], [/is stunned!/, "foe", "stunned", "ice"], [/hits itself/, "foe", "hits itself", "gold"],
  [/Tyson Tribal/, "foe", "guard down", "bad"], [/^🚬 Newports/, "foe", "ratio'd", "bad"], [/tries to get back up, and can't/, "foe", "stays down", "gold"],
  [/is smoking\. In its smoke/, "you", "secondhand smoke", "bad"], [/smoke doesn't reach you/, "you", "mask holds", "good"],
  [/goes harder\. ATK/, "foe", "goes harder", "bad"], [/copies your style/, "foe", "copies you", "bad"],
  [/FUD suppresses .*?([A-Z][^!]*)!/, "you", "fud: $1 off", "fud"], [/INJUNCTION: (.+) frozen/, "you", "injunction: $1", "law"], [/DRAINED: (\d+)/, "you", "drained −$1 $CULT", "drain"],
  [/pockets (\d+) \$CULT/, "you", "−$1 $CULT", "drain"], [/RATIO'D —/, "you", "ratio'd", "bad"], [/has cancelled (.+)\. It is gone/, "you", "cancelled: $1", "kill"],
  [/VIBE SHIFT|Vibe shift/, "you", "vibe shift", "vibe"], [/Blimp bombing/, "you", "bombed", "bad"], [/blows up|explodes/, "you", "blast", "bad"],
  [/Burger Earring\.\S* Eaten/, "you", "burger eaten", "good"], [/Modelo\./, "you", "modelo: atk up", "good"], [/Bought the dip/, "you", "bought the dip", "life", "life:bought the dip"],
  [/MEMORY CARD\./, "you", "", "", "life:memory card:memcard"], [/WARTIME PFP/, "you", "", "", "life:wartime pfp:wartime_pfp"], [/BURN TO REDEEM/, "you", "", "", "life:burn to redeem:reserve"],
  [/It gets back up/, "foe", "", "", "life:it gets back up"] ];
const COMPANIONS = { "🧸":"remilio_friend", "🦊":"tails", "🦖":"dino", "🕴️":"cia" };
function dash(rid, toSide){ // a companion leaves the row of relics, crosses the stage and comes home
  if(META.calm) return;
  const from = $("combat-relics").querySelector("[data-rid='"+rid+"']"), to = $("port-"+toSide); if(!from || !to || !from.animate) return;
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect(); if(!a.width || !b.width) return;
  const g = from.cloneNode(); g.className = "relic-ico comp-dash"; g.removeAttribute("title");
  g.style.cssText = "left:"+a.left+"px;top:"+a.top+"px;width:"+a.width+"px;height:"+a.height+"px;";
  document.body.appendChild(g);
  const dx = b.left+b.width*(0.3+Math.random()*0.4)-a.left-a.width/2, dy = b.top+b.height*(0.35+Math.random()*0.3)-a.top-a.height/2, big = Math.max(2.2, Math.min(4, b.width/a.width*0.42));
  g.animate([{transform:"translate(0,0) scale(1)", opacity:1}, {transform:"translate("+dx+"px,"+dy+"px) scale("+big+") rotate("+(toSide==="foe"?14:-14)+"deg)", opacity:1, offset:.55},
    {transform:"translate("+dx+"px,"+dy+"px) scale("+(big*1.15)+")", opacity:1, offset:.7}, {transform:"translate(0,0) scale(1)", opacity:.2}], {duration:520, easing:"cubic-bezier(.3,.8,.3,1)"}).onfinish = ()=>g.remove();
  setTimeout(()=>g.remove(), 700);
}
const STAGE = { combo:0, best:0, prev:{}, led:false, synAt:{},
  sets(side, counts){ // the synergies a build has switched on, under its relics: these are what the build is
    const el = $(side+"-sets"); if(!el) return;
    const on = SETS.filter(t=>counts && (counts[t.id]||0) >= t.tiers[0][0]), key = on.map(t=>t.id+counts[t.id]).join();
    if(el.dataset.k===key) return; el.dataset.k = key;
    el.innerHTML = on.map(t=>{ const c = counts[t.id], got = t.tiers.filter(x=>c>=x[0]);
      return "<span class='syn"+(got.length===t.tiers.length ? " max" : "")+"' data-s='"+t.id+"' data-n='"+esc(t.name)+"' style='--sc:"+t.color+"' title='"+esc(t.name+" ("+c+"): "+got.map(x=>x[1]).join(" · "))+"'>"+setIco(t)+"<b>"+c+"</b><i>"+"●".repeat(got.length)+"○".repeat(t.tiers.length-got.length)+"</i></span>"; }).join("");
  },
  syn(side, id, again){ // one of them just did something
    if(META.calm) return;
    const el = $(side+"-sets") && $(side+"-sets").querySelector("[data-s='"+id+"']");
    if(!el){ if(!again) setTimeout(()=>this.syn(side, id, true), 450); return; } // the row is drawn a moment after the fight opens
    const now = performance.now(), k = side+id; if(now-(this.synAt[k]||0) < 500) return; this.synAt[k] = now;
    el.classList.remove("fire"); void el.offsetWidth; el.classList.add("fire");
  },
  boom(){ // a Griefer goes off
    const sc = $("screen-combat"), port = $("port-foe");
    port.classList.remove("boom"); void port.offsetWidth; port.classList.add("boom"); sc.classList.remove("boomflash"); void sc.offsetWidth; sc.classList.add("boomflash");
    quake(); critFlash(); sfx("bad"); setTimeout(()=>{ port.classList.remove("boom"); sc.classList.remove("boomflash"); }, 900);
  },
  cue(msg, theirs){ // the line as something to watch
    if(META.calm) return;
    const t = msg.replace(/<[^>]+>/g, ""), swap = s => theirs ? (s==="you" ? "foe" : "you") : s;
    if(!theirs) for(const e in COMPANIONS) if(t.startsWith(e)){ dash(COMPANIONS[e], "foe"); if(G && G.relics && G.relics.includes("gold_sonic")) setTimeout(()=>dash("gold_sonic", "foe"), 90); }
    for(const [rx, side, text, cls, extra] of CUES){ const m = rx.exec(t); if(!m) continue;
      const who = swap(side);
      if(extra && extra.startsWith("life")){ const p = extra.split(":"); this.second(who, p[1], theirs ? "" : p[2]); }
      else if(extra==="boom"){ if(!theirs) this.boom(); }
      else if(extra && !theirs) dash(extra, "you");
      if(text) ptag(who, text.replace("$1", (m[1]||"").replace(/👑\s*/,"").slice(0,22)), cls);
      if(cls==="kill"){ critFlash(); quake(); }
      break; }
  },
  second(side, title, rid){ // a life that should have ended and didn't: the fight stops to say so
    const sc = $("screen-combat"), yours = side==="you";
    const old = $("life-word"); if(old) old.remove();
    const w = document.createElement("div"); w.id = "life-word"; w.className = yours ? "mine" : "theirs";
    w.innerHTML = (rid && ICONS[rid] ? "<img src='"+ICONS[rid]+"' alt=''>" : "")+"<b>"+(yours ? "second life" : "not yet")+"</b><span>"+esc(title)+"</span>";
    sc.appendChild(w);
    sc.classList.remove("life-you","life-foe"); void sc.offsetWidth; sc.classList.add(yours ? "life-you" : "life-foe");
    const bar = $("chp-"+side).parentElement; bar.classList.remove("refill"); void bar.offsetWidth; bar.classList.add("refill");
    const port = $("port-"+side); port.classList.remove("risen"); void port.offsetWidth; port.classList.add("risen");
    sfx(yours ? "relic" : "bad"); if(!yours) quake();
    setTimeout(()=>{ w.remove(); sc.classList.remove("life-you","life-foe"); bar.classList.remove("refill"); port.classList.remove("risen"); }, 1500);
  },
  reset(tribe){ this.tribe = tribe || ""; this.prev = {}; this.led = false; this.synAt = {}; for(const id of ["you-sets","foe-sets"]) if($(id)){ $(id).innerHTML = ""; delete $(id).dataset.k; } $("port-foe").classList.remove("boom"); for(const e of document.querySelectorAll("#screen-combat .ptags, #life-word, .comp-dash")) e.remove(); for(const id of ["chp-you-s","chp-foe-s"]) if($(id)) delete $(id).dataset.v; $("screen-combat").classList.remove("life-you","life-foe"); $("you-tribe").innerHTML = tribe ? tribeBadge(tribe) : ""; this.combo = 0; this.best = 0; const sc = $("screen-combat"); sc.classList.remove("peril-you","peril-foe","finisher","hitstop"); const c = $("combo"); if(c){ c.className = ""; c.textContent = ""; } const f = $("finish-word"); if(f) f.remove(); },
  hit(side, crit){ // side: who was hit
    if(side==="foe"){ this.combo++; this.best = Math.max(this.best, this.combo); } else this.combo = 0;
    if(side==="you" && crit && !META.calm){ ptag("foe", "critical hit", "kill", 1000); sfx("bad"); const p = $("port-you"); p.classList.remove("crit-on"); void p.offsetWidth; p.classList.add("crit-on"); setTimeout(()=>p.classList.remove("crit-on"), 500); } // their crits land as hard as yours do
    const c = $("combo"); if(!c) return;
    if(this.combo>=2 && !META.calm){ c.textContent = "×"+this.combo; c.className = "on c"+Math.min(6, this.combo); void c.offsetWidth; c.classList.add("pop"); if(this.combo===5 || this.combo===8) sfx("crit"); }
    else if(c.className){ c.className = this.combo ? "" : "broke"; if(!this.combo) setTimeout(()=>{ if(c.className==="broke"){ c.className = ""; c.textContent = ""; } }, 420); }
    if(crit && !META.calm){ const sc = $("screen-combat"); sc.classList.remove("hitstop"); void sc.offsetWidth; sc.classList.add("hitstop"); setTimeout(()=>sc.classList.remove("hitstop"), 150); }
  },
  healed(relics, tribe){ // health came back: whatever you hold that heals lights up (most of it has no line in the log)
    if(META.calm) return;
    const now = performance.now(); if(now-(this.healAt||0) < 350) return; this.healAt = now;
    for(const el of $("combat-relics").querySelectorAll("[data-rid]")) if(HEALERS.includes(el.dataset.rid)){ el.classList.remove("proc","heal"); void el.offsetWidth; el.classList.add("proc","heal"); }
    const b = $("you-tribe").firstElementChild; if(b && this.tribe==="lolita"){ b.classList.remove("sig"); void b.offsetWidth; b.classList.add("sig"); }
  },
  proc(msg, relics){ // light the icon of whatever just did something: by its name in the line, or by what the line describes
    if(META.calm) return;
    const t = msg.replace(/<[^>]+>/g, ""), ids = new Set();
    { const rx = TRIBE_SIG[this.tribe], b = $("you-tribe").firstElementChild; // your tribe's signature just fired
      if(rx && b && rx.test(t)){ b.classList.remove("sig"); void b.offsetWidth; b.classList.add("sig"); } }
    for(const id of relics){ const r = relicById(id); if(r && t.includes(r.name)) ids.add(id); }
    for(const [rx, list] of PROC_WORDS) if(rx.test(t)) for(const id of list) if(relics.includes(id)) ids.add(id);
    if(/strikes|spins in|bites|Companion/i.test(t)) for(const id of relics) if(t.toLowerCase().includes(relicById(id).name.toLowerCase().split(" ")[0])) ids.add(id);
    for(const id of ids) for(const el of $("combat-relics").querySelectorAll("[data-rid='"+id+"']")){ el.classList.remove("proc"); void el.offsetWidth; el.classList.add("proc"); }
  },
  peril(you, foe){ // returns how much slower the next beat should be
    const sc = $("screen-combat"), py = you.hp>0 && you.hp<=you.maxhp*0.25, pf = foe.hp>0 && foe.hp<=foe.maxhp*0.2;
    sc.classList.toggle("peril-you", py && !META.calm); sc.classList.toggle("peril-foe", pf && !META.calm);
    if(py && !META.calm && !this.beat){ this.beat = setInterval(()=>{ if(!$("screen-combat").classList.contains("peril-you") || !$("screen-combat").classList.contains("active")){ clearInterval(this.beat); this.beat = 0; return; } sfx("beat"); }, 760); }
    return (py || pf) && !META.calm ? 1.35 : 1;
  },
  finisher(win, word, then){ // the last blow: everything else waits for it
    if(META.calm) return then();
    const sc = $("screen-combat"), port = $("port-"+(win ? "foe" : "you"));
    sc.classList.remove("peril-you","peril-foe"); sc.classList.add("finisher"); port.classList.add("finished");
    const w = document.createElement("div"); w.id = "finish-word"; w.className = win ? "won" : "lost"; w.textContent = word; sc.appendChild(w);
    critFlash(); quake(); sfx(win ? "crit" : "hurt");
    setTimeout(()=>{ sc.classList.remove("finisher"); port.classList.remove("finished"); w.remove(); then(); }, 820);
  } };
function kingDuel(run, k, back){ // the hill is fought on the same stage as every other fight, with the same blows, numbers and pace
  const keep = SEED; SEED = null; // the run is over: this fight is its own luck
  const tok = ++combatTok;
  let ended = false, quiet = false, timer = null, lag = 0;
  closeModal(); show("screen-combat");
  $("btn-combat-done").classList.add("hidden"); $("combat-ctl").classList.remove("hidden"); $("combat-choice").classList.add("hidden");
  navSet($("btn-skip"));
  clogClear(); $("combat-title").textContent = "KING OF THE HILL";
  $("you-name").textContent = run.name.toUpperCase(); $("foe-name").textContent = "👑 "+k.name.toUpperCase();
  $("port-foe").classList.add("boss"); $("port-foe").classList.remove("elite"); $("screen-combat").classList.remove("night"); bossAmbient("king"); document.body.classList.add("bossfight"); for(const s of ["you","foe"]) $("port-"+s).classList.remove("hit","dead");
  paint($("combat-you"), run.avatar); delete $("chp-you").parentElement.dataset.hp;
  const fc = $("combat-foe"); fc.width = 4; fc.height = 5;
  lookCanvas(k.look, k.relics).then(cv=>{ // the defender is drawn mirrored, so the two of them face each other
    if(!cv || tok!==combatTok) return;
    const m = document.createElement("canvas"); m.width = cv.width; m.height = cv.height;
    const cx = m.getContext("2d"); cx.translate(m.width, 0); cx.scale(-1, 1); cx.drawImage(cv, 0, 0);
    paint(fc, m);
  }).catch(()=>{});
  $("combat-relics").innerHTML = run.relics.map((id,i)=>ICONS[id] ? "<img data-rid='"+id+"' data-tier='"+((run.tiers||[])[i]||1)+"' class='relic-ico "+tierCls((run.tiers||[])[i]||1)+"' src='"+ICONS[id]+"' alt=''>" : "").join("");
  $("foe-relics").innerHTML = relicStrip(k.relics);
  // blows in one round land one after another, as they do in any fight
  const fx = fn => { if(quiet) return; const d = lag; lag += 250/META.speed; setTimeout(()=>{ if(tok===combatTok) fn(); }, d); };
  const V = {
    syn: (side,id)=>fx(()=>STAGE.syn(side, id)),
    hit: (side,dmg,crit)=>fx(()=>{ STAGE.hit(side, crit); clash(side, crit); floatText(side, "-"+dmg, crit?"crit":"dmg"); lunge(side==="you"?"foe":"you"); shake(side); sfx(crit?"crit":side==="you"?"hurt":"hit");
      hitFx(side, crit ? "crit" : "slash"); if(crit){ quake(); critFlash(); } }),
    float: (side,text,cls)=>fx(()=>{ floatText(side,text,cls); if(side==="you" && cls==="heal" && /^\+\d/.test(text)) STAGE.healed(); }),
  };
  STAGE.reset(run.tribe);
  const D = makeDuel(run, k, (m,c,who,s)=>{ clog(m,c,s); if(c==="rnd" || c==="dbg") return; m = m.replace(/ <span class='dbg'>.*?<\/span>/g, ""); if(!quiet) fx(()=>{ if(who!=="foe") STAGE.proc(m, run.relics); STAGE.cue(m, who==="foe"); }); }, V), you = D.you, king = D.king;
  // the king, as the stage expects an enemy: what you have done to them is kept on your side's stand-in
  const view = ()=>({ ...king, lck:Math.max(0, (king.crit-5)*2), burn:D.A.foe.burn, bleed:D.A.foe.bleed, chill:D.A.foe.chill, poison:D.A.foe.poison, ratio:D.A.foe.ratio, stun:king.stun||0 });
  // and you, wearing what the king's build has put on you (kept on their side's stand-in)
  const mine = ()=>{ const f = D.B.foe, o = Object.create(you); o.burn = f.burn; o.bleed = f.bleed; o.chill = f.chill; o.poison = f.poison; o.ratio = f.ratio; return o; };
  const bars = ()=>combatBars(mine(), view(), D.youFirst ? "you" : "foe");
  const finish = ()=>{
    if(ended) return; ended = true; clearTimeout(timer); SEED = keep; bars(); STAGE.peril({hp:0,maxhp:1}, {hp:0,maxhp:1});
    $("combat-ctl").classList.add("hidden"); $("boss-intro").className = ""; $("port-foe").classList.remove("slam");
    $("port-"+(D.win ? "foe" : "you")).classList.add("dead");
    clog(D.win ? "👑 <b>"+esc(k.name)+" falls.</b> The hill is yours to take." : "💀 <b>"+esc(k.name)+" keeps the hill.</b>", D.win ? "crit" : "bad");
    sfx(D.win ? "win" : "lose"); if(D.win) burst("👑✨🌸"); else quake();
    const btn = $("btn-combat-done"); btn.classList.remove("hidden","auto"); btn.textContent = D.win ? "TAKE THE HILL 👑" : "WALK BACK DOWN";
    btn.onclick = ()=>{ sfx("click"); $("port-foe").classList.remove("boss"); $("foe-relics").innerHTML = ""; show("screen-map"); kingReport(run, D.win, k, back); };
    navSet(btn);
  };
  const loop = ()=>{
    if(ended || tok!==combatTok) return;
    lag = 0; D.step(); bars();
    if(D.over){ timer = setTimeout(()=>quiet ? finish() : STAGE.finisher(D.win, D.win ? "DETHRONED" : "DENIED", finish), quiet ? 0 : lag+150); return; }
    timer = setTimeout(loop, Math.max(600*STAGE.peril(you, king)/META.speed, lag+120));
  };
  const speedBtn = $("btn-speed");
  speedBtn.textContent = META.speed+"X";
  speedBtn.onclick = ()=>{ META.speed = META.speed>=4 ? 1 : META.speed*2; speedBtn.textContent = META.speed+"X"; saveMeta(); sfx("click"); };
  $("btn-skip").onclick = ()=>{ if(ended) return; quiet = true; clearTimeout(timer); while(!D.over) D.step(); finish(); };
  bars();
  const intro = $("boss-intro"); intro.className = "";
  let wait = 500;
  if(!META.calm){ // the king gets an entrance too
    intro.innerHTML = "<div class='bi-warn'>👑 KING OF THE HILL 👑</div><div class='bi-name'>"+esc(k.name)+"</div><div class='bi-mech'>"+beaten(k.defences)+" · your build against theirs · one shot</div>";
    intro.className = "show bi-plain"; intro.style.animationDuration = "1900ms";
    $("port-foe").classList.add("slam"); sfx("boss");
    setTimeout(()=>{ if(tok===combatTok) quake(); }, 520);
    setTimeout(()=>{ if(tok===combatTok){ intro.className = ""; $("port-foe").classList.remove("slam"); } }, 1900);
    wait = 2000;
  }
  timer = setTimeout(loop, wait);
}
/* the title screen's king panel, with the clock to the next reset (the daily turns over then too) */
let kingClock = 0;
/* Add to home screen. On Android and desktop Chrome the browser hands us a prompt to show when we like; on an iPhone
   there is no prompt, only the Share menu, so we say where it is. Shown on touch devices only, never once installed,
   and "not now" is remembered. */
let installAsk = null;
window.addEventListener("beforeinstallprompt", e=>{ e.preventDefault(); installAsk = e; renderInstall(); });
window.addEventListener("appinstalled", ()=>{ installAsk = null; META.installHide = true; saveMeta(); renderInstall(); });
function renderInstall(){
  const el = $("install-box"); if(!el) return;
  const standalone = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform==="MacIntel" && navigator.maxTouchPoints>1);
  const show = !standalone && !META.installHide && TOUCH && (installAsk || ios) && (META.runs||0) >= 1; // offered once someone has actually played
  el.classList.toggle("hidden", !show);
  if(!show) return;
  el.innerHTML = "<img src='assets/icons/icon-192.png' alt=''><div><b>put it on your home screen</b><span>"
    + (installAsk ? "opens full-screen, like an app. no store, nothing to download." : "tap <u>Share</u>, then <u>Add to Home Screen</u>. it opens full-screen, like an app.")+"</span></div>"
    + (installAsk ? "<button class='btn small' id='install-go'>install</button>" : "")+"<button class='btn small' id='install-no' aria-label='not now'>✕</button>";
  if($("install-go")) $("install-go").onclick = async ()=>{ sfx("click"); const p = installAsk; installAsk = null; try{ p.prompt(); await p.userChoice; }catch(e){} renderInstall(); };
  $("install-no").onclick = ()=>{ sfx("click"); META.installHide = true; saveMeta(); renderInstall(); };
}
/* A tribe is a class now, so it is shown like one: its own color, its icon and its name, wherever a player's card appears. */
const TRIBE_COLOR = { hypebeast:"#ffd75e", gyaru:"#a6ff5e", lolita:"#ff9ecb", harajuku:"#8be9fd", prep:"#b7a57a", schizoposter:"#b9a4ff", collector:"#ffb86c" };
const tribeBadge = id => { const t = TRIBES.find(x=>x.id===id); return t ? "<span class='tribe-badge' style='--tc:"+(TRIBE_COLOR[id]||"#8be9fd")+"' title='"+esc(t.rule+" "+t.sig+" "+t.cost)+"'><i>"+t.icon+"</i>"+t.name+"</span>" : ""; };
const tribeIco = id => { const t = TRIBES.find(x=>x.id===id); return t ? "<i class='tico' style='--tc:"+(TRIBE_COLOR[id]||"#8be9fd")+"' title='"+esc(t.name.toLowerCase())+"'>"+t.icon+"</i>" : ""; };
const agoText = at => { const m = Math.max(0, Math.round((Date.now()-at)/60000)); return m<1 ? "just now" : m<60 ? m+"m ago" : m<1440 ? Math.round(m/60)+"h ago" : Math.round(m/1440)+"d ago"; };
let myRank = null; // where you stand on the all-time board, once the service has said
async function loadRank(){
  const res = await api("/api/board?all=1&limit=1&player="+playerId());
  if(!res) return;
  myRank = res.you ? { rank:res.you.rank, score:res.you.score, total:res.total, pid:playerId() } : { rank:0, total:res.total, pid:playerId() };
  if($("screen-title").classList.contains("active")) renderLast();
}
/* The network is growing keeps its saves on the same service, under the same account: the card says how yours is doing. */
let netInfo = null, netBusy = false, netFace = null; // netFace: who you play as there, drawn once ({ pid, key, url })
async function loadNet(){
  if(!rnUser() || netBusy) return;
  netBusy = true; const pid = playerId(), res = await api("/api/net/summary?player="+pid);
  const look = res && res.look, key = look ? JSON.stringify(look) : "";
  if(!look && res) netFace = null; // no character there yet: the milady stands in
  else if(look && !(netFace && netFace.pid===pid && netFace.key===key)){
    const cv = document.createElement("canvas"); await drawLook(cv, look, []).catch(()=>{});
    netFace = cv.classList.contains("ready") ? { pid, key, url:cv.toDataURL() } : null;
  }
  netBusy = false;
  netInfo = { pid, s:res }; // null: the service doesn't carry the other game, so the card leaves it out
  netIcons();
  if($("screen-title").classList.contains("active")) renderLast();
}
/* cheese patrons: cheese given to CHEESEWORLD in the network is growing shows here as a badge, and (outside the
   daily, like the unlocks) as a stronger start: +50 $CULT and +5 max HP for every square root of the week's level. It
   takes a whole network to get there, so it's worth having; the root, and the weekly reset, keep it in check. A run
   carries the level it started with, so its badge on the boards is the one it was played with. */
const cheeseTag = lv => lv ? " <u class='cheese-tag' title='cheese patron, level "+lv+": cheese given to CHEESEWORLD in the network is growing'>🧀 "+lv+"</u>" : "";
const cheeseLv = () => rnUser() && netInfo && netInfo.pid===playerId() && netInfo.s ? (+netInfo.s.cheese||0) : 0; // this week's: the levels start again with the hill
const beetles = () => rnUser() && netInfo && netInfo.pid===playerId() && netInfo.s ? (+netInfo.s.beetles||0) : 0; // every level given, in weeks gone
const beetleTag = n => n ? " <u class='cheese-tag beetle' title='beetles: every cheese level given in CHEESEWORLD, week after week'>🪲 "+n+"</u>" : "";
const cheeseCult = (lv = cheeseLv()) => Math.round(50*Math.sqrt(lv));
const cheeseHp = (lv = cheeseLv()) => Math.round(5*Math.sqrt(lv));
/* the way over to the network wears your face from there, once you have one; until then, and signed out, the milady */
const netIcon = () => rnUser() && netFace && netFace.pid===playerId() ? netFace.url : localFile("assets/img/clicker.png");
function netIcons(){ const src = netIcon(); document.querySelectorAll("img.net-ico").forEach(i=>{ if(i.getAttribute("src")!==src) i.src = src; }); }
function netStrip(){
  const n = netInfo && netInfo.pid===playerId() ? netInfo.s : undefined;
  if(n===null) return "";
  const go = (head, sub, cta) => "<a class='net-strip' href='https://clicker.tylerirl.com/' title='the network is growing: the idle clicker with the same miladys, on the same account'>"
    + "<img class='net-ico' src='"+netIcon()+"' alt=''><div>"+head+"<span>"+sub+"</span></div><b class='net-go'>"+cta+" ↗</b></a>";
  if(n===undefined) return go("<b>your network: …</b>", "&nbsp;", "play");
  if(!n.started) return go("<b>grow your network 🌸</b>", "the idle clicker with the same miladys. it keeps growing while you play this", "start");
  const lv = +n.cheese||0, bt = +n.beetles||0; // cheese: made late in the network, given to CHEESEWORLD there, worn here for the week; beetles for the weeks gone
  return go("<b>your network: <u>"+n.miladys.toLocaleString("en-US")+" milad"+(n.miladys===1 ? "y" : "ys")+"</u></b>",
    (n.online ? "🌐 the new internet is on" : "🌐 new internet "+n.stage+"/7")+" · 🌱 touched grass "+n.runs+"×"+(n.saved ? " · synced "+agoText(n.saved*1000) : "")
    +"</span><span class='net-cheese'>"+(lv ? "🧀 level "+lv+" this week · +"+cheeseCult(lv)+" $CULT +"+cheeseHp(lv)+" HP a run"
      : "🧀 find CHEESEWORLD in your network for cheese")+(bt ? " · 🪲 "+bt : ""), "play");
}
let youReady = false, youBoot = null;
function renderLast(){ // your card, above the king's: the same shape, in the interface's color instead of gold, and about you
  netIcons(); // the way over wears whoever is signed in now
  const el = $("last-box"), r = META.lastRun && TRIBES.some(t=>t.id===META.lastRun.tribe) ? META.lastRun : null; if(!el) return;
  if(!r && !(META.runs>0)){ el.classList.add("hidden"); return; }
  if(!youReady){ // first load: the same outline the king's card holds, until your face is built and your rank is in
    if(!youBoot){
      el.innerHTML = "<div class='phead'>you</div><div class='king-card last-card skel-wrap' aria-busy='true'><i class='bpfp big skel'></i><div class='skel-lines'><b class='skel'></b><span class='skel'></span><span class='skel short'></span></div><div class='king-clock'><span class='skel'></span><b class='skel'></b></div></div>";
      el.classList.remove("hidden");
      youBoot = Promise.all([ r && r.look ? lookCanvas(r.look, r.relics).catch(()=>{}) : 0,
        online() ? new Promise(ok=>{ const t0 = Date.now(), iv = setInterval(()=>{ if(myRank || Date.now()-t0>1500){ clearInterval(iv); ok(); } }, 60); }) : 0 ])
        .then(()=>{ youReady = true; renderLast(); });
    }
    return;
  }
  const u = rnUser(), rk = myRank && myRank.pid===playerId() ? myRank : null, num = n => (n||0).toLocaleString("en-US");
  const wl = { w:META.wins||0, l:Math.max(0, (META.runs||0)-(META.wins||0)) };
  el.innerHTML = "<div class='phead'>you</div><div class='king-card last-card you-card"+(r && r.win ? " won" : "")+"' id='you-card' role='button' tabindex='0' title='open your page: record and recent runs'>"
    + (r && r.look || u ? "<span class='pcol'>"+(r && r.look ? "<span class='bface card-face"+faceEnd(r)+"'><canvas class='bpfp big' width='4' height='4'></canvas>"+faceStamp(r)+"</span>" : "")+(u ? provTag(u.handle) : "")+"</span>" : "")
    + "<div><b>"+esc(u ? u.name : (r ? r.name : "anon"))+"</b>"
      + (r && r.stats ? "<span>"+si("❤️ "+r.stats.hp+" · ⚔️ "+r.stats.atk+" · 🛡️ "+r.stats.arm)+"</span>" : "")
      + (r ? "<span class='"+(r.win ? "good" : "bad")+"'>last run: "+(r.endless ? "📡 "+endlessEnd(r) : r.win ? "👑 saved the timeline on day "+r.day : "💀 cancelled on day "+r.day+(r.killedBy ? " by "+esc(r.killedBy) : ""))+" · <b class='lscore'>"+r.score+"</b></span>"
           + "<span class='dim'>"+(r.endless ? "📡 endless · " : r.daily ? "📅 daily · " : "")+(r.heat ? "🔥 heat "+r.heat+" · " : "")+agoText(r.at)+"</span>"
           : "<span class='dim'>finish a run and it shows up here</span>")+"</div>"
    + "<div class='king-relics you-mid'>"+(r ? "<span class='badge-row tb-top'>"+tribeBadge(r.tribe)+"</span>" : "")+"<span class='wl' title='your record: timelines saved, cancelled, and win rate'><b class='good'>"+wl.w+"W</b><i>·</i><b class='bad'>"+wl.l+"L</b><i>·</i><b>"+(wl.w+wl.l ? Math.round(100*wl.w/(wl.w+wl.l))+"%" : "—")+"</b>"
        + (mySlain && mySlain.pid===playerId() && mySlain.crowns ? "<i>·</i><b class='slain' title='weeks as king: every week you show as king of the hill on the leaderboard'>👑 "+mySlain.crowns+"</b>" : "")
        + (mySlain && mySlain.pid===playerId() && mySlain.n ? "<i>·</i><b class='slain sword' title='kings slain: times you took the hill from a sitting king'>⚔️ "+mySlain.n+"</b>" : "")+"</span>"
      + (r ? "<u>last carried</u>"+relicStrip(r.relics.filter(x=>relicById(x[0]))) : "")+"</div>"
    + "<div class='king-clock you-nums'><u>all-time</u><b class='rank'>"+(rk ? (rk.rank ? "#"+rk.rank : "—") : "…")+"</b><span>"+(rk ? (rk.rank ? "of "+rk.total+" · best "+rk.score : "not on the board yet") : "&nbsp;")+"</span>"
      + "<u class='gap'>drip</u><b class='drip'>"+num(META.drip)+"</b><span>"+(u ? "to spend on unlocks" : "waiting for you")+"</span></div></div>"
    + (!u && rnOn && (rnOn.rn || rnOn.ur) ? "<div class='card-pitch'><div><b>this card only exists in this browser.</b><span>sign in and it follows you: "
        + (META.drip>0 ? "spend your <u>"+num(META.drip)+" DRIP</u> on unlocks, " : "unlocks, ")+"a verified name on the boards, your record and achievements on every device"
        + (META.pid ? ", and the runs you've already posted move to your account" : "")+".</span></div>"
        + "<div class='pitch-btns'>"+(rnOn.rn ? "<button class='btn small' id='pitch-rn'>Remilia SSO</button>" : "")+(rnOn.ur ? "<button class='btn small' id='pitch-ur'>Urbit ID</button>" : "")+"</div></div>" : "")
    + (u ? netStrip() : "");
  el.classList.remove("hidden");
  if(u && !(netInfo && netInfo.pid===playerId())) loadNet();
  $("you-card").onclick = e=>{ if(e.target.closest("a")) return; sfx("click"); openBoard("me"); }; // the card is the way in to your page
  $("you-card").onkeydown = e=>{ if(e.key==="Enter" || e.key===" "){ e.preventDefault(); e.stopPropagation(); $("you-card").click(); } };
  if($("pitch-rn")) $("pitch-rn").onclick = ()=>$("rn-in") && $("rn-in").click();
  if($("pitch-ur")) $("pitch-ur").onclick = ()=>$("ur-in") && $("ur-in").click();
  if(r && r.look) drawLook(el.querySelector("canvas"), r.look, r.relics).catch(()=>{});
}
/* Today's daily, on its button: how many have played it, how many survived, the score to beat, and where you stand. */
let dailyInfo = null;
async function loadDaily(){
  const day = today(), res = await api("/api/board?daily="+day+"&limit=100&player="+playerId());
  if(!res) return;
  dailyInfo = { day, total:res.total, wins:res.top.filter(e=>e.win).length, top:res.top[0] ? res.top[0].score : 0, you:res.you || null };
  if($("screen-title").classList.contains("active")) renderDailyButton();
}
let mySlain = null; // how many sitting kings you have taken the hill from, once the service has said
async function loadSlain(){ const r = await api("/api/king?player="+playerId()); if(r) mySlain = { pid:playerId(), n:r.slain||0, crowns:r.crowns||0 }; return r; }
async function loadKing(){
  const el = $("king-box"); if(!el || !online()) return;
  if(!el.innerHTML.trim()){ // first load: hold the space with the panel's outline, so the menu below doesn't jump when it arrives
    el.innerHTML = "<div class='phead'>king of the hill</div><div class='king-card skel-wrap' aria-busy='true'><i class='bpfp big skel'></i><div class='skel-lines'><b class='skel'></b><span class='skel'></span><span class='skel short'></span></div><div class='king-clock'><span class='skel'></span><b class='skel'></b></div></div>";
    el.classList.remove("hidden");
  }
  const r = await api("/api/king?player="+playerId());
  if(!r){ if(!el.querySelector(".king-card:not(.skel-wrap)")) el.classList.add("hidden"); return; } // a refresh that fails leaves what is showing alone
  { const was = mySlain && mySlain.pid===playerId() ? mySlain.n+"/"+mySlain.crowns : ""; mySlain = { pid:playerId(), n:r.slain||0, crowns:r.crowns||0 }; if(was!==mySlain.n+"/"+mySlain.crowns && $("screen-title").classList.contains("active")) renderLast(); } // the card shows both
  const k = r.king;
  el.innerHTML = "<div class='phead'>king of the hill</div><div class='king-card'>"
    + (k ? "<span class='pcol'><canvas class='bpfp big' width='4' height='4'></canvas>"+provTag(k.handle)+"</span><div><b>👑 "+esc(k.name)+(r.you ? " <span class='good'>(you)</span>" : "")+"</b>"
           + "<span>"+si("❤️ "+k.stats.hp+" · ⚔️ "+k.stats.atk+" · 🛡️ "+k.stats.arm)+"</span><span class='king-rec'>"+beaten(k.defences)+"</span><span class='dim'>beat THE CANCEL to challenge</span></div>"
           + "<div class='king-relics'><span class='badge-row tb-top'>"+tribeBadge(k.tribe)+"</span><u>carrying</u>"+relicStrip(k.relics)+"</div>" // inside the card, across the bar from the clock
         : "<div><b>the hill is empty</b><span>the first to beat THE CANCEL this week takes it</span></div>")
    + "<div class='king-clock'><u>hill resets in</u><b id='king-left'>"+untilReset(r.resets)+"</b><span>Sunday night, Eastern</span>"
      + (k ? "<span class='king-turns' title='how many times a challenger has taken the hill from a sitting king this week'>👑 "+(r.changes ? "changed hands <b>"+r.changes+"</b> time"+(r.changes===1?"":"s") : "hasn't changed hands yet")+"</span>" : "")+"</div></div>";
  el.classList.remove("hidden");
  if(k) drawLook(el.querySelector("canvas"), k.look, k.relics).catch(()=>{});
  clearInterval(kingClock);
  kingClock = setInterval(()=>{ const c = $("king-left"); if(!c || !$("screen-title").classList.contains("active")) return;
    c.textContent = untilReset(r.resets);
    if(r.resets <= Date.now()/1000){ clearInterval(kingClock); loadKing(); } }, 1000);
}
/* The two best runs ever, side by side under the hill: #1 on the all-time board and #1 on the endless one. Each card
   opens its board. Smaller than the king's, in their own colors: the timeline's lilac, the endless red. */
async function loadTops(){
  const el = $("top-box"); if(!el || !online()) return;
  const card = (k, label, e) => "<div class='top-card "+k+(e ? "" : " empty")+"' role='button' tabindex='0' data-board='"+k+"' title='open the "+(k==="all" ? "all-time" : "endless")+" leaderboard'>"
    + "<u>"+label+"</u>"
    + (e ? "<div class='top-row'><canvas class='bpfp' width='4' height='4'></canvas><div><b>"+esc(e.name)+"</b>"+(e.handle ? provTag(e.handle) : "")
          + "<span class='top-end'>"+(e.endless ? "📡 "+endlessEnd(e) : e.win ? "👑 saved on day "+e.day : "💀 day "+e.day)+"</span></div>"
          + "<i class='top-score'>"+(e.score||0).toLocaleString("en-US")+"</i></div>"+relicStrip(e.relics||[])
         : "<div class='top-row'><div><span class='dim'>nobody yet. it's yours to take.</span></div></div>")+"</div>";
  if(!el.innerHTML.trim()){ // hold the space while the boards answer, like the hill does
    el.innerHTML = "<div class='phead'>the records</div><div class='top-row2'>"+["all","endless"].map(k=>"<div class='top-card "+k+" skel-wrap' aria-busy='true'><u class='skel'></u><div class='top-row'><i class='bpfp skel'></i><div class='skel-lines'><b class='skel'></b><span class='skel short'></span></div></div></div>").join("")+"</div>";
    el.classList.remove("hidden");
  }
  const [a, b] = await Promise.all([api("/api/board?all=1&limit=1&player="+playerId()), api("/api/board?endless=1&limit=1&player="+playerId())]);
  if(!a && !b){ if(!el.querySelector(".top-card:not(.skel-wrap)")) el.classList.add("hidden"); return; } // a refresh that fails leaves what is showing alone
  const top = [a && a.top[0], b && b.top[0]];
  el.innerHTML = "<div class='phead'>the records</div><div class='top-row2'>"+card("all", "👑 #1 all-time", top[0])+card("endless", "📡 #1 endless", top[1])+"</div>";
  el.classList.remove("hidden");
  el.querySelectorAll(".top-card").forEach((c,i)=>{
    c.onclick = e=>{ if(e.target.closest("a")) return; sfx("click"); openBoard(c.dataset.board); };
    c.onkeydown = e=>{ if(e.key==="Enter" || e.key===" "){ e.preventDefault(); c.click(); } };
    const cv = c.querySelector("canvas"); if(cv && top[i]) drawLook(cv, top[i].look, top[i].relics||[]).catch(()=>{});
  });
}
function openMeme(run, win, back){
  const top0 = win ? "posted through it" : "got cancelled", bot0 = win ? "timeline saved" : "by "+(run.killedBy||"the timeline")+" on day "+run.day;
  const o = run.memeOpts = run.memeOpts || { top:top0, bottom:bot0, level:2, eyes:true, emoji:false, bulge:false };
  openModal("<h2>🧀 MEME MAKER</h2><div class='meme-stage'><canvas id='meme-cv' class='meme-cv'></canvas><div class='meme-busy' id='meme-busy'>frying…</div></div>"
    + "<input id='meme-top' class='meme-in' maxlength='60' placeholder='top text' value=\""+esc(o.top)+"\">"
    + "<input id='meme-bot' class='meme-in' maxlength='60' placeholder='bottom text' value=\""+esc(o.bottom)+"\">"
    + "<div class='pick-row meme-levels'>"+FRY_LEVELS.map((l,i)=>"<button class='pick"+(i===o.level?" on":"")+"' data-level='"+i+"'>"+["🥩","🍳","🔥","☢️"][i]+" "+l.name+"</button>").join("")+"</div>"
    + "<div class='pick-row'>"+[["eyes","🔴 glowing eyes"],["emoji","😂 emoji"],["bulge","🔍 bulge"]].map(([k,l])=>"<button class='pick"+(o[k]?" on":"")+"' data-opt='"+k+"'>"+l+"</button>").join("")+"</div>"
    + "<div class='row'><button class='btn big' id='meme-save'>"+(TOUCH?"SHARE":"SAVE")+" 📸</button><button class='btn small' id='meme-back'>← back</button></div>");
  let cv = null, job = 0, timer = 0;
  const draw = async ()=>{ // frying takes a moment: only the newest request is shown
    const mine = ++job; $("meme-busy").classList.add("on");
    const out = await memeImage(run, o);
    if(mine!==job || !$("meme-cv")) return;
    cv = out; paint($("meme-cv"), cv); $("meme-busy").classList.remove("on");
  };
  const soon = ()=>{ clearTimeout(timer); timer = setTimeout(draw, 220); };
  $("meme-top").oninput = ()=>{ o.top = $("meme-top").value; soon(); };
  $("meme-bot").oninput = ()=>{ o.bottom = $("meme-bot").value; soon(); };
  $("modal-panel").querySelectorAll("[data-level]").forEach(b=>{ b.onclick=()=>{ sfx("click"); o.level = +b.dataset.level;
    $("modal-panel").querySelectorAll("[data-level]").forEach(x=>x.classList.toggle("on", x===b)); draw(); }; });
  $("modal-panel").querySelectorAll("[data-opt]").forEach(b=>{ b.onclick=()=>{ sfx("click"); o[b.dataset.opt] = !o[b.dataset.opt]; b.classList.toggle("on", o[b.dataset.opt]); draw(); }; });
  $("meme-save").onclick = ()=>{ if(!cv) return; sfx("click"); saveImage(cv, run.name+"-meme", "THE CANCEL IS COMING"); };
  $("meme-back").onclick = ()=>{ sfx("click"); job++; back(); };
  draw();
}
/* A link that puts whoever opens it in the same maze: ?daily=2026-10-04 or ?seed=k3x9ab. */
/* how an endless run ended, wherever a run is listed: "run down on night 14 · depth 3" */
const endlessEnd = r => (r.killedBy==="giving up" ? "gave up" : "run down")+" on night "+r.day+((r.depth||1)>1 ? " · depth "+r.depth : "");
function runLink(run){
  if(run.shareUrl) return run.shareUrl; // the service's link: its preview is this run's own card, and it opens the same map
  if(!/^https?:/.test(location.protocol)) return "";
  return location.origin+location.pathname+(run.daily ? "?daily="+run.daily : run.seedCode ? "?seed="+run.seedCode : "");
}
function linkedRun(){ // what the page's own address asks for, if anything
  const q = new URLSearchParams(location.search), d = q.get("daily")||"", c = (q.get("seed")||"").toLowerCase();
  if(/^\d{4}-\d{2}-\d{2}$/.test(d)) return { daily:d };
  if(/^[a-z0-9]{1,12}$/.test(c)) return { seed:c };
  return null;
}
/* the run as a few lines of text and emoji, for pasting anywhere */
function resultText(run, win, drip){
  const tribe = TRIBES.find(t=>t.id===run.tribe) || TRIBES[0];
  if(run.endless){ const sets = setRows(run.relics).filter(r=>r.on.length).map(r=>r.t.icon).join(""), url = run.shareUrl || "";
    return ["THE CANCEL IS COMING 📡 TERMINALLY ONLINE", run.name+" · "+tribe.icon+" "+tribe.name,
      "🌑 night "+run.day+" · 🌀 depth "+(run.depth||1)+" · 💀 "+run.kills+" Schizoposters"+(run.killedBy ? " · run down by "+run.killedBy : ""),
      (sets ? sets+" · " : "")+run.relics.length+" relics · "+drip+" DRIP"].concat(url ? [url] : []).join("\n"); }
  const bosses = [0,1,2].map(i => i<run.bossesBeaten ? "🟩" : (!win && run.diedToBoss && i===run.bossesBeaten ? "🟥" : "⬛")).join("");
  const days = "▰".repeat(run.day)+"▱".repeat(9-run.day);
  const sets = setRows(run.relics).filter(r=>r.on.length).map(r=>r.t.icon).join("");
  const url = runLink(run);
  return [
    "THE CANCEL IS COMING "+(run.daily ? "📅 "+run.daily : "🎲 "+(run.seedCode||""))+(run.heat ? " 🔥"+run.heat : ""),
    run.name+" · "+tribe.icon+" "+tribe.name+(run.daily && !run.practice && run.daily===(META.streak||{}).last && META.streak.n>1 ? " · "+streakTag(META.streak.n) : ""),
    bosses+" "+(win ? "👑 TIMELINE SAVED" : "💀 cancelled by "+(run.killedBy||"the timeline")+", day "+run.day),
    days+" "+(sets ? sets+" · " : "")+run.relics.length+" relics · "+drip+" DRIP",
  ].concat(url ? ["same map: "+url] : []).join("\n");
}
/* ---------- leaderboard: a small service on its own host keeps the best run per player per board ---------- */
const API_DEFAULT = "https://cancel-api.tylerirl.com";
const apiBase = () => { try{ return localStorage.getItem("tcc_api") || API_DEFAULT; }catch(e){ return API_DEFAULT; } };
const online = () => /^https?:/.test(location.protocol); // a page opened as a file has no origin the service will accept
async function api(path, body){ // null on any failure: the game never depends on the service
  if(!online()) return null;
  const ctl = new AbortController(), t = setTimeout(()=>ctl.abort(), 6000);
  try{
    const r = await fetch(apiBase()+path, body
      ? { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body), signal:ctl.signal }
      : { signal:ctl.signal });
    return r.ok ? await r.json() : null;
  }catch(e){ return null; }finally{ clearTimeout(t); }
}
/* Sign in with RemiliaNET. The service does the exchange and hands back its own signed session in the page's
   #fragment; scores posted with it are tied to the account instead of this browser. Entirely optional. */
/* Progress belongs to whoever is playing. This browser keeps one set for the signed-out player and one for each account
   that has signed in here; signing in or out swaps which set is live, so an account's record, DRIP, unlocks and run
   cards never stay on screen after its owner has signed out. */
const PROFILE_BLANK = () => ({ drip:0, wins:0, runs:0, best:0, heat:0, unlocks:{}, seen:{}, ach:{}, streak:null, lastRun:null, history:[], dailyAt:null, frame:null });
function stashProfile(key){ const p = {}; for(const k in PROFILE_BLANK()) p[k] = META[k]===undefined ? null : META[k]; (META.profiles = META.profiles||{})[key] = JSON.parse(JSON.stringify(p)); }
function pruneUnlocks(){ // an unlock that has been retired (Deep Pockets) is dropped wherever it was kept; the service refunds what it cost
  const live = new Set(UNLOCKS.map(u=>u.id)), cut = o => { if(o) for(const k of Object.keys(o)) if(!live.has(k)) delete o[k]; };
  cut(META.unlocks); for(const k in (META.profiles||{})) cut(META.profiles[k].unlocks);
}
function loadProfile(key){
  const p = { ...PROFILE_BLANK(), ...((META.profiles||{})[key]||{}) };
  for(const k in p){ if(p[k]===null && (k==="streak" || k==="lastRun" || k==="dailyAt" || k==="frame")) delete META[k]; else META[k] = p[k]; }
  myRank = null; dailyInfo = null;
  META.prefsSig = JSON.stringify(prefsOf()); // swapping whose progress is live isn't a change of settings
}
function signOut(){ // put the account's progress away and bring back this browser's own
  const u = META.rn; if(!u) return;
  stashProfile(u.player); delete META.rn; loadProfile("anon"); saveMeta();
}
function rnUser(){ return META.rn && META.rn.exp*1000 > Date.now() ? META.rn : null; }
/* A verified name is a RemiliaNET handle (shown green) or an Urbit ship (shown blue; its handle is stored with its ~).
   A player is one or the other: signing in with either replaces the session. */
const isShip = h => typeof h==="string" && h[0]==="~";
// a run an agent played, and the model it named. ✓: played on the hosted agent server, move by move, so the score is
// what happened there; without it, an agent ran the game itself (tools/play) and the run is taken on trust like anyone's
// An agent that named its model goes by the model on the boards (name), so the tag only repeats it when it isn't the name
const botTag = (b, v, name) => b ? " <span class='bot-tag"+(v ? " v" : "")+"' title='"+(v ? "an AI agent played this on the game's own server: every move was made there, so the score is real" : "played by an AI agent on its own machine: the score is self-reported")
  +(b!=="bot" ? " · "+esc(b) : "")+"'>🤖"+(v ? "✓" : "")+(b!=="bot" && b!==name ? " "+esc(b) : "")+"</span>" : "";
const whoTag = h => isShip(h) ? "<span class='rn-tag ur' title='verified Urbit ship'>✓ "+esc(h)+"</span>"
  : "<a class='rn-tag' href='https://remilia.net/~"+encodeURIComponent(h)+"' target='_blank' rel='noopener' title='verified RemiliaNET account'>✓ ~"+esc(h)+"</a>";
/* The same verified name, as it sits under a portrait on a card: the mark of whichever sign-in it is (Remilia's in gold,
   Urbit's in blue) and the handle, on a line of its own so the name beside the portrait stays short. */
const provTag = h => !h ? "" : isShip(h) ? "<span class='vtag ur' title='verified Urbit ship'>"+URBIT_MARK+"<b>"+esc(h)+"</b></span>"
  : "<a class='vtag rm' href='https://remilia.net/~"+encodeURIComponent(h)+"' target='_blank' rel='noopener' title='verified RemiliaNET account'><img src='"+localFile(REMILIA_LOGO)+"' alt=''><b>~"+esc(h)+"</b></a>";
function rnReturn(){ // back from signing in: keep the session, tidy the address bar
  const m = /[#&]rn(_error)?=([^&]*)/.exec(location.hash); if(!m) return "";
  try{ history.replaceState(null, "", location.pathname+location.search); }catch(e){}
  if(m[1]) return "sign-in didn't go through ("+esc(decodeURIComponent(m[2]))+")";
  try{
    const b = m[2].split(".")[0].replace(/-/g,"+").replace(/_/g,"/");
    const d = JSON.parse(decodeURIComponent(escape(atob(b))));
    if(META.rn && META.rn.player!==String(d.p)) signOut(); // switching accounts: the old one's progress goes back in its box
    if(!META.rn) stashProfile("anon");
    META.rn = { token:m[2], handle:String(d.h), name:String(d.n||d.h), player:String(d.p), exp:+d.exp };
    if((META.profiles||{})[META.rn.player]) loadProfile(META.rn.player); // been here before: pick up where the account left off
    else { META.profiles.anon = PROFILE_BLANK(); META.anonMoved = 1; } // a first sign-in keeps what this browser had, and it joins the account. It is moved, not copied: the next account to sign in here must not be handed the same DRIP, streak and record
    META.prefsSig = JSON.stringify(prefsOf()); // signing in isn't a change of settings: the account's own are about to arrive
    saveMeta();
  }catch(e){ return "sign-in didn't go through"; }
  return "";
}
let rnOn = null; // which sign-ins the service offers: {rn, ur}
const URBIT_MARK = "<svg viewBox='0 0 24 24' width='20' height='20' aria-hidden='true'><circle cx='12' cy='12' r='10.5' fill='none' stroke='currentColor' stroke-width='1.6'/><path d='M6.4 13.4c1.2-2.6 2.9-3.3 4.6-2.1l2 1.4c1.7 1.2 3.4.5 4.6-2.1' fill='none' stroke='currentColor' stroke-width='1.9' stroke-linecap='round'/></svg>";
async function renderRn(msg){
  const el = $("rn-row"); if(!el) return;
  if(!online()){ el.remove(); return; }
  const u = rnUser();
  if(!u && rnOn===null){ const h = await api("/api/health"); rnOn = { rn:!!(h && h.rn), ur:!!(h && h.ur) }; }
  if(!u && !(rnOn.rn || rnOn.ur)){ el.innerHTML = ""; return; }
  setTimeout(renderLast, 0); // the card's sign-in pitch depends on which sign-ins are on offer
  const back = encodeURIComponent(location.origin+location.pathname+location.search);
  el.innerHTML = u ? "<span class='rn-on'>"+(isShip(u.handle) ? "<i class='rn-mark ur' title='signed in with Urbit ID'>"+URBIT_MARK+"</i>" : "<i class='rn-mark rm' title='signed in with Remilia SSO'><img src='"+localFile(REMILIA_LOGO)+"' alt=''></i>")
        + "✓ signed in as "+(isShip(u.handle) ? "<b class='ur'>"+esc(u.handle)+"</b>"
        : "<a href='https://remilia.net/~"+encodeURIComponent(u.handle)+"' target='_blank' rel='noopener'>~"+esc(u.handle)+"</a>")+"</span><button class='btn small' id='rn-out'>sign out</button>"
    : "<div class='sso'>"+(rnOn.rn ? "<button class='btn sso-btn' id='rn-in'><img src='"+localFile(REMILIA_LOGO)+"' alt=''>Remilia SSO</button>" : "")
        + (rnOn.rn && rnOn.ur ? "<i>or</i>" : "")
        + (rnOn.ur ? "<button class='btn sso-btn' id='ur-in'>"+URBIT_MARK+"Urbit ID</button>" : "")+"</div>"
      + "<span class='dim'>"+(msg || "sign in for a verified name on the leaderboard, unlocks"+(META.drip>0 ? " (you have "+META.drip+" DRIP waiting)" : "")+", and your progress on any device")+"</span>";
  if(u) $("rn-out").onclick = ()=>{ sfx("click");
    confirmBox({ title:"SIGN OUT?", yes:"sign out", body:"Your progress stays on your account. Until you sign back in, your unlocks are switched off and scores post without your verified name." },
      ()=>{ signOut(); closeModal(); renderRn(); renderTitle(); }); };
  if($("rn-in")) $("rn-in").onclick = ()=>{ sfx("click"); location.assign(apiBase()+"/api/auth/login?return="+back); };
  if($("ur-in")) $("ur-in").onclick = ()=>{ sfx("click"); location.assign(apiBase()+"/api/auth/urbit/login?return="+back); };
}
function playerId(){ // an anonymous id made once per browser, so a player has one row per board
  if(rnUser()) return rnUser().player; // signed in: the account's id, the same on every device
  if(!META.pid){ META.pid = Array.from(crypto.getRandomValues(new Uint8Array(8)), b=>b.toString(16).padStart(2,"0")).join(""); saveMeta(); }
  return META.pid;
}
const esc = v => String(v).replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
/* How she looked, as a recipe of trait layers. The board redraws every character from this and the relics they
   held; no pictures are uploaded, so it can only ever show the game's own art. */
function lookOf(base){
  if(base.token) return { cfg:base.token.cfg, layers:base.token.layers, eye:base.token.eyeColor||"", ps1:!!base.ps1 };
  if(base.nft) return null; // a token shown as its flat picture has no layers to send
  const layers = {}; for(const l of BASE_LAYERS) layers[l] = base[l];
  return { cfg:"Milady", layers, eye:base.eyeColor||"", ps1:!!base.ps1 };
}
async function lookCanvas(look, relics){ // someone else's character, whole, from the recipe a board entry carries
  if(!look || !TOKEN_SLOTS[look.cfg]) return null;
  const layers = {};
  for(const k in look.layers) if(TOKEN_SLOTS[look.cfg][k] && (ASSETS[look.cfg][k]||[]).includes(look.layers[k])) layers[k] = look.layers[k]; // only layers this game ships
  if(!layers[TOKEN_MAP[look.cfg.toLowerCase()].body]) return null;
  const worn = [...new Set(relics.map(r=>r[0]).filter(id=>relicById(id)))];
  return composeAvatar({ token:{cfg:look.cfg, layers, eyeColor:look.eye}, ps1:look.ps1 }, worn);
}
async function drawLook(cv, look, relics){ // paint a board entry's face onto a small canvas
  const full = await lookCanvas(look, relics); if(!full) return;
  const w = full.width;
  cv.width = 144; cv.height = 144;
  cv.getContext("2d").drawImage(full, w*0.1, w*0.14, w*0.8, w*0.8, 0, 0, 144, 144);
  cv.classList.add("ready");
}
/* The daily streak: days in a row with a daily played. It survives until a whole day goes by without one. */
const dayBefore = d => new Date(Date.parse(d+"T12:00:00Z")-86400e3).toISOString().slice(0,10);
function streakNow(){
  const s = META.streak, t = today();
  return s && s.last && (s.last===t || s.last===dayBefore(t)) ? s.n : 0;
}
function bumpStreak(date){
  const s = META.streak || {n:0, last:"", best:0};
  if(s.last===date) return;
  s.n = s.last===dayBefore(date) ? s.n+1 : 1; s.last = date; s.best = Math.max(s.best||0, s.n);
  if(s.n>=3) achieve("streak3"); if(s.n>=7) achieve("streak7");
  META.streak = s; saveMeta();
}
const streakTag = n => "⚡ "+n+" day streak";
/* Progress follows the account. Signed in, what you have unlocked, found and earned is merged with what the account
   holds, so a second device picks up where the first left off. Each device sends what it had at its last sync, and
   the service adds only what changed since. */
const profileOf = () => ({ runs:META.runs||0, wins:META.wins||0, drip:META.drip||0, best:META.best||0, heat:META.heat||0,
  unlocks:META.unlocks||{}, seen:META.seen||{}, ach:META.ach||{}, tips:META.tips||{}, tut:!!META.tut,
  streak:META.streak||{}, daily:META.dailyAt ? META.dailyAt.date : "", lock:META.quitLock||0, prefs:{ at:META.prefsAt||0, v:prefsOf() } });
/* Runs posted from this browser before signing in belong to the account once you do: the service moves them over,
   keeping the better of the two where both have a row, so nobody is on a board twice. Once per account. */
async function claimRows(){
  const u = rnUser(); if(!u || !META.pid || (META.claimed||{})[u.player]) return;
  const r = await api("/api/claim", { session:u.token, anon:META.pid });
  if(r && r.ok){ META.claimed = {...(META.claimed||{}), [u.player]:1}; saveMeta(); }
}
let syncing = false, syncAt = 0, syncAgain = false;
async function syncProfile(force){
  const u = rnUser(); if(!u || !online()) return;
  if(syncing){ syncAgain = syncAgain || !!force; return; }
  if(!force && Date.now()-syncAt < 60000) return;
  syncing = true; syncAt = Date.now();
  const sent = profileOf(), base = META.sync && META.sync.p===u.player ? META.sync : null;
  const r = await api("/api/profile", { session:u.token, data:sent, base:base||undefined });
  syncing = false;
  const now = rnUser();
  if(r && r.data && now && now.player===r.player){
    const d = r.data, keys = a => Object.fromEntries((a||[]).map(k=>[k,1]));
    for(const k of ["runs","wins","drip"]) META[k] = Math.max(0, d[k] + ((META[k]||0) - sent[k])); // anything earned while the request was out is kept
    META.best = Math.max(META.best||0, d.best||0); META.heat = Math.max(META.heat||0, d.heat||0);
    for(const k of ["unlocks","seen","ach","tips"]) META[k] = {...(META[k]||{}), ...keys(d[k])};
    pruneUnlocks();
    META.tut = META.tut || !!d.tut;
    META.quitLock = Math.max(META.quitLock||0, d.lock||0); // a cooldown earned on another device
    const a = META.streak || {n:0, last:"", best:0}, b = d.streak || a;
    META.streak = (b.last > a.last || (b.last===a.last && b.n > a.n)) ? {n:b.n, last:b.last, best:Math.max(a.best||0, b.best||0)} : {...a, best:Math.max(a.best||0, b.best||0)};
    if(d.daily===today() && !(META.dailyAt && META.dailyAt.date===d.daily)) META.dailyAt = {date:d.daily, run:"elsewhere"}; // played on another device
    META.sync = {p:now.player, runs:d.runs, wins:d.wins, drip:d.drip};
    if(d.prefs && d.prefs.at > (META.prefsAt||0)){ // settings changed on another machine since this one last changed them
      for(const k of PREF_KEYS) if(d.prefs.v[k]!==undefined) META[k] = d.prefs.v[k];
      META.prefsAt = d.prefs.at; META.prefsSig = JSON.stringify(prefsOf());
      setMute(!!META.mute); applyCalm(); applyBackground(); 
      if(G) document.body.dataset.frame = frameWorn();
    }
    if(r.runs){ // run history is the service's: the same cards on every machine. A run that hasn't finished posting yet stays on top.
      const mine = r.runs.map(x=>({...x, at:x.at*1000})), newest = mine.length ? mine[0].at : 0;
      const same = (a,b) => a.name===b.name && a.score===b.score && a.day===b.day && a.tribe===b.tribe;
      const waiting = (META.history||[]).filter(h=>!h.id && h.at > newest-90000 && !mine.some(x=>same(x,h)));
      META.history = waiting.concat(mine).slice(0, 5); META.lastRun = META.history[0] || null;
    }
    if(r.rank) myRank = { rank:r.rank.rank||0, score:r.rank.score, total:r.rank.total, pid:now.player };
    saveMeta();
    if($("screen-title").classList.contains("active")){ renderMenu(); renderDailyButton(); renderLast(); }
  }
  if(syncAgain){ syncAgain = false; syncProfile(true); }
}
/* The daily board takes one run per player per day: the first one started. The service is told when a daily
   begins, so quitting a bad run doesn't buy another go; later runs that day are practice. */
function startDaily(run){
  if(!run.daily) return;
  const mine = META.dailyAt && META.dailyAt.date===run.daily;
  if(!mine){ META.dailyAt = {date:run.daily, run:run.runId}; saveMeta(); if(run.daily===today()) bumpStreak(run.daily); }
  else if(META.dailyAt.run!==run.runId) markPractice(run);
  api("/api/daily/start", { player:playerId(), run:run.runId, daily:run.daily, session: rnUser() ? rnUser().token : undefined })
    .then(r=>{
      if(!r || G!==run) return;
      if(r.first===false) markPractice(run);
      else if(r.first===true && run.practice){ // the service says this one counts after all (an earlier attempt never landed): it has the last word
        run.practice = false; META.dailyAt = {date:run.daily, run:run.runId}; saveMeta();
        mlog("📅 Correction: <b>this run counts</b> for today's daily board.", "good");
      }
    });
}
function markPractice(run){
  if(run.practice) return;
  run.practice = true;
  mlog("📅 You've already played today's daily. <b>This run is practice</b>: it won't change your place on the daily board.", "");
}
/* A finished run that couldn't be delivered (the service was down, the connection dropped) is kept and sent again
   the next time the title screen shows. One the service refused outright is not: sending it again won't help. */
async function postScore(body){
  if(!online()) return null;
  const ctl = new AbortController(), t = setTimeout(()=>ctl.abort(), 8000);
  try{
    const r = await fetch(apiBase()+"/api/score", { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body), signal:ctl.signal });
    if(r.ok){ if(META.pending && META.pending.run===body.run){ delete META.pending; saveMeta(); } return await r.json(); }
    if(r.status>=500 || r.status===429){ META.pending = body; saveMeta(); }
    else { const e = await r.json().catch(()=>({})); return { refused: e.error || "refused" }; }
  }catch(e){ META.pending = body; saveMeta(); }
  finally{ clearTimeout(t); }
  return null;
}
/* The service says what it understands. A Terminally Online run is held back until it says "endless": an older
   service would turn one away, or file a short one on the all-time board. It waits in META.pending meanwhile. */
let apiFeatures = null;
const apiHas = async k => { if(!apiFeatures){ const h = await api("/api/health"); if(!h) return false; apiFeatures = h; } return !!apiFeatures[k]; };
async function retryPending(){
  if(!META.pending || !META.pending.run) return;
  if(META.pending.endless && !(await apiHas("endless"))) return;
  postScore({...META.pending, session: rnUser() ? rnUser().token : META.pending.session});
}
const CULT_SEND_MAX = 999999999; // the most $CULT the service files (server.py CULT_MAX)
async function submitRun(run, win, drip){
  const nft = run.base.nft;
  // kept in this browser too, for the "your last run" card on the title screen
  const rec = META.lastRun = { name:run.name, score:drip, day:run.day, win, tribe:run.tribe, heat:run.heat||0, daily:run.daily||"", killedBy:win ? "" : (run.killedBy||""), endless:!!run.endless, depth:run.depth||1,
    relics:run.relics.slice(0,8).map((id,i)=>[id, (run.tiers||[])[i]||1]), look:lookOf(run.base),
    stats:run.stats ? {hp:run.stats.maxhp, atk:run.stats.atk, arm:run.stats.arm} : null, at:Date.now() };
  META.history = [rec].concat((META.history||[]).filter(h=>h.at!==rec.at)).slice(0, 5); // the last five, newest first, for the leaderboard's "you" tab
  saveMeta();
  const body = {
    run: run.runId,
    player: playerId(), name: run.name, score: drip, day: run.day, win, bosses: run.bossesBeaten, kills: run.kills, heat: run.heat||0,
    tribe: run.tribe, collection: nft ? nft.kind : run.base && run.base.token ? run.base.token.cfg.toLowerCase() : "milady", token: nft ? nft.id : null,
    relics: run.relics.slice(0,8).map((id,i)=>[id, (run.tiers||[])[i]||1]), killedBy: win ? "" : (run.killedBy||""),
    daily: run.daily||null, seed: run.daily || run.endless ? null : (run.seedCode||null), cult: Math.max(0, Math.min(CULT_SEND_MAX, Math.round(run.cult||0))), look: lookOf(run.base),
    endless: !!run.endless, depth: run.endless ? run.depth||1 : undefined, // endless has a board of its own
    candles: chartCandles(run).map(c=>c.map(v=>Math.max(0, Math.min(CULT_SEND_MAX, Math.round(v))))), // $CULT by day, for the chart on the share card
    stats: run.stats ? { hp:run.stats.maxhp, atk:run.stats.atk, arm:run.stats.arm, spd:run.stats.spd, crit:Math.round(run.stats.crit), dodge:Math.round(run.stats.dodge||0),
      batk:run.bonus.atk, bhp:run.bonus.maxhp, bspd:run.bonus.spd } : undefined, // how strong the build really was, for balancing
    cheese: run.cheese||0, // the level it started with; the service holds it to what the account really has
    session: rnUser() ? rnUser().token : undefined,
    bot: window.CANCEL_BOT || undefined, // an agent is playing (tools/play sets it): the boards tag the run 🤖 and the model it named
  };
  if(run.endless && !(await apiHas("endless"))){ META.pending = body; saveMeta(); return null; } // sent once the service can take it
  return postScore(body);
}
const hereId = () => { try{ return playerId(); }catch(e){ return ""; } };
/* The timeline, worldwide: four tiles and the latest run, kept current while the title screen is open. Numbers count
   up when the panel arrives and roll to their new value when a game somewhere ends; a tile that moved says by how much. */
const PULSE = { built:false, runs:[], at:0, show:0, newest:"", turn:0 };
function pulseRoll(el, to, first){ // roll a number to its new value, with separators
  if(!el) return; const from = first ? 0 : (el._v==null ? to : el._v); el._v = to;
  if(from===to || META.calm){ el.textContent = to.toLocaleString("en-US"); return; }
  const t0 = performance.now(), ms = first ? 1100 : 700, tok = el._tok = (el._tok||0)+1;
  const f = now => { if(el._tok!==tok) return; const k = Math.min(1, (now-t0)/ms); el.textContent = Math.round(from+(to-from)*(1-Math.pow(1-k, 3))).toLocaleString("en-US"); if(k<1) requestAnimationFrame(f); };
  requestAnimationFrame(f); setTimeout(()=>{ if(el._tok===tok) el.textContent = to.toLocaleString("en-US"); }, ms+80);
  if(!first && to>from){ const c = el.closest(".pcell"); if(c){ c.classList.remove("tick"); void c.offsetWidth; c.classList.add("tick"); // something just happened here
    if(el.dataset.main){ const up = document.createElement("i"); up.className = "pup"; up.textContent = "+"+(to-from).toLocaleString("en-US"); c.appendChild(up); setTimeout(()=>up.remove(), 1500); } } }
}
function pulseTicker(jump, isNew){ // the latest runs, one at a time
  const box = $("pulse-feed"); if(!box || !PULSE.runs.length) return;
  if(jump){ PULSE.show = 0; PULSE.hold = Date.now()+7000; } // a run that just came in stays up a while before the feed turns
  const r = PULSE.runs[PULSE.show % PULSE.runs.length], fresh = !!isNew && r.id===PULSE.newest; // "new" only for a run that arrived while you were looking
  const who = r.handle ? (isShip(r.handle) ? r.handle : "~"+r.handle) : r.name;
  const row = document.createElement("div"); row.className = "pfeed-row"+(r.win ? " won" : " fell")+(fresh ? " fresh" : "");
  row.innerHTML = "<canvas class='bpfp' width='4' height='4'></canvas><span class='pf-who'>"+(r.bot ? "🤖"+(r.botVerified ? "✓" : "")+" " : "")+(r.handle ? "<i>✓</i> " : "")+esc(who||"anon")+"</span>"
    + "<span class='pf-what'>"+(r.endless ? "📡 "+endlessEnd(r) : r.win ? "saved the timeline on day "+r.day : (r.killedBy==="giving up" ? "gave up" : r.killedBy ? "&gt;"+esc(r.killedBy) : "cancelled")+" on day "+r.day)+"</span>"
    + "<b>"+(r.score||0).toLocaleString("en-US")+"</b><em>"+agoText(r.at*1000)+"</em>";
  for(const old of [...box.querySelectorAll(".pfeed-row")]){ // every row already there leaves: two changes close together used to strand one underneath
    if(META.calm || old.classList.contains("out") || document.hidden){ old.remove(); continue; }
    old.classList.add("out"); setTimeout(()=>old.remove(), 220);
  }
  box.appendChild(row);
  if(r.look) drawLook(row.querySelector("canvas"), r.look, r.relics||[]).catch(()=>{});
}
async function loadPulse(){ // everyone's games and wins, on the title screen
  const el = $("pulse"); if(!el) return;
  const [p, rec] = await Promise.all([api("/api/pulse?here="+hereId()), api("/api/recent?limit=6")]);
  if(!p || !p.lifetime.games){ if(!PULSE.built) el.classList.add("hidden"); return; } // a refresh that fails leaves what is showing alone
  const first = !PULSE.built, pct = d => { const n = d.tgames!=null ? d.tgames : d.games; return n ? Math.round(100*d.wins/n) : 0; }; // endless runs can't save the timeline, so the share saved is of timeline runs
  if(first){
    const tile = (k, label, sub1, sub2, bar) => "<div class='pcell' data-t='"+k+"'><u>"+label+"</u><b data-n='"+k+".a' data-main='1'>0</b><span><i data-n='"+k+".b'>0</i> "+sub1+(sub2 ? " · <i data-n='"+k+".c'>0</i> "+sub2 : "")+"</span>"
      + (bar ? "<div class='pbar' title='share of timeline runs that saved it (endless runs aren&#39;t counted)'><s></s><em data-p='"+k+"'>0%</em></div>" : "<div class='pbar ghost'></div>")+"</div>";
    el.innerHTML = "<div class='phead'>the timeline, worldwide <span class='pnow"+(p.now ? "" : " hidden")+"' title='players with the game open in the last couple of minutes'><i></i><b id='pulse-now'>"+(p.now||0)+"</b> playing now</span></div>"
      + "<div class='pgrid'>"+["today:games today","week:this week","lifetime:all time"].map(x=>{ const [k, label] = x.split(":"); return tile(k, label, "", "", true).replace(/<span>.*?<\/span>/, "<span title='endless runs can&#39;t save the timeline, so only timeline runs count here'><i data-n='"+k+".b'>0</i> of <i data-n='"+k+".c'>0</i> saved</span>"); }).join("")+tile("players", "players", "kills", "", false)
      + tile("endless", "endless kills", "per run", "depth", false).replace(" · <i data-n='endless.c'", "<br><i data-n='endless.c'").replace("class='pcell'", "class='pcell terminal' title='terminally online: every Schizoposter killed down there, the average per run, and how deep every run went between them'")+"</div>"
      + "<div class='pfeed' id='pulse-feed' aria-live='off' role='button' tabindex='0' title='see every recent run'></div>";
    el.classList.remove("hidden"); PULSE.built = true;
    const pf = $("pulse-feed"); pf.onclick = ()=>{ sfx("click"); openBoard("recent"); }; pf.onkeydown = e=>{ if(e.key==="Enter" || e.key===" "){ e.preventDefault(); e.stopPropagation(); pf.click(); } };
    if(!META.calm){ el.classList.remove("in"); void el.offsetWidth; el.classList.add("in"); }
  }
  const set = (k, v) => pulseRoll(el.querySelector("[data-n='"+k+"']"), v, first);
  for(const k of ["today","week","lifetime"]){ const d = p[k];
    set(k+".a", d.games); set(k+".b", d.wins); set(k+".c", d.tgames!=null ? d.tgames : d.games);
    const bar = el.querySelector(".pcell[data-t='"+k+"'] .pbar"); if(bar){ bar.querySelector("s").style.width = pct(d)+"%"; bar.querySelector("em").textContent = pct(d)+"% saved"; } }
  set("players.a", p.players); set("players.b", p.lifetime.kills);
  { const e = p.endless||{}; set("endless.a", e.kills||0); set("endless.b", e.runs ? Math.round((e.kills||0)/e.runs) : 0); set("endless.c", e.depth||0); }
  const now = $("pulse-now"); if(now){ now.parentElement.classList.toggle("hidden", !p.now); if(p.now && +now.textContent!==p.now){ now.textContent = p.now; now.classList.remove("bump"); void now.offsetWidth; now.classList.add("bump"); } }
  if(rec && rec.runs && rec.runs.length){
    const top = rec.runs[0].id, changed = top!==PULSE.newest, had = !!PULSE.newest;
    PULSE.runs = rec.runs; PULSE.newest = top;
    if(changed){ pulseTicker(true, had); if(had && !META.calm){ const f = $("pulse-feed"); f.classList.remove("ping"); void f.offsetWidth; f.classList.add("ping"); } }
  }
}
// kept current: every 20 seconds while the title screen is showing, and a quiet "I'm here" once a minute otherwise
setInterval(()=>{ if(document.hidden || !online()) return; PULSE.turn++;
  if($("screen-title").classList.contains("active") && $("modal").classList.contains("hidden")) loadPulse();
  else if(PULSE.turn%3===0) api("/api/pulse?here="+hereId());
}, 20000);
setInterval(()=>{ if(document.hidden || !PULSE.built || PULSE.runs.length<2 || !$("screen-title").classList.contains("active") || Date.now()<(PULSE.hold||0)) return; PULSE.show++; pulseTicker(false); }, 5000); // the feed turns over
function rankLines(res){ // "#3 of 41 on today's daily" for each board the run landed on
  if(!res || !res.boards) return "";
  return Object.keys(res.boards).sort().reverse().filter(k=>!(k.startsWith("seed:") && res.boards[k].total<2)).map(k=>{ // a map only you have played isn't a ranking yet
    const b = res.boards[k], what = k==="all" ? "all-time" : k==="endless" ? "the terminally online board" : k==="bots" ? "the bots board" : k.startsWith("daily:") ? "the "+k.slice(6)+" daily" : "this map";
    if(b.locked) return "<div>📅 the daily keeps your <b>first run</b> of the day"+(b.rank ? ": #"+b.rank+" of "+b.total+" with "+b.score : "")+" <span class='dim'>(this one was practice)</span></div>";
    return "<div>"+(k==="all"?"🏆":k==="endless"?"📡":k==="bots"?"🤖":k.startsWith("daily:")?"📅":"🔗")+" <b>#"+b.rank+"</b> of "+b.total+" on "+what+(b.score!==res.sent ? " <span class='dim'>(best: "+b.score+(b.win ? " 👑" : "")+")</span>" : "")+"</div>";
  }).join("");
}
/* the board itself: tabs for today's daily, all-time, and the current map when it has a seed */
let boardGot = null; // the board last fetched, so turning a page doesn't ask again
const BOARD_PAGE = 10;
/* The hall of fame's month, on the home page under the latest runs: each day's champion and each week's king, in the
   same grid as the leaderboard's calendar. A day opens the full hall on that day. It loads folded away behind a switch
   in its heading, and stays however it was last set until the page reloads. */
let homeHall = { month:"", data:null, at:0, open:false };
async function loadHomeHall(){
  const el = $("home-hall"); if(!el || !online()) return;
  if(!homeHall.data || Date.now()-homeHall.at > 60000){
    const [h, kg] = await Promise.all([api("/api/hall"), api("/api/king?player="+playerId())]);
    if(!h){ if(!homeHall.data) el.classList.add("hidden"); return; }
    homeHall.data = { h, kg }; homeHall.at = Date.now();
  }
  drawHomeHall();
}
function drawHomeHall(){
  const el = $("home-hall"), { h, kg } = homeHall.data || {}; if(!el || !h) return;
  const D = s => new Date(s+"T12:00:00Z"), iso = d => d.toISOString().slice(0,10), addDays = (s, n) => iso(new Date(D(s).getTime()+n*86400e3));
  const mondayOf = s => addDays(s, -((D(s).getUTCDay()+6)%7));
  const days = {}, kings = {}; for(const e of h.days) days[e.date] = e; for(const k of (h.kings||[])) kings[k.week] = k;
  if(kg && kg.king) kings[mondayOf(h.today)] = {...kg.king, week:mondayOf(h.today), live:true};
  const first = h.days.length ? h.days[h.days.length-1].date.slice(0,7) : h.today.slice(0,7), last = h.today.slice(0,7);
  const month = homeHall.month = homeHall.month && homeHall.month>=first && homeHall.month<=last ? homeHall.month : last;
  const [Y, M] = month.split("-").map(Number), one = month+"-01", end = iso(new Date(Date.UTC(Y, M, 0, 12)));
  const who = e => e.handle ? (isShip(e.handle) ? e.handle : "~"+e.handle) : e.name;
  const sw = "<button class='hh-switch' id='hh-switch' role='switch' aria-checked='"+homeHall.open+"' aria-label='show the hall of fame'><i></i></button>";
  if(!homeHall.open){
    el.innerHTML = "<div class='phead hh-head'><span>hall of fame</span>"+sw+"</div>"; el.classList.remove("hidden");
    $("hh-switch").onclick = ()=>{ sfx("click"); homeHall.open = true; drawHomeHall(); };
    return;
  }
  let html = "<div class='phead hh-head'><button class='hh-nav' id='hh-prev'"+(month<=first ? " disabled" : "")+" aria-label='earlier month'>‹</button><span>hall of fame · "
    + D(one).toLocaleDateString("en-US", {month:"long", year:"numeric", timeZone:"UTC"}).toLowerCase()+"</span><button class='hh-nav' id='hh-next'"+(month>=last ? " disabled" : "")+" aria-label='later month'>›</button>"+sw+"</div>"
    + "<div class='cal hh-cal'>"+["m","t","w","t","f","s","s"].map(d=>"<u>"+d+"</u>").join("")+"<u class='kcol'>👑</u>";
  for(let w = mondayOf(one); w<=end && w<=h.today; w = addDays(w, 7)){ // weeks that haven't started yet aren't drawn: the month grows down as it goes
    for(let i=0;i<7;i++){ const d = addDays(w, i), e = days[d];
      html += d.slice(0,7)!==month ? "<i class='cal-cell out'></i>"
        : "<button class='cal-cell"+(e ? (e.win ? " won" : " fell") : " empty")+(d===h.today ? " live" : "")+(d>h.today ? " future" : "")+"' data-day='"+d+"' title='"+esc(d+(e ? " · "+who(e)+" · "+e.score+(e.win ? " · saved on day "+e.day : " · cancelled on day "+e.day) : ""))+"'>"
          + (e ? "<canvas class='bpfp' data-hd='"+d+"' width='4' height='4'></canvas>"+(e.win ? "" : "<s aria-hidden='true'>✕</s>") : "")+"<em>"+(+d.slice(8))+"</em></button>"; }
    const k = kings[w];
    html += k ? "<button class='cal-cell kcell"+(k.live ? " live" : "")+"' data-king='"+w+"' title='"+esc("king, week of "+w+" · "+who(k))+"'><canvas class='bpfp' data-hk='"+w+"' width='4' height='4'></canvas><em>👑</em></button>" : "<i class='cal-cell kcell empty'></i>";
  }
  el.innerHTML = html+"</div>"; el.classList.remove("hidden");
  $("hh-switch").onclick = ()=>{ sfx("click"); homeHall.open = false; drawHomeHall(); };
  $("hh-prev").onclick = ()=>{ sfx("click"); homeHall.month = iso(new Date(Date.UTC(Y, M-2, 1, 12))).slice(0,7); drawHomeHall(); };
  $("hh-next").onclick = ()=>{ sfx("click"); homeHall.month = iso(new Date(Date.UTC(Y, M, 1, 12))).slice(0,7); drawHomeHall(); };
  el.querySelectorAll("[data-day],[data-king]").forEach(b=>{ b.onclick = ()=>{ if(b.classList.contains("future")) return; sfx("click");
    hallState = { today:h.today, month, sel:b.dataset.day || "k"+b.dataset.king, filter:"" }; openBoard("hall"); }; });
  (async ()=>{ for(const cv of [...el.querySelectorAll("canvas")]){ if(!cv.isConnected) return; const e = cv.dataset.hd ? days[cv.dataset.hd] : kings[cv.dataset.hk]; try{ await drawLook(cv, e.look, e.relics); }catch(err){} } })();
}
/* The stats window, from the stats button on the title screen: most wanted (what claims the most runs, as wanted
   posters; giving up isn't anyone's kill), most played (tribes by their names now, collections, relics), and the
   numbers (how timeline runs go, heat, when people play, the records). One read feeds every tab. */
let statsGot = { all:{ data:null, at:0 }, me:{ data:null, at:0 } }, statsScope = "all", statsTok = 0;
async function openStats(tab, scope){
  tab = tab || "wanted"; scope = statsScope = scope || statsScope; const tok = ++statsTok, me = scope==="me", got = statsGot[scope];
  const tabs = [["wanted","🎯 most wanted"],["played","🎮 most played"],["numbers","📈 the numbers"]];
  const shell = body => "<h2>stats</h2><div class='st-scope' role='radiogroup' aria-label='whose runs'>"+[["all","🌐 everyone"],["me","👤 you"]].map(([k,l])=>"<button role='radio' aria-checked='"+(k===scope)+"' class='"+(k===scope ? "on" : "")+"' data-ss='"+k+"'>"+l+"</button>").join("")+"</div>"
    + "<div class='pick-row stats-tabs'>"+tabs.map(([k,l])=>"<button class='pick"+(k===tab?" on":"")+"' data-st='"+k+"'>"+l+"</button>").join("")+"</div>"
    + "<div class='stats-body'>"+body+"</div><div class='row'><button class='btn small' id='stats-close'>close</button></div>";
  const wire = ()=>{
    $("modal-panel").querySelectorAll("[data-st]").forEach(b=>{ b.onclick = ()=>{ sfx("click"); openStats(b.dataset.st, scope); }; });
    $("modal-panel").querySelectorAll("[data-ss]").forEach(b=>{ b.onclick = ()=>{ if(b.dataset.ss===scope) return; sfx("click"); openStats(tab, b.dataset.ss); }; });
    $("stats-close").onclick = ()=>{ sfx("click"); closeModal(); };
  };
  const fetchStats = async ()=>{ const p = await api("/api/popular"+(me ? "?player="+playerId() : "")); if(p) statsGot[scope] = { data:p, at:Date.now() }; return p; };
  if(!got.data){ // the first time, it waits for them; after that it shows what it has and reads again behind it
    openModal(shell("<div class='dim pop-none'>"+(online() ? (me ? "reading your runs…" : "reading every run…") : "stats need the game online")+"</div>")); wire();
    const ok = await fetchStats(); if(tok!==statsTok) return; // the window moved on to another tab or scope while it read
    if(!ok){ const el = $("stats-close") && $("modal-panel").querySelector(".stats-body"); if(el && online()) el.innerHTML = "<div class='dim pop-none'>the stats couldn't be reached. try again in a bit</div>"; return; }
    if($("modal").classList.contains("hidden") || !$("stats-close")) return; // closed, or something else opened, while it read
  } else if(Date.now()-got.at > 60000) fetchStats();
  const p = statsGot[scope].data, pc = (a, b) => b ? Math.round(100*a/b) : 0, num = n => (n||0).toLocaleString("en-US");
  const plural = (n, one, many) => num(n)+" "+(n===1 ? one : many||one+"s");
  const bar = (n, of, tc) => "<span class='pop-bar'"+(tc ? " style='--tc:"+tc+"'" : "")+"><s style='width:"+(n ? Math.max(2, pc(n, of)) : 0)+"%'></s></span>";
  const sub = t => "<div class='pop-sub'>"+t+"</div>";
  let body = "";
  if(me && !p.runs){
    body = "<div class='dim pop-none'>none of your runs have been posted yet. finish one with the game online and it starts counting here</div>";
  } else if(tab==="wanted"){
    body = p.wanted.length ? "<div class='note stats-lede'>"+(me ? "what cancels you, out of "+plural(p.deaths, "run")+" of yours" : "what cancels runs, out of "+plural(p.deaths, "run"))+" cut short. giving up isn't anyone's kill</div><div class='wanted-grid'>"+p.wanted.map((w, i)=>{ const boss = BOSSES.some(b=>b.name===w.name);
        return "<div class='wposter"+(boss ? " boss" : "")+"' style='--r:"+[-2,1.5,-1,2,-1.5][i%5]+"deg' title='"+esc(w.name+" · "+plural(w.runs, "run")+" claimed, "+pc(w.runs, p.deaths)+"% of every run that was cut short"+(w.endless ? " · "+w.endless+" of them terminally online" : ""))+"'>"
          + "<u>#"+(i+1)+"</u><h4>wanted</h4><div class='wp-face'><img alt='' data-wf='"+i+"'>"+(boss ? "<i class='wp-stamp'>boss</i>" : "")+"</div>"
          + "<b>"+esc(w.name)+"</b><span>claimed <em>"+num(w.runs)+"</em> "+(w.runs===1 ? "run" : "runs")+"</span><small>"+pc(w.runs, p.deaths)+"% of deaths"+(w.avgDay ? " · strikes ~day "+Math.round(w.avgDay) : "")+"</small></div>"; }).join("")+"</div>"
      : "<div class='dim pop-none'>nobody's been cancelled yet</div>";
  } else if(tab==="played"){
    const row = (lead, n, of, tc, pct, right, tip) => "<div class='pop-row' title='"+esc(tip)+"'>"+lead+bar(n, of, tc)+"<em>"+pct+"%</em><span class='dim'>"+right+"</span></div>";
    const winTxt = x => x.timeline ? pc(x.wins, x.timeline)+"% won" : "—";
    const relRows = (list, of, what) => "<div class='pop-list'>"+list.filter(([id])=>relicById(id)).map(([id, n], i)=>{ const r = relicById(id);
        return row("<u>"+(i+1)+"</u><b>"+(ICONS[id] ? "<img class='relic-ico' src='"+ICONS[id]+"' alt=''>" : "")+esc(r.name)+"</b>", n, of, "", pc(n, of), what, r.name+": "+r.desc+" · held at the end of "+num(n)+" of "+plural(of, "run")); }).join("")+"</div>";
    body = sub("tribes · share of "+(me ? "your " : "")+plural(p.runs, "run"))+"<div class='pop-list'>"+p.tribes.filter(t=>TRIBES.some(x=>x.id===t.id)).map(t=>
        row(tribeBadge(t.id), t.runs, p.runs, TRIBE_COLOR[t.id], pc(t.runs, p.runs), winTxt(t), plural(t.runs, "run")+", "+pc(t.runs, p.runs)+"% of all"+(t.timeline ? " · saved the timeline in "+num(t.wins)+" of "+num(t.timeline)+" ("+pc(t.wins, t.timeline)+"%)" : ""))).join("")+"</div>"
      + sub(me ? "you played as" : "played as")+"<div class='pop-list'>"+(p.collections||[]).map(c=>
        row("<b class='pop-coll'>"+esc(c.id)+"</b>", c.runs, p.runs, "", pc(c.runs, p.runs), winTxt(c), plural(c.runs, "run")+" as a "+c.id+(c.timeline ? " · saved the timeline in "+num(c.wins)+" of "+num(c.timeline) : ""))).join("")+"</div>"
      + sub(me ? "your top relics · held at the end of your runs" : "top relics · held at the end of a run")+relRows(p.relics, p.relicRuns, "of runs")
      + (p.wonWith && p.wonWith.length ? sub(me ? "what you carry when you win" : "what winners carry · held when the timeline was saved")+relRows(p.wonWith, p.wonRuns, "of wins") : "");
  } else {
    const t = p.timeline, r = p.records||{}, e = p.endless||{};
    const tile = (v, l, tip) => "<div class='st-tile' title='"+esc(tip||l)+"'><b>"+v+"</b><span>"+l+"</span></div>";
    body = "<div class='st-tiles'>"+tile(num(p.runs), me ? "runs you've posted" : "runs posted")+tile(num(t.wins), "timelines saved")+tile(pc(t.wins, t.runs)+"%", "win rate", "of "+plural(t.runs, "timeline run"))
        + tile(t.avgDay ? t.avgDay.toFixed(1) : "—", "average day reached")+tile(num(t.avgScore), "average score")+tile(num(Math.round(t.avgKills)), "kills a run")+"</div>";
    { const b = p.bosses, all = b.reduce((a, c)=>a+c, 0), past = k => b.slice(k).reduce((a, c)=>a+c, 0);
      const steps = [["started a timeline", all], ["beat the first boss", past(1)], ["beat the second boss", past(2)], ["beat THE CANCEL", b[3]]];
      body += sub("the gauntlet · how far "+(me ? "your " : "")+"timeline runs get")+"<div class='pop-list'>"+steps.map(([l, n])=>"<div class='pop-row gaunt' title='"+esc(num(n)+" of "+num(all)+" runs "+l)+"'><b>"+l+"</b>"+bar(n, all)+"<em>"+pc(n, all)+"%</em><span class='dim'>"+num(n)+"</span></div>").join("")+"</div>"; }
    { const top = Math.max(1, ...p.ends.map(d=>d[0]+d[1]+d[2]));
      body += sub(me ? "the day your runs end on" : "the day runs end on")+"<div class='st-cols st-days' role='img' aria-label='runs ending on each day'>"+p.ends.map((d, i)=>{ const n = d[0]+d[1]+d[2];
          return "<div class='st-col' title='"+esc("day "+(i+1)+": "+num(d[0])+" cancelled, "+num(d[1])+" gave up, "+num(d[2])+" saved the timeline")+"'><div class='st-stack' style='height:"+pc(n, top)+"%'>"
            + (d[2] ? "<s class='won' style='flex:"+d[2]+"'></s>" : "")+(d[1] ? "<s class='quit' style='flex:"+d[1]+"'></s>" : "")+(d[0] ? "<s class='lost' style='flex:"+d[0]+"'></s>" : "")+"</div><u>"+(i+1)+"</u></div>"; }).join("")+"</div>"
        + "<div class='st-key'><span><i class='lost'></i>cancelled</span><span><i class='quit'></i>gave up</span><span><i class='won'></i>saved</span></div>"; }
    if(p.heat && p.heat.length){ const all = p.heat.reduce((a, h)=>a+h.runs, 0);
      body += sub("heat · share of "+(me ? "your " : "")+"timeline runs, and how often each is won")+"<div class='pop-list'>"+p.heat.map(h=>"<div class='pop-row' title='"+esc("heat "+h.heat+": "+plural(h.runs, "run")+", "+num(h.wins)+" saved ("+pc(h.wins, h.runs)+"%)")+"'><b>🔥 heat "+h.heat+"</b>"+bar(h.runs, all, "#ffb86c")+"<em>"+pc(h.runs, all)+"%</em><span class='dim'>"+pc(h.wins, h.runs)+"% won</span></div>").join("")+"</div>"; }
    { const off = Math.round(-new Date().getTimezoneOffset()/60), hrs = [...Array(24)].map((_, h)=>p.hours[((h-off)%24+24)%24]||0), top = Math.max(1, ...hrs);
      const lbl = h => h===0 ? "12a" : h===12 ? "12p" : h<12 ? h+"a" : (h-12)+"p";
      body += sub(me ? "when you play" : "when people play · your time")+"<div class='st-cols st-hours' role='img' aria-label='runs posted by hour of the day'>"+hrs.map((n, h)=>"<div class='st-col' title='"+esc(lbl(h)+": "+plural(n, "run"))+"'><div class='st-stack' style='height:"+pc(n, top)+"%'><s style='flex:1'></s></div><u>"+(h%6===0 ? lbl(h) : "")+"</u></div>").join("")+"</div>"; }
    body += sub(me ? "your records" : "records")+"<div class='st-tiles rec'>"+tile(num(r.score), "top score")+tile(r.fastest ? "day "+r.fastest : "—", "fastest save", r.fastest ? plural(r.fastestRuns||0, me ? "of your runs" : "run", me ? "of your runs" : "runs")+" saved the timeline on day "+r.fastest : me ? "you haven't saved it yet" : "nobody has saved it yet")
        + tile(num(r.kills), "most kills in a run")+tile(num(r.maxHeatWins), "heat 5 wins")
        + tile(num(r.nights), "📡 longest run, nights", "terminally online: the most nights "+(me ? "you've" : "anyone has")+" lasted")+tile(num(r.depth), "📡 deepest depth")+tile(num(r.endlessKills), "📡 most kills")
        + tile(e.avgNights ? e.avgNights.toFixed(1) : "—", "📡 nights, on average", plural(e.runs||0, "terminally online run"))+"</div>";
  }
  openModal(shell(body)); wire();
  if(tab==="wanted") $("modal-panel").querySelectorAll("img[data-wf]").forEach(im=>{ const w = p.wanted[+im.dataset.wf];
    wantedFace(w.name).then(src=>{ if(src && im.isConnected){ im.src = src; im.classList.add("in"); } }); });
}
/* A wanted poster's face: the head off one of that enemy's looks, drawn the way the map draws it and kept, so the
   posters don't change face every time the panel opens. A night hunter's harder names are still the Schizoposter. */
const wantedFaces = {}, wantedToks = {}; // each poster's face, and the tokens already on a poster, by collection
function wantedFace(name){
  if(wantedFaces[name]) return wantedFaces[name];
  const def = BOSSES.find(b=>b.name===name) || ENEMIES.find(e=>e.name===name) || (/schizoposter$/i.test(name) ? ENEMIES.find(e=>e.id==="fud") : null);
  if(!def) return Promise.resolve("");
  // enemies from one collection (the Schizoposter's three names, the Cigawrettes…) each get a token the others don't
  // have. Picked here, before anything is awaited, so posters drawn side by side can't pick the same one
  let tok = 0;
  if(def.nft){ const used = wantedToks[def.nft] = wantedToks[def.nft] || new Set(), max = NFT[def.nft].max;
    const free = [...Array(max)].map((_, i)=>i+1).filter(t=>!used.has(t));
    tok = free.length ? free[Math.floor(Math.random()*free.length)] : 1+Math.floor(Math.random()*max); used.add(tok); }
  return wantedFaces[name] = (async ()=>{
    const picks = cosmetic(()=>pinnedPicks(def));
    let cv;
    if(def.nft) cv = await foePortrait(def, picks, tok);
    else { cv = await compositePortrait(def.cfg, picks); if(PORTRAIT_FX[def.fx]) cv = PORTRAIT_FX[def.fx](cv, def); cv.cfg = def.cfg; } // not foePortrait: on the home page there's no run, so no collection to keep away from
    return faceToken(cv, def.cfg);
  })().catch(()=>"");
}
let recentT = 0;
let hallState = null; // which month, day and player the hall of fame is showing
async function openBoard(tab, back, seed, page){
  const day = today(), tabs = [["daily","📅 today"],["all","🏆 all-time"],["endless","📡 endless"],["bots","🤖 bots"]].concat(seed ? [["seed","🔗 this map"]] : [], [["recent","🕒 latest"],["hall","🏛 hall of fame"],["me","👤 you"]]);
  const tabRow = ks => "<div class='pick-row board-tabs'>"+tabs.filter(([k])=>ks.includes(k)).map(([k,l])=>"<button class='pick"+(k===tab?" on":"")+"' data-tab='"+k+"'>"+l+"</button>").join("")+"</div>";
  const shell = body => "<h2>leaderboard</h2>"+tabRow(["daily","all","endless","bots","seed"])+tabRow(["recent","hall","me"]) // the boards, then the other views
    + body+"<div class='row'><button class='btn small' id='board-close'>"+(back ? "← back" : "close")+"</button></div>";
  const wire = ()=>{
    $("modal-panel").querySelectorAll("[data-tab]").forEach(b=>{ b.onclick=()=>{ sfx("click"); openBoard(b.dataset.tab, back, seed); }; });
    $("board-close").onclick=()=>{ sfx("click"); back ? back() : closeModal(); };
  };
  if(tab==="me"){ // personal: your record, where you stand, and your last few runs
    const runs = runHistory(), rk = myRank && myRank.pid===playerId() ? myRank : null, u = rnUser();
    openModal(shell("<div class='me-head'><b>"+esc(u ? u.name : "you")+(u ? " "+whoTag(u.handle)+cheeseTag(cheeseLv())+beetleTag(beetles()) : "")+"</b>"
        + "<span>"+(rk ? (rk.rank ? "all-time <u>#"+rk.rank+"</u> of "+rk.total+" · best "+rk.score : "not on the all-time board yet") : "")+"</span></div>"
      + recordHTML()
      + "<div class='ach-cat'><u>your last runs</u><em>"+runs.length+(runs.length===5 ? " most recent" : "")+"</em></div>"
      + (runs.length ? "<div class='run-list'>"+runs.map(runCardHTML).join("")+"</div>" : "<div class='note'>finish a run and it shows up here. the last five are kept.</div>")
      + "<div class='note'>"+(u ? "your record is saved to your account. " : "your record is kept in this browser: sign in to carry it to your other devices. ")+(u ? "your runs and settings are too, so every machine you sign in on looks like this one. " : "")+"an abandoned run counts as cancelled</div>")); wire();
    for(const cv of [...$("modal-panel").querySelectorAll("canvas[data-run]")]){ if(!cv.isConnected) return; const r = runs[+cv.dataset.run]; try{ await drawLook(cv, r.look, r.relics); }catch(e){} }
    if(!rk) loadRank().then(()=>{ if($("modal-panel").querySelector(".me-head") && myRank) openBoard("me", back, seed); });
    if(!(mySlain && mySlain.pid===playerId())) loadSlain().then(()=>{ if($("modal-panel").querySelector(".me-head") && mySlain) openBoard("me", back, seed); });
    return;
  }
  const q = tab==="recent" ? "recent" : tab==="daily" ? "daily="+day : tab==="seed" ? "seed="+seed : tab==="endless" ? "endless=1" : tab==="bots" ? "bots=1" : "all=1";
  const turning = tab!=="hall" && page!=null && boardGot && boardGot.q===q;
  if(!turning){ // the shape of what is on its way, instead of the word "loading"
    openModal(shell(tab==="hall" ? "<div class='cal-wrap skel-wrap' aria-busy='true'><div class='cal'>"+"<i class='cal-cell skel'></i>".repeat(40)+"</div><div class='cal-detail'></div></div>"
      : "<div class='lineup skel-wrap' style='--n:10' aria-busy='true'>"+"<i class='bpfp big skel'></i>".repeat(10)+"</div><div class='board skel-wrap'>"+"<div class='brow skel'><i></i><i class='sq'></i><b></b><span></span><em></em></div>".repeat(7)+"</div>")); wire(); }
  if(tab==="hall"){ // every daily map's champion, on a calendar: a week to a row, Monday to Sunday, and in an eighth column the king who held the hill that week
    const [h, kg] = await Promise.all([api("/api/hall"), api("/api/king?player="+playerId())]);
    if($("modal").classList.contains("hidden") || !$("board-close")) return;
    if(!h){ openModal(shell("<div class='note bad'>the leaderboard can't be reached right now</div>")); wire(); return; }
    const D = s => new Date(s+"T12:00:00Z"), iso = d => d.toISOString().slice(0,10), fmt = (s, o) => D(s).toLocaleDateString("en-US", {...o, timeZone:"UTC"});
    const addDays = (s, n) => iso(new Date(D(s).getTime()+n*86400e3));
    const mondayOf = s => addDays(s, -((D(s).getUTCDay()+6)%7)); // a hill week is keyed by its Monday
    const days = {}, kings = {}; for(const e of h.days) days[e.date] = e; for(const k of (h.kings||[])) kings[k.week] = k;
    if(kg && kg.king) kings[mondayOf(h.today)] = {...kg.king, week:mondayOf(h.today), live:true}; // this week's king is still on the hill
    const key = e => e.handle ? "h:"+e.handle : "n:"+String(e.name||"").toLowerCase(); // a verified account, or else the name they played under
    const who = e => !e.handle ? "<b>"+esc(e.name)+botTag(e.bot, e.botVerified, e.name)+"</b>"
      : "<b class='hwho"+(isShip(e.handle) ? " ur" : "")+"' title='"+esc(e.name)+" · verified "+(isShip(e.handle) ? "Urbit ship" : "RemiliaNET account")+"'>✓ "+esc(isShip(e.handle) ? e.handle : "~"+e.handle)+botTag(e.bot, e.botVerified, e.name)+"</b>";
    const short = e => e.handle ? (isShip(e.handle) ? e.handle : "~"+e.handle) : e.name;
    // everyone on the calendar, most days first
    const tally = {}; for(const e of h.days){ const t = tally[key(e)] = tally[key(e)] || { e, days:0, crowns:0 }; t.days++; }
    for(const w in kings){ const k = kings[w], t = tally[key(k)] = tally[key(k)] || { e:k, days:0, crowns:0 }; t.crowns++; }
    const people = Object.entries(tally).sort((x,y)=> y[1].days-x[1].days || y[1].crowns-x[1].crowns);
    const first = h.days.length ? h.days[h.days.length-1].date : h.today, firstMonth = first.slice(0,7), lastMonth = h.today.slice(0,7);
    const st = hallState = hallState && hallState.today===h.today ? hallState : { today:h.today, month:lastMonth, sel:days[h.today] ? h.today : (h.days[0] ? h.days[0].date : h.today), filter:"" };
    const item = id => id && id[0]==="k" ? kings[id.slice(1)] : days[id];
    const detail = id => { const e = item(id), king = id && id[0]==="k";
      if(!e) return "<div class='cal-none'>"+(id && id>h.today ? "this day hasn't happened yet" : id===h.today ? "nobody has played today's map yet. it's open." : "nobody played this day's map")+"</div>";
      return "<div class='cal-det"+(king ? " king" : e.win ? "" : " fell")+"'>"
        + "<span class='hface bface"+(king ? "" : faceEnd(e))+"'><canvas class='bpfp' data-det='1' width='4' height='4'></canvas>"+(king ? "" : faceStamp(e))+"</span>"
        + "<div class='cal-info'><u>"+(king ? "week of "+fmt(e.week, {month:"long", day:"numeric"}) : id===h.today ? "today · "+fmt(id, {weekday:"long", month:"long", day:"numeric"}) : fmt(id, {weekday:"long", month:"long", day:"numeric"}))+"</u>"
        + who(e)+tribeBadge(e.tribe)
        + (king ? "<em>👑 king of the hill</em><span class='hres'>"+(e.live ? "holding the hill now · " : "held it when the week ended · ")+(e.defences ? e.defences+" challenger"+(e.defences===1?"":"s")+" beaten" : "unchallenged")+"</span>"
                : "<em>"+e.score+"</em><span class='hres "+(e.win ? "good" : "bad")+"'>"+(e.win ? "timeline saved on day "+e.day : (e.killedBy==="giving up" ? "gave up" : e.killedBy ? "&gt;"+esc(e.killedBy) : "cancelled")+" on day "+e.day)+"</span>"
                  + "<span>"+(id===h.today ? "still open · " : "")+e.players+" player"+(e.players===1?"":"s")+" on this map"+(e.heat ? " · 🔥 heat "+e.heat : "")+"</span>")
        + relicStrip(e.relics||[])+"</div></div>"; };
    const paintDetail = id => { const box = $("cal-detail"); if(!box) return; box.innerHTML = detail(id); const cv = box.querySelector("canvas"), e = item(id); if(cv && e) drawLook(cv, e.look, e.relics).catch(()=>{}); };
    const draw = ()=>{
      const [Y, M] = st.month.split("-").map(Number), one = st.month+"-01", last = iso(new Date(Date.UTC(Y, M, 0, 12)));
      let html = "<div class='cal-top'><button class='btn small' id='cal-prev'"+(st.month<=firstMonth ? " disabled" : "")+" aria-label='earlier month'>←</button><b>"+fmt(one, {month:"long", year:"numeric"})+"</b>"
        + "<button class='btn small' id='cal-next'"+(st.month>=lastMonth ? " disabled" : "")+" aria-label='later month'>→</button></div>"
        + "<div class='cal-people'>"+people.map(([k,t])=>"<button class='pick"+(st.filter===k ? " on" : "")+"' data-who='"+esc(k)+"' title='show only the days "+esc(short(t.e))+" won'>"+esc(short(t.e))+" <b>"+t.days+"</b>"+(t.crowns ? " <i>👑"+t.crowns+"</i>" : "")+"</button>").join("")
          + (st.filter ? "<button class='pick clear' data-who=''>show everyone</button>" : "")+"</div>"
        + "<div class='cal-wrap'><div class='cal'>"+["mon","tue","wed","thu","fri","sat","sun"].map(d=>"<u>"+d+"</u>").join("")+"<u class='kcol'>👑 king</u>";
      for(let w = mondayOf(one); w<=last; w = addDays(w, 7)){
        for(let i=0;i<7;i++){ const d = addDays(w, i), e = days[d], out = d.slice(0,7)!==st.month, dim = st.filter && (!e || key(e)!==st.filter);
          html += out ? "<i class='cal-cell out'></i>"
            : "<button class='cal-cell"+(e ? (e.win ? " won" : " fell") : " empty")+(d===h.today ? " live" : "")+(d>h.today ? " future" : "")+(dim ? " dim" : "")+(st.sel===d ? " sel" : "")+"' data-id='"+d+"' aria-label='"+esc(fmt(d, {month:"long", day:"numeric"})+(e ? ": "+short(e) : ""))+"'>"
              + (e ? "<canvas class='bpfp' data-day='"+d+"' width='4' height='4'></canvas>"+(e.win ? "" : "<s aria-hidden='true'>✕</s>") : "")+"<em>"+(+d.slice(8))+"</em></button>"; }
        const k = kings[w], kd = st.filter && (!k || key(k)!==st.filter);
        html += k ? "<button class='cal-cell kcell"+(k.live ? " live" : "")+(kd ? " dim" : "")+(st.sel==="k"+w ? " sel" : "")+"' data-id='k"+w+"' aria-label='king of the hill, week of "+esc(fmt(w, {month:"long", day:"numeric"}))+": "+esc(short(k))+"'><canvas class='bpfp' data-king='"+w+"' width='4' height='4'></canvas><em>👑</em></button>"
                  : "<i class='cal-cell kcell empty'></i>";
      }
      html += "</div><div id='cal-detail' class='cal-detail'></div></div>"
        + "<div class='note'>the best run on each day's map: a win if anyone had one, the furthest anyone got if nobody did. in gold, the king who held the hill each week. today's spot is open until midnight Eastern.</div>";
      openModal(shell(html)); wire();
      const P = $("modal-panel");
      $("cal-prev").onclick = ()=>{ sfx("click"); st.month = iso(new Date(Date.UTC(Y, M-2, 1, 12))).slice(0,7); draw(); };
      $("cal-next").onclick = ()=>{ sfx("click"); st.month = iso(new Date(Date.UTC(Y, M, 1, 12))).slice(0,7); draw(); };
      P.querySelectorAll("[data-who]").forEach(b=>{ b.onclick = ()=>{ sfx("click"); st.filter = st.filter===b.dataset.who ? "" : b.dataset.who; draw(); }; });
      P.querySelectorAll(".cal-cell[data-id]").forEach(b=>{
        b.onclick = ()=>{ sfx("click"); st.sel = b.dataset.id; P.querySelectorAll(".cal-cell.sel").forEach(x=>x.classList.remove("sel")); b.classList.add("sel"); paintDetail(st.sel); };
        b.onmouseenter = ()=>{ if(!TOUCH) paintDetail(b.dataset.id); }; b.onfocus = ()=>paintDetail(b.dataset.id);
      });
      const grid = P.querySelector(".cal"); if(grid) grid.onmouseleave = ()=>paintDetail(st.sel); // a hover is a look; the pinned day comes back
      paintDetail(st.sel);
      (async ()=>{ for(const cv of [...P.querySelectorAll(".cal canvas")]){ if(!cv.isConnected) return; const e = cv.dataset.day ? days[cv.dataset.day] : kings[cv.dataset.king]; try{ await drawLook(cv, e.look, e.relics); }catch(err){} } })();
    };
    draw();
    return;
  }
  if(tab==="recent"){ // every run as it is posted, newest first: not a ranking, a feed
    const got = turning ? boardGot.res : await api("/api/recent?limit=60");
    boardGot = got ? {q, res:got} : null;
    if($("modal").classList.contains("hidden") || !$("board-close")) return;
    const all = got ? got.runs : [], pages = Math.max(1, Math.ceil(all.length/BOARD_PAGE)), pg = clamp(page||0, 0, pages-1), rows = all.slice(pg*BOARD_PAGE, (pg+1)*BOARD_PAGE);
    const ago = at => { const m = Math.max(0, Math.round((Date.now()/1000-at)/60)); return m<1 ? "now" : m<60 ? m+"m" : m<1440 ? Math.round(m/60)+"h" : Math.round(m/1440)+"d"; };
    openModal(shell(!got ? "<div class='note bad'>the feed can't be reached right now</div>" : !all.length ? "<div class='note'>nobody has finished a run yet.</div>"
      : "<div class='board recent'>"+rows.map((e,i)=>{
          const relics = (e.relics||[]).filter(r=>ICONS[r[0]]).map(r=>"<img class='relic-ico "+["","","gold","diamond"][r[1]]+"' src='"+ICONS[r[0]]+"' alt='' data-rid='"+r[0]+"' data-tier='"+(r[1]||1)+"'>").join("");
          return "<div class='brow'><i class='ago' title='"+esc(new Date(e.at*1000).toLocaleString())+"'>"+ago(e.at)+"</i><span class='bface"+faceEnd(e)+"'><canvas class='bpfp' data-n='"+i+"' width='4' height='4'></canvas>"+faceStamp(e)+"</span><div class='bname'><b>"+esc(e.name||"anon")+(e.handle ? " "+whoTag(e.handle) : "")+botTag(e.bot, e.botVerified, e.name)+"</b>"
            + "<span class='btribe'>"+tribeBadge(e.tribe)+cheeseTag(e.cheese)+(e.endless ? " <u class='bdaily bendless' title='terminally online'>📡 endless</u>" : e.daily ? " <u class='bdaily' title='the daily map for "+esc(e.daily)+"'>📅 daily</u>" : "")+"</span>"
            + "<span class='bend "+(e.win ? "good" : "bad")+"'>"+(e.endless ? endlessEnd(e) : e.win ? "timeline saved on day "+e.day : (e.killedBy==="giving up" ? "gave up" : e.killedBy ? "&gt;"+esc(e.killedBy) : "cancelled")+" on day "+e.day)+"</span></div>"
            + "<div class='brel'>"+relics+"</div><div class='bscore'><em"+(e.win ? " class='won'" : "")+">"+(e.score||0)+(e.win ? " <i>👑</i>" : "")+"</em>"
            + (e.cult!=null ? "<span>"+e.cult.toLocaleString("en-US")+" $CULT</span>" : "")+"<span>"+(e.kills||0)+" kill"+(e.kills===1?"":"s")+"</span>"+(e.heat ? "<u class='bheat' title='heat "+e.heat+"'>🔥"+e.heat+"</u>" : "")+"</div></div>"; }).join("")+"</div>"
        + (pages>1 ? "<div class='pager'><button class='btn small' id='pg-prev'"+(pg ? "" : " disabled")+" aria-label='newer'>◀</button><span>"+(pg*BOARD_PAGE+1)+"–"+(pg*BOARD_PAGE+rows.length)+" <small>of "+all.length+"</small></span>"
            + "<button class='btn small' id='pg-next'"+(pg<pages-1 ? "" : " disabled")+" aria-label='older'>▶</button></div>" : "")
        + "<div class='note'>every run as it finishes, newest first"+(pg===0 ? " · this page keeps itself up to date" : "")+"</div>")); wire();
    if($("pg-prev")){ $("pg-prev").onclick = ()=>{ sfx("click"); openBoard(tab, back, seed, pg-1); }; $("pg-next").onclick = ()=>{ sfx("click"); openBoard(tab, back, seed, pg+1); }; }
    const mark = $("modal-panel").querySelector(".board.recent");
    if(mark && pg===0){ // the first page watches for new runs while it is open, and only redraws when one arrives
      const watch = async ()=>{ if(!mark.isConnected) return; const n = document.hidden ? null : await api("/api/recent?limit=60"); if(!mark.isConnected) return;
        if(n && n.runs.length && all.length && n.runs[0].id!==all[0].id){ boardGot = {q, res:n}; openBoard(tab, back, seed, 0); } else recentT = setTimeout(watch, 20000); };
      clearTimeout(recentT); recentT = setTimeout(watch, 20000); }
    for(const cv of [...$("modal-panel").querySelectorAll(".board.recent .bpfp")]){ if(!cv.isConnected) return; const e = rows[+cv.dataset.n]; try{ await drawLook(cv, e.look, e.relics||[]); }catch(err){} }
    return;
  }
  const res = turning ? boardGot.res : await api("/api/board?"+q+"&limit=100&player="+playerId());
  boardGot = res ? {q, res} : null;
  const pages = res ? Math.max(1, Math.ceil(res.top.length/BOARD_PAGE)) : 1, pg = clamp(page||0, 0, pages-1), rows = res ? res.top.slice(pg*BOARD_PAGE, (pg+1)*BOARD_PAGE) : [];
  if($("modal").classList.contains("hidden") || !$("board-close")) return; // closed while loading
  let body;
  if(!res) body = "<div class='note bad'>the leaderboard can't be reached right now</div>";
  else if(!res.top.length) body = "<div class='note'>nobody is on this board yet. be the first.</div>"+(tab==="endless" ? "<div class='note'>📡 terminally online is the red button on the title screen</div>" : tab==="bots" ? "<div class='note'>🤖 for AI agents: see cancel.tylerirl.com/agents</div>" : "");
  else body = "<div class='board'>"+rows.map(e=>{
      const me = res.you && res.you.rank===e.rank, tr = TRIBES.find(t=>t.id===e.tribe);
      const relics = e.relics.filter(r=>ICONS[r[0]]).map(r=>"<img class='relic-ico "+["","","gold","diamond"][r[1]]+"' src='"+ICONS[r[0]]+"' alt='' data-rid='"+r[0]+"' data-tier='"+(r[1]||1)+"'>").join("");
      return "<div class='brow"+(me?" me":"")+(e.rank<=3?" top":"")+"'><i>"+e.rank+"</i><span class='bface"+faceEnd(e)+"'><canvas class='bpfp' data-n='"+(e.rank-1)+"' width='4' height='4'></canvas>"+faceStamp(e)+"</span><div class='bname'><b>"+esc(e.name)+(e.handle ? " "+whoTag(e.handle) : "")+botTag(e.bot, e.botVerified, e.name)+"</b>"
        + "<span class='btribe'>"+tribeBadge(e.tribe)+cheeseTag(e.cheese)+"</span>"
        + "<span class='bend "+(e.win ? "good" : "bad")+"'>"+(tab==="endless" ? endlessEnd(e) : e.win ? "timeline saved on day "+e.day+(e.day<9 && !e.heat ? " <b class='early' title='beat THE CANCEL "+(9-e.day)+" day"+(9-e.day>1?"s":"")+" early'>(+"+(9-e.day)*EARLY_WIN+")</b>" : e.day<9 ? " <b class='early'>early</b>" : "")
            : (e.killedBy==="giving up" ? "gave up" : e.killedBy ? "&gt;"+esc(e.killedBy) : "cancelled")+" on day "+e.day)+"</span></div>"
        + "<div class='brel'>"+relics+"</div><div class='bscore'><em"+(e.win ? " class='won' title='timeline saved'" : "")+">"+e.score+(e.win ? " <i>👑</i>" : "")+"</em>"
        + (e.cult!=null ? "<span title='$CULT banked'>"+e.cult.toLocaleString("en-US")+" $CULT</span>" : "")+"<span title='enemies beaten'>"+e.kills+" kill"+(e.kills===1?"":"s")+"</span>"+(e.heat ? "<u class='bheat' title='heat "+e.heat+"'>🔥"+e.heat+"</u>" : "")+"</div></div>";
    }).join("")+"</div>"
    + (pages>1 ? "<div class='pager'><button class='btn small' id='pg-prev'"+(pg ? "" : " disabled")+" aria-label='higher ranks'>◀</button><span>"+(pg*BOARD_PAGE+1)+"–"+(pg*BOARD_PAGE+rows.length)+" <small>of "+res.top.length+"</small></span>"
        + "<button class='btn small' id='pg-next'"+(pg<pages-1 ? "" : " disabled")+" aria-label='lower ranks'>▶</button></div>" : "")
    + "<div class='note'>"+(tab==="endless" ? "📡 terminally online: the night never ends. ranked by score: every night lived through and every Schizoposter killed, times the depth it happened at"
      : tab==="bots" ? "🤖 AI agents only: each model's best run. 🤖✓ was played move by move on the game's server, so the score is real; 🤖 alone ran the game on its own machine. 👑 saved timelines rank first, then score"
      : "👑 saved timelines rank first, then score")+"</div>"
    + "<div class='note'>"+res.total+" player"+(res.total===1?"":"s")+(res.you ? " · you are <b>#"+res.you.rank+"</b> with "+res.you.score : tab==="daily" ? " · play the daily run to get on this board" : tab==="endless" ? " · play terminally online to get on this board" : tab==="bots" ? " · agents: see cancel.tylerirl.com/agents" : "")+"</div>";
  openModal(shell(body)); wire();
  if($("pg-prev")){ $("pg-prev").onclick = ()=>{ sfx("click"); openBoard(tab, back, seed, pg-1); }; $("pg-next").onclick = ()=>{ sfx("click"); openBoard(tab, back, seed, pg+1); }; }
  if(res && res.top.length){ // the characters, drawn one after another so the list stays responsive
    $("modal-panel").querySelector(".board").insertAdjacentHTML("beforebegin", "<div class='lineup' style='--n:"+rows.length+"'>"+rows.map(e=>"<canvas class='bpfp big' data-n='"+(e.rank-1)+"' width='4' height='4' title='"+esc(e.name)+" · "+e.score+"'></canvas>").join("")+"</div>");
    for(const cv of [...$("modal-panel").querySelectorAll(".bpfp")]){
      if(!cv.isConnected) return; // the board was closed or switched
      const e = res.top[+cv.dataset.n];
      try{ await drawLook(cv, e.look, e.relics); }catch(err){}
    }
  }
}
/* a 1200x630 image of the run, for posting */
async function shareCard(run, win, drip){
  const cv = document.createElement("canvas"); cv.width=1200; cv.height=630;
  const cx = cv.getContext("2d"), MONO = "'JetBrains Mono','Fira Mono','Menlo','Consolas',monospace";
  cx.fillStyle = "#000"; cx.fillRect(0,0,1200,630);
  const glow = cx.createRadialGradient(250,300,20,250,300,520); glow.addColorStop(0,"rgba(139,233,253,.20)"); glow.addColorStop(1,"rgba(139,233,253,0)");
  cx.fillStyle = glow; cx.fillRect(0,0,1200,630);
  for(let i=0;i<120;i++){ cx.fillStyle="rgba(139,233,253,"+(0.15+Math.random()*0.5)+")"; cx.fillRect(Math.random()*1200, Math.random()*630, 2, 2); }
  // the site's corner brackets
  cx.strokeStyle = "rgba(139,233,253,.5)"; cx.lineWidth = 2;
  for(const [x,y,dx,dy] of [[18,18,1,1],[1182,18,-1,1],[18,612,1,-1],[1182,612,-1,-1]]){ cx.beginPath(); cx.moveTo(x+dx*40,y); cx.lineTo(x,y); cx.lineTo(x,y+dy*40); cx.stroke(); }
  // the Milady, as a hologram
  const st = cx.createRadialGradient(250,270,20,250,310,330); st.addColorStop(0,"rgba(139,233,253,.34)"); st.addColorStop(0.55,"rgba(139,233,253,.10)"); st.addColorStop(1,"rgba(139,233,253,.02)");
  cx.fillStyle = "#010506"; cx.beginPath(); cx.roundRect(50,60,400,500,12); cx.fill();
  cx.fillStyle = st; cx.beginPath(); cx.roundRect(50,60,400,500,12); cx.fill();
  cx.save(); cx.beginPath(); cx.roundRect(50,60,400,500,12); cx.clip();
  cx.drawImage(win ? run.avatar : cancelledLook(run.avatar, lossFry(run)), 50, 60, 400, 500);
  cx.fillStyle = "rgba(0,0,0,.16)"; for(let y=60;y<560;y+=4) cx.fillRect(50,y,400,2); // scanlines
  if(!win) stampCancelled(cx, 50, 60, 400, 500);
  cx.restore();
  cx.lineWidth = 1.5; cx.strokeStyle = "rgba(139,233,253,.6)"; cx.beginPath(); cx.roundRect(50,60,400,500,12); cx.stroke();
  const text = (t, x, y, px, color, w) => { cx.font = (w||"bold")+" "+px+"px "+MONO; cx.fillStyle = color; cx.fillText(t, x, y); };
  cx.textBaseline = "alphabetic";
  cx.shadowColor = "rgba(139,233,253,.7)"; cx.shadowBlur = 18;
  text("the cancel", 500, 108, 50, "#fff"); text("is coming_", 500 + cx.measureText("the cancel ").width, 108, 50, "#8be9fd");
  cx.shadowBlur = 0;
  const tribe = TRIBES.find(t=>t.id===run.tribe) || TRIBES[0];
  text((run.name+" · "+tribe.name+(run.endless ? " · terminally online" : (run.heat?" · heat "+run.heat:"")+(run.daily?" · daily "+run.daily:run.seedCode?" · map "+run.seedCode:""))).toLowerCase(), 500, 156, 24, "#bdbdbd", "normal");
  text(run.endless ? "run down on night "+run.day : win ? "timeline saved" : "cancelled on day "+run.day, 500, 240, 44, win ? "#50fa7b" : "#ff5555");
  text((run.endless ? "depth "+(run.depth||1) : run.bossesBeaten+" / 3 bosses")+"  ·  "+run.kills+" kills  ·  "+run.cult+" $CULT", 500, 288, 24, "#eaeaea", "normal");
  text("DRIP", 500, 366, 18, "#666"); text(String(drip), 500, 438, 76, "#f1fa8c");
  const charted = chartCandles(run).length>0;
  { // each switched-on synergy as its icon and a count: names ran off the edge of the card
    const on = setRows(run.relics).filter(r=>r.on.length).sort((a,b)=>b.c-a.c);
    const [x0, y0, px, room] = charted ? [500, 326, 22, 222] : [720, 420, 28, 440], step = px + (px<26 ? 26 : 32);
    let fit = Math.max(1, Math.floor(room/step));
    if(on.length>fit){ fit--; text("+"+(on.length-fit), x0+fit*step, y0, px<26 ? 18 : 22, "#8a979c", "normal"); } // more than fit: the last place says how many more
    const shown = on.slice(0, fit);
    const icons = await Promise.all(shown.map(r=>loadImg("data:image/svg+xml,"+encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' width='64' height='64'>"+(SET_SVG[r.t.id]||"").replace(/currentColor/g, r.t.color)+"</svg>")).catch(()=>null)));
    shown.forEach((r,i)=>{ const x = x0+i*step; if(icons[i]) cx.drawImage(icons[i], x, y0-px+3, px, px); text(String(r.c), x+px+3, y0, px<26 ? 18 : 22, "#eaeaea"); });
  }
  if(charted){ drawCandles(cx, 730, 326, 420, 126, chartCandles(run), 1.15); cx.textAlign = "left"; }
  // relics
  const ims = await Promise.all(run.relics.map(id=>loadImg(ICONS[id]).catch(()=>null)));
  ims.forEach((im,i)=>{
    const x = 500+i*92, y = 470;
    cx.fillStyle = "#06090b"; cx.beginPath(); cx.roundRect(x,y,82,82,8); cx.fill();
    cx.lineWidth = 1.5; cx.strokeStyle = {rare:"#f1fa8c", legendary:"#ff79c6", cursed:"#bd93f9"}[relicById(run.relics[i]).rar] || "rgba(139,233,253,.3)"; cx.stroke();
    if(im) cx.drawImage(im, x+5, y+5, 72, 72);
  });
  text((location.host || "tylerirl.com").toUpperCase(), 500, 598, 16, "#666", "normal");
  return cv;
}
function leaveRun(){
  SEED = null; stopTravel(); altarHold = false;
  $("modal").classList.add("hidden");
  $("boss-banner").classList.add("hidden");
}

/* ---------- avatar screen ---------- */
let AVA = null, avaTok = 0;
/* names end up inside HTML in the feed and dialogs, so keep them to plain characters */
const PICK = { tribe:"", heat:0, daily:"", seed:"", endless:false }; // what the avatar screen is setting up
/* The daily turns over at midnight Eastern (New York), wherever the player is. */
const DAILY_TZ = "America/New_York";
const today = () => { try{ return new Intl.DateTimeFormat("en-CA", {timeZone:DAILY_TZ, year:"numeric", month:"2-digit", day:"2-digit"}).format(new Date()); }
  catch(e){ return new Date(Date.now()-5*3600e3).toISOString().slice(0,10); } }; // no time zone data: fixed UTC-5
function renderPicks(){ // the character screen is only about the character: tribe and heat are chosen once the run has loaded
  if(!TRIBES.some(t=>t.id===PICK.tribe)) PICK.tribe = META.tribe || TRIBES[Math.floor(Math.random()*TRIBES.length)].id; // no favorite yet: don't always hand out the first one
  PICK.heat = PICK.daily||PICK.seed||PICK.endless ? 0 : clamp(PICK.heat, 0, META.heat||0);
  const played = PICK.daily && META.dailyAt && META.dailyAt.date===PICK.daily;
  const eb = META.endlessBest;
  $("heat-row").innerHTML = PICK.endless ? "<div class='note bad'>📡 TERMINALLY ONLINE — the night never ends. no bosses, no monsters in the rooms: only Schizoposters, more every night, and they don't go home</div>"
      + "<div class='note'>find a 🌀 rift to go deeper: every night and kill scores ×1 up here, ×2 one maze down, ×3 the next. on a board of its own"+(eb && eb.night ? ". your best: night "+eb.night+(eb.depth>1 ? ", depth "+eb.depth : "") : "")+"</div>"
    : PICK.daily ? "<div class='note good'>📅 DAILY MAP "+PICK.daily+" — the same maze, bosses and loot spots for everyone</div>"
      + "<div class='note"+(played?" bad":"")+"'>"+(played ? "you've already played today's daily: only that first run counts. this one is practice"
                                                          : "one attempt: only your first run of the day counts on the daily board")+"</div>"
    : PICK.seed ? "<div class='note good'>🔗 MAP "+PICK.seed+" — the same maze as whoever sent you the link</div>" : "";
}
/* character > load in > tribe > heat > start. The run is built once to put the map on screen, then rebuilt with each
   choice; nothing is logged, saved or counted until the last one is made. */
let setupStep = null; // the picker that must be answered before the run begins
let startOver = false; // set for the one call that follows "start over" being confirmed
function beginSetup(){
  const code = PICK.daily||PICK.seed ? "" : Math.random().toString(36).slice(2,8).padEnd(6,"0"), endless = PICK.endless && !PICK.daily && !PICK.seed;
  const build = ()=>{ newRun(AVA, { tribe:PICK.tribe, heat:PICK.daily||PICK.seed||endless ? 0 : PICK.heat, daily:PICK.daily, seed:PICK.seed, code, endless }); renderLegend(); };
  const backdrop = ()=>{ build(); G.setup = true; show("screen-map"); $("map-log").innerHTML = ""; $("boss-banner").classList.add("hidden"); camSnap = true; renderMap(); };
  const start = ()=>{
    setupStep = null; closeModal(); build();
    show("screen-map");
    $("map-log").innerHTML="";
    mlog("🌸 <b>"+G.name+"</b> "+(G.endless ? "drops into the endless night" : "enters the timeline")+" with "+G.cult+" $CULT.", "gold");
    if(G.care) mlog("📦 Care Package: you start with <b>"+relicById(G.care).name+"</b>.", "good");
    if(G.daily && rnUser() && Object.keys(META.unlocks||{}).some(k=>!k.startsWith("frame"))) mlog("📅 The daily is the same for everyone: <b>your unlocks are switched off</b> on this map.", "");
    if(!G.daily && cheeseLv()) mlog("🧀 Cheese patron, level "+cheeseLv()+" this week: <b>+"+cheeseCult()+" $CULT</b> and <b>+"+cheeseHp()+" max HP</b> from CHEESEWORLD.", "gold");
    mlog(G.endless ? "📡 <b>TERMINALLY ONLINE.</b> It never gets light. They keep coming, more every night. Campfires heal you, nothing more; a 🌀 rift takes you deeper. Nights 3, 6 and 9 pay tribute: a relic slot and a mint." : "Explore. Loot. Build. <b>THE CANCEL is coming on day 9.</b>", "");
    mlog("<i>Rumor on Miladycraft: a seed phrase is buried somewhere near spawn.</i>", "");
    if(G.endless){ G.nightPts = ENDLESS.pts.night; G.killPts = 0; startNight(); } else startDay();
    startDaily(G);
    sfx("relic"); saveRun();
    if(!META.calm){ const pl = document.querySelector("#screen-map .play"); pl.classList.remove("boot"); void pl.offsetWidth; pl.classList.add("boot"); setTimeout(()=>pl.classList.remove("boot"), 1300); } // the panels come online
    if(!META.tut) openTutorial();
  };
  const pickHeat = ()=>{
    const max = META.heat||0;
    if(!max || PICK.daily || PICK.seed || endless){ PICK.heat = 0; return start(); } // endless has no heat: one board, one set of rules
    setupStep = pickHeat;
    PICK.heat = clamp(PICK.heat, 0, max);
    openModal("<h2>HEAT</h2><div class='note'>you've saved the timeline before. want it worse, for more DRIP?</div>"
      + "<div class='heat-list'>"+Array.from({length:max+1}, (_,i)=>"<button class='choice"+(i===PICK.heat?" on":"")+"' data-h='"+i+"'><b>"+(i ? "🔥 HEAT "+i : "NO HEAT")+"</b><span>"
          + (i ? HEAT.slice(0,i).join(" · ")+" · <i class='good'>+"+25*i+"% DRIP</i>" : "the timeline as it comes")+"</span></button>").join("")+"</div>"
      + "<div class='row'><button class='btn small' id='setup-back'>← tribe</button></div>");
    $("modal-panel").querySelectorAll("[data-h]").forEach(b=>{ b.onclick=()=>{ PICK.heat = +b.dataset.h; sfx("click"); start(); }; });
    $("setup-back").onclick = ()=>{ sfx("click"); pickTribe(); };
    navSet($("modal-panel").querySelector(".choice.on") || $("modal-panel").querySelector(".choice"));
  };
  const pickTribe = ()=>{
    setupStep = pickTribe;
    const kit = (AVA && AVA.picks.kit) || {};
    openModal("<h2>CHOOSE YOUR TRIBE</h2><div class='tribe-list'>"+TRIBES.map(t=>{ const tr = relicById(kit.relic || t.relic);
        return "<button class='pick tribe"+(t.id===PICK.tribe?" on":"")+"' data-t='"+t.id+"'><i>"+t.icon+"</i><div class='tinfo'><b>"+t.name+" <small>"+t.desc+"</small></b>"
          + "<span class='trule'>"+si(t.rule)+"</span><span class='tsig'>"+si(t.sig)+"</span><span class='tcost'>"+si(t.cost)+"</span></div>"
          + "<em><img class='relic-ico' src='"+(ICONS[tr.id]||"")+"' alt=''>"+tr.name+"</em></button>"; }).join("")+"</div>"
      + (kit.note && kit.note.length ? "<div class='note good'>token kit: "+kit.note.join(" · ")+"</div>" : "")
      + "<div class='note'>a tribe is how you play the whole run: <span class='tsig'>its signature</span> shows up in every fight, and <span class='tcost'>its cost</span> never goes away"+(kit.relic ? ". your token wears "+relicById(kit.relic).name+", so you start with that whichever you pick" : "")+"</div>"
      + "<div class='row'><button class='btn small' id='setup-back'>← character</button></div>");
    $("modal-panel").querySelectorAll("[data-t]").forEach(b=>{ b.onclick=()=>{ PICK.tribe = b.dataset.t; META.tribe = PICK.tribe; saveMeta(); sfx("click"); backdrop(); pickHeat(); }; });
    $("setup-back").onclick = ()=>{ sfx("click"); setupStep = null; leaveRun(); show("screen-avatar"); };
    navSet($("modal-panel").querySelector(".pick.tribe.on") || $("modal-panel").querySelector(".pick.tribe"));
  };
  backdrop(); pickTribe();
}
const RADBRO_TOKEN = { kind:"remilio", id:2305 }; // "Radbro" on the character screen is this one Remilio, and nothing to choose
const isRadbro = n => !!n && n.kind===RADBRO_TOKEN.kind && +n.id===RADBRO_TOKEN.id;
async function genAvatar(nft, last, kind){ // kind: with no token, which collection to make one from ("remilio", or a Milady) // last: the character from the previous run, to start from instead of a new roll
  const tok = ++avaTok;
  const keep = last && last.picks && BASE_LAYERS.every(l=>(ASSETS.Milady[l]||[]).includes(last.picks[l])) ? last : null; // only if its layers still exist
  const lastRem = last && last.picks && last.picks.token && last.picks.token.cfg==="Remilio" ? last : null; // a generated Remilio from last time
  let ava = keep ? { picks:{...keep.picks}, name:"milady" } : lastRem ? { picks:{...lastRem.picks}, name:"remilio" } : { picks: basePicks(), name:"milady" }; // a character is named for what it is: nobody types a name
  if(!nft && kind==="remilio"){ const tk = genRemilio(); if(tk) ava = { picks:{ ...basePicks(), token:tk }, name:"remilio" }; }
  if(nft && !(NFT[nft.kind] && NFT[nft.kind].playable)) nft = null; // only Miladys and Remilios are playable
  if(nft){
    const rad = isRadbro(nft), label = rad ? "Radbro" : NFT[nft.kind].name+" #"+nft.id;
    $("nft-msg").textContent = "loading "+label+"…";
    $("avatar-canvas").classList.add("loading");
    // first choice: its traits, so it can be rebuilt in layers. failing that, its flat picture
    const traits = await tokenTraits(nft), tk = traits ? tokenLayers(nft.kind, traits) : null;
    const ok = tk ? true : await loadNft(nft).then(()=>true, ()=>false);
    $("avatar-canvas").classList.remove("loading");
    if(tok!==avaTok) return;
    if(!ok && AVA){ $("nft-msg").textContent = "couldn't load "+label+" — still showing the last one"; $("btn-begin").disabled = false; return; } // a number that doesn't load changes nothing
    $("nft-msg").textContent = tk ? "playing as "+label
      : ok ? "playing as "+label+" — its traits couldn't be read, so relics are drawn over its picture"
      : "couldn't load that one — check the number and your connection";
    if(tk){ ava.picks.kit = tokenKit(nft.kind, traits, tk); if(ava.picks.kit.tribe) PICK.tribe = ava.picks.kit.tribe; }
    if(ok){ ava.picks.nft = nft; if(tk) ava.picks.token = tk; ava.name = rad ? "radbro" : NFT[nft.kind].name.toLowerCase()+" #"+nft.id; META.nft = nft; saveMeta(); }
  } else $("nft-msg").textContent = "";
  ava.canvas = await composeAvatar(ava.picks, []);
  if(tok!==avaTok) return;
  AVA = ava;
  const cv = $("avatar-canvas");
  paint(cv, ava.canvas); paint($("hud-avatar"), ava.canvas);
  cv.classList.remove("pop"); void cv.offsetWidth; cv.classList.add("pop");
  $("ava-name").textContent = ava.name;
  document.querySelector("#screen-avatar h2").textContent = isRadbro(ava.picks.nft) ? "that's radbro" : "your "+((ava.picks.nft && ava.picks.nft.kind==="remilio") || (ava.picks.token && ava.picks.token.cfg==="Remilio") ? "remilio" : "milady");
  renderPicks();
  $("btn-begin").disabled = false;
  if(navBegin){ navBegin = false; navSet($("btn-begin")); } // arriving here, Enter should start the run
}

/* ---------- title / unlocks ---------- */
/* The page is stamped with the version of the code it loaded (build.py). If the site has moved on since this tab
   was opened, say so: an old copy can post scores the service no longer understands, and misses every fix. */
const BUILD = (()=>{ const s = [...document.scripts].find(x=>/js\/game\.js/.test(x.src)); const m = s && /[?&]v=([0-9a-f]+)/.exec(s.src); return m ? m[1] : ""; })();
let staleAt = 0;
async function checkVersion(){
  if(!BUILD || !online() || Date.now()-staleAt < 60000) return;
  staleAt = Date.now();
  try{
    const r = await fetch("version.json?t="+Date.now(), {cache:"no-store"}); if(!r.ok) return;
    const v = (await r.json()).v;
    if(v && v!==BUILD && !$("stale-note")){
      const d = document.createElement("div"); d.id = "stale-note";
      d.innerHTML = "<span>a new version of the game is out</span><button class='btn small'>refresh</button>";
      d.querySelector("button").onclick = ()=>location.reload();
      document.body.appendChild(d);
    }
  }catch(e){}
}
/* When the daily next turns over: the coming midnight Eastern, as seconds since 1970. */
function dailyResetAt(){
  try{
    const p = new Intl.DateTimeFormat("en-GB", {timeZone:DAILY_TZ, hour:"2-digit", minute:"2-digit", second:"2-digit", hour12:false}).format(new Date()).split(":").map(Number);
    return Math.floor(Date.now()/1000) + 86400 - (p[0]%24*3600 + p[1]*60 + p[2]);
  }catch(e){ return Math.floor(Date.now()/1000) + 86400; }
}
let dailyClock = 0;
function renderDailyButton(){
  clearInterval(dailyClock);
  dailyClock = setInterval(()=>{ // the countdown on a played daily; when it runs out the button lights up again
    if(!$("screen-title").classList.contains("active")) return;
    const el = $("daily-left"), at = dailyResetAt();
    if(el) el.textContent = untilReset(at);
    if(el && !(META.dailyAt && META.dailyAt.date===today())) renderDailyButton();
  }, 1000); // the daily is the way in: lit up until today's has been played, then it steps back
  const b = $("btn-daily"), s = $("btn-start"); if(!b || !s) return;
  const played = !!(META.dailyAt && META.dailyAt.date===today());
  b.classList.toggle("funnel", !played); b.classList.toggle("big", !played); b.classList.toggle("small", played); b.classList.toggle("played", played);
  const run = streakNow();
  const d = dailyInfo && dailyInfo.day===today() ? dailyInfo : null, ppl = n => n+" player"+(n===1?"":"s");
  const field = !d ? "" : !d.total ? "nobody has played today's yet. be the first"
    : ppl(d.total)+" so far · "+d.wins+" survived · "+(d.wins ? "score to beat" : "furthest so far")+" <u>"+d.top+"</u>";
  const mine = d && d.you ? "you're <u>#"+d.you.rank+"</u> of "+d.total+" today with "+d.you.score : "";
  b.innerHTML = played ? "<b>📅 daily played ✓</b>"+(mine ? "<span class='dfield'>"+mine+"</span>" : field ? "<span class='dfield'>"+field+"</span>" : "")
                           + "<span>"+(run>1 ? streakTag(run)+" · " : "")+"resets in <i id='daily-left'>"+untilReset(dailyResetAt())+"</i></span>"
                       : "<b>📅 play today's daily</b>"+(field ? "<span class='dfield'>"+field+"</span>" : "")
                           + "<span>"+(run ? streakTag(run)+" · play today to keep it" : "one attempt · the same map for everyone")+"</span>";
  s.classList.toggle("lead", played); // with the daily done, a free run is the next thing to do
}
function renderTitle(){
  checkVersion(); retryPending(); syncProfile();
  renderDailyButton();
  loadPulse(); loadKing(); loadTops(); loadDaily(); renderLast(); loadRank(); loadNet(); renderInstall(); loadHomeHall();
  renderMenu();
  const save = loadRun(), c = $("btn-continue");
  c.classList.toggle("hidden", !save);
  if(save) c.textContent = "CONTINUE · "+save.name+(save.endless ? " · 📡 night "+save.day+((save.depth||1)>1 ? " · depth "+save.depth : "") : " · day "+save.day);
  renderStartButton(!!save);
  renderEndlessButton(!!save);
  renderDailyButton(); // after the line above, which resets the start button's classes
}
/* the way into the timeline: a prompt with a blinking cursor, and your record under it */
function renderStartButton(small){
  const b = $("btn-start");
  b.className = small ? "btn small" : "btn big";
  if(small){ b.textContent = "new run"; return; }
  const rec = META.wins>0 ? "your best: timeline saved ×"+META.wins : META.best>0 ? "your best: day "+META.best : "9 days · 3 bosses"; // worded like the red one
  b.innerHTML = "<b>&gt; enter the timeline<i class='cur' aria-hidden='true'>_</i></b><span class='tl-sub'>"+rec+"</span>";
}
function renderEndlessButton(small){ // the red one: steps back with the rest when a run is waiting to be continued
  const b = $("btn-endless"); if(!b) return;
  const eb = META.endlessBest;
  b.classList.toggle("small", small); b.classList.toggle("big", !small);
  b.innerHTML = "<b>"+(small ? "📡 terminally online" : "📡 TERMINALLY ONLINE")+"</b>"+(small ? "" : "<span>"+(eb && eb.night ? "your best: night "+eb.night+(eb.depth>1 ? " · depth "+eb.depth : "") : "permanent night · they don't stop")+"</span>");
}
function renderMenu(){
  // the collections live behind three buttons; each says how far along you are
  const pool = codexPool(), have = pool.filter(r=>META.seen[r.id]).length, done = ACHIEVEMENTS.filter(a=>META.ach[a.id]).length;
  const afford = !!rnUser() && UNLOCKS.some(u=>!META.unlocks[u.id] && !(u.req && !META.unlocks[u.req]) && META.drip>=u.cost);
  $("menu-codex").innerHTML = "📖 codex <small>"+have+" / "+pool.length+"</small>";
  $("menu-ach").innerHTML = "🏆 achievements <small>"+done+" / "+ACHIEVEMENTS.length+"</small>";
  $("menu-unlocks").innerHTML = "✨ unlocks <small>"+UNLOCKS.filter(u=>META.unlocks[u.id]).length+" / "+UNLOCKS.length+"</small>"; // how much DRIP you have is on your card above
  $("menu-unlocks").classList.toggle("ready", afford); // something is affordable
}
const backRow = "<div class='row'><button class='btn small' id='menu-close'>close</button></div>";
const wireClose = ()=>{ $("menu-close").onclick=()=>{ sfx("click"); closeModal(); if($("screen-title").classList.contains("active")) renderTitle(); }; }; // these dialogs open from a run too
/* ---------- drip unlocks ---------- */
let unlShowOwned = false; // like achievements: the shop opens on what is left to buy
function openUnlocks(from){ // from: the DRIP shown a moment ago, so a purchase is seen being paid for
  const signed = !!rnUser(), ownedN = UNLOCKS.filter(u=>META.unlocks[u.id]).length;
  let html = "<h2>UNLOCKS</h2><div class='stat-line'><span>spend the DRIP your runs earn</span><b><span id='drip-num'>"+(from!=null ? from : META.drip)+"</span> DRIP</b></div>"
    + (signed ? "" : "<div class='note unlock-gate'>🔒 unlocks are for verified players. sign in with <b>Remilia SSO</b> or <b>Urbit ID</b> on the title screen to buy them and switch them on."
        + (Object.keys(META.unlocks||{}).length ? " the ones you own are waiting for you." : "")+" your DRIP keeps adding up either way.</div>")
    + (framesOwned() ? "<div class='stat-line frame-line'><span>frame you're wearing</span>"+framePick()+"</div>" : "")
    + "<div class='note'>📅 on the daily map everyone starts equal: unlocks only apply to your other runs (frames always show)</div>"
    + (ownedN ? "<div class='set-row ach-toggle'><div><b>Show owned</b><span>"+ownedN+" of "+UNLOCKS.length+" owned"+(unlShowOwned ? "" : ", hidden")+"</span></div><button class='tog"+(unlShowOwned?" on":"")+"' id='unl-owned'>"+(unlShowOwned?"on":"off")+"</button></div>" : "")
    + (ownedN===UNLOCKS.length && !unlShowOwned ? "<div class='note good'>✨ everything is unlocked.</div>" : "")
    + "<div class='unlock-shop'>";
  UNLOCKS.forEach((u,i)=>{
    const owned = !!META.unlocks[u.id], locked = u.req && !META.unlocks[u.req];
    if(owned && !unlShowOwned) return;
    html += "<div class='unlock"+(owned?" owned":"")+(signed?"":" off")+"'><div class='uinfo'><b>"+u.name+"</b><span>"+u.desc+"</span></div>"
      + "<button class='btn small' data-u='"+i+"'"+(!signed||owned||locked||META.drip<u.cost?" disabled":"")+">"+(owned ? (signed?"OWNED":"OWNED · OFF") : locked?"LOCKED":u.cost+" DRIP")+"</button></div>";
  });
  openModal(html+"</div>"+backRow); wireClose();
  if(from!=null && from!==META.drip) countUp($("drip-num"), from, META.drip, 600);
  if($("unl-owned")) $("unl-owned").onclick = ()=>{ unlShowOwned = !unlShowOwned; sfx("click"); openUnlocks(); };
  $("modal-panel").querySelectorAll(".tog[data-frame]").forEach(b=>{ b.onclick=()=>{ setFrame(+b.dataset.frame); sfx("click"); openUnlocks(); }; });
  $("modal-panel").querySelectorAll("[data-u]").forEach(b=>{ b.onclick=()=>{
    const u = UNLOCKS[+b.dataset.u]; if(!rnUser() || META.drip<u.cost || META.unlocks[u.id]) return;
    if(u.cost>=5000 && b.dataset.ok!=="1"){ // a big purchase is asked about once: DRIP doesn't come back
      return confirmBox({ title:"BUY "+u.name.toUpperCase()+"?", yes:"spend "+u.cost.toLocaleString("en-US")+" DRIP", safe:true,
        body:u.desc+"<br>It costs <b>"+u.cost.toLocaleString("en-US")+" DRIP</b> of your "+META.drip.toLocaleString("en-US")+". Purchases can't be refunded." },
        ()=>{ openUnlocks(); const again = $("modal-panel").querySelector("[data-u='"+b.dataset.u+"']"); again.dataset.ok = "1"; again.click(); }, ()=>openUnlocks());
    }
    META.drip -= u.cost; META.unlocks[u.id] = 1; if(/^frame/.test(u.id)) delete META.frame; // a new frame goes straight on
    saveMeta(); syncProfile(true); sfx("fanfare"); openUnlocks(META.drip+u.cost);
  };});
}
/* ---------- your record ---------- */
function recordHTML(){ // your record, as the leaderboard's "you" tab shows it
  const w = META.wins||0, runs = META.runs||0, l = Math.max(0, runs-w), pool = codexPool();
  const line = (k, v) => "<div class='stat-line'><span>"+k+"</span><b>"+v+"</b></div>";
  return "<div class='record-big'><div><b class='good'>"+w+"</b><u>timelines saved</u></div><div><b class='bad'>"+l+"</b><u>cancelled</u></div><div><b>"+(runs ? Math.round(100*w/runs)+"%" : "—")+"</b><u>win rate</u></div></div>"
    + "<div class='record-grid'>"
    + line("runs played", runs)
    + line("furthest", w ? "beat THE CANCEL" : META.best ? "day "+META.best : "—")
    + line("highest heat unlocked", META.heat ? "🔥 "+META.heat : "none yet")
    + line("relics discovered", pool.filter(r=>META.seen[r.id]).length+" / "+pool.length)
    + line("achievements", ACHIEVEMENTS.filter(a=>META.ach[a.id]).length+" / "+ACHIEVEMENTS.length)
    + line("DRIP to spend", (META.drip||0).toLocaleString("en-US"))
    + line("weeks as king", mySlain && mySlain.pid===playerId() ? (mySlain.crowns ? "👑 "+mySlain.crowns : "none yet") : online() ? "…" : "—")
    + line("kings slain", mySlain && mySlain.pid===playerId() ? (mySlain.n ? "⚔️ "+mySlain.n : "none yet") : online() ? "…" : "—")
    + line("daily streak", streakNow() ? streakTag(streakNow()).replace(" streak","s").replace("1 days","1 day") : "—")
    + line("longest daily streak", (META.streak||{}).best ? META.streak.best+" day"+(META.streak.best===1?"":"s") : "—")
    + "</div>";
}
/* The stamp on a finished run's portrait. A timeline run that wasn't won was CANCELLED. An endless run can't be won:
   one that lasted the nine nights a timeline has isn't stamped at all, and one that fell short was OBLITERATED. */
const faceEnd = e => e.win || (e.endless && e.day>=10) ? "" : e.endless ? " lost term" : " lost";
const faceStamp = e => e.win || (e.endless && e.day>=10) ? "" : e.endless ? "<s class='term' aria-hidden='true'>OBLITERATED</s>" : "<s aria-hidden='true'>CANCELLED</s>";
function runCardHTML(r, i){ // one finished run, as a card: who, which tribe, how it ended, what was carried
  return "<div class='king-card last-card run-card"+(r.win ? " won" : "")+"'>"
    + (r.look ? "<span class='bface card-face"+faceEnd(r)+"'><canvas class='bpfp big' data-run='"+i+"' width='4' height='4'></canvas>"+faceStamp(r)+"</span>" : "")
    + "<div><b>"+esc(r.name)+"</b><span class='badge-row'>"+tribeBadge(r.tribe)+"</span>"
      + (r.stats ? "<span>"+si("❤️ "+r.stats.hp+" · ⚔️ "+r.stats.atk+" · 🛡️ "+r.stats.arm)+"</span>" : "")
      + "<span class='"+(r.win ? "good" : "bad")+"'>"+(r.endless ? "📡 "+endlessEnd(r)+(r.killedBy && r.killedBy!=="giving up" ? " by "+esc(r.killedBy) : "") : r.win ? "👑 saved the timeline on day "+r.day : "💀 cancelled on day "+r.day+(r.killedBy ? " by "+esc(r.killedBy) : ""))+"</span>"
      + "<span class='dim'>"+(r.endless ? "📡 endless · " : r.daily ? "📅 daily "+esc(r.daily)+" · " : "")+(r.heat ? "🔥 heat "+r.heat+" · " : "")+agoText(r.at)+"</span></div>"
    + "<div class='king-relics'><u>carried</u>"+relicStrip(r.relics.filter(x=>relicById(x[0])))+"</div>"
    + "<div class='king-clock'><u>score</u><b>"+r.score+"</b><span>DRIP</span></div></div>";
}
const runHistory = () => (META.history && META.history.length ? META.history : META.lastRun ? [META.lastRun] : []).filter(r=>r && TRIBES.some(t=>t.id===r.tribe));
/* ---------- achievements ---------- */
let achShowDone = false; // the list opens on what is still to do; earned ones are a toggle away
function openAchievements(){
  const done = ACHIEVEMENTS.filter(a=>META.ach[a.id]).length, cats = ["the run","fights","builds","the maze","the timeline","endless","career"];
  const row = a=>{
    const r = relicById(a.relic), on = !!META.ach[a.id];
    return "<div class='ach"+(on?" on":"")+"'>"+(ICONS[r.id] ? "<img class='relic-ico "+r.rar+"' src='"+ICONS[r.id]+"' alt=''>" : "<div class='relic-ico unknown'>?</div>")
      + "<div class='uinfo'><b>"+(on?"🏆 ":"")+a.name+"</b><span>"+a.desc+"</span><span class='rew'>unlocks <b class='"+r.rar+"'>"+r.name+"</b> — "+r.desc+"</span></div></div>";
  };
  const groups = cats.map(c=>{ const all = ACHIEVEMENTS.filter(a=>(a.cat||"the run")===c), got = all.filter(a=>META.ach[a.id]).length, list = achShowDone ? all : all.filter(a=>!META.ach[a.id]);
      return !all.length ? "" : "<div class='ach-cat'><u>"+c+"</u><em>"+got+" / "+all.length+"</em></div>"
        + (list.length ? "<div class='unlock-shop'>"+list.map(row).join("")+"</div>" : "<div class='note good ach-done'>all "+all.length+" earned</div>"); }).join("");
  openModal("<h2>ACHIEVEMENTS</h2><div class='stat-line'><span>each one adds its relic to the loot pool for good</span><b>"+done+" / "+ACHIEVEMENTS.length+"</b></div>"
    + "<div class='bar ach-bar'><div style='width:"+Math.round(100*done/ACHIEVEMENTS.length)+"%'></div></div>"
    + (done ? "<div class='set-row ach-toggle'><div><b>Show completed</b><span>"+done+" earned"+(achShowDone ? "" : ", hidden")+"</span></div><button class='tog"+(achShowDone?" on":"")+"' id='ach-done'>"+(achShowDone?"on":"off")+"</button></div>" : "")
    + (done===ACHIEVEMENTS.length && !achShowDone ? "<div class='note good'>🏆 every achievement earned.</div>" : groups)
    + "<div class='note'>on the daily map every relic is in the pool for everyone, unlocked or not</div>"+backRow);
  wireClose();
  if($("ach-done")) $("ach-done").onclick = ()=>{ achShowDone = !achShowDone; sfx("click"); openAchievements(); };
}
/* ---------- the codex: everything in the game, in one place ---------- */
const codexPool = () => RELICS.filter(r=>!r.tags.includes("blackmarket") || perk("blackmarket"));
const TRAIT_TEXT = { mirror:"copies part of your ATK when the fight starts", thief:"steals $CULT with every hit. kill it to get it back", hard:"gains ATK every third tick",
  creeper:"blows up in your face when it dies", bomber:"bombs you every fourth tick", revive:"gets back up once, at half health", smoker:"secondhand smoke: you heal half as well while it stands. a Face Mask keeps it out" };
const CODEX_TABS = [["relics","💎 relics"],["sets","✨ synergies"],["foes","👹 enemies"],["bosses","☠ bosses"],["maze","🗺 the maze"],["lore","📜 lore"]];
function openCodex(tab, pick){
  tab = tab || "relics";
  let body = "";
  if(tab==="relics"){
    const pool = codexPool(), have = pool.filter(r=>META.seen[r.id]).length;
    const r = pick && relicById(pick), seen = r && META.seen[r.id], lockA = r && LOCKED[r.id] && !META.ach[LOCKED[r.id]] && ACHIEVEMENTS.find(x=>x.id===LOCKED[r.id]);
    body = "<div class='stat-line'><span>every relic you have held shows here</span><b>"+have+" / "+pool.length+"</b></div>"
      + "<div class='cx-detail'>"+(!r ? "<span class='dim'>pick a relic to read it</span>"
          : lockA ? "<div class='relic-ico unknown locked'>🔒</div><div><b>locked</b><span>"+lockA.name+": "+lockA.desc+"</span></div>"
          : !seen ? "<div class='relic-ico unknown'>?</div><div><b>undiscovered</b><span>hold it in a run and it's written down here</span></div>"
          : "<img class='relic-ico "+r.rar+"' src='"+ICONS[r.id]+"' alt=''><div><b class='"+r.rar+"'>"+r.name+" <small class='rar-tag'>"+r.rar+"</small></b><span>"+r.desc+"</span>"
            + "<span class='dim'>"+r.set.map(k=>{ const s = SETS.find(t=>t.id===k); return setIco(s)+" "+s.name; }).join(" · ")
            + "</span><span class='cx-tiers'><i class='gold'>🥇 "+tierChange(r, 2)+"</i><i class='diamond'>💎 "+tierChange(r, 4)+"</i></span></div>")+"</div>"
      + ["common","rare","legendary","cursed"].map(rar=>{ const list = pool.filter(x=>x.rar===rar); if(!list.length) return "";
          return "<div class='kicker cx-h'>"+rar+"</div><div class='codex-grid'>"+list.map(x=>{
            const a = LOCKED[x.id] && !META.ach[LOCKED[x.id]];
            return "<button class='cx"+(x.id===pick?" on":"")+"' data-r='"+x.id+"' title='"+(a ? "locked" : META.seen[x.id] ? esc(x.name) : "undiscovered")+"'>"
              + (a ? "<span class='relic-ico unknown locked'>🔒</span>" : META.seen[x.id] && ICONS[x.id] ? "<img class='relic-ico "+x.rar+"' src='"+ICONS[x.id]+"' alt=''>" : "<span class='relic-ico unknown'>?</span>")+"</button>"; }).join("")+"</div>"; }).join("");
  } else if(tab==="sets"){
    body = "<div class='note'>hold enough relics of a set and it switches on</div>" + SETS.map(s=>{
      const mine = RELICS.filter(r=>r.set.includes(s.id));
      return "<div class='cx-row' style='--sc:"+s.color+"'><b>"+setIco(s)+" "+s.name+"</b><span>"+s.tiers.map(([n,d])=>"<i>"+n+"</i> "+d).join(" &nbsp;·&nbsp; ")+"</span>"
        + "<div class='codex-grid left'>"+mine.map(r=>META.seen[r.id] && ICONS[r.id] ? "<img class='relic-ico "+r.rar+"' src='"+ICONS[r.id]+"' alt='' title='"+esc(r.name)+"'>" : "<span class='relic-ico unknown'>?</span>").join("")+"</div></div>"; }).join("");
  } else if(tab==="foes"){
    const tiers = [["mon","monsters","they hold the rooms and corridors"],["elite","elites","gold ring on the map. most stay away until the first boss falls"],["hunter","night hunters","they come out after dark and walk toward you"]];
    body = tiers.map(([t,name,note])=>"<div class='kicker cx-h'>"+name+" <small>"+note+"</small></div>"+ENEMIES.filter(e=>e.tier===t).map(e=>
      "<div class='cx-row'><b>"+e.name+"</b><span>"+si("❤️ "+e.hp+" · ⚔️ "+e.atk+" · 🛡️ "+e.arm+" · 💨 "+e.spd)+(e.nft && NFT[e.nft] ? " · "+NFT[e.nft].name : "")
      + (e.home && e.home.length ? " · "+e.home.map(i=>DISTRICTS[i].name.toLowerCase()).join(", ") : "")+"</span>"
      + (e.trait ? "<span class='dim'>"+TRAIT_TEXT[e.trait]+"</span>" : "")+(e.regen ? "<span class='dim'>"+TRAIT_REGEN+": "+Math.round(e.regen*100)+"% of its health</span>" : "")+"</div>").join("")).join("")
      + "<div class='note'>numbers are for day 1. everything grows by the day, and elites and bosses push back against a strong build</div>";
  } else if(tab==="bosses"){
    body = [0,1,2].map(slot=>"<div class='kicker cx-h'>day "+BOSS_DAYS[slot]+"</div>"+BOSSES.filter(b=>b.slot===slot).map(b=>
      "<div class='cx-row boss'><b>"+b.name+"</b><span><i>"+b.intro+"</i></span><span>"+b.mechanic+"</span><span class='dim'>"+si("❤️ "+b.hp+" · ⚔️ "+b.atk+" · 🛡️ "+b.arm)+" · "+STAT_SVG["💨"]+" "+b.spd+" on day 1</span></div>").join("")).join("")
      + "<div class='note'>a run draws one boss for day 3 and one for day 6. THE CANCEL always closes</div>";
  } else if(tab==="lore"){
    body = "<div class='note'>things that happen in the timeline. walk into a ❓ to find one</div>"
      + EVENTS.map(e=>"<div class='cx-row' style='--sc:#bd93f9'><b>"+(e.icon||"❓")+" "+e.name+"</b><span><i>"+e.text+"</i></span></div>").join("");
  } else {
    const places = [T.CHEST,T.GRAVE,T.SHOP,T.SHRINE,T.FIRE,T.EVENT,T.KEY,T.VAULT,T.FOUNTAIN,T.ALTAR,T.FORGE,T.ONNO,T.FANG,T.SCEARPO,T.RIVERGOD,T.ETHCHAN,T.TENX,T.DRBABY];
    body = "<div class='kicker cx-h'>districts</div>"+DISTRICTS.map(d=>"<div class='cx-row' style='--sc:"+d.color+"'><b>"+d.name+"</b><span>"+d.rule+"</span></div>").join("")
      + "<div class='kicker cx-h'>places and people</div>"+places.map(t=>"<div class='cx-row'><span>"+(T_EMOJI[t] ? T_EMOJI[t]+" " : t===T.FORGE ? "🙂 " : "👤 ")+T_DESC[t]+"</span></div>").join("")
      + "<div class='kicker cx-h'>tribes</div>"+TRIBES.map(t=>"<div class='cx-row'><b>"+t.icon+" "+t.name+"</b><span>"+si(t.rule)+"</span><span class='tsig'>"+si(t.sig)+"</span><span class='tcost'>"+si(t.cost)+"</span><span class='dim'>starts with "+relicById(t.relic).name+"</span></div>").join("");
  }
  const tabBtn = ([k,l])=>"<button class='pick"+(k===tab?" on":"")+"' data-tab='"+k+"'>"+l+"</button>";
  openModal("<h2>CODEX</h2><div class='pick-row codex-tabs'>"+CODEX_TABS.slice(0,3).map(tabBtn).join("")+"</div><div class='pick-row codex-tabs'>"+CODEX_TABS.slice(3).map(tabBtn).join("")+"</div><div class='codex-body'>"+body+"</div>"+backRow);
  wireClose();
  $("modal-panel").querySelectorAll("[data-tab]").forEach(b=>{ b.onclick=()=>{ sfx("click"); openCodex(b.dataset.tab); }; });
  $("modal-panel").querySelectorAll("[data-r]").forEach(b=>{ b.onclick=()=>{ sfx("click"); const y = $("modal-panel").scrollTop; openCodex("relics", b.dataset.r); $("modal-panel").scrollTop = y; navSet($("modal-panel").querySelector(".cx.on")); }; });
}
/* The first run gets three lines: enough to take a step. Everything else explains itself once, the first time it
   happens (the tips), and the whole guide is behind "how to play" on the title. */
function openTutorial(full){
  const row = (ico, title, text) => "<div class='shop-row'>"+(ico.startsWith("<") ? ico : "<div class='heal-ico'>"+ico+"</div>")+"<div class='sinfo'><b>"+title+"</b><span>"+text+"</span></div></div>";
  const night = "<img class='heal-ico poster' alt='' src='"+NFT.schizo.src(16)+"'>";
  if(!full){
    openModal("<h2>HOW TO SURVIVE</h2>"
      + row("👣", "Explore and loot", "Walk the maze, open what you find. Your relics do the fighting for you.")
      + row("⚔️", "Check before you fight", "Hover a foe, or tap it once, to see your odds. Red means walk away.")
      + row(night, "Night, then a boss", "After dark, find a campfire. A boss comes on days 3, 6 and 9.")
      + "<div class='note'>the rest explains itself as it happens</div>"
      + "<div class='row'><button class='btn big' id='tut-ok'>GOT IT</button><button class='btn small' id='tut-more'>the full guide</button></div>");
    $("tut-ok").onclick=()=>{ META.tut=true; saveMeta(); sfx("click"); closeModal(); };
    $("tut-more").onclick=()=>{ META.tut=true; saveMeta(); sfx("click"); openTutorial(true); };
    return;
  }
  openModal("<h2>HOW TO PLAY</h2>"
    + row("👣", "Find your way through the maze", "Every step burns daylight. Loot hides in dead ends; scroll or drag the map to look around. Hover a tile (or tap a foe once) to scout it first.")
    + row("🎁", "Loot relics, wear them", "Fights are automatic. Your build does the fighting, and the odds are shown before you commit. Hold enough relics of one set and its synergy switches on.")
    + row(night, "Night brings Schizoposters", "Find a campfire after dark: sleeping there heals you and skips to dawn. They don't work by day.")
    + row("⛩️", "Days 3, 6 and 9: a boss", "Fight it at the gate when you're ready, or it finds you when that night ends. Click the next boss on the timeline to call it out early.")
    + row("🛡️", "Defence hits back", "Armor bites back at anything that hits you, every dodge is a free counter, and a big health pool adds weight to your hits. You don't have to stack attack.")
    + row("⚖️", "No one stat wins", "Enemies are guarded: one hit takes at most half an enemy's health, a quarter of a boss's. Crit past 100% becomes crit damage. Burn, bleed, poison and companions grow stronger every day.")
    + row("📈", "The timeline pushes back", "Once the first boss is down, an elite or boss your build would walk through comes at you stronger, and pays more.")
    + row("📅", "The daily", "One map a day, the same for everyone, and only your first run counts. Beat THE CANCEL and you can challenge the king of the hill.")
    + row("🌸", "The other game", "Want something slower? <a href='https://clicker.tylerirl.com/'>the network is growing</a> is this one's companion: an idle clicker with the same miladys. It keeps growing while you play this.")
    + "<div class='note'>the codex on the title screen has every relic, enemy, boss and place</div>"
    + "<div class='row'><button class='btn small' id='tut-ok'>close</button></div>");
  $("tut-ok").onclick=()=>{ sfx("click"); closeModal(); };
}

/* ---------- the map's clicks ----------
   The tiles are thrown away and drawn again on every render, and a render can land between a press and its release
   (a portrait finishing, a step of a walk): a click held by a tile was then lost. #map itself stays, so it takes the
   press and the release and works out the tile from where the pointer is. */
function tileAt(ev){
  const r = $("map").getBoundingClientRect();
  if(!r.width || !r.height) return null;
  const x = Math.floor((ev.clientX-r.left)/r.width*W), y = Math.floor((ev.clientY-r.top)/r.height*H);
  return x>=0 && y>=0 && x<W && y<H ? [x,y] : null;
}
function tileClick(x, y){
  if(!G || G.over || G.fog[y][x] || !isFloor(x,y)) return;
  const key = x+","+y, t = G.map[y][x], adj = Math.abs(x-G.px)+Math.abs(y-G.py)===1;
  // no hover on touch screens: the first tap on a foe shows its odds, the second commits
  if(TOUCH && (t===T.MON || t===T.ELITE) && G.sel!==key && adj){
    G.sel = key; renderMap(); $("tile-info").innerHTML = tileInfo(x,y)+" <b>— tap again to fight</b>"; return;
  }
  stopTravel();
  if(adj) tryMove(x,y); else travelTo(x,y);
}
function initMapInput(){
  const m = $("map"); let press = null;
  m.addEventListener("pointerdown", ev=>{
    if(ev.pointerType==="mouse" && ev.button!==0) return;
    const at = tileAt(ev); if(!at) return;
    press = { id:ev.pointerId, cx:ev.clientX, cy:ev.clientY };
    clearTimeout(pinHold); pinHeld = false;
    if(ev.pointerType!=="mouse") pinHold = setTimeout(()=>{ pinHeld = true; togglePin(at[0], at[1]); }, 550);
  });
  m.addEventListener("pointerup", ev=>{
    clearTimeout(pinHold);
    const p = press; press = null;
    if(!p || p.id!==ev.pointerId) return;
    if(pinHeld){ pinHeld = false; return; } // that press was a pin, not a move
    if(Math.hypot(ev.clientX-p.cx, ev.clientY-p.cy) > 10) return; // a drag or a swipe, not a click
    const at = tileAt(ev); if(at) tileClick(at[0], at[1]);
  });
  m.addEventListener("pointercancel", ()=>{ clearTimeout(pinHold); press = null; }); // the browser took it for a scroll
  m.addEventListener("contextmenu", ev=>{ const at = tileAt(ev); if(!at || !G || G.fog[at[1]][at[0]] || !isFloor(at[0], at[1])) return; ev.preventDefault(); togglePin(at[0], at[1]); });
}

/* ---------- touch: swipe on the map to step that way ---------- */
function initSwipe(){
  const w = $("map-wrap"); let sx=0, sy=0, st=0;
  w.addEventListener("touchstart", ev=>{ const t=ev.touches[0]; sx=t.clientX; sy=t.clientY; st=Date.now(); }, {passive:true});
  w.addEventListener("touchend", ev=>{
    const t = ev.changedTouches[0], dx = t.clientX-sx, dy = t.clientY-sy;
    if(Date.now()-st>600 || Math.max(Math.abs(dx),Math.abs(dy))<28) return; // a tap or a slow drag, not a swipe
    ev.preventDefault(); // or the lift would also count as a tap on whatever tile is under the finger
    if(!G || G.over || busy()) return;
    stopTravel();
    const d = Math.abs(dx)>Math.abs(dy) ? [Math.sign(dx),0] : [0,Math.sign(dy)];
    tryMove(G.px+d[0], G.py+d[1]);
  });
}

/* ---------- keyboard ---------- */
const KEY_DIRS = { ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0], w:[0,-1], s:[0,1], a:[-1,0], d:[1,0] };
/* Arrow keys drive everything. On the map they move you; anywhere else they move a highlight between the
   things you can choose, and Enter picks the highlighted one. The highlight only shows once a key has been used. */
const KEY_BACK = ["set-close","board-close","forge-leave","draft-skip","shop-leave","shrine-leave","fire-no","boss-wait","build-close","drop-back","meme-back","ev-ok","tut-ok"];
const ARROWS = { ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0] };
let navSel = null, navAt = { scope:"", index:0 }, navBegin = false;
function navScope(){ // whichever dialog or screen the keys currently belong to; null on the map
  if(!$("modal").classList.contains("hidden")) return $("modal-panel");
  for(const id of ["screen-combat","screen-title","screen-avatar"]) if($(id).classList.contains("active")) return $(id);
  return null;
}
function navItems(scope){
  return [...scope.querySelectorAll(".card, .choice, button, input, select")].filter(el=>!el.disabled && el.offsetParent!==null && !el.closest(".swap, .incoming")); // the two cards on the "are you sure" screen are only for looking at
}
function navKey(scope){ const h = scope.querySelector("h2"); return scope.id+"|"+(h ? h.textContent : ""); }
function navSet(el, scroll){
  if(navSel && navSel!==el) navSel.classList.remove("ksel");
  navSel = el;
  if(!el) return;
  el.classList.add("ksel");
  const scope = navScope();
  if(scope) navAt = { scope:navKey(scope), index:navItems(scope).indexOf(el) };
  if(document.activeElement!==el){ if(!el.hasAttribute("tabindex") && !/^(BUTTON|INPUT|SELECT)$/.test(el.tagName)) el.tabIndex = -1; el.focus({preventScroll:true}); }
  if(scroll) el.scrollIntoView({block:"nearest", inline:"nearest"});
}
function navRefresh(){ // make sure something sensible is highlighted in the current dialog or screen
  const scope = navScope();
  if(!scope){ navSet(null); if(document.activeElement && document.activeElement!==document.body) document.activeElement.blur(); return; }
  const items = navItems(scope);
  if(!items.length) return navSet(null);
  if(navSel && items.includes(navSel)) return navSet(navSel);
  // the dialog was redrawn (a toggle, a purchase): stay on the same position; otherwise start on the main choice
  const same = navAt.scope===navKey(scope) && navAt.index>=0;
  navSet(same ? items[Math.min(navAt.index, items.length-1)]
    : items.find(el=>el.matches(".card, .choice")) || items.find(el=>el.classList.contains("big")) || items[0], true);
}
function navMove(dx, dy){ // step to the nearest choice in that direction
  const scope = navScope(), items = navItems(scope);
  if(!items.length) return;
  if(!navSel || !items.includes(navSel)) return navRefresh();
  const a = navSel.getBoundingClientRect(), ax = a.left+a.width/2, ay = a.top+a.height/2;
  let best = null, bestD = Infinity;
  for(const el of items){
    if(el===navSel) continue;
    const r = el.getBoundingClientRect(), ex = r.left+r.width/2, ey = r.top+r.height/2;
    const along = dx ? (ex-ax)*dx : (ey-ay)*dy, across = dx ? Math.abs(ey-ay) : Math.abs(ex-ax);
    if(along < (dx ? 4 : (a.height+r.height)/4)) continue; // not in that direction (up and down must reach another row)
    if(dx && across > Math.max(a.height, r.height)*0.6) continue; // left and right stay on the same row
    const d = along + across*2.5;
    if(d<bestD){ bestD = d; best = el; }
  }
  if(!best && dx){ // end of a row: wrap along the reading order
    const i = items.indexOf(navSel); best = items[(i+(dx>0?1:-1)+items.length)%items.length];
  }
  if(best){ navSet(best, true); sfx("step"); }
}
/* A gamepad works wherever the keyboard does: it is turned into the same keys. D-pad or left stick moves and steers
   menus, A picks, B backs out, X opens your build (or changes fight speed in a fight), Y calls out the next boss,
   START opens settings. The on-screen hints switch to the pad's buttons while one is in use. */
const PAD = { on:false, held:{}, keys:{12:"ArrowUp",13:"ArrowDown",14:"ArrowLeft",15:"ArrowRight",0:"Enter",1:"Escape",2:"b",3:"c",9:"Start"}, raf:0 };
const padGlyph = k => PAD.on ? ({C:"Y", B:"X"}[k] || k) : k;
function padFire(key){
  if(!PAD.on){ PAD.on = true; document.body.classList.add("pad"); padHints(); }
  const modal = !$("modal").classList.contains("hidden"), on = id => $(id).classList.contains("active");
  if(key==="Start") key = "Escape";
  else if(key==="Escape" && !modal && on("screen-map")) return;             // B backs out of things; on the bare map there is nothing to back out of
  else if(key==="Escape" && on("screen-avatar") && !modal){ $("btn-ava-back").click(); return; }
  if(key==="b" && on("screen-combat")){ $("btn-speed").click(); return; }  // X in a fight: speed
  onKey({ key, target:document.body, ctrlKey:false, metaKey:false, altKey:false, preventDefault(){} });
}
function padHints(){
  const h = document.querySelector("#screen-map .hint"); if(!h) return;
  if(!h.dataset.keys) h.dataset.keys = h.textContent;
  h.textContent = PAD.on ? "d-pad or stick moves you and steers every menu · Ⓐ pick · Ⓑ back · Ⓧ your build · Ⓨ call out the next boss · START settings" : h.dataset.keys;
  if(G && !G.over && $("screen-map").classList.contains("active")) renderHUD();
}
function padPoll(){
  const gp = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(g=>g && g.connected);
  if(!gp){ PAD.raf = 0; return; }
  PAD.raf = requestAnimationFrame(padPoll);
  if(document.hidden) return;
  const now = performance.now(), want = {};
  gp.buttons.forEach((b,i)=>{ if(b.pressed && PAD.keys[i]) want[PAD.keys[i]] = 1; });
  const [x=0, y=0] = gp.axes;
  if(Math.abs(x)>0.6 || Math.abs(y)>0.6) want[Math.abs(x)>Math.abs(y) ? (x>0 ? "ArrowRight" : "ArrowLeft") : (y>0 ? "ArrowDown" : "ArrowUp")] = 1;
  if(Object.keys(want).length || gp.buttons.some(b=>b.pressed) || gp.axes.some(a=>Math.abs(a)>0.3)) stirred(); // a controller counts as being here: it makes no key or mouse events of its own
  for(const k in want){
    const h = PAD.held[k];
    if(!h){ PAD.held[k] = {t:now, n:0}; padFire(k); }
    else if(k.startsWith("Arrow") && now-h.t > (h.n ? 120 : 320)){ h.t = now; h.n++; padFire(k); } // a held direction repeats, like a key
  }
  for(const k in PAD.held) if(!want[k]) delete PAD.held[k];
}
window.addEventListener("gamepadconnected", ()=>{ if(!PAD.raf) PAD.raf = requestAnimationFrame(padPoll); });
window.addEventListener("gamepaddisconnected", ()=>{ PAD.held = {}; });
document.addEventListener("mousemove", ()=>{ if(PAD.on){ PAD.on = false; document.body.classList.remove("pad"); padHints(); } }, {passive:true}); // back to mouse and keys
function onKey(ev){
  if(ev.ctrlKey || ev.metaKey || ev.altKey) return;
  document.body.classList.add("kb");
  const scope = navScope(), typing = /^(INPUT|TEXTAREA)$/.test(ev.target.tagName) && ev.target.type!=="checkbox", arrow = ARROWS[ev.key];
  if(scope){
    if(typing && !(ev.key==="ArrowUp" || ev.key==="ArrowDown" || ev.key==="Enter" || ev.key==="Escape")) return; // let the field have its keys
    if(arrow){
      ev.preventDefault();
      if(ev.target.tagName==="SELECT" && arrow[0]){ // left and right change a dropdown; up and down leave it
        const sel = ev.target; sel.selectedIndex = (sel.selectedIndex+arrow[0]+sel.options.length)%sel.options.length; sel.dispatchEvent(new Event("change")); return;
      }
      return navMove(arrow[0], arrow[1]);
    }
    const n = parseInt(ev.key, 10);
    if(!typing && n>=1 && n<=9){
      const opts = [...scope.querySelectorAll(".card, .choice, .shop-row .btn[data-i], .bet-row .btn")].filter(el=>!el.disabled && el.offsetParent!==null);
      if(n<=opts.length){ ev.preventDefault(); navSet(opts[n-1]); opts[n-1].click(); }
      return;
    }
    if(ev.key==="Enter" || (ev.key===" " && !typing)){
      ev.preventDefault();
      if(typing){ if(ev.target.id==="nft-id") ev.target.onchange(); else navMove(0,1); return; }
      if(!navSel || !navItems(scope).includes(navSel)) navRefresh();
      if(navSel && navSel.tagName!=="SELECT") navSel.click();
      return;
    }
    if(ev.key==="Escape"){
      const back = KEY_BACK.map($).find(el=>el && !el.disabled && scope.contains(el));
      if(back){ ev.preventDefault(); back.click(); }
      return;
    }
    return;
  }
  // the map
  if(!G || G.over) return;
  if(ev.key==="Escape"){ openSettings(); return; }
  if(ev.key==="b" || ev.key==="B"){ openBuild(); return; }
  if((ev.key==="c" || ev.key==="C") && !busy()){ sfx("click"); skipToBoss(); return; }
  if((ev.key==="k" || ev.key==="K") && !busy() && !G.queue.length){ sfx("click"); openCodex(); return; } // call out the next boss: the same as clicking it on the timeline
  if((ev.key==="p" || ev.key==="P") && hoverTile && !busy()){ togglePin(hoverTile[0], hoverTile[1]); return; }
  const dir = KEY_DIRS[ev.key.length===1 ? ev.key.toLowerCase() : ev.key];
  if(!dir || busy()) return;
  stopTravel();
  ev.preventDefault();
  tryMove(G.px+dir[0], G.py+dir[1]);
}

/* ---------- init ---------- */
async function init(){
  loadMeta();
  if(META.rn && !(META.rn.exp*1000 > Date.now())) signOut(); // a session that ran out is a sign-out
  else if(!META.rn && !META.profiles && META.sync && META.sync.p){ // signed out before progress was kept per player: what is here is that account's
    stashProfile(META.sync.p); loadProfile("anon"); saveMeta();
  }
  pruneUnlocks();
  if(!META.anonMoved){ // before progress was moved at a first sign-in it was copied, and the copy was still waiting to be handed to the next account
    if(META.rn && META.profiles && Object.keys(META.profiles).some(k=>k!=="anon")) META.profiles.anon = PROFILE_BLANK();
    else if(META.rn && META.profiles && META.profiles.anon) META.profiles.anon = PROFILE_BLANK(); // signed in now: what this browser had is already this account's
    if(META.rn) META.anonMoved = 1;
    saveMeta();
  }
  if(!META.streak && META.dailyAt) META.streak = {n:1, last:META.dailyAt.date, best:1}; // dailies played before streaks were kept
  renderLegend();
  renderTitle(); setMute(META.mute); applyCalm(); applyBackground();
  document.body.classList.add("on-title");
  document.querySelectorAll(".gear").forEach(b=>{ b.onclick=()=>{ sfx("click"); openSettings(); }; });
  $("menu-codex").onclick=()=>{ sfx("click"); openCodex(); };
  $("menu-ach").onclick=()=>{ sfx("click"); openAchievements(); };
  $("menu-stats").onclick=()=>{ sfx("click"); openStats(); };
  $("menu-unlocks").onclick=()=>{ sfx("click"); openUnlocks(); };
  $("menu-help").onclick=()=>{ sfx("click"); openTutorial(true); };
  // off to the companion game: write the run out on the way (it only saves when the map is idle, so a fight in progress isn't)
  document.addEventListener("click", e=>{ if(e.target.closest && e.target.closest('a[href*="clicker.tylerirl.com"]')){ saveRun(); saveMeta(); } }, true);
  let ready = loadAssets().then(renderTitle); // start loading right away so ENTER is instant
  ready.then(()=>{ // achievements added later that a long-time player has already met: theirs without doing it again
    const st = META.streak||{}, seen = Object.keys(META.seen||{}).length;
    if((st.best||0)>=3) achieve("streak3"); if((st.best||0)>=7) achieve("streak7");
    if(seen>=70) achieve("collector2"); if((META.runs||0)>=25) achieve("veteran"); if((META.wins||0)>=5) achieve("wins5"); if((META.heat||0)>=4) achieve("heat3");
  }).catch(()=>{});
  ready.catch(()=>{});
  $("btn-continue").onclick=async()=>{
    const d = loadRun(); if(!d) return renderTitle();
    $("btn-continue").disabled=true;
    try{ await ready; await resumeRun(d); sfx("relic"); if(G && !G.over && G.map[G.py][G.px]===T.ALTAR) openAltar(); } // reloading at an altar doesn't get you out of it
    catch(e){ clearRun(); renderTitle(); }
    $("btn-continue").disabled=false;
  };
  $("btn-board").onclick=()=>{ sfx("click"); openBoard("daily"); };
  if(!online()) $("btn-board").remove();
  $("btn-daily").onclick=()=>{ PICK.daily = today(); PICK.seed = ""; PICK.endless = false; $("btn-start").click(); };
  $("btn-endless").onclick=()=>{ PICK.daily = ""; PICK.seed = ""; PICK.endless = true; $("btn-start").click(); };
  const link = linkedRun();
  if(link){ // arrived by a shared link: offer that exact map first
    const b = $("btn-link");
    b.textContent = link.daily ? "▶ PLAY THE "+(link.daily===today() ? "DAILY" : link.daily)+" MAP" : "▶ PLAY SHARED MAP "+link.seed;
    b.classList.remove("hidden");
    b.onclick=()=>{ PICK.daily = link.daily||""; PICK.seed = link.seed||""; PICK.endless = false; $("btn-start").click(); };
    $("link-note").textContent = "someone sent you this map — same maze, same bosses, same loot spots";
  }
  renderRn(rnReturn()); syncProfile(true); claimRows();
  $("minimap").onclick=()=>$("minimap").classList.toggle("big");
  $("btn-start").onclick=async(ev)=>{
    if(ev && ev.isTrusted){ PICK.daily = ""; PICK.seed = ""; PICK.endless = false; } // a real click on this button is a normal run
    if(lockedOut()) return;
    const saved = loadRun();
    if(saved && !startOver){ // a run is waiting to be continued: starting another throws it away
      return confirmBox({ title:"START A NEW RUN?", yes:"start over",
        body:"You have a run in progress: <b>"+esc(saved.name)+"</b>, day "+saved.day+". Starting a new one throws it away for good"+(saved.daily && !saved.practice ? ", and it was <b>today's daily attempt</b>" : "")+". It counts as giving it up."+quitWarn() },
        ()=>{ closeModal(); noteQuit(); startOver = true; $("btn-start").onclick(); startOver = false; });
    }
    const label = $("btn-start").innerHTML;
    $("btn-start").disabled=true; $("btn-start").textContent="loading assets…";
    try{ await ready; }
    catch(e){ ready = loadAssets().then(renderTitle); ready.catch(()=>{}); $("btn-start").textContent="asset load failed — retry"; $("btn-start").disabled=false; return; }
    $("btn-start").disabled=false; $("btn-start").innerHTML=label;
    sfx("click");
    $("btn-begin").disabled = true;
    show("screen-avatar");
    const last = META.last || (META.nft ? {nft:META.nft} : null); // whoever you played last time is who you find here
    genAvatar(last && last.nft, last && !last.nft ? last : null);
  };
  document.querySelectorAll(".mute").forEach(b=>{ b.onclick=()=>{ setMute(!META.mute); sfx("click"); }; });
  { // fullscreen: a quiet button beside the sound one, where the browser allows it
    const root = document.documentElement, can = !!(root.requestFullscreen && document.fullscreenEnabled);
    const paint = ()=>document.querySelectorAll(".fs").forEach(b=>{ b.classList.toggle("on", !!document.fullscreenElement); b.title = document.fullscreenElement ? "leave fullscreen" : "fullscreen"; });
    document.querySelectorAll(".fs").forEach(b=>{ b.hidden = !can; b.onclick = ()=>{ sfx("click"); (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen()).catch(()=>{}); }; });
    document.addEventListener("fullscreenchange", ()=>{ paint(); if(G && !G.over && $("screen-map").classList.contains("active")){ groundSig = ""; renderMap(); } });
  }
  $("btn-ava-back").onclick=()=>{ sfx("click"); avaTok++; show("screen-title"); renderTitle(); }; // back to the title; whatever was loading is dropped
  $("nft-kind").innerHTML = Object.keys(NFT).filter(k=>NFT[k].playable).map(k=>"<option value='"+k+"'>"+NFT[k].name+"</option>").join("")+"<option value='radbro'>Radbro</option>";
  if(META.nft && NFT[META.nft.kind] && NFT[META.nft.kind].playable){ $("nft-kind").value = isRadbro(META.nft) ? "radbro" : META.nft.kind; $("nft-id").value = META.nft.id; }
  /* No load button: the character follows the number as it is typed. A number that isn't one (empty, out of range)
     changes nothing, and neither does one that fails to load. */
  let nftT = 0;
  const nftRow = ()=>{ const rad = $("nft-kind").value==="radbro"; $("nft-id").classList.toggle("hidden", rad); $("btn-reroll").disabled = rad; }; // Radbro is one character: nothing to reroll
  const useNft = ()=>{
    clearTimeout(nftT);
    const sel = $("nft-kind").value, kind = sel==="radbro" ? RADBRO_TOKEN.kind : sel, id = sel==="radbro" ? RADBRO_TOKEN.id : parseInt($("nft-id").value, 10);
    if(!/^\d+$/.test(String(sel==="radbro" ? id : $("nft-id").value).trim()) || !(id>=0 && id<=NFT[kind].max)) return;
    const cur = AVA && AVA.picks && AVA.picks.nft; if(cur && cur.kind===kind && +cur.id===id && !$("avatar-canvas").classList.contains("loading")) return; // already showing it
    $("btn-begin").disabled = true; genAvatar({kind, id});
  };
  $("nft-id").oninput = ()=>{ clearTimeout(nftT); nftT = setTimeout(useNft, 380); }; // a beat after the last keystroke
  $("nft-id").onchange = useNft;
  $("nft-kind").onchange = ()=>{ nftRow(); // a number in the box loads that token; with no number, switching collection makes one of the new kind
    const sel = $("nft-kind").value;
    if(sel!=="radbro" && !$("nft-id").value.trim()){ const cur = AVA && AVA.picks, curKind = cur && (cur.nft ? cur.nft.kind : cur.token ? cur.token.cfg.toLowerCase() : "milady");
      if(curKind!==sel || (cur && cur.nft)){ $("btn-begin").disabled = true; genAvatar(null, null, sel); } return; }
    useNft(); };
  $("btn-reroll").onclick = ()=>{ // a new character made from the trait files, of whichever collection the dropdown shows now. A number loads a real token; a reroll never does
    const sel = $("nft-kind").value; if(sel==="radbro") return;
    sfx("click"); clearTimeout(nftT); $("nft-id").value = ""; META.nft = null; saveMeta(); $("btn-begin").disabled = true; genAvatar(null, null, sel);
  };
  nftRow();

  $("btn-begin").onclick=()=>{
    if(!AVA || lockedOut()) return;
    clearRun();
    // next time, this is who is waiting on the character screen
    META.last = AVA.picks.nft ? { nft:AVA.picks.nft } : { picks:AVA.picks, name:AVA.name }; saveMeta();
    beginSetup();
  };
  $("btn-codex").onclick=()=>{ if(G && !G.over && !busy() && !G.queue.length){ sfx("click"); openCodex(); } };
  $("relic-bar").onclick=openBuild;
  $("hud-avatar").onclick=openBuild;
  $("timeline").onclick=ev=>{ if(ev.target.closest("[data-skip]")){ sfx("click"); skipToBoss(); } };
  $("doom").onclick=()=>{ sfx("click"); skipToBoss(); };
  document.addEventListener("keydown", onKey);
  // phones: the page never zooms. A pinch or a double tap mid-run left players stuck zoomed in on the map.
  for(const ev of ["gesturestart","gesturechange","gestureend"]) document.addEventListener(ev, e=>e.preventDefault(), {passive:false});
  document.addEventListener("touchmove", e=>{ if(e.touches.length>1) e.preventDefault(); }, {passive:false});
  document.addEventListener("dblclick", e=>e.preventDefault());
  document.addEventListener("mousemove", ()=>document.body.classList.remove("kb"), {passive:true}); // the mouse takes over: hide the key highlight
  document.addEventListener("mouseover", ev=>{ // and whatever it points at becomes the selection, so the two never disagree
    const scope = navScope(), el = scope && ev.target.closest && ev.target.closest(".card, .choice, button");
    if(el && scope.contains(el) && !el.disabled && el!==navSel){ if(navSel) navSel.classList.remove("ksel"); navSel = el; el.classList.add("ksel"); navAt = { scope:navKey(scope), index:navItems(scope).indexOf(el) }; }
  });
  navRefresh();
  initSwipe(); initMapInput();
  if(TOUCH) document.querySelector("#screen-map .hint").textContent = "swipe or tap a neighboring tile to move · tap any explored tile to walk there · tap a foe once to scout it · tap the minimap to enlarge";
  window.addEventListener("resize", ()=>{ if(G && !G.over && $("screen-map").classList.contains("active")){ camSnap = true; renderMap(); } });
}
document.addEventListener("DOMContentLoaded", init);
