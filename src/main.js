import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createStation } from './station.js';
import { createCultureHouse } from './culture-house.js';
import { createEntranceMonument } from './entrance-monument.js';
import { createWorldMap } from './world-map.js';
import { createResidential, createGorkyFence, createGorkyFenceLines, createGorkyGasPipe, createOtherStreetFenceLines } from './residential.js';
import { createWalkAnimation } from './walk.js';
import { bridgeHeight, bridgeMovementHeight, createOverpass, isOverpassRoadSegment } from './overpass.js';
import { createFreightTrain } from './freight.js';
import { createPhotoLandmark } from './photo-landmarks.js';
import { createPhotoBuilding, applyCourtyardPhoto, isPhotoLaneSegment } from './photo-buildings.js';
import { createLadaVehicle, ladaAssetURL } from './lada.js';
import { streetStyle, createStreetDetails, placeTreeCrown, TREE_CROWN_PARTS } from './street-details.js';
import { prepareTrafficModel, createTraffic } from './traffic.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const mini = $('minimap');
const miniCtx = mini.getContext('2d');
const status = $('status');
const ui = {
  intro: $('intro'), start: $('start'), interaction: $('interact'),
  speed: $('speed'), mode: $('mode'), street: $('street'),
  clock: $('clock'), notification: $('notification'),
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb9cbd0);
scene.fog = new THREE.FogExp2(0xb9cbd0, 0.00155);
const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.15, 1800);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;

scene.add(new THREE.HemisphereLight(0xdce9f1, 0x686b4d, 2.0));
const sun = new THREE.DirectionalLight(0xffe6bd, 2.7);
sun.position.set(-120, 180, 90);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -100, right: 100, top: 100, bottom: -100, near: 1, far: 500 });
sun.shadow.bias = -0.00015;
scene.add(sun);
scene.add(sun.target);

let seed = 1269;
function random() {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
}
const clamp = THREE.MathUtils.clamp;
const materials = {
  road: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }),
  photoLane: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }),
  roadEdge: new THREE.MeshStandardMaterial({ color: 0x8c897b, roughness: 1 }),
  stripe: new THREE.MeshStandardMaterial({ color: 0xcac6a9, roughness: 1 }),
  rail: new THREE.MeshStandardMaterial({ color: 0x7d7770, metalness: 0.35, roughness: 0.75 }),
  ballast: new THREE.MeshStandardMaterial({ color: 0x77766b, roughness: 1 }),
  sleeper: new THREE.MeshStandardMaterial({ color: 0x8b8880, roughness: 1 }),
  platformSide: new THREE.MeshStandardMaterial({ color: 0xb9b5a7, roughness: 1 }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x72685a, roughness: 1 }),
  leaves: [
    new THREE.MeshStandardMaterial({ color: 0x526c48, roughness: 1 }),
    new THREE.MeshStandardMaterial({ color: 0x6a8055, roughness: 1 }),
    new THREE.MeshStandardMaterial({ color: 0x819162, roughness: 1 }),
  ],
};

function groundTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#858d6a';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 18000; i++) {
    const light = Math.floor(random() * 45);
    ctx.fillStyle = `rgba(${85 + light},${95 + light},${65 + light},${random() * 0.18})`;
    const size = 1 + random() * 5;
    ctx.fillRect(random() * 512, random() * 512, size, size);
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(28, 28);
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(6000, 6000),
  new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 1 }),
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const surfaceTextures = {};
let walker, statueTemplate, carMotion, traffic, trafficModels;

function lightFacadeTexture(source) {
  const image = source.image;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to prepare facade texture');
  context.drawImage(image, 0, 0);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const luminance = pixels.data[i] * 0.2126 + pixels.data[i + 1] * 0.7152 + pixels.data[i + 2] * 0.0722;
    const value = clamp(225 + (luminance - 128) * 0.45, 180, 245);
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value;
  }
  context.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return texture;
}

async function loadVisualAssets() {
  const base = `${import.meta.env.BASE_URL}assets/`;
  const textureLoader = new THREE.TextureLoader();
  const ladaManager = new THREE.LoadingManager();
  const trafficLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  ladaManager.setURLModifier(url => ladaAssetURL(url, base));
  const ladaTexturesReady = new Promise((resolve, reject) => {
    ladaManager.onLoad = resolve;
    ladaManager.onError = url => reject(new Error(`Не удалось загрузить модель или текстуру автомобиля: ${url}`));
  });
  const loadTexture = async (name, color = false, repeat = 1) => {
    const texture = await textureLoader.loadAsync(`${base}${name}.jpg`);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.setScalar(repeat);
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    if (color) texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  };
  const [grass, grassNormal, asphalt, asphaltNormal, pavement, plaster, plasterNormal, roof, leaves, leavesAlpha, stationSign, stationRoof,
    cultureWindow, versalFacade, versalSign, marketName, marketPoster, marketPosterRight, laneGround, courtyardBrick,
    sky, carModel, personModel, ladaTraffic, loganTraffic, boxyTraffic, familyTraffic, damagedRoad, damagedNormal, potholeDecal,
    bark, barkNormal] = await Promise.all([
    loadTexture('grass', true, 1200), loadTexture('grass-normal', false, 1200),
    loadTexture('asphalt', true), loadTexture('asphalt-normal'),
    loadTexture('pavement', true),
    loadTexture('plaster', true, 0.4), loadTexture('plaster-normal', false, 0.4),
    loadTexture('roof', true, 0.3),
    loadTexture('leaves', true), loadTexture('leaves-alpha'),
    textureLoader.loadAsync(`${base}station-photo-sign.png`),
    loadTexture('station-photo-roof', true),
    loadTexture('culture-photo-window', true), loadTexture('versal-photo-facade', true),
    textureLoader.loadAsync(`${base}versal-photo-sign.png`),
    loadTexture('market-photo-name', true), loadTexture('market-photo-poster', true),
    loadTexture('market-photo-poster-right', true), loadTexture('lane-photo-ground', true),
    loadTexture('courtyard-photo-brick', true),
    new RGBELoader().loadAsync(`${base}sky.hdr`),
    new FBXLoader(ladaManager).loadAsync(`${base}vaz-2106.fbx`),
    new GLTFLoader().loadAsync(`${base}person.glb`),
    trafficLoader.loadAsync(`${base}traffic/lada-2107.glb`),
    trafficLoader.loadAsync(`${base}traffic/renault-logan.glb`),
    trafficLoader.loadAsync(`${base}traffic/boxy-sedan.glb`),
    trafficLoader.loadAsync(`${base}traffic/family-sedan.glb`),
    loadTexture('road-damaged', true), loadTexture('road-damaged-normal'),
    textureLoader.loadAsync(`${base}pothole-decal.png`),
    loadTexture('bark', true), loadTexture('bark-normal'),
    ladaTexturesReady,
  ]);
  ground.material.map.dispose();
  ground.material.map = grass;
  ground.material.normalMap = grassNormal;
  ground.material.normalScale.set(0.65, 0.65);
  ground.material.needsUpdate = true;
  materials.road.map = asphalt;
  materials.road.normalMap = asphaltNormal;
  materials.road.normalScale.set(0.6, 0.6);
  materials.road.needsUpdate = true;
  materials.roadEdge.map = pavement;
  materials.roadEdge.color.set(0xffffff);
  materials.roadEdge.needsUpdate = true;
  stationSign.colorSpace = versalSign.colorSpace = THREE.SRGBColorSpace;
  courtyardBrick.repeat.set(1, 1 / 0.6);
  materials.photoLane.map = laneGround;
  materials.photoLane.needsUpdate = true;
  materials.dirtRoad = new THREE.MeshStandardMaterial({ map: laneGround, color: 0xffffff, roughness: 1 });
  materials.asphalt0 = materials.road;
  materials.asphalt1 = materials.road.clone();
  materials.asphalt1.color.set(0xe5e1d7);
  materials.asphalt2 = materials.road.clone();
  materials.asphalt2.color.set(0xc9cbc5);
  materials.damaged = new THREE.MeshStandardMaterial({ map: damagedRoad, normalMap: damagedNormal, roughness: 1 });
  materials.damaged.normalScale.set(0.65, 0.65);
  potholeDecal.colorSpace = THREE.SRGBColorSpace;
  materials.trunk.map = bark;
  materials.trunk.normalMap = barkNormal;
  materials.trunk.color.set(0xffffff);
  materials.trunk.needsUpdate = true;
  Object.assign(surfaceTextures, { plaster, plasterNormal, roof, leaves, leavesAlpha, stationSign, stationRoof,
    cultureWindow, versalFacade, versalSign, marketName, marketPoster, marketPosterRight, courtyardBrick,
    potholeDecal, barkMaterial: materials.trunk, facade: lightFacadeTexture(plaster) });
  sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = sky;
  scene.environment = sky;
  scene.backgroundBlurriness = 0.12;
  scene.environmentIntensity = 0.55;

  carMotion = createLadaVehicle(carModel);
  car.add(carMotion.visual);
  trafficModels = [
    prepareTrafficModel(ladaTraffic.scene, { length: 4.15, wheels: ['Wheel_P_P', 'Wheel_P_Z', 'Wheel_L_P', 'Wheel_L_Z'] }),
    prepareTrafficModel(loganTraffic.scene, { length: 4.25, wheels: ['wheel', 'wheel001', 'wheel002', 'wheel003'] }),
    prepareTrafficModel(boxyTraffic.scene, { length: 4.35, forward: '+z' }),
    prepareTrafficModel(familyTraffic.scene, { length: 4.35, forward: '+z' }),
  ];

  const person = personModel.scene;
  const personBounds = new THREE.Box3().setFromObject(person);
  const personScale = 1.8 / personBounds.getSize(new THREE.Vector3()).y;
  person.scale.setScalar(personScale);
  person.position.set(-(personBounds.min.x + personBounds.max.x) * personScale / 2, -personBounds.min.y * personScale, -(personBounds.min.z + personBounds.max.z) * personScale / 2);
  person.traverse((child) => {
    if (child.isMesh) { child.castShadow = true; child.receiveShadow = true; }
  });
  statueTemplate = person.clone(true);
  walker = createWalkAnimation(person);
  player.add(person);
}

function box(w, h, d, material, x = 0, y = 0, z = 0, parent = scene) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function strip(a, b, width, material, y = 0.04) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  if (length < 0.1) return;
  const geometry = new THREE.PlaneGeometry(width, length);
  if (material.map) {
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width / 4, uv.getY(i) * length / 4);
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.set(-Math.PI / 2, 0, Math.atan2(-dx, -dz));
  mesh.position.set((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2);
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function pointSegmentDistance(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}

function insidePolygon(x, z, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, zi] = points[i], [xj, zj] = points[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

const roads = [];
const railSegments = [];
const sleepers = [];
const buildings = [];
const buildingWindows = [];
const clearAreas = [];
let mapFeatures = [];
let mapOrigin;
let minimapFeatures = [];
let lastMinimapDraw = -Infinity;
let worldBounds;
function makeRoad(feature) {
  const width = feature.highway === 'secondary' || feature.highway === 'tertiary' ? 8 : feature.highway === 'service' ? 4 : 6;
  const style = streetStyle(feature);
  for (let i = 1; i < feature.points.length; i++) {
    const a = feature.points[i - 1], b = feature.points[i];
    roads.push({ a, b, width, name: feature.name });
    if (isOverpassRoadSegment(feature, a, b)) continue;
    const photoLane = isPhotoLaneSegment(feature, a, b);
    if (!photoLane && feature.name !== 'улица Горького') {
      strip(a, b, width + 2.8, style.main ? materials.roadEdge : materials.dirtRoad, 0.022);
    }
    strip(a, b, width, photoLane ? materials.photoLane : style.surface === 'dirt' ? materials.dirtRoad : materials[style.surface], 0.035);
    if (width >= 8) {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let t = 0; t + 3 < length; t += 12) {
        const from = t / length, to = (t + 3) / length;
        strip([THREE.MathUtils.lerp(a[0], b[0], from), THREE.MathUtils.lerp(a[1], b[1], from)],
          [THREE.MathUtils.lerp(a[0], b[0], to), THREE.MathUtils.lerp(a[1], b[1], to)], 0.12, materials.stripe, 0.047);
      }
    }
  }
}

function makeRail(feature) {
  const first = feature.points[0], last = feature.points[feature.points.length - 1];
  if (feature.type === 'platform' && feature.points.length >= 4 && first[0] === last[0] && first[1] === last[1]) {
    const shape = new THREE.Shape();
    feature.points.forEach(([x, z], i) => i ? shape.lineTo(x, -z) : shape.moveTo(x, -z));
    shape.closePath();
    const platform = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false }), [materials.roadEdge, materials.platformSide]);
    platform.rotation.x = -Math.PI / 2;
    platform.receiveShadow = true;
    scene.add(platform);
  }
  let nextSleeper = 0.325;
  for (let i = 1; i < feature.points.length; i++) {
    const a = feature.points[i - 1], b = feature.points[i];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 0.01 || length > 1800) continue;
    railSegments.push({ a, b });
    if (feature.type === 'platform') {
      if (first[0] !== last[0] || first[1] !== last[1]) strip(a, b, 3, materials.roadEdge, 0.16);
      continue;
    }
    strip(a, b, 2.8, materials.ballast, 0.048);
    for (; nextSleeper < length; nextSleeper += 0.65) {
      const t = nextSleeper / length;
      sleepers.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, angle: Math.atan2(b[0] - a[0], b[1] - a[1]) });
    }
    nextSleeper -= length;
    const nx = -(b[1] - a[1]) / length, nz = (b[0] - a[0]) / length;
    for (const side of [-0.75, 0.75]) {
      strip([a[0] + nx * side, a[1] + nz * side], [b[0] + nx * side, b[1] + nz * side], 0.12, materials.rail, 0.15);
    }
  }
}

function addSleepers() {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(2.5, 0.1, 0.22), materials.sleeper, sleepers.length);
  const transform = new THREE.Object3D();
  for (let i = 0; i < sleepers.length; i++) {
    const { x, z, angle } = sleepers[i];
    transform.position.set(x, 0.095, z);
    transform.rotation.y = angle;
    transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix);
  }
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function addStationCatenary() {
  const platform = mapFeatures.find((feature) => feature.type === 'platform' &&
    feature.points.some(([x, z]) => Math.hypot(x + 292.7, z - 228.8) < 3));
  if (!platform) return;
  const [a, b] = platform.points;
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
  const ux = dx / length, uz = dz / length, nx = -uz, nz = ux;
  const steel = new THREE.MeshStandardMaterial({ color: 0x666d6a, metalness: 0.55, roughness: 0.75 });
  const wireMaterial = new THREE.LineBasicMaterial({ color: 0x555a59 });
  const wireAnchors = [];
  for (let distance = 25; distance < length - 20; distance += 50) {
    const mast = new THREE.Group();
    mast.position.set(a[0] + ux * distance - nx * 1.2, 0.16, a[1] + uz * distance - nz * 1.2);
    mast.rotation.y = Math.atan2(-uz, ux);
    scene.add(mast);
    for (const x of [-0.23, 0.23]) {
      for (const z of [-0.23, 0.23]) box(0.055, 9.2, 0.055, steel, x, 4.6, z, mast);
    }
    for (let y = 0.6; y < 9; y += 0.85) {
      for (const z of [-0.23, 0.23]) {
        const brace = box(0.055, 0.98, 0.055, steel, 0, y, z, mast);
        brace.rotation.z = Math.atan2(0.46, 0.85) * ((Math.round(y * 100) % 2) ? 1 : -1);
      }
    }
    box(0.11, 0.11, 4.2, steel, 0, 8.4, 1.85, mast);
    wireAnchors.push(new THREE.Vector3(mast.position.x + nx * 3.75, 8.55, mast.position.z + nz * 3.75));
  }
  for (let i = 1; i < wireAnchors.length; i++) {
    const points = [];
    for (let step = 0; step <= 12; step++) {
      const t = step / 12;
      const point = wireAnchors[i - 1].clone().lerp(wireAnchors[i], t);
      point.y -= 0.35 * 4 * t * (1 - t);
      points.push(point);
    }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), wireMaterial));
  }
}

function addCultureSquare() {
  const centre = [-374.8, -744.7], along = [0.826, 0.563], outward = [-0.563, 0.826];
  const point = (side, forward) => [centre[0] + along[0] * side + outward[0] * forward,
    centre[1] + along[1] * side + outward[1] * forward];
  const points = [point(-46, 0), point(46, 0), point(46, 74), point(-46, 74)];
  clearAreas.push(points);
  const shape = new THREE.Shape();
  points.forEach(([x, z], i) => i ? shape.lineTo(x, -z) : shape.moveTo(x, -z));
  shape.closePath();
  const geometry = new THREE.ShapeGeometry(shape);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 4, uv.getY(i) / 4);
  const square = new THREE.Mesh(geometry, materials.road);
  square.rotation.x = -Math.PI / 2;
  square.position.y = 0.02;
  square.receiveShadow = true;
  scene.add(square);

  const stone = new THREE.MeshStandardMaterial({ color: 0xb5b7b2, roughness: 0.95 });
  const pedestal = box(2.4, 2.6, 1.8, stone, -408.8, 1.3, -692.7);
  pedestal.rotation.y = Math.atan2(-along[1], along[0]);
  const statue = statueTemplate.clone(true);
  statue.traverse((part) => { if (part.isMesh) part.material = stone; });
  const figure = new THREE.Group();
  figure.position.set(-408.8, 2.6, -692.7);
  figure.rotation.y = Math.atan2(outward[0], outward[1]);
  statue.scale.multiplyScalar(1.45);
  figure.add(statue);
  scene.add(figure);
}

function addEntranceMonument(origin) {
  const [latitude, longitude] = [53.903816, 53.900895];
  const monument = createEntranceMonument();
  monument.position.set((longitude - origin[1]) * 111320 * Math.cos(THREE.MathUtils.degToRad(origin[0])),
    0, -(latitude - origin[0]) * 111320);
  monument.rotation.y = -0.83;
  monument.updateMatrixWorld();
  const footprint = [[-13.05, -0.36], [13.05, -0.36], [13.05, 1.9], [-13.05, 1.9]].map(([x, z]) => {
    const point = new THREE.Vector3(x, 0, z).applyMatrix4(monument.matrixWorld);
    return [point.x, point.z];
  });
  buildings.push(footprint);
  scene.add(monument);
}

const wallColors = [0xb5ab94, 0xd1c3a6, 0xaaa99b, 0xb9a893, 0xc9c3aa, 0xa99982];
const roofColors = [0x6e7471, 0x725b50, 0x876b58, 0x55615d, 0x7e827a];

function leninApartment(points, feature) {
  if (feature.building !== 'apartments') return false;
  return points.some(([x, z]) => Math.hypot(x + 375.2, z + 282.3) < 3 || Math.hypot(x + 469.8, z + 397.5) < 3);
}

function addLeninBalconies(points) {
  const centre = points.slice(0, -1).reduce((sum, p) => [sum[0] + p[0] / (points.length - 1), sum[1] + p[1] / (points.length - 1)], [0, 0]);
  const edges = points.slice(1).map((b, i) => {
    const a = points[i], dx = b[0] - a[0], dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    const middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const roadDistance = Math.min(...roads.filter((r) => r.name === 'улица Ленина').map((r) => pointSegmentDistance(middle[0], middle[1], r.a, r.b)));
    return { a, dx, dz, length, middle, roadDistance };
  }).filter((edge) => edge.length > 45);
  edges.sort((a, b) => a.roadDistance - b.roadDistance);
  if (!edges.length) return;
  const { a, dx, dz, length, middle } = edges[0];
  let nx = -dz / length, nz = dx / length;
  if (nx * (middle[0] - centre[0]) + nz * (middle[1] - centre[1]) < 0) { nx = -nx; nz = -nz; }
  const glass = new THREE.MeshStandardMaterial({ color: 0x9aadb0, roughness: 0.35, metalness: 0.1 });
  const white = new THREE.MeshStandardMaterial({ color: 0xd5d4c9, roughness: 0.85 });
  const green = new THREE.MeshStandardMaterial({ color: 0x285e4a, roughness: 0.85 });
  const count = Math.floor(length / 14);
  for (let i = 1; i <= count; i++) {
    const t = i / (count + 1);
    for (let floor = 1; floor < 5; floor++) {
      const group = new THREE.Group();
      group.position.set(a[0] + dx * t + nx * 0.52, floor * 3 + 1.35, a[1] + dz * t + nz * 0.52);
      group.rotation.y = Math.atan2(-dz, dx);
      scene.add(group);
      box(2.4, 0.16, 1.05, white, 0, -1.25, 0, group);
      box(2.3, 0.95, 1.0, (i + floor) % 3 === 0 ? white : green, 0, -0.65, 0, group);
      box(2.3, 1.15, 1.0, glass, 0, 0.43, 0, group);
      box(2.42, 0.12, 1.07, white, 0, 1.03, 0, group);
    }
  }
}

function makeBuilding(feature, continuousFenceHouses) {
  const points = feature.points;
  buildings.push(points);
  if (!continuousFenceHouses.has(feature.id)) {
    const fence = createGorkyFence(feature, roads);
    if (fence) scene.add(fence);
  }
  if (feature.building === 'transportation' && feature.name === 'Приютово') {
    scene.add(createStation(points, surfaceTextures.facade, surfaceTextures.stationSign, surfaceTextures.stationRoof));
    return;
  }
  if (feature.name === 'Дом культуры и отдыха') {
    scene.add(createCultureHouse(points, [-0.55, 0.84], surfaceTextures.facade, surfaceTextures.cultureWindow));
    return;
  }
  if (feature.id === '357836759') {
    const photoBuilding = createPhotoBuilding(feature, surfaceTextures);
    if (photoBuilding) { scene.add(photoBuilding); return; }
  }
  const leninBlock = leninApartment(points, feature);
  const musicSchool = feature.id === '249495397';
  if (!leninBlock) {
    const residential = createResidential(feature, { roads });
    if (residential) {
      applyCourtyardPhoto(feature, residential, surfaceTextures.courtyardBrick);
      scene.add(residential);
      return;
    }
  }
  const level = Number.parseInt(feature['building:levels'], 10);
  const height = leninBlock ? 15 : musicSchool ? 9 : Number.isFinite(level) ? clamp(level * 3, 3, 24) : 4 + Math.floor(random() * 3) * 2.5;
  // Keep the shared random sequence unchanged when replacing a generic building.
  const wallColor = leninBlock ? 0xc9bca1 : musicSchool ? 0xe7dcb6 : wallColors[Math.floor(random() * wallColors.length)];
  const roofColor = musicSchool ? 0x594541 : roofColors[Math.floor(random() * roofColors.length)];
  const photoLandmark = createPhotoLandmark(feature) || createPhotoBuilding(feature, surfaceTextures);
  if (photoLandmark) {
    scene.add(photoLandmark);
    return;
  }
  const shape = new THREE.Shape();
  points.forEach(([x, z], i) => i ? shape.lineTo(x, -z) : shape.moveTo(x, -z));
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
  const wall = new THREE.MeshStandardMaterial({ color: wallColor, map: leninBlock || musicSchool ? null : surfaceTextures.plaster, normalMap: leninBlock || musicSchool ? null : surfaceTextures.plasterNormal, normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.95 });
  const roof = new THREE.MeshStandardMaterial({ color: roofColor, map: surfaceTextures.roof, roughness: 0.95 });
  const mesh = new THREE.Mesh(geometry, [roof, wall]);
  mesh.rotation.x = -Math.PI / 2;
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  if (leninBlock) addLeninBalconies(points);

  // Windows follow the actual footprint rather than an axis-aligned bounding box.
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (length < 4 || length > 80) continue;
    const count = Math.floor(length / 4);
    for (let k = 1; k <= count; k++) {
      const t = k / (count + 1);
      for (let y = 2.2; y + 0.69 <= height; y += 3) {
        buildingWindows.push({ x: a[0] + dx * t, y, z: a[1] + dz * t, angle: Math.atan2(-dz, dx) });
      }
    }
  }
}

function addBuildingWindows() {
  const glass = new THREE.MeshStandardMaterial({ color: 0x42565a, roughness: 0.16, metalness: 0.22, envMapIntensity: 0.8 });
  const frame = new THREE.MeshStandardMaterial({ color: 0xe5ddd0, roughness: 0.8 });
  const parts = [
    new THREE.InstancedMesh(new THREE.BoxGeometry(1.05, 1.25, 0.08), glass, buildingWindows.length),
    new THREE.InstancedMesh(new THREE.BoxGeometry(1.18, 1.38, 0.04), frame, buildingWindows.length),
    new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 1.25, 0.1), frame, buildingWindows.length),
  ];
  const transform = new THREE.Object3D();
  for (let i = 0; i < buildingWindows.length; i++) {
    const { x, y, z, angle } = buildingWindows[i];
    transform.position.set(x, y, z);
    transform.rotation.y = angle;
    transform.updateMatrix();
    for (const part of parts) part.setMatrixAt(i, transform.matrix);
  }
  for (const part of parts) {
    part.receiveShadow = true;
    scene.add(part);
  }
}

function makeTrees() {
  const trunkGeometry = new THREE.CylinderGeometry(0.18, 0.35, 3, 5);
  const crownGeometry = new THREE.PlaneGeometry(6.5, 6);
  const uv = crownGeometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.43);
  const foliage = new THREE.MeshStandardMaterial({
    map: surfaceTextures.leaves, alphaMap: surfaceTextures.leavesAlpha,
    alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1,
  });
  const trunks = new THREE.InstancedMesh(trunkGeometry, materials.trunk, 520);
  const crowns = new THREE.InstancedMesh(crownGeometry, foliage, 520 * TREE_CROWN_PARTS);
  const dummy = new THREE.Object3D();
  let count = 0;
  for (let i = 0; i < 520; i++) {
    const x = (random() - 0.5) * 1250 - 150, z = (random() - 0.5) * 1570 - 160;
    if (Math.hypot(x + 275, z - 115) < 30) continue;
    if (roads.some((r) => pointSegmentDistance(x, z, r.a, r.b) < r.width / 2 + 5)) continue;
    if (railSegments.some((r) => pointSegmentDistance(x, z, r.a, r.b) < 8)) continue;
    if (clearAreas.some((area) => insidePolygon(x, z, area))) continue;
    if (buildings.some((p) => insidePolygon(x, z, p) || p.some(([bx, bz]) => Math.hypot(x - bx, z - bz) < 7))) continue;
    const scale = 0.7 + random() * 0.9;
    dummy.position.set(x, 1.5 * scale, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(count, dummy.matrix);
    const angle = random() * Math.PI;
    placeTreeCrown(crowns, count, dummy, x, z, scale, angle);
    count++;
  }
  trunks.count = count;
  crowns.count = count * TREE_CROWN_PARTS;
  trunks.castShadow = crowns.castShadow = true;
  scene.add(trunks, crowns);
}

function makePlayer() {
  const player = new THREE.Group();
  player.rotation.y = Math.PI;
  scene.add(player);
  return player;
}

function makeCar() {
  const car = new THREE.Group();
  scene.add(car);
  return car;
}

const player = makePlayer();
const car = makeCar();
const spawn = { player: [-283, 121], car: [-278, 116] };
player.position.set(spawn.player[0], 0, spawn.player[1]);
car.position.set(spawn.car[0], 0, spawn.car[1]);
let driving = false, started = false, yaw = -0.55, pitch = 0.15, velocity = 0;
let carHeading = 0, noticeUntil = 0;
let mapVisible = false;
const keys = new Set();
const cameraTarget = new THREE.Vector3();
const cameraPosition = new THREE.Vector3();
const clock = new THREE.Clock();

function notify(message) {
  ui.notification.textContent = message;
  ui.notification.classList.add('visible');
  noticeUntil = performance.now() + 3000;
}
function canMove(x, z) {
  return x >= worldBounds.minX && x <= worldBounds.maxX && z >= worldBounds.minZ && z <= worldBounds.maxZ &&
    !buildings.some((points) => insidePolygon(x, z, points));
}

function snapCamera(target) {
  const distance = driving ? 13 : 9, height = driving ? 3.1 : 2.1;
  camera.position.set(target.position.x + Math.sin(yaw) * Math.cos(pitch) * distance,
    target.position.y + height + Math.sin(pitch) * distance, target.position.z + Math.cos(yaw) * Math.cos(pitch) * distance);
  camera.lookAt(target.position.x, target.position.y + height * 0.75, target.position.z);
}

function closeMap() {
  mapVisible = false;
  keys.clear();
  worldMap.close();
}

function teleport(x, z) {
  if (x < worldBounds.minX || x > worldBounds.maxX || z < worldBounds.minZ || z > worldBounds.maxZ) {
    return 'Выберите точку внутри карты.';
  }
  let destination = canMove(x, z) ? [x, z] : null;
  for (let radius = 2; !destination && radius <= 100; radius += 2) {
    for (let i = 0; i < 32; i++) {
      const angle = i * Math.PI / 16;
      const px = x + Math.cos(angle) * radius, pz = z + Math.sin(angle) * radius;
      if (canMove(px, pz)) { destination = [px, pz]; break; }
    }
  }
  if (!destination) return 'Рядом нет свободного места для перемещения.';
  const target = driving ? car : player;
  target.position.set(destination[0], bridgeHeight(...destination), destination[1]);
  velocity = 0;
  lastMinimapDraw = -Infinity;
  snapCamera(target);
  closeMap();
  notify(Math.hypot(destination[0] - x, destination[1] - z) > 0.1
    ? 'Перемещение к ближайшему свободному месту' : 'Вы переместились по карте');
  return null;
}

const worldMap = createWorldMap({ onChoose: teleport, onClose: closeMap });

function openMap() {
  keys.clear();
  mapVisible = true;
  const target = driving ? car.position : player.position;
  worldMap.open(mapFeatures, worldBounds, [target.x, target.z],
    driving ? null : [car.position.x, car.position.z], mapOrigin);
}

function reset() {
  player.position.set(spawn.player[0], 0, spawn.player[1]);
  car.position.set(spawn.car[0], 0, spawn.car[1]);
  player.visible = true;
  driving = false;
  velocity = 0;
  carHeading = 0;
  car.rotation.y = 0;
  carMotion.reset();
  lastMinimapDraw = -Infinity;
  snapCamera(player);
  notify('Вы вернулись к станции Приютово');
}
function interact() {
  if (driving) {
    if (Math.abs(velocity) > 2) {
      notify('Сбавьте скорость, прежде чем выйти');
      return;
    }
    const candidates = [1, -1].map((side) => ({
      x: car.position.x + Math.cos(carHeading) * 2.5 * side,
      z: car.position.z - Math.sin(carHeading) * 2.5 * side,
    }));
    const exit = candidates.map(({ x, z }) => ({ x, z, y: bridgeMovementHeight(x, z, car.position.y) }))
      .find(({ x, y, z }) => y !== null && canMove(x, z));
    if (!exit) {
      notify('Здесь нет места, чтобы выйти');
      return;
    }
    player.position.set(exit.x, exit.y, exit.z);
    player.visible = true;
    driving = false;
    velocity = 0;
  } else if (player.position.distanceTo(car.position) < 8) {
    driving = true;
    player.visible = false;
    yaw = carHeading;
    notify('Вы за рулём');
  }
}

window.addEventListener('keydown', (event) => {
  if (mapVisible && event.target instanceof HTMLSelectElement && event.code !== 'Escape') return;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
  if (!started || event.repeat) return;
  if (event.code === 'KeyM') {
    event.preventDefault();
    if (mapVisible) closeMap(); else openMap();
    return;
  }
  if (mapVisible) {
    if (event.code === 'Escape') closeMap();
    return;
  }
  keys.add(event.code);
  if (event.code === 'KeyE') interact();
  if (event.code === 'KeyR') reset();
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());
let dragging = false, lastX = 0, lastY = 0;
canvas.addEventListener('pointerdown', (event) => {
  if (!started) return;
  dragging = true;
  lastX = event.clientX;
  lastY = event.clientY;
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) => {
  if (!dragging) return;
  yaw -= (event.clientX - lastX) * 0.005;
  pitch = clamp(pitch + (event.clientY - lastY) * 0.004, 0.12, 0.85);
  lastX = event.clientX;
  lastY = event.clientY;
});
canvas.addEventListener('pointerup', () => { dragging = false; });
canvas.addEventListener('pointercancel', () => { dragging = false; });
ui.start.addEventListener('click', () => {
  started = true;
  ui.intro.classList.add('hidden');
  notify('Исследуйте улицы вокруг станции');
});

function drawMinimap(target) {
  const now = performance.now();
  if (now - lastMinimapDraw < 150) return;
  lastMinimapDraw = now;
  const w = mini.width, h = mini.height;
  miniCtx.clearRect(0, 0, w, h);
  miniCtx.fillStyle = '#a4ab91';
  miniCtx.fillRect(0, 0, w, h);
  const scale = w / 230;
  const project = ([x, z]) => [w / 2 + (x - target.x) * scale, h / 2 + (z - target.z) * scale];
  const halfWidth = w / (2 * scale) + 10, halfHeight = h / (2 * scale) + 10;
  for (const { feature, minX, maxX, minZ, maxZ } of minimapFeatures) {
    if (maxX < target.x - halfWidth || minX > target.x + halfWidth ||
        maxZ < target.z - halfHeight || minZ > target.z + halfHeight) continue;
    miniCtx.beginPath();
    feature.points.forEach((point, i) => {
      const [x, y] = project(point);
      if (i) miniCtx.lineTo(x, y); else miniCtx.moveTo(x, y);
    });
    if (feature.type === 'building') {
      miniCtx.closePath();
      miniCtx.fillStyle = '#7e8874';
      miniCtx.fill();
    } else {
      miniCtx.strokeStyle = feature.type === 'road' ? '#e5e0cb' : '#6a6d61';
      miniCtx.lineWidth = feature.type === 'road' ? 5 : 2;
      miniCtx.stroke();
    }
  }
  const [carX, carY] = project([car.position.x, car.position.z]);
  if (!driving) {
    miniCtx.fillStyle = '#f1bb6a';
    miniCtx.beginPath(); miniCtx.arc(carX, carY, 4, 0, Math.PI * 2); miniCtx.fill();
  }
  miniCtx.save();
  miniCtx.translate(w / 2, h / 2);
  miniCtx.rotate(driving ? -carHeading : player.rotation.y);
  miniCtx.fillStyle = '#f6f1dc';
  miniCtx.strokeStyle = '#263331';
  miniCtx.lineWidth = 2;
  miniCtx.beginPath(); miniCtx.moveTo(0, -9); miniCtx.lineTo(6, 7); miniCtx.lineTo(0, 4); miniCtx.lineTo(-6, 7); miniCtx.closePath();
  miniCtx.fill(); miniCtx.stroke(); miniCtx.restore();
}

function update(dt) {
  if (mapVisible) return;
  const previousX = player.position.x, previousZ = player.position.z;
  const forward = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
  const sideways = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
  if (started && driving) {
    velocity += forward * 13 * dt;
    velocity *= Math.exp(-(forward ? 0.35 : 1.6) * dt);
    velocity = clamp(velocity, -10, 25);
    if (keys.has('Space')) velocity *= Math.exp(-5 * dt);
    const turn = sideways * clamp(Math.abs(velocity) / 5, 0, 1) * Math.sign(velocity) * 1.15 * dt;
    carHeading -= turn;
    yaw -= turn;
    const previousX = car.position.x, previousZ = car.position.z;
    const x = previousX - Math.sin(carHeading) * velocity * dt;
    const z = previousZ - Math.cos(carHeading) * velocity * dt;
    const y = bridgeMovementHeight(x, z, car.position.y);
    if (y !== null && canMove(x, z)) car.position.set(x, y, z); else velocity *= -0.15;
    car.rotation.y = carHeading;
    const distance = Math.hypot(car.position.x - previousX, car.position.z - previousZ) * Math.sign(velocity);
    carMotion.update(dt, distance, sideways);
  } else if (started) {
    carMotion.update(dt, 0, 0);
    let dx = sideways * Math.cos(yaw) - forward * Math.sin(yaw);
    let dz = -sideways * Math.sin(yaw) - forward * Math.cos(yaw);
    const magnitude = Math.hypot(dx, dz);
    if (magnitude) {
      const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 7.5 : 4.2;
      dx = dx / magnitude * speed * dt; dz = dz / magnitude * speed * dt;
      const xHeight = bridgeMovementHeight(player.position.x + dx, player.position.z, player.position.y);
      if (xHeight !== null && canMove(player.position.x + dx, player.position.z)) {
        player.position.x += dx;
        player.position.y = xHeight;
      }
      const zHeight = bridgeMovementHeight(player.position.x, player.position.z + dz, player.position.y);
      if (zHeight !== null && canMove(player.position.x, player.position.z + dz)) {
        player.position.z += dz;
        player.position.y = zHeight;
      }
      player.rotation.y = Math.atan2(dx, dz);
    }
    walker.update(dt, !driving && (player.position.x !== previousX || player.position.z !== previousZ),
      keys.has('ShiftLeft') || keys.has('ShiftRight'));
  }
  const target = driving ? car.position : player.position;
  if (started) traffic.update(dt, target, car.position);
  const distance = driving ? 13 : 9;
  const height = driving ? 3.1 : 2.1;
  cameraPosition.set(target.x + Math.sin(yaw) * Math.cos(pitch) * distance, target.y + height + Math.sin(pitch) * distance, target.z + Math.cos(yaw) * Math.cos(pitch) * distance);
  camera.position.lerp(cameraPosition, 1 - Math.exp(-5 * dt));
  cameraTarget.set(target.x, target.y + height * 0.75, target.z);
  camera.lookAt(cameraTarget);
  sun.position.set(target.x - 120, 180, target.z + 90);
  sun.target.position.set(target.x, 0, target.z);
  sun.target.updateMatrixWorld();
  ui.interaction.classList.toggle('visible', started && (driving || player.position.distanceTo(car.position) < 8));
  ui.interaction.textContent = driving ? 'E  ·  ВЫЙТИ ИЗ МАШИНЫ' : 'E  ·  СЕСТЬ В МАШИНУ';
  ui.mode.textContent = driving ? 'ЗА РУЛЁМ' : 'ПЕШКОМ';
  ui.speed.textContent = driving ? String(Math.round(Math.abs(velocity) * 3.6)).padStart(2, '0') : '00';
  let nearest = null, distanceToRoad = Infinity;
  for (const road of roads) {
    if (!road.name) continue;
    const d = pointSegmentDistance(target.x, target.z, road.a, road.b);
    if (d < distanceToRoad) { nearest = road; distanceToRoad = d; }
  }
  ui.street.textContent = nearest && distanceToRoad < 100 ? nearest.name : 'ПРИЮТОВО, БАШКОРТОСТАН';
  if (performance.now() > noticeUntil) ui.notification.classList.remove('visible');
  drawMinimap(target);
}

function animate() {
  const dt = Math.min(clock.getDelta(), 0.05);
  update(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

window.addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
  worldMap.resize();
});

async function loadWorld() {
 try {
  const response = await fetch(`${import.meta.env.BASE_URL}map.json`);
  if (!response.ok) throw new Error(`Map request failed (${response.status})`);
  const map = await response.json();
  await loadVisualAssets();
  mapFeatures = map.features;
  mapOrigin = map.origin;
  minimapFeatures = mapFeatures.filter((feature) => ['road', 'rail', 'building'].includes(feature.type)).map((feature) => {
    const xs = feature.points.map(([x]) => x), zs = feature.points.map(([, z]) => z);
    return { feature, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
  });
  worldBounds = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  for (const feature of mapFeatures) for (const [x, z] of feature.points) {
    worldBounds.minX = Math.min(worldBounds.minX, x);
    worldBounds.maxX = Math.max(worldBounds.maxX, x);
    worldBounds.minZ = Math.min(worldBounds.minZ, z);
    worldBounds.maxZ = Math.max(worldBounds.maxZ, z);
  }
  if (!Number.isFinite(worldBounds.minX) || worldBounds.minX === worldBounds.maxX || worldBounds.minZ === worldBounds.maxZ) {
    throw new Error('Map contains no usable bounds');
  }
  worldBounds.minX -= 40; worldBounds.maxX += 40;
  worldBounds.minZ -= 40; worldBounds.maxZ += 40;
  const groundWidth = worldBounds.maxX - worldBounds.minX + 1000;
  const groundDepth = worldBounds.maxZ - worldBounds.minZ + 1000;
  ground.geometry.dispose();
  ground.geometry = new THREE.PlaneGeometry(groundWidth, groundDepth);
  ground.position.set((worldBounds.minX + worldBounds.maxX) / 2, 0, (worldBounds.minZ + worldBounds.maxZ) / 2);
  ground.material.map.repeat.set(groundWidth / 5, groundDepth / 5);
  ground.material.normalMap.repeat.set(groundWidth / 5, groundDepth / 5);
  for (const feature of mapFeatures) {
    if (feature.type === 'road') makeRoad(feature);
  }
  scene.add(createOverpass(mapFeatures, materials));
  scene.add(createGorkyGasPipe(mapFeatures));
  const gorkyFences = createGorkyFenceLines(mapFeatures, roads);
  scene.add(gorkyFences.group);
  scene.add(createOtherStreetFenceLines(mapFeatures, roads).group);
  for (const feature of mapFeatures) {
    if (feature.type === 'building') makeBuilding(feature, gorkyFences.coveredIds);
    else if (feature.type === 'rail' || feature.type === 'platform') makeRail(feature);
  }
  addBuildingWindows();
  addSleepers();
  scene.add(createFreightTrain(mapFeatures));
  addStationCatenary();
  addCultureSquare();
  addEntranceMonument(map.origin);
  makeTrees();
  scene.add(createStreetDetails(mapFeatures, roads, buildings, railSegments, clearAreas, surfaceTextures));
  traffic = createTraffic(mapFeatures, trafficModels, canMove);
  scene.add(traffic.group);
  camera.position.set(player.position.x - 5, 7, player.position.z + 8);
  status.textContent = 'УЛИЦЫ ЗАГРУЖЕНЫ';
  ui.start.disabled = false;
  ui.clock.textContent = '17:42';
  animate();
 } catch (error) {
  console.error(error);
  status.textContent = 'Не удалось загрузить карту. Обновите страницу.';
  ui.start.disabled = true;
 }
}
loadWorld();
