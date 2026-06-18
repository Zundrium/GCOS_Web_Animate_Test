import * as THREE from 'three';
import { on } from '@gcos/io';
import { connectGcos } from '../../shared/src/gcos-client';
import './styles.css';

type BaseState = 'empty' | 'intro' | 'play';

const COURT = {
  width: 30,
  height: 16.8,
  viewWidth: 38,
  viewHeight: 24,
};

const COLOR = {
  black: new THREE.Color(0x000000),
  white: new THREE.Color(0xffffff),
  court: new THREE.Color(0xf5f5f0),
  floorDark: new THREE.Color(0x030407),
};

const clock = new THREE.Clock();
const tmpColor = new THREE.Color();
const tmpObject = new THREE.Object3D();
const tmpVector = new THREE.Vector3();

async function main() {
  const appElement = document.getElementById('app');
  if (!appElement) throw new Error('Missing #app root');

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(COLOR.black, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  appElement.replaceChildren(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = COLOR.black.clone();
  scene.fog = new THREE.FogExp2(0x020306, 0.018);

  const camera = new THREE.OrthographicCamera(-COURT.viewWidth / 2, COURT.viewWidth / 2, COURT.viewHeight / 2, -COURT.viewHeight / 2, 0.1, 100);
  camera.position.set(0, 35, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  scene.add(camera);

  const lights = createLighting();
  const screen = createScreenPlane();
  const spotlightPool = createSpotlightPool();
  const playOverlay = createPlayShader();
  const court = createCourtLines();
  const introWipe = new IntroWipeParticles(1900);
  const playSpheres = new PlaySphereField(190);
  const scoreNebula = new ScoreNebulaBurst(5400);
  const fireflies = new FireflyField(360);
  const title = createTextPlane('GLASSCOURT', 'FLOOR SYSTEM ONLINE');

  scene.add(
    lights.ambient,
    lights.spot,
    lights.target,
    screen.mesh,
    spotlightPool.mesh,
    playOverlay.mesh,
    court.group,
    playSpheres.mesh,
    fireflies.points,
    introWipe.points,
    scoreNebula.points,
    scoreNebula.rings,
    title.mesh,
  );

  let viewWidth = COURT.viewWidth;
  let viewHeight = COURT.viewHeight;
  let currentState: BaseState = 'empty';
  let stateTime = 0;
  let scoreFlash = 0;
  let unsubscribeEvents: (() => void) | undefined;

  function setState(nextState: BaseState) {
    currentState = nextState;
    stateTime = 0;
  }

  function triggerScore() {
    scoreNebula.trigger(1500);
    scoreFlash = 1;
  }

  function resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const aspect = width / height;
    const baseAspect = COURT.viewWidth / COURT.viewHeight;

    if (aspect > baseAspect) {
      viewHeight = COURT.viewHeight;
      viewWidth = COURT.viewHeight * aspect;
    } else {
      viewWidth = COURT.viewWidth;
      viewHeight = COURT.viewWidth / aspect;
    }

    camera.left = -viewWidth / 2;
    camera.right = viewWidth / 2;
    camera.top = viewHeight / 2;
    camera.bottom = -viewHeight / 2;
    camera.updateProjectionMatrix();
    screen.resize(viewWidth, viewHeight);
    playOverlay.resize(viewWidth, viewHeight);
    renderer.setSize(width, height);
  }

  window.addEventListener('resize', resize);
  resize();

  connectGcos({
    source: 'animate-test-interactive',
    onStateChange: (connectionState) => {
      if (connectionState === 'connected' && !unsubscribeEvents) {
        const unsubscribeState = on('/AnimationState', (payload) => setState(payload.state));
        const unsubscribeScore = on('/Score', () => triggerScore());
        unsubscribeEvents = () => {
          unsubscribeState();
          unsubscribeScore();
        };
      }
    },
  });

  renderer.setAnimationLoop(() => {
    const delta = Math.min(clock.getDelta(), 0.05);
    stateTime += delta;
    scoreFlash = Math.max(0, scoreFlash - delta * 1.65);

    const elapsed = clock.elapsedTime;
    const introProgress = currentState === 'intro' ? easeInOutCubic(clamp01(stateTime / 2.4)) : 0;
    const playMix = currentState === 'play' ? easeOutCubic(clamp01(stateTime / 0.9)) : 0;
    const nebulaMix = scoreNebula.activeLevel;
    const courtOpacity = currentState === 'intro' ? 1 - introProgress : 1;
    const screenWhiteness = currentState === 'intro' ? introProgress : scoreFlash * 0.10;
    const sphereMix = playMix * (1 - nebulaMix * 0.82);

    scene.background = tmpColor.lerpColors(COLOR.black, COLOR.white, screenWhiteness).clone();
    screen.setWhiteness(screenWhiteness);
    lights.update(elapsed, playMix, nebulaMix);
    spotlightPool.update(elapsed, Math.max(playMix * 0.9, nebulaMix * 0.75));
    court.update(currentState, courtOpacity, elapsed, playMix);
    playOverlay.update(elapsed, playMix * (1 - nebulaMix * 0.5));
    playSpheres.update(delta, elapsed, sphereMix);
    fireflies.update(delta, elapsed, viewWidth, viewHeight, currentState === 'intro' ? 0.35 : 1);
    introWipe.update(currentState === 'intro' ? introProgress : -1, elapsed, viewWidth, viewHeight);
    scoreNebula.update(delta, elapsed);
    title.setOpacity(currentState === 'intro' ? smoothstep(0.42, 0.86, introProgress) : 0);

    renderer.render(scene, camera);
  });
}

function createLighting() {
  const ambient = new THREE.HemisphereLight(0x445566, 0x050508, 0.22);
  const target = new THREE.Object3D();
  target.position.set(0, 0, 0);

  const spot = new THREE.SpotLight(0xffffff, 0, 34, Math.PI / 5.3, 0.72, 1.2);
  spot.position.set(-4.2, 16, -5.4);
  spot.target = target;
  spot.castShadow = true;
  spot.shadow.mapSize.set(2048, 2048);
  spot.shadow.camera.near = 3;
  spot.shadow.camera.far = 38;
  spot.shadow.bias = -0.00018;
  spot.shadow.normalBias = 0.018;

  return {
    ambient,
    spot,
    target,
    update: (elapsed: number, playMix: number, nebulaMix: number) => {
      const pulse = 0.92 + Math.sin(elapsed * 1.7) * 0.08;
      spot.intensity = (2.2 + playMix * 18 + nebulaMix * 10) * pulse;
      ambient.intensity = 0.14 + playMix * 0.1 + nebulaMix * 0.12;
      spot.position.x = -4.2 + Math.sin(elapsed * 0.35) * 1.6;
      spot.position.z = -5.4 + Math.cos(elapsed * 0.28) * 1.3;
    },
  };
}

function createScreenPlane() {
  const material = new THREE.MeshStandardMaterial({
    color: COLOR.floorDark.clone(),
    roughness: 0.72,
    metalness: 0.02,
    emissive: COLOR.black.clone(),
    emissiveIntensity: 0.15,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.02;
  mesh.receiveShadow = true;
  mesh.renderOrder = 0;

  return {
    mesh,
    resize: (width: number, height: number) => mesh.scale.set(width, height, 1),
    setWhiteness: (amount: number) => {
      const whiteness = clamp01(amount);
      material.color.lerpColors(COLOR.floorDark, COLOR.white, whiteness);
      material.emissive.lerpColors(COLOR.black, COLOR.white, whiteness * 0.65);
      material.emissiveIntensity = 0.12 + whiteness * 0.72;
    },
  };
}

function createSpotlightPool() {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uAlpha: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uAlpha;

      void main() {
        vec2 p = (vUv - 0.5) * vec2(1.0, 1.15);
        float r = length(p);
        float core = smoothstep(0.42, 0.02, r);
        float halo = smoothstep(0.62, 0.12, r) * 0.48;
        float shimmer = 0.86 + sin(uTime * 2.0 + r * 20.0) * 0.14;
        vec3 color = mix(vec3(0.25, 0.45, 1.0), vec3(1.0, 0.96, 0.78), core);
        gl_FragColor = vec4(color, (core + halo) * shimmer * uAlpha * 0.52);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(22, 14, 1, 1), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.004;
  mesh.renderOrder = 1;

  return {
    mesh,
    update: (elapsed: number, alpha: number) => {
      material.uniforms.uTime.value = elapsed;
      material.uniforms.uAlpha.value = clamp01(alpha);
    },
  };
}

function createPlayShader() {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uAlpha: { value: 0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uAlpha;

      void main() {
        vec2 p = vUv - 0.5;
        float radial = length(p);
        float waves = sin((p.x * 12.0 + p.y * 5.0 + uTime * 1.6) * 3.14159);
        float scan = sin((p.y * 18.0 - uTime * 2.4) * 3.14159);
        vec3 color = 0.58 + 0.42 * cos(6.28318 * (vec3(0.0, 0.32, 0.68) + p.xyx * 0.55 + uTime * 0.08));
        float mask = smoothstep(0.72, 0.15, radial);
        float alpha = (0.20 + 0.14 * waves + 0.08 * scan) * mask * uAlpha;
        gl_FragColor = vec4(color, max(alpha, 0.0));
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 1, 1), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.015;
  mesh.renderOrder = 2;

  return {
    mesh,
    resize: (width: number, height: number) => mesh.scale.set(width, height, 1),
    update: (elapsed: number, alpha: number) => {
      material.uniforms.uTime.value = elapsed;
      material.uniforms.uAlpha.value = alpha;
    },
  };
}

type CourtLineBundle = {
  group: THREE.Group;
  update: (state: BaseState, opacity: number, elapsed: number, playMix: number) => void;
};

function createCourtLines(): CourtLineBundle {
  const group = new THREE.Group();
  const baseGeometry = new THREE.BufferGeometry();
  const accentGeometry = new THREE.BufferGeometry();
  const basePositions: number[] = [];
  const accentPositions: number[] = [];
  const y = 0.035;

  const add = (a: [number, number], b: [number, number], target = basePositions) => target.push(a[0], y, a[1], b[0], y, b[1]);
  const addRect = (x: number, z: number, width: number, height: number, target = basePositions) => {
    add([x, z], [x + width, z], target);
    add([x + width, z], [x + width, z + height], target);
    add([x + width, z + height], [x, z + height], target);
    add([x, z + height], [x, z], target);
  };
  const addCircle = (cx: number, cz: number, radius: number, start = 0, end = Math.PI * 2, target = basePositions) => {
    const segments = 96;
    let px = cx + Math.cos(start) * radius;
    let pz = cz + Math.sin(start) * radius;
    for (let i = 1; i <= segments; i += 1) {
      const t = start + ((end - start) * i) / segments;
      const nx = cx + Math.cos(t) * radius;
      const nz = cz + Math.sin(t) * radius;
      add([px, pz], [nx, nz], target);
      px = nx;
      pz = nz;
    }
  };

  addRect(-15, -8.4, 30, 16.8);
  add([0, -8.4], [0, 8.4]);
  addCircle(0, 0, 2.15);
  addRect(-15, -3.1, 5.4, 6.2);
  addRect(9.6, -3.1, 5.4, 6.2);
  addCircle(-9.6, 0, 1.85, -Math.PI / 2, Math.PI / 2);
  addCircle(9.6, 0, 1.85, Math.PI / 2, Math.PI * 1.5);
  addCircle(-12.15, 0, 6.5, -Math.PI / 2, Math.PI / 2, accentPositions);
  addCircle(12.15, 0, 6.5, Math.PI / 2, Math.PI * 1.5, accentPositions);
  add([-13.2, -0.9], [-13.2, 0.9], accentPositions);
  add([13.2, -0.9], [13.2, 0.9], accentPositions);

  baseGeometry.setAttribute('position', new THREE.Float32BufferAttribute(basePositions, 3));
  accentGeometry.setAttribute('position', new THREE.Float32BufferAttribute(accentPositions, 3));

  const baseMaterial = new THREE.LineBasicMaterial({ color: COLOR.court.clone(), transparent: true, opacity: 1 });
  const accentMaterial = new THREE.LineBasicMaterial({ color: COLOR.court.clone(), transparent: true, opacity: 0.8 });
  const glowMaterial = new THREE.LineBasicMaterial({ color: 0x00d5ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });

  group.add(new THREE.LineSegments(baseGeometry, baseMaterial));
  group.add(new THREE.LineSegments(accentGeometry, accentMaterial));
  group.add(new THREE.LineSegments(baseGeometry.clone(), glowMaterial));
  group.renderOrder = 5;

  return {
    group,
    update: (state, opacity, elapsed, playMix) => {
      const whiteOnWhite = state === 'intro';
      const lineColor = whiteOnWhite ? 0x050505 : 0xf8f8f2;
      baseMaterial.color.setHex(lineColor);
      baseMaterial.opacity = opacity * (whiteOnWhite ? 0.18 : 0.92 + playMix * 0.08);
      accentMaterial.color.setHSL((elapsed * 0.08) % 1, playMix, whiteOnWhite ? 0.05 : 0.68);
      accentMaterial.opacity = opacity * (0.45 + playMix * 0.45);
      glowMaterial.color.setHSL((elapsed * 0.1 + 0.35) % 1, 1, 0.62);
      glowMaterial.opacity = opacity * playMix * (0.35 + Math.sin(elapsed * 5.2) * 0.06);
    },
  };
}

class PlaySphereField {
  readonly mesh: THREE.InstancedMesh;
  private readonly seeds: Float32Array;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly count: number;

  constructor(count: number) {
    this.count = count;
    this.seeds = new Float32Array(count * 8);
    for (let i = 0; i < this.seeds.length; i += 1) this.seeds[i] = Math.random();

    const geometry = new THREE.SphereGeometry(1, 18, 12);
    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.34,
      metalness: 0.08,
      emissive: 0x080b14,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0,
    });

    this.mesh = new THREE.InstancedMesh(geometry, this.material, count);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 3;

    const color = new THREE.Color();
    for (let i = 0; i < count; i += 1) {
      const s = i * 8;
      color.setHSL(0.52 + this.seeds[s] * 0.26, 0.76, 0.54 + this.seeds[s + 1] * 0.22);
      if (this.seeds[s + 2] > 0.72) color.setHSL(0.08, 0.86, 0.58);
      this.mesh.setColorAt(i, color);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(_delta: number, elapsed: number, alpha: number) {
    const mix = clamp01(alpha);
    this.mesh.visible = mix > 0.01;
    this.material.opacity = mix * 0.96;
    this.mesh.castShadow = mix > 0.05;

    if (!this.mesh.visible) return;

    for (let i = 0; i < this.count; i += 1) {
      const s = i * 8;
      const lane = (this.seeds[s] - 0.5) * COURT.width * 0.88;
      const row = (this.seeds[s + 1] - 0.5) * COURT.height * 0.78;
      const orbit = elapsed * (0.25 + this.seeds[s + 2] * 0.55) + this.seeds[s + 3] * Math.PI * 2;
      const radius = 0.45 + this.seeds[s + 4] * 2.1;
      const size = (0.12 + this.seeds[s + 5] * 0.30) * easeOutCubic(mix);
      const float = 0.48 + this.seeds[s + 6] * 1.95 + Math.sin(elapsed * (1.4 + this.seeds[s + 7]) + this.seeds[s + 3] * 9) * 0.32;

      tmpObject.position.set(
        lane + Math.cos(orbit) * radius,
        Math.max(0.18, float) * easeOutCubic(mix),
        row + Math.sin(orbit * 0.83) * radius,
      );
      tmpObject.rotation.set(elapsed * 0.4 + this.seeds[s + 1] * 4, elapsed * 0.7 + this.seeds[s + 2] * 5, 0);
      tmpObject.scale.setScalar(size);
      tmpObject.updateMatrix();
      this.mesh.setMatrixAt(i, tmpObject.matrix);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

class FireflyField {
  readonly points: THREE.Points;
  private readonly positions: Float32Array;
  private readonly colors: Float32Array;
  private readonly seeds: Float32Array;
  private readonly material: THREE.PointsMaterial;

  constructor(count: number) {
    this.positions = new Float32Array(count * 3);
    this.colors = new Float32Array(count * 3);
    this.seeds = new Float32Array(count * 5);
    const color = new THREE.Color();

    for (let i = 0; i < count; i += 1) {
      const p = i * 3;
      const s = i * 5;
      for (let j = 0; j < 5; j += 1) this.seeds[s + j] = Math.random();
      this.positions[p] = (this.seeds[s] - 0.5) * COURT.viewWidth;
      this.positions[p + 1] = 0.2 + this.seeds[s + 1] * 2.8;
      this.positions[p + 2] = (this.seeds[s + 2] - 0.5) * COURT.viewHeight;
      color.setHSL(0.12 + this.seeds[s + 3] * 0.08, 0.86, 0.62 + this.seeds[s + 4] * 0.28);
      this.colors[p] = color.r;
      this.colors[p + 1] = color.g;
      this.colors[p + 2] = color.b;
    }

    this.material = new THREE.PointsMaterial({
      size: 5.2,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.points = new THREE.Points(geometry, this.material);
    this.points.renderOrder = 7;
  }

  update(_delta: number, elapsed: number, viewWidth: number, viewHeight: number, alpha: number) {
    const count = this.positions.length / 3;
    for (let i = 0; i < count; i += 1) {
      const p = i * 3;
      const s = i * 5;
      const phase = elapsed * (0.22 + this.seeds[s + 3] * 0.42) + this.seeds[s + 4] * 100;
      this.positions[p] = wrap((this.seeds[s] - 0.5) * viewWidth + Math.sin(phase) * 1.25, -viewWidth / 2, viewWidth / 2);
      this.positions[p + 1] = 0.22 + this.seeds[s + 1] * 2.8 + Math.sin(phase * 1.7) * 0.2;
      this.positions[p + 2] = wrap((this.seeds[s + 2] - 0.5) * viewHeight + Math.cos(phase * 0.8) * 1.05, -viewHeight / 2, viewHeight / 2);
    }

    this.material.opacity = (0.42 + Math.sin(elapsed * 1.6) * 0.1) * clamp01(alpha);
    this.material.size = 4.4 + Math.sin(elapsed * 2.1) * 0.7;
    const position = this.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    position.needsUpdate = true;
  }
}

class IntroWipeParticles {
  readonly points: THREE.Points;
  private readonly positions: Float32Array;
  private readonly seeds: Float32Array;
  private readonly material: THREE.PointsMaterial;

  constructor(count: number) {
    this.positions = new Float32Array(count * 3);
    this.seeds = new Float32Array(count * 4);
    for (let i = 0; i < this.seeds.length; i += 1) this.seeds[i] = Math.random();
    this.material = new THREE.PointsMaterial({
      color: COLOR.white.clone(),
      size: 8,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.points = new THREE.Points(geometry, this.material);
    this.points.renderOrder = 8;
  }

  update(progress: number, elapsed: number, viewWidth: number, viewHeight: number) {
    if (progress < 0) {
      this.material.opacity = 0;
      return;
    }

    const eased = easeInOutCubic(clamp01(progress));
    const front = -viewWidth / 2 - 3 + (viewWidth + 6) * eased;
    const spread = 5.2 - eased * 3.8;
    const count = this.positions.length / 3;

    for (let i = 0; i < count; i += 1) {
      const o = i * 3;
      const s = i * 4;
      const lane = (this.seeds[s] - 0.5) * viewHeight;
      const swirl = Math.sin(elapsed * (2.4 + this.seeds[s + 1] * 3.5) + this.seeds[s + 2] * 20) * (0.35 + 1.6 * (1 - eased));
      this.positions[o] = front - this.seeds[s + 3] * spread + swirl;
      this.positions[o + 1] = 0.09;
      this.positions[o + 2] = lane + Math.cos(elapsed * 1.8 + this.seeds[s + 1] * 18) * 0.35;
    }

    this.material.opacity = smoothstep(0, 0.16, eased) * (1 - smoothstep(0.82, 1, eased));
    this.material.size = 5 + 8 * (1 - eased);
    const position = this.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    position.needsUpdate = true;
  }
}

class ScoreNebulaBurst {
  readonly points: THREE.Points;
  readonly rings: THREE.Group;
  private readonly positions: Float32Array;
  private readonly velocities: Float32Array;
  private readonly colors: Float32Array;
  private readonly ages: Float32Array;
  private readonly lives: Float32Array;
  private readonly material: THREE.PointsMaterial;
  private readonly ringMaterials: THREE.MeshBasicMaterial[];
  private ringAge = 999;
  private cursor = 0;
  activeLevel = 0;

  constructor(count: number) {
    this.positions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);
    this.colors = new Float32Array(count * 3);
    this.ages = new Float32Array(count);
    this.lives = new Float32Array(count);

    for (let i = 0; i < count; i += 1) this.hide(i);

    this.material = new THREE.PointsMaterial({
      size: 8.5,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.points = new THREE.Points(geometry, this.material);
    this.points.renderOrder = 11;

    this.rings = new THREE.Group();
    this.ringMaterials = [];
    for (let i = 0; i < 3; i += 1) {
      const ringMaterial = new THREE.MeshBasicMaterial({
        color: i === 0 ? 0xffffff : i === 1 ? 0x56d7ff : 0xff8b2b,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.46 + i * 0.24, 0.54 + i * 0.24, 128), ringMaterial);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.06 + i * 0.012;
      ring.renderOrder = 10;
      this.rings.add(ring);
      this.ringMaterials.push(ringMaterial);
    }
  }

  trigger(amount: number) {
    this.ringAge = 0;
    const color = new THREE.Color();

    for (let i = 0; i < amount; i += 1) {
      const index = this.cursor;
      this.cursor = (this.cursor + 1) % this.ages.length;
      const o = index * 3;
      const angle = Math.random() * Math.PI * 2;
      const speed = 5.0 + Math.random() * 15.0;
      const radius = Math.random() * 0.65;
      const upward = (Math.random() - 0.5) * 1.6;

      this.positions[o] = Math.cos(angle) * radius;
      this.positions[o + 1] = 0.18 + Math.random() * 0.55;
      this.positions[o + 2] = Math.sin(angle) * radius;
      this.velocities[o] = Math.cos(angle) * speed + (Math.random() - 0.5) * 2.8;
      this.velocities[o + 1] = upward;
      this.velocities[o + 2] = Math.sin(angle) * speed + (Math.random() - 0.5) * 2.8;
      this.ages[index] = 0;
      this.lives[index] = 0.75 + Math.random() * 1.55;

      const hue = Math.random() > 0.58 ? 0.56 + Math.random() * 0.14 : 0.05 + Math.random() * 0.08;
      color.setHSL(hue, 0.95, 0.58 + Math.random() * 0.32);
      this.colors[o] = color.r;
      this.colors[o + 1] = color.g;
      this.colors[o + 2] = color.b;
    }

    const colorAttr = this.points.geometry.getAttribute('color') as THREE.BufferAttribute;
    colorAttr.needsUpdate = true;
  }

  update(delta: number, elapsed: number) {
    let active = 0;
    let energy = 0;

    for (let i = 0; i < this.ages.length; i += 1) {
      if (this.ages[i] >= this.lives[i]) continue;
      const o = i * 3;
      this.ages[i] += delta;
      if (this.ages[i] >= this.lives[i]) {
        this.hide(i);
        continue;
      }

      const age = this.ages[i] / this.lives[i];
      const spin = Math.sin(elapsed * 5.5 + i * 0.041) * (1 - age) * 2.4;
      tmpVector.set(-this.positions[o + 2], 0, this.positions[o]).normalize().multiplyScalar(spin);
      this.positions[o] += (this.velocities[o] + tmpVector.x) * delta;
      this.positions[o + 1] = Math.max(0.12, this.positions[o + 1] + this.velocities[o + 1] * delta);
      this.positions[o + 2] += (this.velocities[o + 2] + tmpVector.z) * delta;
      this.velocities[o] *= 0.977;
      this.velocities[o + 1] *= 0.94;
      this.velocities[o + 2] *= 0.977;
      active += 1;
      energy += 1 - age;
    }

    this.activeLevel = clamp01(energy / 760);
    this.material.opacity = active > 0 ? 0.95 : 0;
    this.material.size = 7.4 + Math.sin(elapsed * 13) * 1.7;
    const position = this.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    position.needsUpdate = true;

    this.ringAge += delta;
    this.rings.children.forEach((ring, index) => {
      const mesh = ring as THREE.Mesh;
      const localAge = this.ringAge - index * 0.07;
      const progress = clamp01(localAge / 0.82);
      const opacity = localAge < 0 || localAge > 1.05 ? 0 : (1 - progress) * 0.8;
      mesh.scale.setScalar(1 + progress * (7.5 + index * 2.2));
      this.ringMaterials[index].opacity = opacity;
    });
  }

  private hide(index: number) {
    const o = index * 3;
    this.positions[o] = 9999;
    this.positions[o + 1] = 9999;
    this.positions[o + 2] = 9999;
    this.velocities[o] = 0;
    this.velocities[o + 1] = 0;
    this.velocities[o + 2] = 0;
    this.colors[o] = 1;
    this.colors[o + 1] = 1;
    this.colors[o + 2] = 1;
    this.ages[index] = 1;
    this.lives[index] = 0;
  }
}

function createTextPlane(title: string, subtitle: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 768;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not create text canvas');

  context.clearRect(0, 0, canvas.width, canvas.height);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = '#050505';
  context.font = '900 250px Inter, Arial, sans-serif';
  context.fillText(title, canvas.width / 2, 310);
  context.font = '800 54px Inter, Arial, sans-serif';
  context.fillText(subtitle, canvas.width / 2, 520);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: 0, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(18, 6.75), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.14;
  mesh.renderOrder = 9;

  return {
    mesh,
    setOpacity: (opacity: number) => {
      material.opacity = clamp01(opacity);
    },
  };
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

function wrap(value: number, min: number, max: number) {
  const range = max - min;
  if (range <= 0) return min;
  return ((((value - min) % range) + range) % range) + min;
}

function easeOutCubic(value: number) {
  const t = clamp01(value);
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(value: number) {
  const t = clamp01(value);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function smoothstep(edge0: number, edge1: number, value: number) {
  const t = clamp01((value - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

void main();
