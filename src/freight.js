import * as THREE from 'three';

const steel = new THREE.MeshStandardMaterial({ color: 0x343a39, roughness: 0.9, metalness: 0.35 });
const rust = new THREE.MeshStandardMaterial({ color: 0x794534, roughness: 0.95 });
const brown = new THREE.MeshStandardMaterial({ color: 0x645044, roughness: 0.95 });
const grey = new THREE.MeshStandardMaterial({ color: 0x85867d, roughness: 0.85, metalness: 0.15 });
const pale = new THREE.MeshStandardMaterial({ color: 0xc3bba4, roughness: 0.95 });
const wheels = new THREE.CylinderGeometry(0.42, 0.42, 0.16, 12);
const boxGeometry = new THREE.BoxGeometry(1, 1, 1);
const tankGeometry = new THREE.CylinderGeometry(1.38, 1.38, 10.4, 20);
const tankEndGeometry = new THREE.SphereGeometry(1.38, 20, 10);

function box(group, material, x, y, z, width, height, length) {
  const mesh = new THREE.Mesh(boxGeometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(width, height, length);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function chassis(group) {
  box(group, steel, 0, 1.15, 0, 2.8, 0.22, 14);
  for (const z of [-5, -3.2, 3.2, 5]) {
    for (const x of [-0.82, 0.82]) {
      const wheel = new THREE.Mesh(wheels, steel);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.55, z);
      wheel.castShadow = true;
      group.add(wheel);
    }
  }
  for (const z of [-4.1, 4.1]) box(group, steel, 0, 0.9, z, 2.2, 0.32, 2.9);
  for (const z of [-7.35, 7.35]) box(group, steel, 0, 1.05, z, 0.32, 0.25, 0.8);
}

function gondola(material) {
  const group = new THREE.Group();
  chassis(group);
  box(group, material, 0, 1.35, 0, 2.9, 0.2, 13.6);
  for (const x of [-1.4, 1.4]) {
    box(group, material, x, 2.25, 0, 0.12, 1.7, 13.6);
    for (let z = -6.1; z <= 6.1; z += 1.22) box(group, material, x * 1.04, 2.25, z, 0.12, 1.8, 0.1);
    box(group, pale, x * 1.07, 2.55, -4.5, 0.015, 0.16, 0.9);
    box(group, pale, x * 1.07, 2.3, -4.5, 0.015, 0.09, 0.65);
  }
  for (const z of [-6.75, 6.75]) box(group, material, 0, 2.25, z, 2.9, 1.7, 0.12);
  return group;
}

function tanker() {
  const group = new THREE.Group();
  chassis(group);
  const tank = new THREE.Mesh(tankGeometry, grey);
  tank.rotation.x = Math.PI / 2;
  tank.position.y = 2.8;
  tank.castShadow = tank.receiveShadow = true;
  group.add(tank);
  for (const z of [-5.2, 5.2]) {
    const end = new THREE.Mesh(tankEndGeometry, grey);
    end.scale.z = 0.3;
    end.position.set(0, 2.8, z);
    end.castShadow = true;
    group.add(end);
  }
  box(group, steel, 0, 4.25, 0, 0.8, 0.18, 2.1);
  box(group, steel, 0, 4.55, 0, 0.55, 0.45, 0.55);
  for (const z of [-4.3, 4.3]) box(group, steel, 0, 1.55, z, 2.5, 0.55, 0.45);
  return group;
}

export function createFreightTrain(features) {
  const tracks = features.filter(feature => feature.type === 'rail' &&
    ['siding', 'yard', 'spur'].includes(feature.service));
  if (!tracks.length) throw new Error('Missing freight train sidings');
  const group = new THREE.Group();
  const templates = [gondola(rust), gondola(brown), tanker()];
  const batches = new Map(), placements = [], occupied = new Map();
  const transform = new THREE.Object3D();
  for (const track of tracks) {
    const lengths = [0];
    for (let i = 1; i < track.points.length; i++) {
      const a = track.points[i - 1], b = track.points[i];
      lengths.push(lengths[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const pointAt = distance => {
      const i = lengths.findIndex(value => value >= distance);
      if (i <= 0) return track.points[0];
      const t = (distance - lengths[i - 1]) / (lengths[i] - lengths[i - 1]);
      return [THREE.MathUtils.lerp(track.points[i - 1][0], track.points[i][0], t),
        THREE.MathUtils.lerp(track.points[i - 1][1], track.points[i][1], t)];
    };
    for (let distance = 10; distance < lengths.at(-1) - 10; distance += 15.1) {
      const centre = pointAt(distance), a = pointAt(distance - 6.5), b = pointAt(distance + 6.5);
      if (centre[0] < -950 || centre[0] > 300 || centre[1] < -550 || centre[1] > 1100) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      if (length < 12.9 || Math.abs((centre[0] - a[0]) * dz - (centre[1] - a[1]) * dx) / length > 0.3) continue;
      const rotation = Math.atan2(dx, dz);
      const direction = [dx / length, dz / length], normal = [-direction[1], direction[0]];
      const cellX = Math.floor(centre[0] / 20), cellZ = Math.floor(centre[1] / 20);
      let overlaps = false;
      for (let x = cellX - 1; x <= cellX + 1 && !overlaps; x++) {
        for (let z = cellZ - 1; z <= cellZ + 1 && !overlaps; z++) {
          for (const other of occupied.get(`${x},${z}`) || []) {
            const delta = [centre[0] - other.x, centre[1] - other.z];
            const dot = (u, v) => Math.abs(u[0] * v[0] + u[1] * v[1]);
            if ([direction, normal, other.direction, other.normal].every(axis =>
              dot(delta, axis) < 7.15 * (dot(direction, axis) + dot(other.direction, axis)) +
                1.5 * (dot(normal, axis) + dot(other.normal, axis)))) {
              overlaps = true;
              break;
            }
          }
        }
      }
      if (overlaps) continue;
      const wagon = { trackId: track.id, x: centre[0], z: centre[1], rotation, direction, normal };
      placements.push(wagon);
      const key = `${cellX},${cellZ}`;
      if (!occupied.has(key)) occupied.set(key, []);
      occupied.get(key).push(wagon);
      transform.position.set(centre[0], 0, centre[1]);
      transform.rotation.set(0, rotation, 0);
      transform.updateMatrix();
      const template = templates[(placements.length + Number(track.id.slice(-1))) % templates.length];
      for (const part of template.children) {
        part.updateMatrix();
        let materials = batches.get(part.geometry);
        if (!materials) batches.set(part.geometry, materials = new Map());
        let matrices = materials.get(part.material);
        if (!matrices) materials.set(part.material, matrices = []);
        matrices.push(transform.matrix.clone().multiply(part.matrix));
      }
    }
  }
  if (!placements.length) throw new Error('No suitable freight train tracks');
  for (const [geometry, materials] of batches) for (const [material, matrices] of materials) {
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    mesh.computeBoundingSphere();
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  group.userData.freightWagons = placements;
  return group;
}
