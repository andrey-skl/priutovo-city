import * as THREE from 'three';

const ROUTE = [
  [-468.3, 838.1], [-563.6, 769.5], [-615.7, 732.8], [-679.4, 683.3],
];
const ROAD_IDS = ['55338587', '128915685', '128915684'];
const WIDTH = 11;
const HEIGHT = 8.5;

const lengths = [0];
for (let i = 1; i < ROUTE.length; i++) {
  lengths.push(lengths[i - 1] + Math.hypot(ROUTE[i][0] - ROUTE[i - 1][0], ROUTE[i][1] - ROUTE[i - 1][1]));
}

function elevation(distance) {
  if (distance < lengths[1]) return HEIGHT * distance / lengths[1];
  if (distance <= lengths[2]) return HEIGHT;
  return HEIGHT * (lengths[3] - distance) / (lengths[3] - lengths[2]);
}

function location(x, z) {
  let best = null;
  for (let i = 1; i < ROUTE.length; i++) {
    const a = ROUTE[i - 1], b = ROUTE[i];
    const dx = b[0] - a[0], dz = b[1] - a[1], length = lengths[i] - lengths[i - 1];
    const raw = ((x - a[0]) * dx + (z - a[1]) * dz) / (length * length);
    if ((i === 1 && raw < 0) || (i === ROUTE.length - 1 && raw > 1)) continue;
    const t = THREE.MathUtils.clamp(raw, 0, 1);
    const distance = Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
    if (!best || distance < best.offset) best = { offset: distance, height: elevation(lengths[i - 1] + t * length) };
  }
  return best && best.offset <= WIDTH / 2 ? best : null;
}

export function bridgeHeight(x, z) {
  return location(x, z)?.height ?? 0;
}

export function bridgeMovementHeight(x, z, previousHeight) {
  const next = location(x, z);
  if (!next) return previousHeight > 0.6 ? null : 0;
  if (previousHeight <= 0.1 && next.height > 0.6) return 0;
  return Math.abs(next.height - previousHeight) <= 0.6 ? next.height : null;
}

export function isOverpassRoadSegment(feature, a, b) {
  const matches = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.1;
  return ROAD_IDS.some((id, i) => feature.id === id &&
    ((matches(a, ROUTE[i]) && matches(b, ROUTE[i + 1])) ||
     (matches(b, ROUTE[i]) && matches(a, ROUTE[i + 1]))));
}

function strip(group, a, b, width, material, yOffset = 0) {
  const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz);
  const nx = -dz / length * width / 2, nz = dx / length * width / 2;
  const vertices = [
    a.x + nx, a.y + yOffset, a.z + nz, a.x - nx, a.y + yOffset, a.z - nz,
    b.x + nx, b.y + yOffset, b.z + nz, b.x - nx, b.y + yOffset, b.z - nz,
  ];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, width / 4, 0, 0, length / 4, width / 4, length / 4], 2));
  geometry.setIndex([0, 2, 1, 2, 3, 1]);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  group.add(mesh);
}

function beam(group, a, b, thickness, material) {
  const difference = b.clone().sub(a);
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(thickness, difference.length(), thickness), material);
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), difference.normalize());
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
}

export function createOverpass(features, materials) {
  for (let i = 0; i < ROAD_IDS.length; i++) {
    const road = features.find(feature => feature.type === 'road' && feature.id === ROAD_IDS[i]);
    if (!road || !road.points.slice(1).some((b, j) => isOverpassRoadSegment(road, road.points[j], b))) {
      throw new Error(`Missing bridge road segment ${ROAD_IDS[i]}`);
    }
  }
  const group = new THREE.Group();
  const concrete = new THREE.MeshStandardMaterial({ color: 0x92928d, roughness: 1, side: THREE.DoubleSide });
  const railing = new THREE.MeshStandardMaterial({ color: 0x767d7d, roughness: 0.85, metalness: 0.25 });
  for (let i = 1; i < ROUTE.length; i++) {
    const a = ROUTE[i - 1], b = ROUTE[i], length = lengths[i] - lengths[i - 1];
    const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length;
    const nx = -dz, nz = dx;
    const count = Math.ceil(length / 6);
    const point = t => new THREE.Vector3(a[0] + (b[0] - a[0]) * t,
      elevation(lengths[i - 1] + t * length), a[1] + (b[1] - a[1]) * t);
    for (let j = 0; j < count; j++) {
      const start = point(j / count), end = point((j + 1) / count);
      strip(group, start, end, WIDTH, concrete, 0.025);
      strip(group, start, end, WIDTH, concrete, -0.78);
      strip(group, start, end, 8, materials.road, 0.045);
      if (j % 2 === 0) strip(group, start, start.clone().lerp(end, 0.5), 0.12, materials.stripe, 0.06);
      for (const side of [-1, 1]) {
        const offset = new THREE.Vector3(nx * side * (WIDTH / 2 - 0.15), 0, nz * side * (WIDTH / 2 - 0.15));
        beam(group, start.clone().add(offset).add(new THREE.Vector3(0, 1.15, 0)),
          end.clone().add(offset).add(new THREE.Vector3(0, 1.15, 0)), 0.08, railing);
        beam(group, start.clone().add(offset).add(new THREE.Vector3(0, 0.12, 0)),
          start.clone().add(offset).add(new THREE.Vector3(0, 1.15, 0)), 0.09, railing);
        beam(group, start.clone().add(offset).add(new THREE.Vector3(0, -0.38, 0)),
          end.clone().add(offset).add(new THREE.Vector3(0, -0.38, 0)), 0.8, concrete);
      }
    }
  }
  for (let i = 1; i <= 2; i++) {
    const a = ROUTE[1], b = ROUTE[2], length = lengths[2] - lengths[1];
    const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length;
    const x = ROUTE[i][0], z = ROUTE[i][1], nx = -dz, nz = dx;
    beam(group, new THREE.Vector3(x - nx * 5, HEIGHT - 1, z - nz * 5),
      new THREE.Vector3(x + nx * 5, HEIGHT - 1, z + nz * 5), 1.2, concrete);
    for (const side of [-1, 1]) {
      beam(group, new THREE.Vector3(x + nx * side * 4, 0, z + nz * side * 4),
        new THREE.Vector3(x + nx * side * 4, HEIGHT - 1, z + nz * side * 4), 1.1, concrete);
    }
  }
  return group;
}
