import type { AmmoType } from "./types";

/**
 * Procedural Web Audio Foley Engine for M-74 Ironclad:
 * - Layered 120mm cannon blast (sub-bass thump, supersonic crack, breech clank, canyon echo!)
 * - Distinct APFSDS / HE / INC acoustic signatures
 * - Brass casing metallic clink + breech reload lock
 * - Continuous diesel turbine engine + turbocharger whine + track clatter synced to velocity
 * - Hydraulic turret traverse servo hum
 * - Ground/steel impact explosions & armor ricochet clang
 */
export class TankAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Continuous loops
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private turretOsc: OscillatorNode | null = null;
  private turretGain: GainNode | null = null;
  private trackNoiseSrc: AudioBufferSourceNode | null = null;
  private trackFilter: BiquadFilterNode | null = null;
  private trackGain: GainNode | null = null;
  private jetNoiseSrc: AudioBufferSourceNode | null = null;
  private jetFilter: BiquadFilterNode | null = null;
  private jetGain: GainNode | null = null;
  private jetWhineOsc: OscillatorNode | null = null;
  private jetWhineGain: GainNode | null = null;
  private heliGain: GainNode | null = null;
  private heliFilter: BiquadFilterNode | null = null;
  private heliNoiseSrc: AudioBufferSourceNode | null = null;
  private heliChopPhase = 0;
  private seekerBeepTimer = 0;
  private rwrBeepTimer = 0;

  // Music track element
  private musicAudio: HTMLAudioElement | null = null;
  private musicUrl: string | null = null;
  private muted = false;
  private started = false;
  private trackPulsePhase = 0;

  public unlock(): void {
    if (this.started) {
      if (this.ctx?.state === "suspended") {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.85;
    this.masterGain.connect(this.ctx.destination);

    // Pre-bake 2-second white noise buffer
    const sampleRate = this.ctx.sampleRate;
    this.noiseBuffer = this.ctx.createBuffer(1, sampleRate * 2, sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // 1. Diesel V12 engine rumble
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = "lowpass";
    this.engineFilter.frequency.value = 115;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.08;
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.engineOsc1 = this.ctx.createOscillator();
    this.engineOsc1.type = "sawtooth";
    this.engineOsc1.frequency.value = 34;
    this.engineOsc1.connect(this.engineFilter);
    this.engineOsc1.start();

    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = "triangle";
    this.engineOsc2.frequency.value = 68;
    this.engineOsc2.connect(this.engineFilter);
    this.engineOsc2.start();

    // 2. Subtle turbine/turbocharger whine
    this.turboOsc = this.ctx.createOscillator();
    this.turboOsc.type = "sine";
    this.turboOsc.frequency.value = 360;
    this.turboGain = this.ctx.createGain();
    this.turboGain.gain.value = 0.0;
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.masterGain);
    this.turboOsc.start();

    // 3. Hydraulic turret traverse servo hum
    this.turretOsc = this.ctx.createOscillator();
    this.turretOsc.type = "sawtooth";
    this.turretOsc.frequency.value = 148;
    const tFilter = this.ctx.createBiquadFilter();
    tFilter.type = "bandpass";
    tFilter.frequency.value = 420;
    tFilter.Q.value = 3.2;
    this.turretGain = this.ctx.createGain();
    this.turretGain.gain.value = 0;
    this.turretOsc.connect(tFilter);
    tFilter.connect(this.turretGain);
    this.turretGain.connect(this.masterGain);
    this.turretOsc.start();

    // 4. Metallic track tread clatter loop
    this.trackNoiseSrc = this.ctx.createBufferSource();
    this.trackNoiseSrc.buffer = this.noiseBuffer;
    this.trackNoiseSrc.loop = true;
    this.trackFilter = this.ctx.createBiquadFilter();
    this.trackFilter.type = "bandpass";
    this.trackFilter.frequency.value = 260;
    this.trackFilter.Q.value = 1.6;
    this.trackGain = this.ctx.createGain();
    this.trackGain.gain.value = 0;
    this.trackNoiseSrc.connect(this.trackFilter);
    this.trackFilter.connect(this.trackGain);
    this.trackGain.connect(this.masterGain);
    this.trackNoiseSrc.start();

    // 5. Continuous Supersonic Jet Afterburner Roar & Turbine Whistle
    this.jetNoiseSrc = this.ctx.createBufferSource();
    this.jetNoiseSrc.buffer = this.noiseBuffer;
    this.jetNoiseSrc.loop = true;
    this.jetFilter = this.ctx.createBiquadFilter();
    this.jetFilter.type = "bandpass";
    this.jetFilter.frequency.value = 360;
    this.jetFilter.Q.value = 0.7;
    this.jetGain = this.ctx.createGain();
    this.jetGain.gain.value = 0;
    this.jetNoiseSrc.connect(this.jetFilter);
    this.jetFilter.connect(this.jetGain);
    this.jetGain.connect(this.masterGain);
    this.jetNoiseSrc.start();

    this.jetWhineOsc = this.ctx.createOscillator();
    this.jetWhineOsc.type = "triangle";
    this.jetWhineOsc.frequency.value = 620;
    this.jetWhineGain = this.ctx.createGain();
    this.jetWhineGain.gain.value = 0;
    this.jetWhineOsc.connect(this.jetWhineGain);
    this.jetWhineGain.connect(this.masterGain);
    this.jetWhineOsc.start();

    // 6. Continuous Attack Helicopter Rotor Blade-Slap Loop
    this.heliNoiseSrc = this.ctx.createBufferSource();
    this.heliNoiseSrc.buffer = this.noiseBuffer;
    this.heliNoiseSrc.loop = true;
    this.heliFilter = this.ctx.createBiquadFilter();
    this.heliFilter.type = "lowpass";
    this.heliFilter.frequency.value = 180;
    this.heliGain = this.ctx.createGain();
    this.heliGain.gain.value = 0;
    this.heliNoiseSrc.connect(this.heliFilter);
    this.heliFilter.connect(this.heliGain);
    this.heliGain.connect(this.masterGain);
    this.heliNoiseSrc.start();

    this.started = true;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.85, this.ctx.currentTime, 0.03);
    }
    if (this.musicAudio) {
      this.musicAudio.muted = mute;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateContinuous(
    speedAbs: number,
    throttleAbs: number,
    turnRateAbs: number,
    turretAngVelAbs: number,
    boost: boolean,
    paused: boolean,
    dt: number,
    engineBaseFreq = 34
  ): void {
    if (!this.started || !this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (paused) {
      this.engineGain.gain.setTargetAtTime(0.012, now, 0.08);
      this.turboGain?.gain.setTargetAtTime(0, now, 0.08);
      this.turretGain?.gain.setTargetAtTime(0, now, 0.05);
      this.trackGain?.gain.setTargetAtTime(0, now, 0.05);
      return;
    }

    const load = Math.min(1, speedAbs / 15 + throttleAbs * 0.25 + turnRateAbs * 0.25);
    const freqBase = engineBaseFreq + load * (engineBaseFreq * 1.15) + (boost ? 12 : 0);
    this.engineOsc1.frequency.setTargetAtTime(freqBase, now, 0.07);
    this.engineOsc2.frequency.setTargetAtTime(freqBase * 2.02, now, 0.07);
    this.engineFilter.frequency.setTargetAtTime(95 + load * 290, now, 0.08);
    this.engineGain.gain.setTargetAtTime(0.065 + load * 0.11, now, 0.08);

    if (this.turboOsc && this.turboGain) {
      this.turboOsc.frequency.setTargetAtTime(340 + load * 540 + (boost ? 310 : 0), now, 0.12);
      this.turboGain.gain.setTargetAtTime(load * (boost ? 0.028 : 0.012), now, 0.1);
    }

    if (this.turretOsc && this.turretGain) {
      const active = turretAngVelAbs > 0.04 ? Math.min(1, turretAngVelAbs / 2.2) : 0;
      this.turretOsc.frequency.setTargetAtTime(125 + active * 82, now, 0.04);
      this.turretGain.gain.setTargetAtTime(active * 0.042, now, 0.04);
    }

    if (this.trackGain && this.trackFilter) {
      const moveAmt = Math.min(1, (speedAbs + turnRateAbs * 2.2) / 10);
      this.trackPulsePhase += dt * (4 + moveAmt * 18);
      const clatter = 0.55 + Math.sin(this.trackPulsePhase) * 0.45;
      this.trackFilter.frequency.setTargetAtTime(220 + moveAmt * 360, now, 0.06);
      this.trackGain.gain.setTargetAtTime(moveAmt * 0.088 * clatter, now, 0.04);
    }
  }

  public updateFlightAudio(
    mode: "none" | "jet" | "heli",
    speedNorm: number,
    boosting: boolean,
    braking: boolean,
    lockState: "none" | "locking" | "locked",
    missileIncoming: boolean,
    dt: number
  ): void {
    if (!this.started || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    if (this.jetGain && this.jetFilter && this.jetWhineOsc && this.jetWhineGain) {
      if (mode === "jet") {
        const thrust = Math.max(0.25, Math.min(1.4, speedNorm + (boosting ? 0.45 : braking ? -0.25 : 0)));
        this.jetFilter.frequency.setTargetAtTime(280 + thrust * 680, now, 0.09);
        this.jetGain.gain.setTargetAtTime(0.085 + thrust * (boosting ? 0.14 : 0.075), now, 0.09);
        this.jetWhineOsc.frequency.setTargetAtTime(520 + thrust * 540, now, 0.1);
        this.jetWhineGain.gain.setTargetAtTime(0.016 + thrust * 0.014, now, 0.08);
      } else {
        this.jetGain.gain.setTargetAtTime(0, now, 0.08);
        this.jetWhineGain.gain.setTargetAtTime(0, now, 0.08);
      }
    }

    if (this.heliGain && this.heliFilter) {
      if (mode === "heli") {
        this.heliChopPhase += dt * (28 + speedNorm * 16);
        const slap = 0.35 + Math.pow(Math.max(0, Math.sin(this.heliChopPhase)), 2) * 0.65;
        this.heliFilter.frequency.setTargetAtTime(140 + speedNorm * 130, now, 0.06);
        this.heliGain.gain.setTargetAtTime((0.12 + speedNorm * 0.05) * slap, now, 0.03);
      } else {
        this.heliGain.gain.setTargetAtTime(0, now, 0.08);
      }
    }

    // Authentic IR Seeker Lock Tone!
    if (lockState !== "none") {
      this.seekerBeepTimer -= dt;
      if (this.seekerBeepTimer <= 0) {
        this.seekerBeepTimer = lockState === "locked" ? 0.11 : 0.28;
        const o = this.ctx.createOscillator();
        o.type = "triangle";
        o.frequency.setValueAtTime(lockState === "locked" ? 1320 : 720, now);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(lockState === "locked" ? 0.12 : 0.065, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + (lockState === "locked" ? 0.08 : 0.16));
        o.connect(g);
        g.connect(this.masterGain);
        o.start(now);
        o.stop(now + 0.18);
      }
    } else {
      this.seekerBeepTimer = 0;
    }

    // Urgent RWR Missile Incoming Alarm!
    if (missileIncoming) {
      this.rwrBeepTimer -= dt;
      if (this.rwrBeepTimer <= 0) {
        this.rwrBeepTimer = 0.21;
        const o = this.ctx.createOscillator();
        o.type = "sawtooth";
        o.frequency.setValueAtTime(1580, now);
        o.frequency.setValueAtTime(1140, now + 0.065);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.11, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        o.connect(g);
        g.connect(this.masterGain);
        o.start(now);
        o.stop(now + 0.15);
      }
    } else {
      this.rwrBeepTimer = 0;
    }
  }

  public playMissileLaunch(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(1650, now);
    f.frequency.exponentialRampToValueAtTime(420, now + 0.85);
    f.Q.value = 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.48, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.92);
    n.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    n.start(now);
    n.stop(now + 0.96);

    const thump = this.ctx.createOscillator();
    thump.type = "sine";
    thump.frequency.setValueAtTime(185, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.25);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.36, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    thump.connect(tg);
    tg.connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.3);
  }

  public playFlarePop(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t0 = now + i * 0.075;
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = "highpass";
      f.frequency.value = 1400;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.24, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
      n.connect(f);
      f.connect(g);
      g.connect(this.masterGain);
      n.start(t0);
      n.stop(t0 + 0.16);
    }
  }

  public playKillDing(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // War Thunder style crisp metallic target-destroyed chime
    for (const [f, off, amp] of [
      [880, 0, 0.18],
      [1318, 0.04, 0.16],
      [1760, 0.09, 0.12],
    ]) {
      const o = this.ctx.createOscillator();
      o.type = "triangle";
      o.frequency.setValueAtTime(f, now + off);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(amp, now + off);
      g.gain.exponentialRampToValueAtTime(0.001, now + off + 0.35);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(now + off);
      o.stop(now + off + 0.38);
    }
  }

  public playCannonShot(ammo: AmmoType, boomMult = 1.0): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const pitchVar = (0.96 + Math.random() * 0.08) / Math.pow(boomMult, 0.35);
    const isHe = ammo === "he";
    const isInc = ammo === "inc";

    // 1. Chest-thumping sub-bass punch scaled by caliber
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = "sine";
    subOsc.frequency.setValueAtTime((isHe ? 128 : 155) * pitchVar, now);
    subOsc.frequency.exponentialRampToValueAtTime(Math.max(18, (isHe ? 21 : 28) / Math.pow(boomMult, 0.25)), now + (isHe ? 0.55 : 0.34) * Math.min(1.4, boomMult));
    subGain.gain.setValueAtTime(Math.min(1.15, (isHe ? 0.98 : 0.85) * (0.8 + boomMult * 0.22)), now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + (isHe ? 0.65 : 0.42) * Math.min(1.4, boomMult));
    subOsc.connect(subGain);
    subGain.connect(this.masterGain);
    subOsc.start(now);
    subOsc.stop(now + 0.95);

    // 2. Supersonic muzzle crack (razor transient bandpassed noise)
    const crackSrc = ctx.createBufferSource();
    crackSrc.buffer = this.noiseBuffer;
    const crackFilter = ctx.createBiquadFilter();
    crackFilter.type = isHe ? "lowpass" : "bandpass";
    crackFilter.frequency.setValueAtTime((isHe ? 1400 : ammo === "apfsds" ? 2600 : 1900) / Math.pow(boomMult, 0.35), now);
    crackFilter.frequency.exponentialRampToValueAtTime(220, now + 0.24);
    crackFilter.Q.value = ammo === "apfsds" ? 1.1 : 0.7;
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(Math.min(1.1, (ammo === "apfsds" ? 0.92 : 0.82) * (0.82 + boomMult * 0.18)), now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + (isHe ? 0.42 : 0.28) * Math.min(1.35, boomMult));
    crackSrc.connect(crackFilter);
    crackFilter.connect(crackGain);
    crackGain.connect(this.masterGain);
    crackSrc.start(now);
    crackSrc.stop(now + 0.62);

    // 3. Multi-tap desert canyon reverberation echo!
    for (const [delay, amp, cutoff] of [
      [0.24, 0.38, 620],
      [0.58, 0.24, 380],
      [1.05, 0.14, 240],
    ]) {
      const eSrc = ctx.createBufferSource();
      eSrc.buffer = this.noiseBuffer;
      const eFilter = ctx.createBiquadFilter();
      eFilter.type = "lowpass";
      eFilter.frequency.setValueAtTime(cutoff * pitchVar, now + delay);
      const eGain = ctx.createGain();
      eGain.gain.setValueAtTime(0.0001, now + delay - 0.01);
      eGain.gain.linearRampToValueAtTime(amp * (isHe ? 1.25 : 1.0), now + delay + 0.04);
      eGain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.65);
      eSrc.connect(eFilter);
      eFilter.connect(eGain);
      eGain.connect(this.masterGain);
      eSrc.start(now + delay);
      eSrc.stop(now + delay + 0.72);
    }

    // 4. Incendiary crackling thermal roar layer
    if (isInc) {
      const sSrc = ctx.createBufferSource();
      sSrc.buffer = this.noiseBuffer;
      const sFilt = ctx.createBiquadFilter();
      sFilt.type = "highpass";
      sFilt.frequency.value = 1800;
      const sGain = ctx.createGain();
      sGain.gain.setValueAtTime(0.28, now);
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      sSrc.connect(sFilt);
      sFilt.connect(sGain);
      sGain.connect(this.masterGain);
      sSrc.start(now);
      sSrc.stop(now + 0.56);
    }

    // 5. Mechanical breech clank & hydraulic recoil slide (~0.11s)
    const clankOsc = ctx.createOscillator();
    clankOsc.type = "square";
    clankOsc.frequency.setValueAtTime(420, now + 0.08);
    clankOsc.frequency.exponentialRampToValueAtTime(160, now + 0.19);
    const clankGain = ctx.createGain();
    clankGain.gain.setValueAtTime(0.0001, now + 0.075);
    clankGain.gain.linearRampToValueAtTime(0.14, now + 0.085);
    clankGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    clankOsc.connect(clankGain);
    clankGain.connect(this.masterGain);
    clankOsc.start(now + 0.075);
    clankOsc.stop(now + 0.24);

    // 6. Delayed brass stub casing bounce clink (~0.62s)
    const cTime = now + 0.62 + Math.random() * 0.15;
    for (const [dtOff, f, v] of [[0, 2240, 0.09], [0.16, 2680, 0.05]]) {
      const kOsc = ctx.createOscillator();
      kOsc.type = "triangle";
      kOsc.frequency.setValueAtTime(f * pitchVar, cTime + dtOff);
      const kGain = ctx.createGain();
      kGain.gain.setValueAtTime(v, cTime + dtOff);
      kGain.gain.exponentialRampToValueAtTime(0.001, cTime + dtOff + 0.12);
      kOsc.connect(kGain);
      kGain.connect(this.masterGain);
      kOsc.start(cTime + dtOff);
      kOsc.stop(cTime + dtOff + 0.14);
    }
  }

  public playImpact(kind: "ground" | "steel" | "prop", ammo: AmmoType, distanceMeters: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const atten = Math.max(0.2, Math.min(1, 34 / Math.max(12, distanceMeters)));
    const isHeavy = ammo === "he" || kind === "prop";

    // Low boom
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(isHeavy ? 96 : 120, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + (isHeavy ? 0.52 : 0.3));
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.75 * atten, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isHeavy ? 0.6 : 0.35));
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.65);

    // Debris explosion noise
    const nSrc = ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const nFilt = ctx.createBiquadFilter();
    nFilt.type = "lowpass";
    nFilt.frequency.setValueAtTime(isHeavy ? 920 : 1250, now);
    nFilt.frequency.exponentialRampToValueAtTime(140, now + 0.5);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.55 * atten, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + (isHeavy ? 0.72 : 0.4));
    nSrc.connect(nFilt);
    nFilt.connect(nGain);
    nGain.connect(this.masterGain);
    nSrc.start(now);
    nSrc.stop(now + 0.78);

    // Heavy armored steel clang + ricochet zing!
    if (kind === "steel") {
      const ringOsc = ctx.createOscillator();
      ringOsc.type = "triangle";
      ringOsc.frequency.setValueAtTime(760 + Math.random() * 140, now);
      ringOsc.frequency.exponentialRampToValueAtTime(520, now + 0.35);
      const rGain = ctx.createGain();
      rGain.gain.setValueAtTime(0.38 * atten, now);
      rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      ringOsc.connect(rGain);
      rGain.connect(this.masterGain);
      ringOsc.start(now);
      ringOsc.stop(now + 0.5);

      const zing = ctx.createOscillator();
      zing.type = "sine";
      zing.frequency.setValueAtTime(2400, now);
      zing.frequency.exponentialRampToValueAtTime(680, now + 0.28);
      const zGain = ctx.createGain();
      zGain.gain.setValueAtTime(0.16 * atten, now);
      zGain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      zing.connect(zGain);
      zGain.connect(this.masterGain);
      zing.start(now);
      zing.stop(now + 0.32);
    }
  }

  public playReloadReady(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(580, now);
    o.frequency.setValueAtTime(840, now + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.16);
  }

  public playAircraftFlyby(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Turbine/prop Doppler roar sweep
    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    nSrc.loop = true;
    const filt = this.ctx.createBiquadFilter();
    filt.type = "bandpass";
    filt.frequency.setValueAtTime(320, now);
    filt.frequency.exponentialRampToValueAtTime(1180, now + 1.2);
    filt.frequency.exponentialRampToValueAtTime(220, now + 2.8);
    filt.Q.value = 1.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.42, now + 1.0);
    g.gain.exponentialRampToValueAtTime(0.001, now + 2.9);
    nSrc.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    nSrc.start(now);
    nSrc.stop(now + 3.0);

    // Propeller harmonic drone
    const pOsc = this.ctx.createOscillator();
    pOsc.type = "sawtooth";
    pOsc.frequency.setValueAtTime(115, now);
    pOsc.frequency.exponentialRampToValueAtTime(64, now + 2.7);
    const pG = this.ctx.createGain();
    pG.gain.setValueAtTime(0.001, now);
    pG.gain.linearRampToValueAtTime(0.11, now + 0.9);
    pG.gain.exponentialRampToValueAtTime(0.001, now + 2.8);
    pOsc.connect(pG);
    pG.connect(this.masterGain);
    pOsc.start(now);
    pOsc.stop(now + 2.9);
  }

  public playAutocannonShot(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(220 + Math.random() * 40, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.08);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.24, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 1600;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.22, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    n.connect(f);
    f.connect(ng);
    ng.connect(this.masterGain);
    n.start(now);
    n.stop(now + 0.09);
  }

  public playBombDrop(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(1480, now);
    o.frequency.exponentialRampToValueAtTime(280, now + 1.15);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + 1.25);
  }

  public playCaptureChime(isAlly: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const freqs = isAlly ? [440, 554, 659] : [330, 277];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const o = this.ctx.createOscillator();
      o.type = "triangle";
      o.frequency.setValueAtTime(f, now + idx * 0.09);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, now + idx * 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.36);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(now + idx * 0.09);
      o.stop(now + idx * 0.09 + 0.38);
    });
  }

  public playMachineGunShot(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "square";
    osc.frequency.setValueAtTime(280 + Math.random() * 50, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.045);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.13, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(og);
    og.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.055);

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 2100;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.14, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
    n.connect(f);
    f.connect(ng);
    ng.connect(this.masterGain);
    n.start(now);
    n.stop(now + 0.055);
  }

  public playSmokeLaunch(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    // Mortar pop + compressed gas hiss
    for (let i = 0; i < 2; i++) {
      const t0 = now + i * 0.07;
      const o = this.ctx.createOscillator();
      o.type = "sine";
      o.frequency.setValueAtTime(190 - i * 25, t0);
      o.frequency.exponentialRampToValueAtTime(52, t0 + 0.14);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.32, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(t0);
      o.stop(t0 + 0.18);
    }
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(1400, now);
    f.frequency.exponentialRampToValueAtTime(620, now + 1.1);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.01, now);
    ng.gain.linearRampToValueAtTime(0.24, now + 0.14);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    n.connect(f);
    f.connect(ng);
    ng.connect(this.masterGain);
    n.start(now);
    n.stop(now + 1.3);
  }

  public playArtilleryWhistle(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(1650 + Math.random() * 180, now);
    o.frequency.exponentialRampToValueAtTime(340, now + 0.62);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    o.connect(g);
    g.connect(this.masterGain);
    o.start(now);
    o.stop(now + 0.68);
  }

  public playRepairChime(complete: boolean): void {
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const notes = complete ? [523, 659, 784] : [360, 460];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const o = this.ctx.createOscillator();
      o.type = "triangle";
      o.frequency.setValueAtTime(freq, now + idx * 0.08);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.12, now + idx * 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.24);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(now + idx * 0.08);
      o.stop(now + idx * 0.08 + 0.26);
    });
  }

  public playInfantryShot(distanceMeters: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const atten = Math.max(0.05, Math.min(0.45, 18 / Math.max(12, distanceMeters)));
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 2400 + Math.random() * 500;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16 * atten, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    n.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    n.start(now);
    n.stop(now + 0.055);
  }

  public playRpgLaunch(distanceMeters: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const atten = Math.max(0.15, Math.min(0.95, 42 / Math.max(14, distanceMeters)));
    const now = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.setValueAtTime(980, now);
    f.frequency.exponentialRampToValueAtTime(320, now + 0.42);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32 * atten, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
    n.connect(f);
    f.connect(g);
    g.connect(this.masterGain);
    n.start(now);
    n.stop(now + 0.48);
  }

  public playComboSting(comboLevel: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const base = 440 * Math.pow(1.06, Math.min(6, comboLevel - 1));
    [base, base * 1.25, base * 1.5].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const o = this.ctx.createOscillator();
      o.type = "triangle";
      o.frequency.setValueAtTime(freq, now + idx * 0.055);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.15, now + idx * 0.055);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.28);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(now + idx * 0.055);
      o.stop(now + idx * 0.055 + 0.3);
    });
  }

  public playIncomingWarning(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t0 = now + i * 0.16;
      const o = this.ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.setValueAtTime(680, t0);
      o.frequency.setValueAtTime(520, t0 + 0.07);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.09, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.13);
      o.connect(g);
      g.connect(this.masterGain);
      o.start(t0);
      o.stop(t0 + 0.14);
    }
  }

  public playMusicBlob(blob: Blob): void {
    if (this.musicUrl) {
      URL.revokeObjectURL(this.musicUrl);
    }
    this.musicUrl = URL.createObjectURL(blob);
    if (!this.musicAudio) {
      this.musicAudio = new Audio();
      this.musicAudio.loop = true;
    }
    this.musicAudio.src = this.musicUrl;
    this.musicAudio.volume = 0.42;
    this.musicAudio.muted = this.muted;
    void this.musicAudio.play().catch(() => {
      // Autoplay guard: user can click play manually
    });
  }

  public stopMusic(): void {
    if (this.musicAudio) {
      this.musicAudio.pause();
    }
  }

  public dispose(): void {
    this.stopMusic();
    if (this.musicUrl) URL.revokeObjectURL(this.musicUrl);
    this.ctx?.close().catch(() => undefined);
    this.ctx = null;
    this.started = false;
  }
}
