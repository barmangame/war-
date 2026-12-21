import * as THREE from "three";
import { mulberry32 } from "./terrainMath";

export interface ProceduralTextures {
  armorMap: THREE.CanvasTexture;
  armorSand: THREE.CanvasTexture;
  armorSlate: THREE.CanvasTexture;
  armorPine: THREE.CanvasTexture;
  armorOliveTech: THREE.CanvasTexture;
  armorHex: THREE.CanvasTexture;
  armorBump: THREE.CanvasTexture;
  armorRough: THREE.CanvasTexture;
  eraMap: THREE.CanvasTexture;
  trackMap: THREE.CanvasTexture;
  trackBump: THREE.CanvasTexture;
  hullNumberDecal: THREE.CanvasTexture;
  decalV28: THREE.CanvasTexture;
  decalK88: THREE.CanvasTexture;
  decalS152: THREE.CanvasTexture;
  decalZ30: THREE.CanvasTexture;
  decalT95: THREE.CanvasTexture;
  airframeCamo: THREE.CanvasTexture;
  airframeBump: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  terrainRough: THREE.CanvasTexture;
  concreteMap: THREE.CanvasTexture;
  concreteBump: THREE.CanvasTexture;
  targetMap: THREE.CanvasTexture;
  crateMap: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  smokePuff: THREE.CanvasTexture;
  flareGlow: THREE.CanvasTexture;
  scorchDecal: THREE.CanvasTexture;
  trackMark: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  return [c, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  const all: THREE.Texture[] = [];

  const finalize = (tex: THREE.CanvasTexture, srgb: boolean, repeat = true): THREE.CanvasTexture => {
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    tex.anisotropy = Math.min(8, maxAnisotropy);
    tex.needsUpdate = true;
    all.push(tex);
    return tex;
  };

  // 1. Tactical Desert-Olive Composite Armor PBR Set
  const rand = mulberry32(4211);
  const [aCan, aCtx] = makeCanvas(512, 512);
  aCtx.fillStyle = "#5c5743"; // rich tactical olive-drab arid armor
  aCtx.fillRect(0, 0, 512, 512);

  // Subtle camo blotches
  const camoColors = ["#494636", "#70664c", "#3c3b2f", "#7b6e50"];
  for (let i = 0; i < 42; i++) {
    aCtx.fillStyle = camoColors[i % camoColors.length];
    aCtx.globalAlpha = 0.24 + rand() * 0.2;
    aCtx.beginPath();
    const cx = rand() * 512;
    const cy = rand() * 512;
    const rx = 28 + rand() * 68;
    const ry = 20 + rand() * 48;
    aCtx.ellipse(cx, cy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    aCtx.fill();
  }
  aCtx.globalAlpha = 1;

  // Armor panel seam lines & dust grime
  aCtx.strokeStyle = "rgba(38, 34, 24, 0.5)";
  aCtx.lineWidth = 2;
  for (let y = 0; y <= 512; y += 128) {
    aCtx.beginPath();
    aCtx.moveTo(0, y);
    aCtx.lineTo(512, y);
    aCtx.stroke();
  }
  for (let x = 0; x <= 512; x += 128) {
    aCtx.beginPath();
    aCtx.moveTo(x, 0);
    aCtx.lineTo(x, 512);
    aCtx.stroke();
  }

  // Micro surface speckling & edge wear scratches
  for (let i = 0; i < 2400; i++) {
    const px = rand() * 512;
    const py = rand() * 512;
    aCtx.fillStyle = rand() > 0.5 ? "rgba(218, 200, 160, 0.08)" : "rgba(35, 30, 22, 0.1)";
    aCtx.fillRect(px, py, 2, 2);
  }
  aCtx.strokeStyle = "rgba(215, 208, 190, 0.26)";
  aCtx.lineWidth = 1;
  for (let i = 0; i < 38; i++) {
    const x1 = rand() * 512;
    const y1 = rand() * 512;
    aCtx.beginPath();
    aCtx.moveTo(x1, y1);
    aCtx.lineTo(x1 + (rand() - 0.5) * 28, y1 + (rand() - 0.5) * 14);
    aCtx.stroke();
  }
  const armorMap = finalize(new THREE.CanvasTexture(aCan), true);

  // Armor Bump Map (rivets, weld lines, grain)
  const [abCan, abCtx] = makeCanvas(512, 512);
  abCtx.fillStyle = "#808080";
  abCtx.fillRect(0, 0, 512, 512);
  abCtx.strokeStyle = "#303030";
  abCtx.lineWidth = 3;
  for (let p = 0; p <= 512; p += 128) {
    abCtx.beginPath(); abCtx.moveTo(0, p); abCtx.lineTo(512, p); abCtx.stroke();
    abCtx.beginPath(); abCtx.moveTo(p, 0); abCtx.lineTo(p, 512); abCtx.stroke();
  }
  // Bolts/rivets along panel seams
  abCtx.fillStyle = "#dadada";
  for (let py = 0; py < 512; py += 128) {
    for (let px = 0; px < 512; px += 128) {
      for (let k = 16; k < 128; k += 24) {
        abCtx.beginPath(); abCtx.arc(px + k, py + 10, 2.4, 0, Math.PI * 2); abCtx.fill();
        abCtx.beginPath(); abCtx.arc(px + k, py + 118, 2.4, 0, Math.PI * 2); abCtx.fill();
      }
    }
  }
  for (let i = 0; i < 4000; i++) {
    const v = 110 + Math.floor(rand() * 35);
    abCtx.fillStyle = `rgb(${v},${v},${v})`;
    abCtx.fillRect(rand() * 512, rand() * 512, 2, 2);
  }
  const armorBump = finalize(new THREE.CanvasTexture(abCan), false);

  // Armor Roughness Map (slightly shinier edges, matte dust patches)
  const [arCan, arCtx] = makeCanvas(512, 512);
  arCtx.fillStyle = "#bebebe"; // ~0.74 matte
  arCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 160; i++) {
    const v = 150 + Math.floor(rand() * 75);
    arCtx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    arCtx.beginPath();
    arCtx.arc(rand() * 512, rand() * 512, 10 + rand() * 36, 0, Math.PI * 2);
    arCtx.fill();
  }
  arCtx.strokeStyle = "rgba(110,110,110,0.45)";
  arCtx.lineWidth = 4;
  for (let p = 0; p <= 512; p += 128) {
    arCtx.beginPath(); arCtx.moveTo(0, p); arCtx.lineTo(512, p); arCtx.stroke();
    arCtx.beginPath(); arCtx.moveTo(p, 0); arCtx.lineTo(p, 512); arCtx.stroke();
  }
  const armorRough = finalize(new THREE.CanvasTexture(arCan), false);

  // 2. ERA Reactive Armor Tile Pattern
  const [eCan, eCtx] = makeCanvas(256, 256);
  eCtx.fillStyle = "#413d2f";
  eCtx.fillRect(0, 0, 256, 256);
  eCtx.strokeStyle = "#1c1a13";
  eCtx.lineWidth = 4;
  eCtx.strokeRect(4, 4, 248, 248);
  eCtx.fillStyle = "#5c5442";
  eCtx.fillRect(14, 14, 228, 228);
  eCtx.fillStyle = "#2b281f";
  for (const [bx, by] of [[28, 28], [228, 28], [28, 228], [228, 228]]) {
    eCtx.beginPath(); eCtx.arc(bx, by, 7, 0, Math.PI * 2); eCtx.fill();
  }
  const eraMap = finalize(new THREE.CanvasTexture(eCan), true);

  // 3. Tank Track Links Albedo + Bump (UV-scrollable!)
  const [tCan, tCtx] = makeCanvas(256, 256);
  tCtx.fillStyle = "#252320";
  tCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    // Steel connector bar
    tCtx.fillStyle = "#4a453f";
    tCtx.fillRect(8, y + 3, 240, 24);
    // Twin dark rubber road pads
    tCtx.fillStyle = "#191817";
    tCtx.fillRect(22, y + 6, 86, 18);
    tCtx.fillRect(148, y + 6, 86, 18);
    // Center guide horn metal ridge
    tCtx.fillStyle = "#7a7065";
    tCtx.fillRect(118, y + 5, 20, 20);
    // Dust stuck between grousers
    tCtx.fillStyle = "rgba(155, 128, 92, 0.35)";
    tCtx.fillRect(0, y, 256, 3);
  }
  const trackMap = finalize(new THREE.CanvasTexture(tCan), true);
  trackMap.repeat.set(1, 1);

  const [tbCan, tbCtx] = makeCanvas(256, 256);
  tbCtx.fillStyle = "#222";
  tbCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    tbCtx.fillStyle = "#909090";
    tbCtx.fillRect(8, y + 3, 240, 24);
    tbCtx.fillStyle = "#f0f0f0";
    tbCtx.fillRect(22, y + 6, 86, 18);
    tbCtx.fillRect(148, y + 6, 86, 18);
  }
  const trackBump = finalize(new THREE.CanvasTexture(tbCan), false);

  // 4. Tactical Turret Number Decal ("74")
  const [dCan, dCtx] = makeCanvas(256, 128);
  dCtx.clearRect(0, 0, 256, 128);
  dCtx.fillStyle = "rgba(22, 20, 16, 0.85)";
  dCtx.fillRect(12, 18, 232, 92);
  dCtx.strokeStyle = "#e3b459";
  dCtx.lineWidth = 4;
  dCtx.strokeRect(18, 24, 220, 80);
  dCtx.fillStyle = "#e3b459";
  dCtx.font = "bold 56px monospace";
  dCtx.textAlign = "center";
  dCtx.textBaseline = "middle";
  dCtx.fillText("M-74", 128, 66);
  const hullNumberDecal = finalize(new THREE.CanvasTexture(dCan), true, false);

  // 5. Desert Terrain Micro-Relief Bump & Roughness
  const [trbCan, trbCtx] = makeCanvas(512, 512);
  trbCtx.fillStyle = "#808080";
  trbCtx.fillRect(0, 0, 512, 512);
  // Wind-swept sand ripples
  for (let y = 0; y < 512; y += 8) {
    const g = 112 + Math.sin(y * 0.14) * 28;
    trbCtx.fillStyle = `rgba(${g},${g},${g},0.42)`;
    trbCtx.fillRect(0, y, 512, 5);
  }
  for (let i = 0; i < 6000; i++) {
    const v = 90 + Math.floor(rand() * 80);
    trbCtx.fillStyle = `rgba(${v},${v},${v},0.45)`;
    trbCtx.fillRect(rand() * 512, rand() * 512, 2 + rand() * 2, 2);
  }
  const terrainBump = finalize(new THREE.CanvasTexture(trbCan), false);
  terrainBump.repeat.set(28, 28);

  const [trrCan, trrCtx] = makeCanvas(256, 256);
  trrCtx.fillStyle = "#dedede"; // matte arid dirt/sand
  trrCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 800; i++) {
    const v = 190 + Math.floor(rand() * 55);
    trrCtx.fillStyle = `rgba(${v},${v},${v},0.3)`;
    trrCtx.fillRect(rand() * 256, rand() * 256, 8, 8);
  }
  const terrainRough = finalize(new THREE.CanvasTexture(trrCan), false);
  terrainRough.repeat.set(24, 24);

  // 6. Concrete Bunker Albedo & Bump
  const [cCan, cCtx] = makeCanvas(256, 256);
  cCtx.fillStyle = "#7a7162";
  cCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    const v = 120 + Math.floor(rand() * 60);
    cCtx.fillStyle = `rgba(${v},${v - 6},${v - 14},0.22)`;
    cCtx.fillRect(rand() * 256, rand() * 256, 3, 3);
  }
  cCtx.strokeStyle = "rgba(62,56,48,0.45)";
  cCtx.lineWidth = 2;
  cCtx.strokeRect(0, 0, 128, 128);
  cCtx.strokeRect(128, 0, 128, 128);
  cCtx.strokeRect(0, 128, 128, 128);
  cCtx.strokeRect(128, 128, 128, 128);
  // Subtle grime at base
  const gGrad = cCtx.createLinearGradient(0, 160, 0, 256);
  gGrad.addColorStop(0, "rgba(70,58,42,0)");
  gGrad.addColorStop(1, "rgba(70,58,42,0.52)");
  cCtx.fillStyle = gGrad;
  cCtx.fillRect(0, 160, 256, 96);
  const concreteMap = finalize(new THREE.CanvasTexture(cCan), true);

  const [cbCan, cbCtx] = makeCanvas(256, 256);
  cbCtx.fillStyle = "#808080";
  cbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2200; i++) {
    const v = 90 + Math.floor(rand() * 78);
    cbCtx.fillStyle = `rgb(${v},${v},${v})`;
    cbCtx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }
  const concreteBump = finalize(new THREE.CanvasTexture(cbCan), false);

  // 7. Armored Firing-Range Steel Target Bullseye Texture
  const [tgCan, tgCtx] = makeCanvas(256, 256);
  tgCtx.fillStyle = "#33312c";
  tgCtx.fillRect(0, 0, 256, 256);
  tgCtx.strokeStyle = "#dfd2b4";
  tgCtx.lineWidth = 10;
  tgCtx.strokeRect(14, 14, 228, 228);
  tgCtx.fillStyle = "#d94f30";
  tgCtx.beginPath(); tgCtx.arc(128, 128, 86, 0, Math.PI * 2); tgCtx.fill();
  tgCtx.fillStyle = "#f2e7ce";
  tgCtx.beginPath(); tgCtx.arc(128, 128, 56, 0, Math.PI * 2); tgCtx.fill();
  tgCtx.fillStyle = "#d94f30";
  tgCtx.beginPath(); tgCtx.arc(128, 128, 26, 0, Math.PI * 2); tgCtx.fill();
  // Crosshair ticks
  tgCtx.strokeStyle = "rgba(24,20,16,0.7)";
  tgCtx.lineWidth = 5;
  tgCtx.beginPath(); tgCtx.moveTo(128, 22); tgCtx.lineTo(128, 234); tgCtx.stroke();
  tgCtx.beginPath(); tgCtx.moveTo(22, 128); tgCtx.lineTo(234, 128); tgCtx.stroke();
  const targetMap = finalize(new THREE.CanvasTexture(tgCan), true, false);

  // 8. Military Crate Texture
  const [crCan, crCtx] = makeCanvas(256, 256);
  crCtx.fillStyle = "#6b5a3c";
  crCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    crCtx.strokeStyle = "#3b301f";
    crCtx.lineWidth = 3;
    crCtx.beginPath(); crCtx.moveTo(0, y); crCtx.lineTo(256, y); crCtx.stroke();
  }
  crCtx.strokeStyle = "#483a24";
  crCtx.lineWidth = 18;
  crCtx.strokeRect(9, 9, 238, 238);
  crCtx.beginPath(); crCtx.moveTo(18, 18); crCtx.lineTo(238, 238); crCtx.stroke();
  crCtx.strokeStyle = "#c9a646";
  crCtx.lineWidth = 4;
  crCtx.strokeRect(86, 108, 84, 40);
  const crateMap = finalize(new THREE.CanvasTexture(crCan), true, false);

  // 9. Soft Radial Contact Shadow Texture
  const [shCan, shCtx] = makeCanvas(256, 256);
  const shGrad = shCtx.createRadialGradient(128, 128, 24, 128, 128, 124);
  shGrad.addColorStop(0, "rgba(18, 12, 6, 0.72)");
  shGrad.addColorStop(0.65, "rgba(18, 12, 6, 0.34)");
  shGrad.addColorStop(1, "rgba(18, 12, 6, 0)");
  shCtx.fillStyle = shGrad;
  shCtx.fillRect(0, 0, 256, 256);
  const contactShadow = finalize(new THREE.CanvasTexture(shCan), true, false);

  // 10. Volumetric Smoke Puff Sprite Texture
  const [smCan, smCtx] = makeCanvas(128, 128);
  const smGrad = smCtx.createRadialGradient(64, 64, 8, 64, 64, 60);
  smGrad.addColorStop(0, "rgba(255,255,255,0.95)");
  smGrad.addColorStop(0.45, "rgba(225,220,210,0.62)");
  smGrad.addColorStop(1, "rgba(180,175,165,0)");
  smCtx.fillStyle = smGrad;
  smCtx.fillRect(0, 0, 128, 128);
  const smokePuff = finalize(new THREE.CanvasTexture(smCan), true, false);

  // 11. Additive Muzzle Blast / Flare Glow Texture
  const [flCan, flCtx] = makeCanvas(128, 128);
  const flGrad = flCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  flGrad.addColorStop(0, "rgba(255,255,245,1)");
  flGrad.addColorStop(0.28, "rgba(255,212,115,0.9)");
  flGrad.addColorStop(0.6, "rgba(255,115,35,0.35)");
  flGrad.addColorStop(1, "rgba(255,60,10,0)");
  flCtx.fillStyle = flGrad;
  flCtx.fillRect(0, 0, 128, 128);
  const flareGlow = finalize(new THREE.CanvasTexture(flCan), true, false);

  // 12. Impact Scorch Crater Decal
  const [scCan, scCtx] = makeCanvas(256, 256);
  const scGrad = scCtx.createRadialGradient(128, 128, 10, 128, 128, 120);
  scGrad.addColorStop(0, "rgba(14, 11, 8, 0.92)");
  scGrad.addColorStop(0.45, "rgba(38, 28, 19, 0.65)");
  scGrad.addColorStop(0.75, "rgba(72, 54, 34, 0.28)");
  scGrad.addColorStop(1, "rgba(72, 54, 34, 0)");
  scCtx.fillStyle = scGrad;
  scCtx.beginPath();
  scCtx.arc(128, 128, 120, 0, Math.PI * 2);
  scCtx.fill();
  // Radial soot rays
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + rand() * 0.2;
    const len = 70 + rand() * 52;
    scCtx.strokeStyle = "rgba(16, 12, 8, 0.45)";
    scCtx.lineWidth = 4 + rand() * 7;
    scCtx.beginPath();
    scCtx.moveTo(128, 128);
    scCtx.lineTo(128 + Math.cos(a) * len, 128 + Math.sin(a) * len);
    scCtx.stroke();
  }
  const scorchDecal = finalize(new THREE.CanvasTexture(scCan), true, false);

  // 13. Dual Track Tread Imprint Decal
  const [tmCan, tmCtx] = makeCanvas(64, 64);
  tmCtx.clearRect(0, 0, 64, 64);
  tmCtx.fillStyle = "rgba(42, 30, 18, 0.46)";
  tmCtx.fillRect(6, 10, 20, 14);
  tmCtx.fillRect(38, 10, 20, 14);
  tmCtx.fillRect(6, 38, 20, 14);
  tmCtx.fillRect(38, 38, 20, 14);
  const trackMark = finalize(new THREE.CanvasTexture(tmCan), true, false);

  // 14. Additional Tank Camo Variants (Sand-Tan Light, Feldgrau Heavy, Pine-Olive TD)
  const makeCamoMap = (base: string, swatches: string[], seedOffset: number) => {
    const r = mulberry32(4211 + seedOffset);
    const [can, ctx] = makeCanvas(512, 512);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 46; i++) {
      ctx.fillStyle = swatches[i % swatches.length];
      ctx.globalAlpha = 0.25 + r() * 0.22;
      ctx.beginPath();
      ctx.ellipse(r() * 512, r() * 512, 26 + r() * 72, 18 + r() * 52, r() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "rgba(24, 22, 18, 0.5)";
    ctx.lineWidth = 2;
    for (let p = 0; p <= 512; p += 128) {
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(512, p); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, 512); ctx.stroke();
    }
    for (let i = 0; i < 2000; i++) {
      ctx.fillStyle = r() > 0.5 ? "rgba(220,210,190,0.08)" : "rgba(20,18,16,0.1)";
      ctx.fillRect(r() * 512, r() * 512, 2, 2);
    }
    ctx.strokeStyle = "rgba(215, 210, 198, 0.22)";
    ctx.lineWidth = 1;
    for (let i = 0; i < 34; i++) {
      const x1 = r() * 512;
      const y1 = r() * 512;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 + (r() - 0.5) * 26, y1 + (r() - 0.5) * 14); ctx.stroke();
    }
    return finalize(new THREE.CanvasTexture(can), true);
  };

  const armorSand = makeCamoMap("#8f7a52", ["#73603e", "#a89166", "#584a31", "#826b42"], 101);
  const armorSlate = makeCamoMap("#474d50", ["#363b3e", "#585f63", "#2d3134", "#665e52"], 202);
  const armorPine = makeCamoMap("#46523d", ["#35402e", "#5a664c", "#2d3427", "#6f5b3b"], 303);
  const armorOliveTech = makeCamoMap("#5a5c4b", ["#424538", "#6d6e58", "#2f3328", "#807354"], 404);
  const armorHex = makeCamoMap("#6e6554", ["#524b3d", "#887e6b", "#3a362d", "#9c8b6d"], 505);

  const makeDecal = (text: string, accent: string) => {
    const [can, ctx] = makeCanvas(256, 128);
    ctx.clearRect(0, 0, 256, 128);
    ctx.fillStyle = "rgba(20, 18, 14, 0.86)";
    ctx.fillRect(12, 18, 232, 92);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(18, 24, 220, 80);
    ctx.fillStyle = accent;
    ctx.font = "bold 52px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 128, 66);
    return finalize(new THREE.CanvasTexture(can), true, false);
  };

  const decalV28 = makeDecal("V-28", "#6ed4e6");
  const decalK88 = makeDecal("K-88", "#e8eef2");
  const decalS152 = makeDecal("S-152", "#ff9e5e");
  const decalZ30 = makeDecal("Z-30", "#7cf59a");
  const decalT95 = makeDecal("T-95", "#ffd269");

  // 15. Airframe Stealth/Tactical Panel & Rivet Maps (Jet A-79 & Helicopter H-52)
  const [afCan, afCtx] = makeCanvas(512, 512);
  afCtx.fillStyle = "#5c6469";
  afCtx.fillRect(0, 0, 512, 512);
  const afPatches = ["#4b5257", "#6f777d", "#3d4448", "#7d7766"];
  for (let i = 0; i < 36; i++) {
    afCtx.fillStyle = afPatches[i % afPatches.length];
    afCtx.globalAlpha = 0.25 + rand() * 0.18;
    afCtx.beginPath();
    afCtx.moveTo(rand() * 512, rand() * 512);
    afCtx.lineTo(rand() * 512, rand() * 512);
    afCtx.lineTo(rand() * 512, rand() * 512);
    afCtx.closePath();
    afCtx.fill();
  }
  afCtx.globalAlpha = 1;
  afCtx.strokeStyle = "rgba(22, 26, 30, 0.55)";
  afCtx.lineWidth = 2;
  for (let p = 0; p <= 512; p += 64) {
    afCtx.beginPath(); afCtx.moveTo(0, p); afCtx.lineTo(512, p); afCtx.stroke();
    afCtx.beginPath(); afCtx.moveTo(p, 0); afCtx.lineTo(p, 512); afCtx.stroke();
  }
  afCtx.fillStyle = "rgba(215, 225, 232, 0.35)";
  for (let y = 0; y < 512; y += 64) {
    for (let x = 0; x < 512; x += 64) {
      for (let k = 8; k < 64; k += 16) {
        afCtx.fillRect(x + k, y + 4, 2, 2);
        afCtx.fillRect(x + 4, y + k, 2, 2);
      }
    }
  }
  const airframeCamo = finalize(new THREE.CanvasTexture(afCan), true);

  const [afbCan, afbCtx] = makeCanvas(512, 512);
  afbCtx.fillStyle = "#808080";
  afbCtx.fillRect(0, 0, 512, 512);
  afbCtx.strokeStyle = "#282828";
  afbCtx.lineWidth = 2.5;
  for (let p = 0; p <= 512; p += 64) {
    afbCtx.beginPath(); afbCtx.moveTo(0, p); afbCtx.lineTo(512, p); afbCtx.stroke();
    afbCtx.beginPath(); afbCtx.moveTo(p, 0); afbCtx.lineTo(p, 512); afbCtx.stroke();
  }
  afbCtx.fillStyle = "#dcdcdc";
  for (let y = 0; y < 512; y += 64) {
    for (let x = 0; x < 512; x += 64) {
      for (let k = 8; k < 64; k += 16) {
        afbCtx.fillRect(x + k, y + 4, 2, 2);
        afbCtx.fillRect(x + 4, y + k, 2, 2);
      }
    }
  }
  const airframeBump = finalize(new THREE.CanvasTexture(afbCan), false);

  return {
    armorMap,
    armorSand,
    armorSlate,
    armorPine,
    armorOliveTech,
    armorHex,
    armorBump,
    armorRough,
    eraMap,
    trackMap,
    trackBump,
    hullNumberDecal,
    decalV28,
    decalK88,
    decalS152,
    decalZ30,
    decalT95,
    airframeCamo,
    airframeBump,
    terrainBump,
    terrainRough,
    concreteMap,
    concreteBump,
    targetMap,
    crateMap,
    contactShadow,
    smokePuff,
    flareGlow,
    scorchDecal,
    trackMark,
    dispose: () => all.forEach((t) => t.dispose()),
  };
}
