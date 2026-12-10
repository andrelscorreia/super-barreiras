(() => {
  'use strict';

  const THREE = window.THREE;

  /* ==========================================================================
   * GUARD DE SOFTWARE WEBGL (SwiftShader / llvmpipe / WARP)
   * ========================================================================== */
  const isSoftwareGl = (() => {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch (_) {
      return false;
    }
  })();

  const previewParam = new URLSearchParams(window.location.search).get('preview');
  const isPreviewMode = previewParam === '1' || previewParam === 'true';

  const ua = navigator.userAgent || '';
  const isSmartTv = /SmartTV|Tizen|NetCast|WebTV|HbbTV|Web0S|VIDAA|CrKey|BRAVIA|AFTB|AFTT|AFTS|Shield/i.test(ua);

  /* ==========================================================================
   * CONSTANTES & PERFIS DOS 6 PERSONAGENS (3 FEMININO, 3 MASCULINO)
   * ========================================================================== */
  const MAX_PLAYERS = 6;
  const LANE_WIDTH = 2.85;
  const TRACK_WIDTH = MAX_PLAYERS * LANE_WIDTH;
  const LANE_CENTERS_Z = Array.from(
    { length: MAX_PLAYERS },
    (_, i) => (i - (MAX_PLAYERS - 1) / 2) * LANE_WIDTH
  );

  const LANE_COLORS = [
    { name: 'Azul', hex: '#3b82f6', num: 0x3b82f6 },
    { name: 'Vermelho', hex: '#ef4444', num: 0xef4444 },
    { name: 'Verde', hex: '#22c55e', num: 0x22c55e },
    { name: 'Amarelo', hex: '#eab308', num: 0xeab308 },
    { name: 'Roxo', hex: '#a855f7', num: 0xa855f7 },
    { name: 'Laranja', hex: '#f97316', num: 0xf97316 },
  ];

  // Baseado nos 6 personagens estilizados da referência enviada
  const CHARACTERS = [
    {
      id: 'bia',
      name: 'Bia',
      gender: 'F',
      skin: 0xf6c7a0,
      hairStyle: 'longWavy',
      hairColor: 0x6b3a22,
      shirtType: 'striped',
      shirtMain: '#ef4444',
      shirtAlt: '#f8fafc',
      shortsColor: 0x78716c,
      shoeColor: 0xdc2626,
      socksHigh: true,
      badgeBg: '#ef4444',
    },
    {
      id: 'lia',
      name: 'Lia',
      gender: 'F',
      skin: 0x9c6239,
      hairStyle: 'curlyAfro',
      hairColor: 0x18181b,
      shirtType: 'solidStrap',
      shirtMain: '#f8fafc',
      shirtAlt: '#64748b',
      shortsColor: 0x1e293b,
      shoeColor: 0x1d4ed8,
      hasHeadband: true,
      badgeBg: '#3b82f6',
    },
    {
      id: 'leo',
      name: 'Léo',
      gender: 'M',
      skin: 0xf7cbb0,
      hairStyle: 'messySpiky',
      hairColor: 0x9a4b26,
      shirtType: 'poloVest',
      shirtMain: '#f97316',
      shirtAlt: '#e0f2fe',
      shortsColor: 0x57534e,
      shoeColor: 0x78350f,
      badgeBg: '#f97316',
    },
    {
      id: 'maya',
      name: 'Maya',
      gender: 'F',
      skin: 0xf8d2b8,
      hairStyle: 'shoulderWavy',
      hairColor: 0x9a5b32,
      shirtType: 'hoodieYellow',
      shirtMain: '#facc15',
      shirtAlt: '#e2e8f0',
      shortsColor: 0xa8a29e,
      shoeColor: 0xea580c,
      badgeBg: '#eab308',
    },
    {
      id: 'teo',
      name: 'Téo',
      gender: 'M',
      skin: 0xd99b66,
      hairStyle: 'curlyTop',
      hairColor: 0x3b2214,
      shirtType: 'raglan',
      shirtMain: '#f8fafc',
      shirtAlt: '#dc2626',
      shortsColor: 0x64748b,
      shoeColor: 0x9ca3af,
      badgeBg: '#22c55e',
    },
    {
      id: 'caio',
      name: 'Caio',
      gender: 'M',
      skin: 0xf5c8a8,
      hairStyle: 'sidePart',
      hairColor: 0x111827,
      shirtType: 'collarWhite',
      shirtMain: '#f8fafc',
      shirtAlt: '#cbd5e1',
      shortsColor: 0xb59c7e,
      shoeColor: 0x92400e,
      badgeBg: '#a855f7',
    },
  ];

  const DISTANCES = [100, 300, 500];

  // Física justa e idêntica para todos os corredores (ninguém tem vantagem!)
  const PHYS = {
    maxRunSpeed: 11.4,
    accel: 34.0,
    decel: 22.0,
    brakeDecel: 42.0,
    jumpVel: 11.4,
    gravity: 34.0,
    jumpBufferSec: 0.22,
    coyoteSec: 0.08,
    tumbleDuration: 0.96,
    tumbleSpeed: 2.3,
  };

  /* ==========================================================================
   * ÁUDIO PROCEDURAL DE ESTÁDIO (Web Audio API)
   * ========================================================================== */
  let audioCtx = null;
  let muted = false;

  function unlockAudio() {
    if (!audioCtx) {
      try {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      } catch (_) {
        audioCtx = null;
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }

  window.addEventListener('pointerdown', unlockAudio);
  window.addEventListener('keydown', unlockAudio);

  function playTone(f0, f1, dur, type = 'triangle', vol = 0.12, delay = 0) {
    if (muted || !audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const t = audioCtx.currentTime + delay;
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    }
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function playNoise(dur, vol = 0.16, cutoff = 900) {
    if (muted || !audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    const len = Math.floor(audioCtx.sampleRate * dur);
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = audioCtx.createBufferSource();
    src.buffer = buf;
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const g = audioCtx.createGain();
    g.gain.setValueAtTime(vol, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(audioCtx.destination);
    src.start();
  }

  // Trilha sonora arcade estilo SNES durante a corrida
  const BGM_MELODY = [523.25, 659.25, 783.99, 659.25, 880.0, 783.99, 659.25, 587.33, 523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 392.0];
  const BGM_BASS = [130.81, 130.81, 196.0, 196.0, 174.61, 174.61, 196.0, 196.0, 130.81, 130.81, 164.81, 164.81, 146.83, 196.0, 130.81, 130.81];
  let bgmTimer = 0;
  let bgmStep = 0;

  function stepMusic(dt) {
    if (muted || isPreviewMode || !audioCtx || gameState !== 'RACING') return;
    bgmTimer -= dt;
    if (bgmTimer <= 0) {
      bgmTimer = 0.19;
      const idx = bgmStep % BGM_MELODY.length;
      playTone(BGM_MELODY[idx], BGM_MELODY[idx], 0.14, 'square', 0.028);
      playTone(BGM_BASS[idx], BGM_BASS[idx], 0.17, 'triangle', 0.042);
      bgmStep++;
    }
  }

  const SFX = {
    uiClick() {
      playTone(620, 780, 0.06, 'sine', 0.08);
    },
    beepReady() {
      playTone(520, 520, 0.11, 'triangle', 0.14);
    },
    startGun() {
      playNoise(0.24, 0.28, 1600);
      playTone(180, 65, 0.18, 'sawtooth', 0.15);
      playNoise(0.7, 0.09, 1200); // Torcida vibrando na largada
    },
    jump() {
      playTone(320, 610, 0.13, 'triangle', 0.11);
    },
    clearHurdle() {
      playTone(660, 880, 0.09, 'sine', 0.07);
    },
    hitHurdle() {
      playNoise(0.2, 0.22, 650);
      playTone(230, 80, 0.22, 'sawtooth', 0.14);
      playTone(440, 190, 0.16, 'triangle', 0.09, 0.05);
    },
    waterSplash() {
      playNoise(0.26, 0.18, 2200);
      playTone(380, 220, 0.15, 'sine', 0.08);
    },
    wave() {
      playTone(587, 784, 0.08, 'sine', 0.07);
    },
    falseStart() {
      playTone(210, 140, 0.14, 'sawtooth', 0.16);
      playTone(460, 290, 0.18, 'triangle', 0.12, 0.06);
    },
    shutter() {
      playNoise(0.07, 0.2, 3400);
      playTone(980, 740, 0.06, 'sine', 0.09);
    },
    finishFanfare() {
      playNoise(0.9, 0.12, 1300); // Aplausos na chegada
      [523, 659, 784, 1046].forEach((freq, i) => {
        playTone(freq, freq, i === 3 ? 0.38 : 0.13, 'triangle', 0.14, i * 0.1);
      });
    },
  };

  /* ==========================================================================
   * DOM REFS
   * ========================================================================== */
  const mountEl = document.getElementById('canvas-mount');
  const lobbyOverlay = document.getElementById('lobby-overlay');
  const podiumOverlay = document.getElementById('podium-overlay');
  const pauseOverlay = document.getElementById('pause-overlay');
  const topHud = document.getElementById('top-hud');
  const raceDock = document.getElementById('race-dock');
  const countdownEl = document.getElementById('countdown-banner');
  const countdownText = document.getElementById('countdown-text');
  const countdownSub = document.getElementById('countdown-sub');
  const tumbleCalloutEl = document.getElementById('tumble-callout');
  const tumbleCalloutTitle = document.getElementById('tumble-callout-title');
  const tumbleCalloutSub = document.getElementById('tumble-callout-sub');

  const raceClockEl = document.getElementById('race-clock');
  const distGoalEl = document.getElementById('dist-goal-label');
  const trackProgressEl = document.getElementById('track-progress-bar');
  const leaderTextEl = document.getElementById('leader-text');

  const qrContainer = document.getElementById('qrcode-container');
  const roomCodeDisplay = document.getElementById('room-code-display');
  const miniCodeEl = document.getElementById('mini-code');
  const peerStatusText = document.getElementById('peer-status-text');
  const openCtrlLink = document.getElementById('open-controller-link');
  const copyLinkBtn = document.getElementById('copy-link-btn');
  const slotsGridEl = document.getElementById('slots-grid');

  const startRaceBtn = document.getElementById('start-race-btn');
  const toggleCamBtn = document.getElementById('toggle-cam-btn');
  const toggleFocusBtn = document.getElementById('toggle-focus-btn');
  const qualityBtn = document.getElementById('quality-btn');
  const npcAddBtn = document.getElementById('npc-add-btn');
  const npcRemoveBtn = document.getElementById('npc-remove-btn');
  const muteBtn = document.getElementById('mute-btn');
  const lobbyMuteBtn = document.getElementById('lobby-mute-btn');
  const fullscreenBtn = document.getElementById('fullscreen-btn');
  const lobbyFullscreenBtn = document.getElementById('lobby-fullscreen-btn');
  const pauseBtn = document.getElementById('pause-btn');
  const lobbyBtn = document.getElementById('lobby-btn');

  const podiumListEl = document.getElementById('podium-list');
  const podiumTitleEl = document.getElementById('podium-title');
  const podiumSubtitleEl = document.getElementById('podium-subtitle');
  const podiumSplitEl = document.getElementById('podium-split');
  const photoFlashEl = document.getElementById('photo-flash');
  const photoBadgeEl = document.getElementById('photo-finish-badge');
  const photoFinishBoxEl = document.getElementById('photo-finish-box');
  const photoFinishGapEl = document.getElementById('photo-finish-gap');
  const photoFinishImgEl = document.getElementById('photo-finish-img');
  const photoFinishCaptionEl = document.getElementById('photo-finish-caption');
  const tournamentBoxEl = document.getElementById('tournament-box');
  const tournamentHeadEl = document.getElementById('tournament-head');
  const tournamentChipsEl = document.getElementById('tournament-chips');
  const awardsGridEl = document.getElementById('awards-grid');
  const stageHudStatEl = document.getElementById('stage-hud-stat');
  const stageHudValueEl = document.getElementById('stage-hud-value');
  const stageHudDivEl = document.getElementById('stage-hud-div');
  const distSegGroupEl = document.getElementById('dist-seg-group');
  const rematchBtn = document.getElementById('rematch-btn');
  const backLobbyBtn = document.getElementById('back-lobby-btn');
  const resumeBtn = document.getElementById('resume-btn');
  const pauseRestartBtn = document.getElementById('pause-restart-btn');
  const pauseLobbyBtn = document.getElementById('pause-lobby-btn');

  /* ==========================================================================
   * THREE.JS CENA, ILUMINAÇÃO & RENDERER
   * ========================================================================== */
  if (THREE.ColorManagement) {
    if ('enabled' in THREE.ColorManagement) THREE.ColorManagement.enabled = true;
    if ('legacyMode' in THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;
  }

  const stadiumFog = new THREE.FogExp2(0x9bd7ff, 0.0028);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x5eb8ff);
  scene.fog = stadiumFog;

  const camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.4, 420);
  camera.position.set(-14, 7.5, 10);

  function computeTargetPixelRatio(tier) {
    if (isSoftwareGl) return 1;
    if (tier === 'ultra') {
      return Math.min(0.65, 768 / Math.max(window.innerWidth, 768));
    }
    if (tier === 'light') {
      return Math.min(0.9, 1180 / Math.max(window.innerWidth, 1180));
    }
    return Math.min(window.devicePixelRatio || 1, 1.75);
  }

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && !isSmartTv && window.innerWidth < 1920,
    powerPreference: 'high-performance',
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(computeTargetPixelRatio(isSmartTv ? 'light' : 'normal'));
  if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  } else if (THREE.sRGBEncoding) {
    renderer.outputEncoding = THREE.sRGBEncoding;
  }
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = !isSoftwareGl && !isSmartTv;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  mountEl.appendChild(renderer.domElement);

  renderer.domElement.addEventListener('webglcontextlost', (e) => e.preventDefault());

  const maxAniso = renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4;

  // Iluminação 3-pontos equilibrada (Sol quente + Céu frio + Rim)
  const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x2f6d31, 0.72);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff5db, 1.38);
  sunLight.position.set(16, 36, 22);
  sunLight.castShadow = !isSoftwareGl && !isSmartTv;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 4;
  sunLight.shadow.camera.far = 120;
  sunLight.shadow.camera.left = -36;
  sunLight.shadow.camera.right = 36;
  sunLight.shadow.camera.top = 28;
  sunLight.shadow.camera.bottom = -28;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.02;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.42);
  rimLight.position.set(-20, 14, -24);
  scene.add(rimLight);

  /* ==========================================================================
   * TEXTURAS PROCEDURAIS (PISTA, FAIXAS, PLACAS, SOMBRA)
   * ========================================================================== */
  function applySRGB(tex) {
    if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    else if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = maxAniso;
    tex.needsUpdate = true;
    return tex;
  }

  function createContactShadowTexture() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 8, 64, 64, 60);
    grad.addColorStop(0, 'rgba(0,0,0,0.55)');
    grad.addColorStop(0.6, 'rgba(0,0,0,0.2)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function createTrackSegmentTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const g = c.getContext('2d');
    // Tartan olímpico terracota avermelhado
    g.fillStyle = '#c2410c';
    g.fillRect(0, 0, 512, 512);

    // Granulado sutil de pista sintética
    for (let i = 0; i < 4200; i++) {
      g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(67,20,7,0.08)';
      g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
    }

    // 6 raias demarcadas com linhas brancas nítidas
    const laneH = 512 / MAX_PLAYERS;
    g.fillStyle = '#f8fafc';
    for (let i = 0; i <= MAX_PLAYERS; i++) {
      const y = i * laneH;
      g.fillRect(0, Math.max(0, y - 3), 512, 6);
    }

    // Alternância super sutil entre raias para leitura visual rápida
    for (let i = 0; i < MAX_PLAYERS; i++) {
      if (i % 2 === 1) {
        g.fillStyle = 'rgba(0,0,0,0.06)';
        g.fillRect(0, i * laneH + 3, 512, laneH - 6);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return applySRGB(tex);
  }

  function createFinishTexture() {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 512;
    const g = c.getContext('2d');
    const sq = 32;
    for (let y = 0; y < 512; y += sq) {
      for (let x = 0; x < 128; x += sq) {
        g.fillStyle = ((x / sq + y / sq) % 2 === 0) ? '#ffffff' : '#0f172a';
        g.fillRect(x, y, sq, sq);
      }
    }
    return applySRGB(new THREE.CanvasTexture(c));
  }

  function createHurdleBarTexture(isSteeple = false) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = isSteeple ? '#facc15' : '#ffffff';
    g.fillRect(0, 0, 256, 64);
    g.fillStyle = isSteeple ? '#111827' : '#dc2626';
    for (let x = 0; x < 256; x += 64) {
      g.fillRect(x, 0, 32, 64);
    }
    return applySRGB(new THREE.CanvasTexture(c));
  }

  function createSignTexture(text, bg = '#0f172a', fg = '#facc15') {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 112;
    const g = c.getContext('2d');
    g.fillStyle = bg;
    g.fillRect(0, 0, 512, 112);
    g.strokeStyle = 'rgba(255,255,255,0.28)';
    g.lineWidth = 4;
    g.strokeRect(4, 4, 504, 104);
    g.fillStyle = fg;
    g.font = '900 48px "Barlow Condensed", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 256, 58);
    return applySRGB(new THREE.CanvasTexture(c));
  }

  function createNumberMarkerTexture(label) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 256, 128);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.font = '900 66px "Barlow Condensed", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(label, 128, 64);
    return applySRGB(new THREE.CanvasTexture(c));
  }

  function createShirtTexture(charDef) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = charDef.shirtMain;
    g.fillRect(0, 0, 256, 128);

    if (charDef.shirtType === 'striped') {
      g.fillStyle = charDef.shirtAlt;
      g.fillRect(0, 34, 256, 26);
      g.fillRect(0, 84, 256, 18);
    } else if (charDef.shirtType === 'poloVest') {
      g.fillStyle = '#ffffff';
      for (let y = 18; y < 128; y += 26) g.fillRect(0, y, 256, 10);
      // Colete aberto nas laterais
      g.fillStyle = charDef.shirtAlt;
      g.fillRect(0, 0, 46, 128);
      g.fillRect(210, 0, 46, 128);
    } else if (charDef.shirtType === 'hoodieYellow') {
      g.fillStyle = charDef.shirtAlt;
      g.fillRect(92, 0, 72, 128);
    } else if (charDef.shirtType === 'raglan') {
      g.fillStyle = charDef.shirtAlt;
      g.fillRect(0, 0, 256, 30);
    } else if (charDef.shirtType === 'solidStrap') {
      g.fillStyle = '#475569';
      g.fillRect(58, 0, 14, 128);
      g.fillRect(184, 0, 14, 128);
    }
    return applySRGB(new THREE.CanvasTexture(c));
  }

  const shadowTex = createContactShadowTexture();
  const trackBaseTex = createTrackSegmentTexture();
  const finishTex = createFinishTexture();
  const hurdleBarTex = createHurdleBarTexture(false);
  const steepleBarTex = createHurdleBarTexture(true);

  /* ==========================================================================
   * SISTEMA DE PARTÍCULAS LEVE
   * ========================================================================== */
  const particles = [];
  const particleGroup = new THREE.Group();
  scene.add(particleGroup);
  const particleGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  const particleMatCache = new Map();

  function getParticleMat(hex) {
    if (!particleMatCache.has(hex)) {
      particleMatCache.set(hex, new THREE.MeshBasicMaterial({ color: hex }));
    }
    return particleMatCache.get(hex);
  }

  function spawnParticles(x, y, z, colors, count = 10, speedMul = 1) {
    const cap = isSoftwareGl || activeTier === 'light' ? 36 : activeTier === 'ultra' ? 14 : 110;
    const n =
      isSoftwareGl || activeTier === 'light'
        ? Math.max(2, Math.ceil(count * 0.45))
        : activeTier === 'ultra'
          ? Math.max(1, Math.ceil(count * 0.2))
          : count;
    for (let i = 0; i < n; i++) {
      if (particles.length >= cap) {
        const old = particles.shift();
        if (old) particleGroup.remove(old.mesh);
      }
      const mesh = new THREE.Mesh(particleGeo, getParticleMat(colors[i % colors.length]));
      mesh.position.set(x + (Math.random() - 0.5) * 0.4, y, z + (Math.random() - 0.5) * 0.4);
      const ang = Math.random() * Math.PI * 2;
      const spd = (1.8 + Math.random() * 4.2) * speedMul;
      const maxLife = 0.45 + Math.random() * 0.4;
      particleGroup.add(mesh);
      particles.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: (2.8 + Math.random() * 4.4) * speedMul,
        vz: Math.sin(ang) * spd,
        life: maxLife,
        maxLife,
        gravity: 13.5,
      });
    }
  }

  function updateParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particleGroup.remove(p.mesh);
        particles.splice(i, 1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.mesh.position.y < 0.06) {
        p.mesh.position.y = 0.06;
        p.vy = Math.abs(p.vy) * 0.35;
      }
      p.mesh.rotation.x += dt * 7;
      p.mesh.rotation.y += dt * 6;
      const s = Math.max(0.1, p.life / p.maxLife);
      p.mesh.scale.setScalar(s);
    }
  }

  /* ==========================================================================
   * MODELO 3D DOS CORREDORES CARTOON (COMPOSTO 8–12 PARTES)
   * ========================================================================== */
  function createRunnerRig(charId, laneIndex) {
    const charDef = CHARACTERS.find((c) => c.id === charId) || CHARACTERS[laneIndex % CHARACTERS.length];
    const laneColor = LANE_COLORS[laneIndex % LANE_COLORS.length];

    const root = new THREE.Group();

    // Sombra de contato no chão
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 1.3),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.55,
      })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.025;
    root.add(shadow);

    // Anel colorido da raia / jogador
    const ringMat = new THREE.MeshBasicMaterial({
      color: laneColor.num,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.52, 0.68, 26), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.032;
    root.add(ring);

    // Pivô principal do corpo (gira no +Y para facing, +X = frente quando facing = Math.PI/2)
    const bodyPivot = new THREE.Group();
    bodyPivot.position.y = 0.72;
    root.add(bodyPivot);

    const skinMat = new THREE.MeshStandardMaterial({ color: charDef.skin, roughness: 0.62 });
    const hairMat = new THREE.MeshStandardMaterial({ color: charDef.hairColor, roughness: 0.78 });
    const shirtMat = new THREE.MeshStandardMaterial({ map: createShirtTexture(charDef), roughness: 0.66 });
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: charDef.shirtType === 'raglan' ? charDef.shirtAlt : charDef.shirtMain,
      roughness: 0.68,
    });
    const shortsMat = new THREE.MeshStandardMaterial({ color: charDef.shortsColor, roughness: 0.76 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: charDef.shoeColor, roughness: 0.45, metalness: 0.1 });
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });

    // Shorts
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.34, 0.28, 14), shortsMat);
    shorts.position.y = -0.04;
    shorts.castShadow = true;
    bodyPivot.add(shorts);

    // Tronco / Camisa
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.32, 0.54, 16), shirtMat);
    torso.position.y = 0.32;
    torso.castShadow = true;
    bodyPivot.add(torso);

    // Mochila fofa na Lia
    if (charDef.shirtType === 'solidStrap') {
      const pack = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.4, 0.18),
        new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.75 })
      );
      pack.position.set(0, 0.34, -0.34);
      pack.castShadow = true;
      bodyPivot.add(pack);
    }

    // Cabeça grande estilo Pixar/Cartoon
    const headGroup = new THREE.Group();
    headGroup.position.y = 0.92;
    bodyPivot.add(headGroup);

    const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.37, 20, 18), skinMat);
    headMesh.castShadow = true;
    headGroup.add(headMesh);

    // Bochechas coradas sutis
    const blushMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.28 });
    [-0.19, 0.19].forEach((bx) => {
      const blush = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), blushMat);
      blush.scale.set(1.2, 0.75, 0.4);
      blush.position.set(bx, -0.05, 0.32);
      headGroup.add(blush);
    });

    // Olhos expressivos + pupilas
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    [-0.13, 0.13].forEach((ex) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.078, 10, 10), whiteMat);
      eye.scale.set(1, 1.15, 0.6);
      eye.position.set(ex, 0.04, 0.325);
      headGroup.add(eye);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), pupilMat);
      pupil.position.set(ex, 0.04, 0.365);
      headGroup.add(pupil);
    });

    // Sorriso & Boca de Susto
    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.022, 8, 14, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0x7c2d12 })
    );
    smile.position.set(0, -0.1, 0.335);
    smile.rotation.z = Math.PI;
    headGroup.add(smile);

    const shockMouth = new THREE.Mesh(
      new THREE.TorusGeometry(0.068, 0.024, 8, 14),
      new THREE.MeshBasicMaterial({ color: 0x7c2d12 })
    );
    shockMouth.position.set(0, -0.13, 0.35);
    shockMouth.visible = false;
    headGroup.add(shockMouth);

    // Estrelinhas de tontura no tombo
    const dizzyGroup = new THREE.Group();
    dizzyGroup.position.y = 0.58;
    dizzyGroup.visible = false;
    const starMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    const starGeo = new THREE.OctahedronGeometry(0.08, 0);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const star = new THREE.Mesh(starGeo, starMat);
      star.position.set(Math.cos(a) * 0.42, 0, Math.sin(a) * 0.42);
      dizzyGroup.add(star);
    }
    headGroup.add(dizzyGroup);

    // Cabelo personalizado para cada um dos 6 personagens
    if (charDef.hairStyle === 'longWavy' || charDef.hairStyle === 'shoulderWavy') {
      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(0.395, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
        hairMat
      );
      crown.rotation.x = -0.25;
      headGroup.add(crown);
      const backHair = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 12), hairMat);
      backHair.scale.set(1.12, charDef.hairStyle === 'longWavy' ? 1.5 : 1.28, 0.72);
      backHair.position.set(0, -0.15, -0.16);
      backHair.castShadow = true;
      headGroup.add(backHair);
    } else if (charDef.hairStyle === 'curlyAfro') {
      const puffs = [
        [0, 0.2, -0.08, 0.43],
        [-0.3, 0.08, -0.06, 0.25],
        [0.3, 0.08, -0.06, 0.25],
        [-0.22, 0.28, -0.02, 0.22],
        [0.22, 0.28, -0.02, 0.22],
      ];
      puffs.forEach(([px, py, pz, r]) => {
        const p = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), hairMat);
        p.position.set(px, py, pz);
        p.castShadow = true;
        headGroup.add(p);
      });
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.38, 0.045, 8, 20),
        new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6 })
      );
      band.rotation.x = Math.PI / 2 - 0.25;
      band.position.y = 0.16;
      headGroup.add(band);
    } else if (charDef.hairStyle === 'messySpiky') {
      const base = new THREE.Mesh(
        new THREE.SphereGeometry(0.385, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54),
        hairMat
      );
      base.rotation.x = -0.24;
      headGroup.add(base);
      for (let i = 0; i < 6; i++) {
        const sp = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.28, 6), hairMat);
        sp.position.set((i - 2.5) * 0.1, 0.37, -0.02 + (i % 2) * 0.1);
        sp.rotation.z = (2.5 - i) * 0.22;
        sp.rotation.x = 0.18;
        sp.castShadow = true;
        headGroup.add(sp);
      }
    } else if (charDef.hairStyle === 'curlyTop') {
      const base = new THREE.Mesh(
        new THREE.SphereGeometry(0.385, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.54),
        hairMat
      );
      base.rotation.x = -0.22;
      headGroup.add(base);
      for (let i = 0; i < 5; i++) {
        const curl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), hairMat);
        curl.position.set((i - 2) * 0.12, 0.38 + (i % 2) * 0.06, 0.06);
        curl.castShadow = true;
        headGroup.add(curl);
      }
    } else {
      // sidePart (Caio)
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(0.39, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.54),
        hairMat
      );
      cap.rotation.x = -0.22;
      cap.castShadow = true;
      headGroup.add(cap);
      const fringe = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.22), hairMat);
      fringe.position.set(0.06, 0.25, 0.24);
      fringe.rotation.z = -0.18;
      headGroup.add(fringe);
    }

    // Braços articulados
    function buildArm(side) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.37, 0.5, 0);

      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.22, 10), sleeveMat);
      sleeve.position.y = -0.09;
      sleeve.castShadow = true;
      pivot.add(sleeve);

      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.068, 0.25, 10), skinMat);
      arm.position.y = -0.31;
      arm.castShadow = true;
      pivot.add(arm);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 10), skinMat);
      hand.position.y = -0.45;
      pivot.add(hand);

      bodyPivot.add(pivot);
      return pivot;
    }

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);

    // Pernas articuladas
    function buildLeg(side) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.15, -0.14, 0);

      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.24, 10), skinMat);
      thigh.position.y = -0.12;
      thigh.castShadow = true;
      pivot.add(thigh);

      const calfMat = charDef.socksHigh ? whiteMat : skinMat;
      const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.078, 0.24, 10), calfMat);
      calf.position.y = -0.34;
      calf.castShadow = true;
      pivot.add(calf);

      const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.13, 0.32), shoeMat);
      shoe.position.set(0, -0.5, 0.06);
      shoe.castShadow = true;
      pivot.add(shoe);

      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.035, 0.33), whiteMat);
      sole.position.set(0, -0.56, 0.06);
      pivot.add(sole);

      bodyPivot.add(pivot);
      return pivot;
    }

    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);

    return {
      root,
      bodyPivot,
      headGroup,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      shadow,
      ring,
      ringMat,
      smile,
      shockMouth,
      dizzyGroup,
    };
  }

  /* ==========================================================================
   * CONSTRUÇÃO DO ESTÁDIO & PISTA DINÂMICA (100m / 300m / 500m)
   * ========================================================================== */
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);
  const stadiumDecorGroup = new THREE.Group();
  const fansGroup = new THREE.Group();

  let trackDistance = 100;
  let obstacles = []; // { x, type: 'hurdle' | 'steeple', hasWater: boolean, clearHeight: number, laneMeshes: [], knockedBy: boolean[] }

  function clearGroup(grp) {
    while (grp.children.length > 0) {
      const ch = grp.children.pop();
      if (ch) grp.remove(ch);
    }
  }

  function buildStadiumAndCourse(distMeters) {
    clearGroup(stadiumDecorGroup);
    clearGroup(fansGroup);
    clearGroup(worldGroup);
    worldGroup.add(stadiumDecorGroup);
    worldGroup.add(fansGroup);
    stadiumDecorGroup.visible = activeTier !== 'ultra';
    fansGroup.visible = activeTier === 'normal';
    obstacles = [];
    trackDistance = distMeters;

    const totalFloorLen = distMeters + 90;
    const centerX = distMeters * 0.5;

    // 1. Gramado amplo ao redor do estádio (evita vazio)
    const grassGeo = new THREE.PlaneGeometry(totalFloorLen + 140, 140);
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x1a6b31, roughness: 0.92, metalness: 0.0 });
    const grass = new THREE.Mesh(grassGeo, grassMat);
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(centerX, -0.04, 0);
    grass.receiveShadow = true;
    worldGroup.add(grass);

    // 2. Borda cinza de concreto ao redor da pista
    const apronGeo = new THREE.PlaneGeometry(totalFloorLen + 12, TRACK_WIDTH + 4.4);
    const apronMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.88 });
    const apron = new THREE.Mesh(apronGeo, apronMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(centerX, -0.018, 0);
    apron.receiveShadow = true;
    worldGroup.add(apron);

    // 3. Pista de Tartan 6 Raias (com textura repetida proporcional)
    const trackLen = distMeters + 26;
    const tex = trackBaseTex.clone();
    tex.needsUpdate = true;
    tex.repeat.set(Math.max(4, Math.round(trackLen / 12)), 1);
    const trackMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.86, metalness: 0.02 });
    const trackMesh = new THREE.Mesh(new THREE.PlaneGeometry(trackLen, TRACK_WIDTH), trackMat);
    trackMesh.rotation.x = -Math.PI / 2;
    trackMesh.position.set(distMeters * 0.5 + 3, 0, 0);
    trackMesh.receiveShadow = true;
    worldGroup.add(trackMesh);

    // 4. Linha de Largada (x = 0) e Blocos de Partida
    const startLine = new THREE.Mesh(
      new THREE.PlaneGeometry(0.45, TRACK_WIDTH),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })
    );
    startLine.rotation.x = -Math.PI / 2;
    startLine.position.set(0, 0.012, 0);
    worldGroup.add(startLine);

    const blockMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.3 });
    for (let lane = 0; lane < MAX_PLAYERS; lane++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.72), blockMat);
      b.position.set(-0.6, 0.09, LANE_CENTERS_Z[lane]);
      b.castShadow = true;
      worldGroup.add(b);
    }

    // 5. Linha de Chegada (x = distMeters) + Pórtico + Fita
    const finishLine = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, TRACK_WIDTH),
      new THREE.MeshStandardMaterial({ map: finishTex, roughness: 0.6 })
    );
    finishLine.rotation.x = -Math.PI / 2;
    finishLine.position.set(distMeters, 0.015, 0);
    worldGroup.add(finishLine);

    // Pórtico de chegada
    const postMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.25 });
    const postGeo = new THREE.CylinderGeometry(0.22, 0.26, 6.2, 12);
    [-TRACK_WIDTH / 2 - 0.8, TRACK_WIDTH / 2 + 0.8].forEach((pz) => {
      const post = new THREE.Mesh(postGeo, postMat);
      post.position.set(distMeters, 3.1, pz);
      post.castShadow = true;
      worldGroup.add(post);
    });

    const bannerSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 1.4, TRACK_WIDTH + 2.2),
      new THREE.MeshStandardMaterial({ map: createSignTexture(`CHEGADA · ${distMeters}M`, '#0f172a', '#facc15'), roughness: 0.45 })
    );
    bannerSign.position.set(distMeters, 5.5, 0);
    bannerSign.castShadow = true;
    worldGroup.add(bannerSign);

    // Fita branca de chegada (estoura quando o vencedor cruza!)
    const finishTape = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.22, TRACK_WIDTH + 0.4),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 })
    );
    finishTape.position.set(distMeters, 1.12, 0);
    finishTape.name = 'finishTape';
    worldGroup.add(finishTape);

    // 6. Marcações de metragem na pista (a cada 25m / 50m)
    const stepMark = distMeters === 100 ? 25 : 50;
    for (let m = stepMark; m < distMeters; m += stepMark) {
      const markLine = new THREE.Mesh(
        new THREE.PlaneGeometry(0.2, TRACK_WIDTH),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.48 })
      );
      markLine.rotation.x = -Math.PI / 2;
      markLine.position.set(m, 0.011, 0);
      worldGroup.add(markLine);

      const numSign = new THREE.Mesh(
        new THREE.PlaneGeometry(3.2, 1.6),
        new THREE.MeshBasicMaterial({
          map: createNumberMarkerTexture(`${m}m`),
          transparent: true,
          depthWrite: false,
        })
      );
      numSign.rotation.x = -Math.PI / 2;
      numSign.rotation.z = -Math.PI / 2;
      numSign.position.set(m - 1.2, 0.014, -TRACK_WIDTH / 2 - 1.4);
      worldGroup.add(numSign);
    }

    // 7. Arquibancadas, Placas Publicitárias e Torres de Luz ao longo da pista (lado de trás z < 0)
    const standMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
    const seatColors = [0x2563eb, 0xdc2626, 0xfacc15, 0x22c55e, 0xf8fafc];
    const fanMats = seatColors.map((col) => new THREE.MeshStandardMaterial({ color: col, roughness: 0.7 }));
    const fanGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.85, 8);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.5, roughness: 0.4 });
    const poleGeo = new THREE.CylinderGeometry(0.18, 0.25, 13, 8);
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
    const lampGeo = new THREE.BoxGeometry(2.6, 0.9, 0.6);
    const adMat1 = new THREE.MeshStandardMaterial({ map: createSignTexture('CANTO DO SOSSEGO', '#091428', '#facc15'), roughness: 0.6 });
    const adMat2 = new THREE.MeshStandardMaterial({ map: createSignTexture('SUPER BARREIRAS 3D', '#7f1d1d', '#ffffff'), roughness: 0.6 });
    const adMat3 = new THREE.MeshStandardMaterial({ map: createSignTexture('CORRIDA EM FAMILIA', '#14532d', '#fde047'), roughness: 0.6 });
    const adMats = [adMat1, adMat2, adMat3];

    const segLen = 28;
    const countSegs = Math.ceil((distMeters + 24) / segLen);
    for (let s = 0; s < countSegs; s++) {
      const sx = -4 + s * segLen + segLen * 0.5;
      // Placa publicitária
      const ad = new THREE.Mesh(new THREE.BoxGeometry(10, 1.35, 0.25), adMats[s % adMats.length]);
      ad.position.set(sx, 0.68, -TRACK_WIDTH / 2 - 2.4);
      ad.castShadow = true;
      stadiumDecorGroup.add(ad);

      // Arquibancada de 3 degraus
      for (let tier = 0; tier < 3; tier++) {
        const bench = new THREE.Mesh(new THREE.BoxGeometry(segLen - 2, 0.9, 2.2), standMat);
        bench.position.set(sx, 0.45 + tier * 0.95, -TRACK_WIDTH / 2 - 5.0 - tier * 2.2);
        bench.receiveShadow = true;
        stadiumDecorGroup.add(bench);

        // Torcedores estilizados coloridos (ocultos no modo Leve/TV para cortar draw calls)
        if (!isSoftwareGl || tier === 0) {
          for (let f = 0; f < 6; f++) {
            const fan = new THREE.Mesh(fanGeo, fanMats[(s + tier + f) % fanMats.length]);
            fan.position.set(sx - segLen * 0.38 + f * 3.8 + (tier % 2) * 1.4, 1.3 + tier * 0.95, -TRACK_WIDTH / 2 - 5.0 - tier * 2.2);
            fansGroup.add(fan);
          }
        }
      }

      // Poste de iluminação do estádio a cada 2 segmentos
      if (s % 2 === 0) {
        const pole = new THREE.Mesh(poleGeo, poleMat);
        pole.position.set(sx, 6.5, -TRACK_WIDTH / 2 - 12.2);
        stadiumDecorGroup.add(pole);

        const headLamp = new THREE.Mesh(lampGeo, lampMat);
        headLamp.position.set(sx, 13.0, -TRACK_WIDTH / 2 - 11.8);
        headLamp.rotation.x = 0.35;
        stadiumDecorGroup.add(headLamp);
      }
    }

    // 8. Obstáculos Reais de Atletismo + Visuais Divertidos (100% idênticos nas 6 raias!)
    const hurdleLegMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.3 });
    const hurdleBarMat = new THREE.MeshStandardMaterial({ map: hurdleBarTex, roughness: 0.5 });
    const steepleLegMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.2 });
    const steepleBarMat = new THREE.MeshStandardMaterial({ map: steepleBarTex, roughness: 0.65 });
    const foamCyanMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.72 });
    const foamPinkMat = new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.72 });
    const foamGoldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.68 });
    const duckYellowMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.4 });
    const duckBeakMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
    const curbBlueMat = new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.55 });
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.86,
    });

    // Posições determinísticas de acordo com a densidade escolhida (Baixo / Médio / Máximo)
    const densityCfg = {
      low: { startX: 18.0, mult: 2.25, waterEvery: 6 },
      medium: { startX: 15.5, mult: 1.55, waterEvery: 8 },
      high: { startX: 13.5, mult: 1.0, waterEvery: 8 },
    }[obstacleDensity] || { startX: 13.5, mult: 1.0, waterEvery: 8 };

    let cursorX = densityCfg.startX;
    let idx = 0;
    while (cursorX < distMeters - 10) {
      const isSteeple = idx % 4 === 2;
      const hasWater = isSteeple && idx % densityCfg.waterEvery === (densityCfg.waterEvery - 2);
      const visualKind = isSteeple
        ? 'steeple'
        : idx % 5 === 1
          ? 'foam'
          : idx % 5 === 3
            ? 'ducks'
            : 'hurdle';

      const obs = {
        x: cursorX,
        type: visualKind,
        hasWater,
        waterLength: hasWater ? 3.8 : 0,
        clearHeight: isSteeple ? 0.98 : 0.82, // altura de colisão justa e idêntica nas 6 raias!
        laneMeshes: [],
        knockedBy: new Array(MAX_PLAYERS).fill(false),
        knockAnim: new Array(MAX_PLAYERS).fill(0),
        knockVelX: new Array(MAX_PLAYERS).fill(0),
        knockVelY: new Array(MAX_PLAYERS).fill(0),
      };

      for (let lane = 0; lane < MAX_PLAYERS; lane++) {
        const lz = LANE_CENTERS_Z[lane];
        const grp = new THREE.Group();
        grp.position.set(cursorX, 0, lz);

        if (visualKind === 'steeple') {
          // Barreira robusta de Steeplechase (viga listrada amarelo/preto)
          const postH = 1.15;
          [-1.02, 1.02].forEach((pz) => {
            const p = new THREE.Mesh(new THREE.BoxGeometry(0.18, postH, 0.18), steepleLegMat);
            p.position.set(0, postH * 0.5, pz);
            p.castShadow = true;
            grp.add(p);
          });
          const beam = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 2.25), steepleBarMat);
          beam.position.set(0, postH - 0.12, 0);
          beam.castShadow = true;
          grp.add(beam);

          if (hasWater) {
            const wGrp = new THREE.Group();
            wGrp.position.set(cursorX, 0, lz);
            const curb = new THREE.Mesh(new THREE.BoxGeometry(3.95, 0.06, 2.48), curbBlueMat);
            curb.position.set(2.15, 0.012, 0);
            wGrp.add(curb);
            const pit = new THREE.Mesh(new THREE.PlaneGeometry(3.75, 2.3), waterMat);
            pit.rotation.x = -Math.PI / 2;
            pit.position.set(2.15, 0.048, 0);
            wGrp.add(pit);
            worldGroup.add(wGrp);
          }
        } else if (visualKind === 'foam') {
          // Barreira dupla de espuma colorida (mesma altura total ~0.96m)
          const pad1 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.5, 2.1), foamCyanMat);
          pad1.position.set(-0.1, 0.25, 0);
          pad1.castShadow = true;
          grp.add(pad1);
          const pad2 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.44, 2.08), foamPinkMat);
          pad2.position.set(0.06, 0.72, 0);
          pad2.castShadow = true;
          grp.add(pad2);
          const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 2.12), foamGoldMat);
          stripe.position.set(0.06, 0.72, 0);
          grp.add(stripe);
        } else if (visualKind === 'ducks') {
          // Cerca branca com 3 patinhos de borracha amarelos em cima!
          const h = 0.88;
          [-0.95, 0.95].forEach((pz) => {
            const foot = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.06, 0.08), hurdleLegMat);
            foot.position.set(-0.2, 0.03, pz);
            grp.add(foot);
            const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, h, 8), hurdleLegMat);
            stem.position.set(0, h * 0.5, pz);
            stem.castShadow = true;
            grp.add(stem);
          });
          const fenceRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 2.06), hurdleLegMat);
          fenceRail.position.set(0, h - 0.06, 0);
          fenceRail.castShadow = true;
          grp.add(fenceRail);

          [-0.64, 0, 0.64].forEach((dz) => {
            const duckBody = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), duckYellowMat);
            duckBody.scale.set(1.25, 0.85, 0.9);
            duckBody.position.set(0, h + 0.09, dz);
            grp.add(duckBody);
            const duckHead = new THREE.Mesh(new THREE.SphereGeometry(0.068, 10, 8), duckYellowMat);
            duckHead.position.set(0.06, h + 0.18, dz);
            grp.add(duckHead);
            const duckBeak = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.05), duckBeakMat);
            duckBeak.position.set(0.13, h + 0.175, dz);
            grp.add(duckBeak);
          });
        } else {
          // Barreira Olímpica clássica em L invertido (branco e vermelho)
          const h = 0.96;
          [-0.95, 0.95].forEach((pz) => {
            const foot = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.06, 0.08), hurdleLegMat);
            foot.position.set(-0.22, 0.03, pz);
            grp.add(foot);
            const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, h, 8), hurdleLegMat);
            stem.position.set(0, h * 0.5, pz);
            stem.castShadow = true;
            grp.add(stem);
          });
          const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.2, 2.08), hurdleBarMat);
          topBar.position.set(0, h - 0.06, 0);
          topBar.castShadow = true;
          grp.add(topBar);
        }

        worldGroup.add(grp);
        obs.laneMeshes.push(grp);
      }

      obstacles.push(obs);
      idx++;
      // Ritmo variado, ajustado pela densidade escolhida (Baixo, Médio ou Máximo)
      const baseGap = idx % 3 === 0 ? 13.5 : idx % 2 === 0 ? 11.2 : 12.2;
      const gap = baseGap * densityCfg.mult;
      cursorX += gap + (hasWater ? 2.5 : 0);
    }
  }

  /* ==========================================================================
   * ESTADO DO JOGO & SLOTS DOS 6 CORREDORES
   * ========================================================================== */
  let gameState = 'LOBBY'; // 'LOBBY' | 'COUNTDOWN' | 'RACING' | 'PAUSED' | 'PODIUM'
  let camMode = '45'; // 'back' | '45' | 'side'
  let camFocus = 'leader'; // 'leader' (1º Colocado) | 'players' (Jogadores)
  let obstacleDensity = 'high'; // 'low' (Baixo) | 'medium' (Médio) | 'high' (Máximo)
  const CAM_LABELS = { back: 'Atrás', '45': '45 Graus', side: 'De Lado' };
  const FOCUS_LABELS = { leader: '1º Colocado', players: 'Jogadores' };
  const DENSITY_LABELS = { low: 'Baixo', medium: 'Médio', high: 'Máximo' };

  let gameMode = 'single'; // 'single' | 'tournament'
  let qualityMode = 'auto'; // 'auto' | 'normal' | 'light' | 'ultra'
  let activeTier = isSmartTv ? 'light' : 'normal';
  let autoDowngradeLevel = 0;

  try {
    const savedCam = localStorage.getItem('superbarreiras_cam');
    if (savedCam === 'back' || savedCam === '45' || savedCam === 'side') camMode = savedCam;
    const savedFocus = localStorage.getItem('superbarreiras_focus');
    if (savedFocus === 'leader' || savedFocus === 'players') camFocus = savedFocus;
    const savedDensity = localStorage.getItem('superbarreiras_density');
    if (savedDensity === 'low' || savedDensity === 'medium' || savedDensity === 'high') obstacleDensity = savedDensity;
    const savedQuality = localStorage.getItem('superbarreiras_quality');
    if (savedQuality === 'auto' || savedQuality === 'normal' || savedQuality === 'light' || savedQuality === 'ultra') {
      qualityMode = savedQuality;
    }
  } catch (_) {}
  const TOURNAMENT_DISTS = [100, 300, 500];
  let tournamentStage = 0; // 0..2
  let tournamentStats = Array.from({ length: MAX_PLAYERS }, (_, i) => ({
    lane: i,
    points: 0,
    wins: 0,
    cleared: 0,
    hits: 0,
    tauntSec: 0,
    activeInTournament: false,
  }));

  let raceElapsed = 0;
  let countdownTimer = 0;
  let calloutTimer = 0;
  let lastBeepSec = 4;
  let finishOrder = [];
  let tapeBroken = false;
  let totalTime = 0;
  let slowMoActive = false;
  let slowMoTimer = 0;
  let pendingPhotoCapture = false;
  let photoFinishDataUrl = null;

  // Slots 0..5 (raias 2..6 podem ser ativadas/desativadas como NPC individualmente)
  const slots = Array.from({ length: MAX_PLAYERS }, (_, i) => ({
    lane: i,
    conn: null, // PeerJS connection se celular conectado
    isLocalP1: i === 0, // Slot 0 pode usar teclado quando sem celular
    hasBot: i > 0, // Por padrão inicia com 5 NPCs, mas usuário pode adicionar/remover
    charId: CHARACTERS[i].id,
    active: true,
    name: i === 0 ? 'Jogador 1' : `Corredor ${i + 1}`,
    input: {
      run: false,
      brake: false,
      jumpPressed: false,
      wave: false,
      lookSide: false,
      runBackwards: false,
    },
  }));

  // Entidades em cena
  const runners = [];

  function rebuildRunners() {
    runners.forEach((r) => scene.remove(r.rig.root));
    runners.length = 0;

    for (let i = 0; i < MAX_PLAYERS; i++) {
      const slot = slots[i];
      const isHuman = Boolean(slot.conn) || i === 0;
      const isActive = isHuman || slot.hasBot;
      slot.active = isActive;
      if (!isActive) continue;

      const rig = createRunnerRig(slot.charId, i);
      const z = LANE_CENTERS_Z[i];
      rig.root.position.set(0, 0, z);
      rig.root.rotation.y = Math.PI / 2; // Virado para +X
      scene.add(rig.root);

      runners.push({
        lane: i,
        slot,
        isHuman,
        isBot: !isHuman,
        charDef: CHARACTERS.find((c) => c.id === slot.charId) || CHARACTERS[i],
        rig,
        x: 0,
        y: 0,
        z,
        vx: 0,
        vy: 0,
        grounded: true,
        coyoteTimer: 0,
        jumpBuffer: 0,
        tumbleTimer: 0,
        falseStartTimer: 0,
        falseStartTriggered: false,
        prevRunDown: false,
        wetTimer: 0,
        tauntSec: 0,
        nextObstacleIdx: 0,
        clearedCount: 0,
        hitsCount: 0,
        finished: false,
        finishTime: 0,
        walkPhase: i * 0.9,
        waveHeld: false,
        lookHeld: false,
        backwardsHeld: false,
        botJumpOffset: 1.55 + Math.random() * 0.55,
        botSpeedFactor: 0.91 + Math.random() * 0.08,
        botErrorChance: 0.14 + (i % 3) * 0.04,
      });
    }
  }

  /* ==========================================================================
   * TECLADO PARA JOGADOR 1 (PC)
   * ========================================================================== */
  const keysDown = new Set();

  function syncKeyboardToP1() {
    const p1 = slots[0];
    if (p1.conn) return; // Se celular conectou no P1, não sobrescreve
    p1.input.run = keysDown.has('ArrowRight') || keysDown.has('KeyD');
    p1.input.brake = keysDown.has('ArrowLeft') || keysDown.has('KeyA');
    p1.input.wave = keysDown.has('Digit1') || keysDown.has('KeyY') || keysDown.has('KeyU');
    p1.input.lookSide = keysDown.has('Digit2') || keysDown.has('KeyI') || keysDown.has('KeyC');
    p1.input.runBackwards = keysDown.has('Digit3') || keysDown.has('KeyO') || keysDown.has('KeyV');
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (!keysDown.has(e.code)) {
      keysDown.add(e.code);
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'KeyB' || e.code === 'KeyJ') {
        if (!slots[0].conn) {
          const r0 = runners.find((r) => r.lane === 0);
          if (r0) r0.jumpBuffer = PHYS.jumpBufferSec;
        }
      }
      if (e.code === 'KeyC' && e.shiftKey) {
        cycleCameraMode();
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (gameState === 'RACING') pauseGame();
        else if (gameState === 'PAUSED') resumeGame();
      }
      if (e.code === 'KeyM') {
        toggleMute();
      }
    }
    syncKeyboardToP1();
  });

  window.addEventListener('keyup', (e) => {
    keysDown.delete(e.code);
    syncKeyboardToP1();
  });

  /* ==========================================================================
   * PEERJS + QR CODE (ATÉ 6 CELULARES SIMULTÂNEOS)
   * ========================================================================== */
  const PEER_PREFIX = 'superbarreiras-';
  let hostPeer = null;
  let roomCode = '';

  function makeRoomCode() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  function buildControllerUrl(code) {
    const url = new URL('controle.html', window.location.href);
    url.searchParams.set('sala', code);
    return url.toString();
  }

  function renderQr(code) {
    const url = buildControllerUrl(code);
    roomCodeDisplay.textContent = code;
    miniCodeEl.textContent = code;
    openCtrlLink.href = url;
    qrContainer.innerHTML = '';
    if (typeof window.QRCode !== 'undefined') {
      new window.QRCode(qrContainer, {
        text: url,
        width: 176,
        height: 176,
        colorDark: '#0f172a',
        colorLight: '#ffffff',
        correctLevel: window.QRCode.CorrectLevel.M,
      });
    }
  }

  function renderLobbySlots() {
    slotsGridEl.innerHTML = '';
    slots.forEach((slot, i) => {
      const charDef = CHARACTERS.find((c) => c.id === slot.charId) || CHARACTERS[i];
      const laneCol = LANE_COLORS[i];
      const connected = Boolean(slot.conn);
      const isHumanP1 = i === 0 && !connected;

      const card = document.createElement('div');
      card.className = `slot-card ${connected ? 'connected' : isHumanP1 ? 'keyboard-ready' : ''}`;
      card.style.borderColor = connected ? laneCol.hex : undefined;
      card.style.opacity = !connected && !isHumanP1 && !slot.hasBot ? '0.62' : '1';

      const statusText = connected
        ? 'Celular Conectado'
        : isHumanP1
          ? 'Teclado / Celular'
          : slot.hasBot
            ? 'NPC Ativo'
            : 'Raia Vazia';

      const genderLabel = charDef.gender === 'F' ? 'Feminino' : 'Masculino';

      const topRightHtml =
        i > 0 && !connected
          ? `<button type="button" class="mini-char-btn" data-toggle-npc="${i}" title="Adicionar ou remover NPC nesta raia">${slot.hasBot ? 'NPC: Sim ✕' : '+ Add NPC'}</button>`
          : `<span class="slot-status ${connected ? 'ok' : ''}">${statusText}</span>`;

      card.innerHTML = `
        <div class="slot-top">
          <span class="slot-lane" style="color:${laneCol.hex}">RAIA ${i + 1} · ${laneCol.name.toUpperCase()}</span>
          ${topRightHtml}
        </div>
        <div class="slot-char-row">
          <span class="slot-char-name">${charDef.name} (${genderLabel})</span>
          <div class="slot-char-btns">
            <button type="button" class="mini-char-btn" data-lane="${i}" data-gender="F" title="Escolher Personagem Feminino">Fem</button>
            <button type="button" class="mini-char-btn" data-lane="${i}" data-gender="M" title="Escolher Personagem Masculino">Masc</button>
          </div>
        </div>
      `;
      slotsGridEl.appendChild(card);
    });

    // Handlers para troca rápida de Masculino / Feminino em cada raia
    slotsGridEl.querySelectorAll('.mini-char-btn[data-lane]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lane = Number(btn.dataset.lane);
        const gender = btn.dataset.gender;
        cycleSlotCharacterByGender(lane, gender);
      });
    });

    // Handler para adicionar/remover NPC individual por raia
    slotsGridEl.querySelectorAll('[data-toggle-npc]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lane = Number(btn.dataset.toggleNpc);
        slots[lane].hasBot = !slots[lane].hasBot;
        renderLobbySlots();
        if (gameState === 'LOBBY') rebuildRunners();
      });
    });
  }

  function cycleSlotCharacterByGender(lane, gender) {
    const slot = slots[lane];
    const pool = CHARACTERS.filter((c) => c.gender === gender);
    const curIdx = pool.findIndex((c) => c.id === slot.charId);
    const next = pool[(curIdx + 1) % pool.length];
    slot.charId = next.id;
    renderLobbySlots();
    if (gameState === 'LOBBY') rebuildRunners();
    if (slot.conn && slot.conn.open) {
      slot.conn.send({ type: 'assigned', lane, color: LANE_COLORS[lane], charId: slot.charId });
    }
  }

  function initPeerHost() {
    roomCode = makeRoomCode();
    renderQr(roomCode);
    if (typeof window.Peer === 'undefined') {
      peerStatusText.textContent = 'Modo Local (Teclado + NPCs)';
      return;
    }

    if (hostPeer) {
      try { hostPeer.destroy(); } catch (_) {}
    }

    peerStatusText.textContent = 'Abrindo sala na rede...';
    const peer = new window.Peer(`${PEER_PREFIX}${roomCode}`, {
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
        ],
      },
    });
    hostPeer = peer;

    peer.on('open', () => {
      peerStatusText.textContent = `Sala ${roomCode} pronta (até 6 celulares)`;
    });

    peer.on('error', (err) => {
      if (err && err.type === 'unavailable-id') {
        initPeerHost();
      } else {
        peerStatusText.textContent = `Sala ${roomCode} pronta (rede local)`;
      }
    });

    peer.on('connection', (conn) => {
      // Encontra primeira raia livre
      const freeSlot = slots.find((s) => !s.conn);
      if (!freeSlot) {
        conn.on('open', () => {
          conn.send({ type: 'full' });
          setTimeout(() => conn.close(), 300);
        });
        return;
      }

      freeSlot.conn = conn;
      const laneIdx = freeSlot.lane;

      conn.on('open', () => {
        conn.send({
          type: 'assigned',
          lane: laneIdx,
          color: LANE_COLORS[laneIdx],
          charId: freeSlot.charId,
          characters: CHARACTERS.map((c) => ({ id: c.id, name: c.name, gender: c.gender })),
        });
        renderLobbySlots();
        if (gameState === 'LOBBY') rebuildRunners();
      });

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'input') {
          freeSlot.input.run = Boolean(msg.run);
          freeSlot.input.brake = Boolean(msg.brake);
          freeSlot.input.wave = Boolean(msg.wave);
          freeSlot.input.lookSide = Boolean(msg.lookSide);
          freeSlot.input.runBackwards = Boolean(msg.runBackwards);

          if (msg.jumpEdge) {
            const runner = runners.find((r) => r.lane === laneIdx);
            if (runner) runner.jumpBuffer = PHYS.jumpBufferSec;
          }
        } else if (msg.type === 'setChar' && msg.charId) {
          if (CHARACTERS.some((c) => c.id === msg.charId)) {
            freeSlot.charId = msg.charId;
            renderLobbySlots();
            if (gameState === 'LOBBY') rebuildRunners();
          }
        } else if (msg.type === 'meta') {
          if (msg.action === 'start') {
            if (gameState === 'LOBBY') startNewSession();
            else if (gameState === 'RACING') pauseGame();
            else if (gameState === 'PAUSED') resumeGame();
            else if (gameState === 'PODIUM') handleRematchOrNext();
          } else if (msg.action === 'cam') {
            cycleCameraMode();
          }
        }
      });

      const handleDisconnect = () => {
        if (freeSlot.conn === conn) {
          freeSlot.conn = null;
          freeSlot.input.run = false;
          freeSlot.input.brake = false;
          freeSlot.input.wave = false;
          freeSlot.input.lookSide = false;
          freeSlot.input.runBackwards = false;
          renderLobbySlots();
          if (gameState === 'LOBBY') rebuildRunners();
        }
      };

      conn.on('close', handleDisconnect);
      conn.on('error', handleDisconnect);
    });
  }

  /* ==========================================================================
   * CONTROLES DE UI (DISTÂNCIA, CÂMERA, MODO SOLO/BOTS, TELA CHEIA)
   * ========================================================================== */
  function resetTournamentStats() {
    tournamentStage = 0;
    tournamentStats = Array.from({ length: MAX_PLAYERS }, (_, i) => ({
      lane: i,
      points: 0,
      wins: 0,
      cleared: 0,
      hits: 0,
      tauntSec: 0,
      activeInTournament: false,
    }));
  }

  function setGameMode(mode) {
    gameMode = mode === 'tournament' ? 'tournament' : 'single';
    document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === gameMode));
    if (distSegGroupEl) {
      distSegGroupEl.style.opacity = gameMode === 'tournament' ? '0.45' : '1';
      distSegGroupEl.style.pointerEvents = gameMode === 'tournament' ? 'none' : 'auto';
    }
    startRaceBtn.textContent = gameMode === 'tournament' ? 'Iniciar Torneio (3 Provas)' : 'Iniciar Corrida';
    if (gameState === 'LOBBY') {
      if (gameMode === 'tournament') {
        buildStadiumAndCourse(TOURNAMENT_DISTS[0]);
        distGoalEl.textContent = `${TOURNAMENT_DISTS[0]}m`;
      } else {
        const activeDistBtn = document.querySelector('[data-dist].active');
        const singleDist = activeDistBtn ? Number(activeDistBtn.dataset.dist) : 100;
        const d = DISTANCES.includes(singleDist) ? singleDist : 100;
        buildStadiumAndCourse(d);
        distGoalEl.textContent = `${d}m`;
      }
    }
  }

  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setGameMode(btn.dataset.mode);
    });
  });

  document.querySelectorAll('[data-dist]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-dist]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const d = Number(btn.dataset.dist);
      if (DISTANCES.includes(d)) {
        buildStadiumAndCourse(d);
        distGoalEl.textContent = `${d}m`;
      }
    });
  });

  function setObstacleDensity(density, rebuild = true) {
    if (density !== 'low' && density !== 'medium' && density !== 'high') density = 'high';
    obstacleDensity = density;
    try { localStorage.setItem('superbarreiras_density', obstacleDensity); } catch (_) {}
    document.querySelectorAll('[data-density]').forEach((b) => b.classList.toggle('active', b.dataset.density === obstacleDensity));
    if (rebuild) buildStadiumAndCourse(trackDistance);
  }

  document.querySelectorAll('[data-density]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setObstacleDensity(btn.dataset.density, true);
    });
  });

  document.querySelectorAll('[data-bots]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const turnOn = btn.dataset.bots === 'on';
      for (let i = 1; i < MAX_PLAYERS; i++) {
        slots[i].hasBot = turnOn;
      }
      renderLobbySlots();
      if (gameState === 'LOBBY') rebuildRunners();
    });
  });

  npcAddBtn.addEventListener('click', () => {
    const slot = slots.find((s, i) => i > 0 && !s.conn && !s.hasBot);
    if (slot) {
      slot.hasBot = true;
      renderLobbySlots();
      if (gameState === 'LOBBY') rebuildRunners();
    }
  });

  npcRemoveBtn.addEventListener('click', () => {
    for (let i = MAX_PLAYERS - 1; i >= 1; i--) {
      if (!slots[i].conn && slots[i].hasBot) {
        slots[i].hasBot = false;
        renderLobbySlots();
        if (gameState === 'LOBBY') rebuildRunners();
        break;
      }
    }
  });

  document.querySelectorAll('[data-cam]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setCameraMode(btn.dataset.cam);
    });
  });

  document.querySelectorAll('[data-focus]').forEach((btn) => {
    btn.addEventListener('click', () => {
      setCameraFocus(btn.dataset.focus);
    });
  });

  function setCameraMode(mode) {
    if (mode !== 'back' && mode !== '45' && mode !== 'side') mode = '45';
    camMode = mode;
    try { localStorage.setItem('superbarreiras_cam', camMode); } catch (_) {}
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === camMode));
    toggleCamBtn.textContent = `Câmera: ${CAM_LABELS[camMode]}`;
  }

  function setCameraFocus(focus) {
    if (focus !== 'leader' && focus !== 'players') focus = 'leader';
    camFocus = focus;
    try { localStorage.setItem('superbarreiras_focus', camFocus); } catch (_) {}
    document.querySelectorAll('[data-focus]').forEach((b) => b.classList.toggle('active', b.dataset.focus === camFocus));
    toggleFocusBtn.textContent = `Seguir: ${FOCUS_LABELS[camFocus]}`;
  }

  function cycleCameraMode() {
    const order = ['back', '45', 'side'];
    const next = order[(order.indexOf(camMode) + 1) % order.length];
    setCameraMode(next);
  }

  toggleCamBtn.addEventListener('click', cycleCameraMode);
  toggleFocusBtn.addEventListener('click', () => {
    setCameraFocus(camFocus === 'leader' ? 'players' : 'leader');
  });

  function applyQualityMode(mode, autoTier = 0, persist = true) {
    if (mode !== 'auto' && mode !== 'normal' && mode !== 'light' && mode !== 'ultra') mode = 'auto';
    qualityMode = mode;
    autoDowngradeLevel = mode === 'auto' ? autoTier : 0;

    let tier = mode;
    if (mode === 'auto') {
      if (autoTier >= 2) tier = 'ultra';
      else if (autoTier === 1) tier = 'light';
      else tier = isSmartTv ? 'light' : 'normal';
    }
    activeTier = tier;

    const isNormal = tier === 'normal';
    const isUltra = tier === 'ultra';

    renderer.setPixelRatio(computeTargetPixelRatio(tier));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = isUltra ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;

    const wantShadows = !isSoftwareGl && isNormal;
    if (renderer.shadowMap.enabled !== wantShadows) {
      renderer.shadowMap.enabled = wantShadows;
      renderer.shadowMap.autoUpdate = wantShadows;
      sunLight.castShadow = wantShadows;
      scene.traverse((obj) => {
        if (obj.isMesh && obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => (m.needsUpdate = true));
          else obj.material.needsUpdate = true;
        }
      });
    } else {
      sunLight.castShadow = wantShadows;
    }

    scene.fog = isNormal ? stadiumFog : null;
    rimLight.visible = isNormal;
    hemiLight.intensity = isUltra ? 1.0 : tier === 'light' ? 0.88 : 0.72;
    sunLight.intensity = isUltra ? 1.15 : tier === 'light' ? 1.28 : 1.38;

    fansGroup.visible = isNormal;
    stadiumDecorGroup.visible = !isUltra;

    if (persist) {
      try { localStorage.setItem('superbarreiras_quality', mode); } catch (_) {}
    }

    document.querySelectorAll('[data-quality]').forEach((b) => {
      b.classList.toggle('active', b.dataset.quality === mode);
    });
    if (qualityBtn) {
      const dockLabels = {
        auto: tier === 'ultra' ? 'Gráficos: Ultra Leve (Auto)' : tier === 'light' ? 'Gráficos: Leve (Auto)' : 'Gráficos: Auto',
        normal: 'Gráficos: Normal (PC)',
        light: 'Gráficos: Leve (TV)',
        ultra: 'Gráficos: Ultra Leve',
      };
      qualityBtn.textContent = dockLabels[mode] || 'Gráficos: Auto';
    }
  }

  document.querySelectorAll('[data-quality]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyQualityMode(btn.dataset.quality, 0, true);
    });
  });

  if (qualityBtn) {
    qualityBtn.addEventListener('click', () => {
      const order = ['auto', 'light', 'ultra', 'normal'];
      const next = order[(order.indexOf(qualityMode) + 1) % order.length];
      applyQualityMode(next, 0, true);
    });
  }

  function syncMuteButtons() {
    const label = muted ? 'Som: Mudo' : 'Som: Ligado';
    if (muteBtn) muteBtn.textContent = label;
    if (lobbyMuteBtn) lobbyMuteBtn.textContent = label;
  }

  function toggleMute() {
    unlockAudio();
    muted = !muted;
    syncMuteButtons();
    if (!muted) SFX.uiClick();
  }

  muteBtn.addEventListener('click', toggleMute);
  if (lobbyMuteBtn) lobbyMuteBtn.addEventListener('click', toggleMute);

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }
  fullscreenBtn.addEventListener('click', toggleFullscreen);
  lobbyFullscreenBtn.addEventListener('click', toggleFullscreen);

  copyLinkBtn.addEventListener('click', () => {
    const url = buildControllerUrl(roomCode);
    navigator.clipboard?.writeText(url).then(() => {
      copyLinkBtn.textContent = 'Link Copiado!';
      setTimeout(() => { copyLinkBtn.textContent = 'Copiar Link'; }, 1500);
    }).catch(() => {});
  });

  /* ==========================================================================
   * FLUXO DE CORRIDA (INICIAR, LARGADA, PAUSA, PÓDIO)
   * ========================================================================== */
  function startNewSession() {
    resetTournamentStats();
    if (gameMode === 'tournament') {
      trackDistance = TOURNAMENT_DISTS[0];
    }
    startRace();
  }

  function handleRematchOrNext() {
    if (gameMode === 'tournament') {
      if (tournamentStage < TOURNAMENT_DISTS.length - 1) {
        tournamentStage++;
        trackDistance = TOURNAMENT_DISTS[tournamentStage];
        startRace();
      } else {
        startNewSession();
      }
    } else {
      startRace();
    }
  }

  function startRace() {
    unlockAudio();
    const targetDist = gameMode === 'tournament' ? TOURNAMENT_DISTS[tournamentStage] : trackDistance;
    buildStadiumAndCourse(targetDist);
    rebuildRunners();

    raceElapsed = 0;
    calloutTimer = 0;
    finishOrder = [];
    tapeBroken = false;
    slowMoActive = false;
    slowMoTimer = 0;
    pendingPhotoCapture = false;
    photoFinishDataUrl = null;
    countdownTimer = 2.6;
    lastBeepSec = 4;
    gameState = 'COUNTDOWN';

    lobbyOverlay.classList.add('hidden');
    podiumOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    tumbleCalloutEl.classList.add('hidden');
    photoBadgeEl.classList.add('hidden');
    photoFlashEl.classList.remove('active');
    topHud.classList.remove('hidden');
    raceDock.classList.remove('hidden');
    countdownEl.classList.remove('hidden');

    if (gameMode === 'tournament') {
      stageHudStatEl.classList.remove('hidden');
      stageHudDivEl.classList.remove('hidden');
      stageHudValueEl.textContent = `${tournamentStage + 1}/${TOURNAMENT_DISTS.length}`;
    } else {
      stageHudStatEl.classList.add('hidden');
      stageHudDivEl.classList.add('hidden');
    }

    distGoalEl.textContent = `${trackDistance}m`;
    raceClockEl.textContent = '00.00s';
    trackProgressEl.innerHTML = '';

    // Cria marcadores coloridos na barra de progresso
    runners.forEach((r) => {
      const dot = document.createElement('div');
      dot.className = 'prog-dot';
      dot.id = `prog-dot-${r.lane}`;
      dot.style.background = LANE_COLORS[r.lane].hex;
      dot.title = `${r.charDef.name} (Raia ${r.lane + 1})`;
      trackProgressEl.appendChild(dot);
    });
  }

  function pauseGame() {
    if (gameState !== 'RACING') return;
    gameState = 'PAUSED';
    pauseOverlay.classList.remove('hidden');
  }

  function resumeGame() {
    if (gameState !== 'PAUSED') return;
    gameState = 'RACING';
    pauseOverlay.classList.add('hidden');
  }

  function backToLobby() {
    gameState = 'LOBBY';
    calloutTimer = 0;
    slowMoActive = false;
    pendingPhotoCapture = false;
    tumbleCalloutEl.classList.add('hidden');
    photoBadgeEl.classList.add('hidden');
    photoFlashEl.classList.remove('active');
    lobbyOverlay.classList.remove('hidden');
    podiumOverlay.classList.add('hidden');
    pauseOverlay.classList.add('hidden');
    topHud.classList.add('hidden');
    raceDock.classList.add('hidden');
    countdownEl.classList.add('hidden');
    const lobbyDist = gameMode === 'tournament' ? TOURNAMENT_DISTS[0] : trackDistance;
    buildStadiumAndCourse(lobbyDist);
    rebuildRunners();
  }

  function showPodium() {
    gameState = 'PODIUM';
    calloutTimer = 0;
    slowMoActive = false;
    tumbleCalloutEl.classList.add('hidden');
    photoBadgeEl.classList.add('hidden');
    countdownEl.classList.add('hidden');
    podiumOverlay.classList.remove('hidden');

    // Ordena todos os corredores (quem cruzou primeiro por tempo, senão por distância)
    const ranked = [...runners].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.x - a.x;
    });

    podiumTitleEl.textContent = gameMode === 'tournament' ? `FIM DA PROVA ${tournamentStage + 1}/${TOURNAMENT_DISTS.length}!` : 'FIM DA PROVA!';
    podiumSubtitleEl.textContent = `Prova de ${trackDistance}m (${DENSITY_LABELS[obstacleDensity]}) · ${ranked[0]?.charDef.name || ''} venceu!`;
    podiumListEl.innerHTML = '';

    ranked.forEach((r, idx) => {
      const row = document.createElement('div');
      row.className = `podium-row ${idx === 0 ? 'first' : ''}`;
      const laneCol = LANE_COLORS[r.lane];
      const timeStr = r.finished ? `${r.finishTime.toFixed(2)}s` : `${Math.floor(r.x)}m`;
      const ptsGain = gameMode === 'tournament' ? ` · +${Math.max(1, ranked.length - idx)} pts` : '';
      row.innerHTML = `
        <div class="podium-rank">${idx + 1}º</div>
        <div class="podium-badge" style="background:${laneCol.hex}"></div>
        <div class="podium-info">
          <div class="podium-name">${r.charDef.name} <span style="opacity:0.65;font-size:12px;">(${r.isBot ? 'NPC' : `Raia ${r.lane + 1}`})</span></div>
          <div class="podium-stats">Barreiras puladas: ${r.clearedCount} · Tombos: ${r.hitsCount}${ptsGain}</div>
        </div>
        <div class="podium-time">${timeStr}</div>
      `;
      podiumListEl.appendChild(row);
    });

    // Photo-Finish
    if (photoFinishDataUrl) {
      podiumSplitEl.classList.add('with-photo');
      photoFinishBoxEl.classList.remove('hidden');
      photoFinishImgEl.src = photoFinishDataUrl;
      if (ranked.length >= 2 && ranked[0].finished && ranked[1].finished) {
        const diff = Math.max(0, ranked[1].finishTime - ranked[0].finishTime);
        photoFinishGapEl.textContent = `+${diff.toFixed(2)}s`;
        photoFinishCaptionEl.textContent =
          diff < 0.25
            ? `Chegada apertada! ${ranked[0].charDef.name} venceu por apenas ${diff.toFixed(2)}s!`
            : `${ranked[0].charDef.name} rompeu a fita na frente de ${ranked[1].charDef.name}!`;
      } else {
        photoFinishGapEl.textContent = `${ranked[0]?.finishTime ? `${ranked[0].finishTime.toFixed(2)}s` : ''}`;
        photoFinishCaptionEl.textContent = `${ranked[0]?.charDef.name || ''} rompeu a fita de chegada!`;
      }
    } else {
      podiumSplitEl.classList.remove('with-photo');
      photoFinishBoxEl.classList.add('hidden');
    }

    // Torneio (Melhor de 3 Provas) + Troféus Cômicos Finais
    if (gameMode === 'tournament') {
      ranked.forEach((r, idx) => {
        const st = tournamentStats[r.lane];
        st.activeInTournament = true;
        st.points += Math.max(1, ranked.length - idx);
        if (idx === 0) st.wins += 1;
        st.cleared += r.clearedCount;
        st.hits += r.hitsCount;
        st.tauntSec += r.tauntSec;
      });

      const standings = tournamentStats
        .filter((st) => st.activeInTournament)
        .sort((a, b) => b.points - a.points || b.wins - a.wins || b.cleared - a.cleared);

      tournamentBoxEl.classList.remove('hidden');
      tournamentChipsEl.innerHTML = '';

      standings.forEach((st, idx) => {
        const slot = slots[st.lane];
        const ch = CHARACTERS.find((c) => c.id === slot.charId) || CHARACTERS[st.lane];
        const chip = document.createElement('div');
        chip.className = `tourn-chip ${idx === 0 ? 'leader' : ''}`;
        chip.innerHTML = `
          <span><strong style="color:${LANE_COLORS[st.lane].hex}">${idx + 1}º</strong> ${ch.name}</span>
          <span style="color:#fde047">${st.points} pts</span>
        `;
        tournamentChipsEl.appendChild(chip);
      });

      const isFinalStage = tournamentStage >= TOURNAMENT_DISTS.length - 1;
      if (isFinalStage && standings.length > 0) {
        const champChar = CHARACTERS.find((c) => c.id === slots[standings[0].lane].charId) || CHARACTERS[standings[0].lane];
        podiumTitleEl.textContent = `${champChar.name.toUpperCase()} CAMPEÃO DO TORNEIO!`;
        tournamentHeadEl.textContent = 'CLASSIFICAÇÃO FINAL DO TORNEIO (100m + 300m + 500m)';

        const capoteKing = [...standings].sort((a, b) => b.hits - a.hits)[0];
        const jumpKing = [...standings].sort((a, b) => b.cleared - a.cleared)[0];
        const tauntKing = [...standings].sort((a, b) => b.tauntSec - a.tauntSec)[0];

        const nameOf = (lane) => (CHARACTERS.find((c) => c.id === slots[lane].charId) || CHARACTERS[lane]).name;
        const genderOf = (lane) => (CHARACTERS.find((c) => c.id === slots[lane].charId) || CHARACTERS[lane]).gender;
        const capoteTitle = genderOf(capoteKing.lane) === 'F' ? 'Rainha do Capote' : 'Rei do Capote';
        const farraTitle = genderOf(tauntKing.lane) === 'F' ? 'Rainha da Farra' : 'Rei da Farra';

        awardsGridEl.classList.remove('hidden');
        awardsGridEl.innerHTML = `
          <div class="award-card">
            <div class="award-label">${capoteTitle}</div>
            <div class="award-winner">${nameOf(capoteKing.lane)}</div>
            <div class="award-detail">${capoteKing.hits} ${capoteKing.hits === 1 ? 'tombo épico' : 'tombos épicos'}</div>
          </div>
          <div class="award-card">
            <div class="award-label">Canguru de Ouro</div>
            <div class="award-winner">${nameOf(jumpKing.lane)}</div>
            <div class="award-detail">${jumpKing.cleared} barreiras superadas</div>
          </div>
          <div class="award-card">
            <div class="award-label">${farraTitle}</div>
            <div class="award-winner">${nameOf(tauntKing.lane)}</div>
            <div class="award-detail">${tauntKing.tauntSec > 0.2 ? `${tauntKing.tauntSec.toFixed(1)}s zoando na pista` : 'Foco total na medalha!'}</div>
          </div>
        `;
        rematchBtn.textContent = 'Novo Torneio (3 Provas)';
      } else {
        tournamentHeadEl.textContent = `PLACAR DO TORNEIO · ETAPA ${tournamentStage + 1} DE ${TOURNAMENT_DISTS.length}`;
        awardsGridEl.classList.add('hidden');
        awardsGridEl.innerHTML = '';
        rematchBtn.textContent = `Próxima Prova (${TOURNAMENT_DISTS[tournamentStage + 1]}m)`;
      }
    } else {
      tournamentBoxEl.classList.add('hidden');
      awardsGridEl.classList.add('hidden');
      rematchBtn.textContent = 'Correr Novamente';
    }
  }

  startRaceBtn.addEventListener('click', startNewSession);
  rematchBtn.addEventListener('click', handleRematchOrNext);
  backLobbyBtn.addEventListener('click', backToLobby);
  pauseBtn.addEventListener('click', pauseGame);
  lobbyBtn.addEventListener('click', backToLobby);
  resumeBtn.addEventListener('click', resumeGame);
  pauseRestartBtn.addEventListener('click', startRace);
  pauseLobbyBtn.addEventListener('click', backToLobby);

  /* ==========================================================================
   * FÍSICA DOS CORREDORES & BOTS
   * ========================================================================== */
  function stepRunner(r, dt) {
    if (r.finished) {
      // Desacelera suavemente após cruzar a chegada e comemora
      r.vx = THREE.MathUtils.damp(r.vx, 0, 4, dt);
      r.x += r.vx * dt;
      return;
    }

    // IA do Bot (ou piloto automático no modo ?preview=1 para Google Sites)
    let wantRun = false;
    let wantBrake = false;
    if (r.isBot || isPreviewMode) {
      wantRun = true;
      const obs = obstacles[r.nextObstacleIdx];
      if (obs) {
        const dist = obs.x - r.x;
        if (dist > 0.3 && dist < r.botJumpOffset && r.grounded && r.tumbleTimer <= 0) {
          // Pequena chance de errar o timing para deixar os tombos divertidos!
          if (Math.random() > r.botErrorChance) {
            r.jumpBuffer = PHYS.jumpBufferSec;
          } else {
            r.nextObstacleIdx++;
          }
        }
      }
      r.waveHeld = Math.sin(totalTime * 1.4 + r.lane) > 0.82;
      r.lookHeld = isPreviewMode && Math.sin(totalTime * 0.9 + r.lane * 2) > 0.9;
      r.backwardsHeld = isPreviewMode && r.lane === 0 && Math.sin(totalTime * 0.55) > 0.85;
    } else {
      wantRun = r.slot.input.run;
      wantBrake = r.slot.input.brake;
      r.waveHeld = r.slot.input.wave;
      r.lookHeld = r.slot.input.lookSide;
      r.backwardsHeld = r.slot.input.runBackwards;
      if (r.waveHeld || r.lookHeld || r.backwardsHeld) {
        r.tauntSec += dt;
      }
    }

    // Timers
    if (r.jumpBuffer > 0) r.jumpBuffer = Math.max(0, r.jumpBuffer - dt);
    if (r.wetTimer > 0) r.wetTimer = Math.max(0, r.wetTimer - dt);

    if (r.falseStartTimer > 0) {
      r.falseStartTimer -= dt;
      r.vx = THREE.MathUtils.damp(r.vx, 0, 10, dt);
    } else if (r.tumbleTimer > 0) {
      r.tumbleTimer -= dt;
      r.vx = THREE.MathUtils.damp(r.vx, PHYS.tumbleSpeed, 5, dt);
    } else {
      // Velocidade máxima idêntica para TODOS (nenhum botão dá vantagem!)
      const maxSpd = (r.isBot ? PHYS.maxRunSpeed * r.botSpeedFactor : PHYS.maxRunSpeed) * (r.wetTimer > 0 ? 0.84 : 1.0);
      if (wantRun && !wantBrake) {
        r.vx = Math.min(maxSpd, r.vx + PHYS.accel * dt);
      } else if (wantBrake) {
        r.vx = Math.max(0, r.vx - PHYS.brakeDecel * dt);
      } else {
        r.vx = Math.max(0, r.vx - PHYS.decel * dt);
      }
    }

    // Coyote time + Jump Buffer generoso ("boa tolerância no botão de pular")
    if (r.grounded) {
      r.coyoteTimer = PHYS.coyoteSec;
    } else {
      r.coyoteTimer = Math.max(0, r.coyoteTimer - dt);
    }

    if (r.jumpBuffer > 0 && r.coyoteTimer > 0 && r.tumbleTimer <= 0 && r.falseStartTimer <= 0) {
      r.vy = PHYS.jumpVel;
      r.grounded = false;
      r.coyoteTimer = 0;
      r.jumpBuffer = 0;
      if (r.isHuman) SFX.jump();
      spawnParticles(r.x, 0.08, r.z, [0xf8fafc, 0xfdba74], 6, 0.7);
    }

    // Integra posição
    const prevX = r.x;
    r.x += r.vx * dt;
    r.vy -= PHYS.gravity * dt;
    r.y += r.vy * dt;
    if (r.y <= 0) {
      if (!r.grounded && r.vy < -5) {
        spawnParticles(r.x, 0.08, r.z, [0xfdba74, 0xc2410c], 5, 0.55);
      }
      r.y = 0;
      r.vy = 0;
      r.grounded = true;
    }

    // Verifica colisão / transposição de barreiras
    while (r.nextObstacleIdx < obstacles.length) {
      const obs = obstacles[r.nextObstacleIdx];
      if (r.x < obs.x - 0.24) break; // Ainda não chegou na barreira

      if (r.x >= obs.x - 0.22 && prevX <= obs.x + 0.22) {
        if (r.y < obs.clearHeight && !obs.knockedBy[r.lane]) {
          // Bateu na barreira! Capote cômico e exagerado!
          obs.knockedBy[r.lane] = true;
          obs.knockAnim[r.lane] = 1.0;
          obs.knockVelX[r.lane] = 6.8;
          obs.knockVelY[r.lane] = 4.4;

          r.tumbleTimer = PHYS.tumbleDuration;
          r.vy = 5.4; // Voo cômico para frente antes de esborrachar no chão
          r.grounded = false;
          r.vx = PHYS.tumbleSpeed;
          r.hitsCount++;
          if (r.isHuman) {
            SFX.hitHurdle();
            showTumbleCallout(r);
            if (r.slot.conn && r.slot.conn.open) {
              r.slot.conn.send({ type: 'vibrate', ms: [75, 35, 110] });
            }
          }
          spawnParticles(obs.x, 0.9, r.z, [0xfef08a, 0xef4444, 0xffffff, 0xf97316], 18, 1.25);
        }
      }

      if (r.x > obs.x + 0.35) {
        if (!obs.knockedBy[r.lane]) {
          r.clearedCount++;
          if (r.isHuman) SFX.clearHurdle();
        }
        // Fosso d'água gigante logo após a barreira de steeplechase
        if (obs.hasWater && r.y < 0.16 && r.x < obs.x + (obs.waterLength || 3.8)) {
          r.wetTimer = 0.52;
          if (r.isHuman) SFX.waterSplash();
          spawnParticles(r.x, 0.35, r.z, [0x38bdf8, 0xe0f2fe, 0x0ea5e9, 0xffffff], 22, 1.35);
        }
        r.nextObstacleIdx++;
      } else {
        break;
      }
    }

    // Verifica chegada + dispara Photo-Finish
    if (r.x >= trackDistance && !r.finished) {
      r.finished = true;
      r.finishTime = raceElapsed;
      finishOrder.push(r);

      if (!tapeBroken) {
        tapeBroken = true;
        const tape = worldGroup.getObjectByName('finishTape');
        if (tape) tape.visible = false;
        SFX.finishFanfare();
        SFX.shutter();
        pendingPhotoCapture = true;
        slowMoTimer = 0.35; // breve rastro de câmera lenta após o estouro da fita
        if (photoFlashEl) {
          photoFlashEl.classList.add('active');
          setTimeout(() => photoFlashEl.classList.remove('active'), 90);
        }
        spawnParticles(trackDistance, 1.4, r.z, [0xfacc15, 0x3b82f6, 0xef4444, 0x22c55e, 0xffffff], 34, 1.4);
      } else {
        spawnParticles(trackDistance, 1.2, r.z, [0xfacc15, 0xffffff], 14, 1.1);
      }

      if (r.isHuman && r.slot.conn && r.slot.conn.open) {
        r.slot.conn.send({ type: 'vibrate', ms: 160 });
      }
    }
  }

  /* ==========================================================================
   * ANIMAÇÃO DOS CORREDORES & BARREIRAS CAÍDAS
   * ========================================================================== */
  function animateRunner(r, dt) {
    const m = r.rig;
    m.root.position.set(r.x, r.y, r.z);

    // Sombra de contato permanece no chão
    m.shadow.position.y = -r.y + 0.025;
    const hScale = Math.max(0.38, 1 - r.y * 0.25);
    m.shadow.scale.setScalar(hScale);
    m.shadow.material.opacity = 0.55 * hScale;
    m.ring.position.y = -r.y + 0.032;

    if (r.falseStartTimer > 0) {
      // Queimada de saída cômica: leva um susto, cai sentado no bloco e balança a cabeça!
      m.smile.visible = false;
      m.shockMouth.visible = true;
      m.dizzyGroup.visible = true;
      m.dizzyGroup.rotation.y += dt * 10.0;
      m.dizzyGroup.scale.setScalar(1.2);
      m.bodyPivot.position.y = 0.42;
      m.bodyPivot.rotation.x = -0.35;
      m.bodyPivot.rotation.z = Math.sin(totalTime * 28 + r.lane) * 0.12;
      m.bodyPivot.rotation.y = 0;
      m.headGroup.rotation.y = Math.sin(totalTime * 20) * 0.4;
      m.leftArm.rotation.set(-2.4, 0, -0.55);
      m.rightArm.rotation.set(-2.4, 0, 0.55);
      m.leftLeg.rotation.x = -1.25;
      m.rightLeg.rotation.x = -1.05;
      return;
    }

    if (r.tumbleTimer > 0) {
      // Capote cômico em 3 fases: 1) Voo cambalhota -> 2) Estatelado esperneando -> 3) Levanta tonto!
      m.smile.visible = false;
      m.shockMouth.visible = true;
      m.dizzyGroup.visible = true;
      m.dizzyGroup.rotation.y += dt * 11.0;
      m.dizzyGroup.scale.setScalar(1.35);

      const prog = 1 - r.tumbleTimer / PHYS.tumbleDuration;

      if (prog < 0.42) {
        // Fase 1: Voa girando para frente após tropeçar na barreira
        const p1 = prog / 0.42;
        m.bodyPivot.position.y = 0.72;
        m.bodyPivot.rotation.x = p1 * 1.75;
        m.bodyPivot.rotation.z = Math.sin(p1 * Math.PI * 2) * 0.45;
        m.bodyPivot.rotation.y = 0;

        const flail = Math.sin(totalTime * 30 + r.lane) * 1.1;
        m.leftArm.rotation.set(-2.3 + flail, 0, -0.75);
        m.rightArm.rotation.set(-2.3 - flail, 0, 0.75);
        m.leftLeg.rotation.x = 0.85 - flail * 0.75;
        m.rightLeg.rotation.x = -0.85 + flail * 0.75;
      } else if (prog < 0.78) {
        // Fase 2: Estatelado de cara na pista quicando e esperneando
        const p2 = (prog - 0.42) / 0.36;
        const bounce = Math.abs(Math.sin(p2 * Math.PI * 2)) * 0.16 * (1 - p2 * 0.5);
        m.bodyPivot.position.y = 0.25 + bounce;
        m.bodyPivot.rotation.x = 1.56;
        m.bodyPivot.rotation.z = Math.sin(totalTime * 26 + r.lane) * 0.22;
        m.bodyPivot.rotation.y = 0;

        const kick = Math.sin(totalTime * 34 + r.lane) * 0.85;
        m.leftArm.rotation.set(-2.6 + kick * 0.4, 0, -0.8);
        m.rightArm.rotation.set(-2.6 - kick * 0.4, 0, 0.8);
        m.leftLeg.rotation.x = 0.5 + kick;
        m.rightLeg.rotation.x = 0.5 - kick;
      } else {
        // Fase 3: Levantando rápido balançando a cabeça tonta
        const p3 = (prog - 0.78) / 0.22;
        m.bodyPivot.position.y = THREE.MathUtils.lerp(0.25, 0.72, p3);
        m.bodyPivot.rotation.x = THREE.MathUtils.lerp(1.56, 0.2, p3);
        m.bodyPivot.rotation.z = 0;
        m.bodyPivot.rotation.y = 0;
        m.headGroup.rotation.y = Math.sin(totalTime * 32) * 0.65 * (1 - p3 * 0.5);
        m.leftArm.rotation.set(-0.5, 0, -0.4);
        m.rightArm.rotation.set(-0.5, 0, 0.4);
        m.leftLeg.rotation.x = 0;
        m.rightLeg.rotation.x = 0;
      }
      return;
    }

    m.smile.visible = true;
    m.shockMouth.visible = false;
    m.dizzyGroup.visible = false;
    m.dizzyGroup.scale.setScalar(1.0);
    m.bodyPivot.rotation.z = THREE.MathUtils.damp(m.bodyPivot.rotation.z, 0, 14, dt);

    if (r.finished) {
      // Comemoração na linha de chegada
      m.bodyPivot.position.y = 0.72 + Math.abs(Math.sin(totalTime * 9 + r.lane)) * 0.28;
      m.bodyPivot.rotation.x = 0;
      m.bodyPivot.rotation.y = THREE.MathUtils.damp(m.bodyPivot.rotation.y, 0, 8, dt);
      m.headGroup.rotation.y = THREE.MathUtils.damp(m.headGroup.rotation.y, 0, 10, dt);
      m.leftArm.rotation.set(-2.5, 0, -0.35);
      m.rightArm.rotation.set(-2.5, 0, 0.35);
      m.leftLeg.rotation.x = Math.sin(totalTime * 9) * 0.3;
      m.rightLeg.rotation.x = -Math.sin(totalTime * 9) * 0.3;
      return;
    }

    m.bodyPivot.position.y = 0.72;

    // Botão X: Correr de Costas (sem vantagem alguma, pura comédia!)
    const targetBodyYaw = r.backwardsHeld ? Math.PI : 0;
    m.bodyPivot.rotation.y = THREE.MathUtils.damp(m.bodyPivot.rotation.y, targetBodyYaw, 14, dt);

    // Botão A: Olhar para o lado (alterna esquerda/direita encarando os adversários!)
    let targetHeadYaw = 0;
    if (r.lookHeld) {
      targetHeadYaw = Math.sin(totalTime * 6.5) * 1.15;
    } else if (r.waveHeld) {
      targetHeadYaw = 0.65; // Olha para a câmera lateral/diagonal
    } else if (r.backwardsHeld) {
      targetHeadYaw = Math.sin(totalTime * 4) * 0.45;
    }
    m.headGroup.rotation.y = THREE.MathUtils.damp(m.headGroup.rotation.y, targetHeadYaw, 14, dt);

    // Pose no ar vs corrida
    if (!r.grounded) {
      m.bodyPivot.rotation.x = THREE.MathUtils.damp(m.bodyPivot.rotation.x, 0.14, 10, dt);
      m.leftLeg.rotation.x = -0.85;
      m.rightLeg.rotation.x = 0.72;
      m.leftArm.rotation.set(-0.9, 0, -0.35);
      if (r.waveHeld) {
        m.rightArm.rotation.set(-2.7, 0, 0.35 + Math.sin(totalTime * 20) * 0.45);
      } else {
        m.rightArm.rotation.set(0.65, 0, 0.35);
      }
      return;
    }

    const spd = Math.abs(r.vx);
    const lean = Math.min(0.24, spd * 0.02);
    m.bodyPivot.rotation.x = THREE.MathUtils.damp(m.bodyPivot.rotation.x, r.backwardsHeld ? -lean : lean, 12, dt);

    if (spd > 0.35) {
      r.walkPhase += dt * (5.2 + spd * 1.35);
      const dirSign = r.backwardsHeld ? -1 : 1;
      const swing = Math.sin(r.walkPhase) * Math.min(1.05, 0.32 + spd * 0.07) * dirSign;
      m.leftLeg.rotation.x = swing;
      m.rightLeg.rotation.x = -swing;
      m.leftArm.rotation.set(-swing * 0.9, 0, -0.15);

      if (r.waveHeld) {
        // Botão Y: Acenar alegremente para a câmera enquanto corre!
        m.rightArm.rotation.set(-2.65, 0, 0.35 + Math.sin(totalTime * 22) * 0.55);
      } else {
        m.rightArm.rotation.set(swing * 0.9, 0, 0.15);
      }
    } else {
      const idle = Math.sin(totalTime * 3.5 + r.lane) * 0.04;
      m.leftLeg.rotation.x = THREE.MathUtils.damp(m.leftLeg.rotation.x, 0, 12, dt);
      m.rightLeg.rotation.x = THREE.MathUtils.damp(m.rightLeg.rotation.x, 0, 12, dt);
      m.leftArm.rotation.set(idle, 0, -0.16);
      if (r.waveHeld) {
        m.rightArm.rotation.set(-2.65, 0, 0.35 + Math.sin(totalTime * 22) * 0.55);
      } else {
        m.rightArm.rotation.set(-idle, 0, 0.16);
      }
    }
  }

  function animateObstacles(dt) {
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      for (let lane = 0; lane < MAX_PLAYERS; lane++) {
        if (obs.knockAnim[lane] > 0) {
          const mesh = obs.laneMeshes[lane];
          if (!mesh) continue;
          if (mesh.rotation.z > -Math.PI * 0.52) {
            mesh.rotation.z = Math.max(-Math.PI * 0.52, mesh.rotation.z - dt * 11.5);
          }
          if (obs.knockVelX[lane] > 0.05 || mesh.position.y > 0) {
            obs.knockVelY[lane] -= 24 * dt;
            mesh.position.x += obs.knockVelX[lane] * dt;
            mesh.position.y += obs.knockVelY[lane] * dt;
            obs.knockVelX[lane] *= Math.max(0, 1 - 3.8 * dt);
            if (mesh.position.y <= 0.04) {
              mesh.position.y = 0.04;
              obs.knockVelY[lane] = Math.abs(obs.knockVelY[lane]) > 1.2 ? Math.abs(obs.knockVelY[lane]) * 0.38 : 0;
            }
          }
        }
      }
    }
  }

  /* ==========================================================================
   * CÂMERA DINÂMICA NOS 3 MODOS (ATRÁS, 45 GRAUS, DE LADO)
   * ========================================================================== */
  const camTarget = new THREE.Vector3(6, 1.2, 0);
  const desiredCamPos = new THREE.Vector3(-12, 7.5, 0);
  const desiredTgtPos = new THREE.Vector3(6, 1.2, 0);

  const TUMBLE_PHRASES = ['CAPOTE!', 'VOOU LONGE!', 'EITA TOMBO!', 'TROPEÇOU!'];
  function showTumbleCallout(runner) {
    if (!tumbleCalloutEl) return;
    tumbleCalloutTitle.textContent = TUMBLE_PHRASES[runner.hitsCount % TUMBLE_PHRASES.length];
    tumbleCalloutSub.textContent = `${runner.charDef.name} (Raia ${runner.lane + 1}) derrubou a barreira!`;
    tumbleCalloutEl.classList.remove('hidden');
    calloutTimer = 1.25;
  }

  function updateCamera(dt) {
    if (gameState === 'LOBBY') {
      // Câmera cinematográfica mostrando os corredores prontos na largada
      const sway = Math.sin(totalTime * 0.42);
      desiredCamPos.set(8 + sway * 3.5, 5.2, 13.5);
      desiredTgtPos.set(2.5, 1.4, 0);
    } else {
      const humans = runners.filter((r) => r.isHuman);
      let focusX = 0;
      let focusZ = 0;
      let spreadX = 0;

      if (camFocus === 'leader' && runners.length > 0) {
        // Acompanha exatamente o 1º colocado geral!
        let leader = runners[0];
        for (let i = 1; i < runners.length; i++) {
          if (runners[i].x > leader.x) leader = runners[i];
        }
        focusX = leader.x;
        focusZ = leader.z * 0.35;
      } else {
        // Acompanha os jogadores humanos com zoom adaptativo
        const focusList = humans.length > 0 ? humans : runners;
        let minX = Infinity;
        let maxX = -Infinity;
        let sumX = 0;
        let sumZ = 0;
        focusList.forEach((r) => {
          if (r.x < minX) minX = r.x;
          if (r.x > maxX) maxX = r.x;
          sumX += r.x;
          sumZ += r.z;
        });
        const avgX = focusList.length ? sumX / focusList.length : 0;
        const avgZ = focusList.length ? sumZ / focusList.length : 0;
        spreadX = Math.max(0, maxX - minX);
        focusX = THREE.MathUtils.lerp(avgX, maxX, 0.55);
        focusZ = avgZ;
      }

      const effectiveMode = camMode;

      if (effectiveMode === 'back') {
        const pull = Math.min(8, spreadX * 0.45);
        desiredCamPos.set(focusX - 10.5 - pull, 6.2 + pull * 0.35, focusZ * 0.45);
        desiredTgtPos.set(focusX + 10.0, 1.3, focusZ * 0.25);
      } else if (effectiveMode === '45') {
        const pull = Math.min(11, spreadX * 0.55);
        desiredCamPos.set(focusX - 10.0 - pull * 0.4, 9.2 + pull * 0.48, 15.2 + pull * 0.75);
        desiredTgtPos.set(focusX + 7.5, 1.2, 0);
      } else {
        // 'side': Visão lateral olímpica clássica (corredores correm da esquerda -> direita!)
        const pull = Math.min(12, spreadX * 0.65);
        desiredCamPos.set(focusX + 3.5, 6.4 + pull * 0.42, 19.5 + pull * 0.85);
        desiredTgtPos.set(focusX + 4.5, 1.3, 0);
      }
    }

    camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredCamPos.x, 6.5, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamPos.y, 6.0, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredCamPos.z, 6.5, dt);

    camTarget.x = THREE.MathUtils.damp(camTarget.x, desiredTgtPos.x, 8.0, dt);
    camTarget.y = THREE.MathUtils.damp(camTarget.y, desiredTgtPos.y, 8.0, dt);
    camTarget.z = THREE.MathUtils.damp(camTarget.z, desiredTgtPos.z, 8.0, dt);

    camera.lookAt(camTarget);

    // Sol acompanha o pelotão para manter sombras sempre nítidas
    sunLight.position.set(camTarget.x + 12, 36, 22);
    sunLight.target.position.set(camTarget.x, 0, 0);
    sunLight.target.updateMatrixWorld();
  }

  /* ==========================================================================
   * HUD DA CORRIDA
   * ========================================================================== */
  function updateRaceHud() {
    raceClockEl.textContent = `${raceElapsed.toFixed(2).padStart(5, '0')}s`;

    let leader = runners[0];
    runners.forEach((r) => {
      if (r.x > (leader ? leader.x : -1)) leader = r;
      const dot = document.getElementById(`prog-dot-${r.lane}`);
      if (dot) {
        const pct = Math.min(100, Math.max(0, (r.x / trackDistance) * 100));
        dot.style.left = `${pct}%`;
      }
    });

    if (leader) {
      const m = Math.min(trackDistance, Math.floor(leader.x));
      leaderTextEl.textContent = `1º ${leader.charDef.name} (${m}m)`;
    }
  }

  /* ==========================================================================
   * LOOP PRINCIPAL (COM PACING PARA SOFTWARE WEBGL)
   * ========================================================================== */
  const clock = new THREE.Clock();
  let frameId = 0;
  let lastFrameNow = performance.now();
  let fpsSampleMs = 0;
  let fpsSampleCount = 0;
  let fpsLowWindows = 0;

  function afterDraw(cb) {
    const gl = renderer.getContext();
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    } else {
      frameId = window.setTimeout(cb, 80);
    }
  }

  function showFalseStartCallout(runner) {
    if (!tumbleCalloutEl) return;
    tumbleCalloutTitle.textContent = 'QUEIMOU A LARGADA!';
    tumbleCalloutSub.textContent = `${runner.charDef.name} (Raia ${runner.lane + 1}) saiu antes do tiro!`;
    tumbleCalloutEl.classList.remove('hidden');
    calloutTimer = 1.15;
  }

  function tick() {
    const now = performance.now();
    const realFrameMs = now - lastFrameNow;
    lastFrameNow = now;

    if (!isSoftwareGl && qualityMode === 'auto' && activeTier !== 'ultra' && realFrameMs > 0 && realFrameMs < 250) {
      fpsSampleMs += realFrameMs;
      fpsSampleCount++;
      if (fpsSampleCount >= 30) {
        const avgMs = fpsSampleMs / fpsSampleCount;
        fpsSampleMs = 0;
        fpsSampleCount = 0;
        const limitMs = activeTier === 'normal' ? 40 : 48;
        if (avgMs > limitMs) {
          fpsLowWindows++;
          if (fpsLowWindows >= 2) {
            fpsLowWindows = 0;
            const nextTier = activeTier === 'normal' ? 1 : 2;
            applyQualityMode('auto', nextTier, false);
          }
        } else {
          fpsLowWindows = 0;
        }
      }
    }

    const dt = Math.min(0.05, clock.getDelta());
    totalTime += dt;

    if (calloutTimer > 0) {
      calloutTimer -= dt;
      if (calloutTimer <= 0 && tumbleCalloutEl) tumbleCalloutEl.classList.add('hidden');
    }

    if (gameState === 'COUNTDOWN') {
      countdownTimer -= dt;

      // Checa queimada de largada (susto cômico antes do "JÁ!")
      runners.forEach((r) => {
        if (r.falseStartTimer > 0) {
          r.falseStartTimer -= dt;
          r.vy -= PHYS.gravity * dt;
          r.y += r.vy * dt;
          if (r.y <= 0) {
            r.y = 0;
            r.vy = 0;
            r.grounded = true;
          }
        }
        if (r.isHuman && countdownTimer < 2.2 && countdownTimer > 0.24 && !r.falseStartTriggered) {
          const pressedEarly = (r.slot.input.run && !r.prevRunDown) || r.jumpBuffer > 0;
          if (pressedEarly) {
            r.falseStartTriggered = true;
            r.falseStartTimer = 0.72;
            r.vy = 4.6;
            r.grounded = false;
            r.jumpBuffer = 0;
            SFX.falseStart();
            showFalseStartCallout(r);
            spawnParticles(r.x, 0.2, r.z, [0xfacc15, 0xffffff, 0xf97316], 10, 0.85);
            if (r.slot.conn && r.slot.conn.open) {
              r.slot.conn.send({ type: 'vibrate', ms: [65, 35, 65] });
            }
          }
        }
        r.prevRunDown = r.slot.input.run;
      });

      const sec = Math.ceil(countdownTimer);
      if (sec < lastBeepSec && sec >= 1) {
        lastBeepSec = sec;
        SFX.beepReady();
      }
      if (countdownTimer > 1.7) {
        countdownText.textContent = '3';
        countdownSub.textContent = 'Preparar...';
      } else if (countdownTimer > 0.9) {
        countdownText.textContent = '2';
        countdownSub.textContent = 'Apontar...';
      } else if (countdownTimer > 0.15) {
        countdownText.textContent = '1';
        countdownSub.textContent = 'Foco na primeira barreira!';
      } else {
        countdownText.textContent = 'JÁ!';
        countdownSub.textContent = 'Segure → para correr e aperte B para pular!';
        SFX.startGun();
        gameState = 'RACING';
        runners.forEach((r) => {
          if (r.falseStartTimer > 0.32) r.falseStartTimer = 0.32;
          if (r.isHuman && r.slot.conn && r.slot.conn.open) {
            r.slot.conn.send({ type: 'vibrate', ms: 100 });
          }
        });
        setTimeout(() => {
          if (gameState === 'RACING') countdownEl.classList.add('hidden');
        }, 700);
      }
      runners.forEach((r) => animateRunner(r, dt));
      updateParticles(dt);
    } else if (gameState === 'RACING') {
      // Ativa câmera lenta dramática nos últimos 4.2m antes da fita de chegada!
      let leaderX = 0;
      runners.forEach((r) => {
        if (r.x > leaderX) leaderX = r.x;
      });
      if (!tapeBroken && !slowMoActive && leaderX >= trackDistance - 4.2) {
        slowMoActive = true;
        slowMoTimer = 1.8;
        photoBadgeEl.classList.remove('hidden');
      }
      if (slowMoActive) {
        slowMoTimer -= dt;
        if (slowMoTimer <= 0) {
          slowMoActive = false;
          photoBadgeEl.classList.add('hidden');
        }
      }
      const simDt = slowMoActive ? dt * 0.34 : dt;
      raceElapsed += simDt;

      for (let i = 0; i < runners.length; i++) {
        stepRunner(runners[i], simDt);
        animateRunner(runners[i], simDt);
      }
      animateObstacles(simDt);
      updateParticles(simDt);
      updateRaceHud();
      stepMusic(dt);

      // Verifica se todos os humanos cruzaram a linha de chegada (ou loop contínuo no ?preview=1)
      const humans = runners.filter((r) => r.isHuman);
      const allHumansFinished = humans.length > 0 && humans.every((r) => r.finished);
      const allFinished = runners.every((r) => r.finished);

      if (isPreviewMode) {
        if (allFinished || (finishOrder.length > 0 && raceElapsed - finishOrder[0].finishTime > 1.35)) {
          const previewCams = ['45', 'back', 'side'];
          camMode = previewCams[(previewCams.indexOf(camMode) + 1) % previewCams.length];
          startRace();
          gameState = 'RACING';
          countdownEl.classList.add('hidden');
        }
      } else if (allFinished || (allHumansFinished && finishOrder.length > 0 && raceElapsed - finishOrder[finishOrder.length - 1].finishTime > 1.1)) {
        showPodium();
      }
    } else if (gameState === 'LOBBY' || gameState === 'PODIUM') {
      runners.forEach((r) => animateRunner(r, dt));
      updateParticles(dt);
    }

    updateCamera(dt);
    renderer.render(scene, camera);

    if (pendingPhotoCapture) {
      pendingPhotoCapture = false;
      try {
        photoFinishDataUrl = renderer.domElement.toDataURL('image/jpeg', 0.86);
      } catch (_) {
        photoFinishDataUrl = null;
      }
    }

    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(computeTargetPixelRatio(activeTier));
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  /* ==========================================================================
   * INICIALIZAÇÃO
   * ========================================================================== */
  applyQualityMode(qualityMode, 0, false);
  setCameraMode(camMode);
  setCameraFocus(camFocus);
  setObstacleDensity(obstacleDensity, false);
  setGameMode(gameMode);
  syncMuteButtons();
  buildStadiumAndCourse(100);
  rebuildRunners();
  renderLobbySlots();

  if (isPreviewMode) {
    document.body.classList.add('is-preview');
    muted = true;
    syncMuteButtons();
    for (let i = 1; i < MAX_PLAYERS; i++) slots[i].hasBot = true;
    trackDistance = 100;
    camMode = '45';
    camFocus = 'leader';
    startRace();
    gameState = 'RACING';
    countdownEl.classList.add('hidden');
  } else {
    initPeerHost();
  }

  if (!isSoftwareGl) {
    try { renderer.compile(scene, camera); } catch (_) {}
  }

  tick();
})();
