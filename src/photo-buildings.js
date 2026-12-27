import * as THREE from 'three';
import { footprint } from './photo-landmarks.js';

function box(group, width, height, depth, material, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function photo(group, texture, width, height, x, y, z) {
  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  group.add(mesh);
}

function market(points, textures) {
  const { group, w, d } = footprint(points, true, [-0.55, 0.84]);
  const orange = new THREE.MeshStandardMaterial({ color: 0xc46b1a, roughness: 0.85 });
  const white = new THREE.MeshStandardMaterial({ color: 0xdddcd5, roughness: 0.85 });
  const frame = new THREE.MeshStandardMaterial({ color: 0xa2a8a6, metalness: 0.25, roughness: 0.55 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x26373e, metalness: 0.2, roughness: 0.2 });
  const foundation = new THREE.MeshStandardMaterial({ color: 0x44423e, roughness: 1 });
  const front = d / 2;
  box(group, w, 8.2, d, white, 0, 4.1, 0);
  box(group, w, 8.8, 0.18, orange, 0, 4.4, front);
  box(group, w, 0.38, d, foundation, 0, 0.19, 0);
  for (const side of [-1, 1]) for (const y of [2.4, 5.2]) {
    box(group, w, 0.9, 0.08, orange, 0, y, side * (front + 0.05));
  }
  // The main facade and signs face the forecourt, not the rear of the shop.
  box(group, w, 8.8, 0.18, orange, 0, 4.4, front + 0.06);
  const glassWidth = w * 0.52, glassHeight = 5.0;
  box(group, glassWidth, glassHeight, 0.1, glass, 0, 3.25, front + 0.18);
  for (let i = 0; i <= 8; i++) {
    box(group, 0.09, glassHeight, 0.13, frame,
      -glassWidth / 2 + i * glassWidth / 8, 3.25, front + 0.25);
  }
  for (const y of [0.8, 2.6, 4.3, 5.75]) {
    box(group, glassWidth, 0.09, 0.13, frame, 0, y, front + 0.25);
  }
  for (const side of [-1, 1]) {
    box(group, 1.35, 2.6, 0.16, frame, side * 0.69, 1.45, front + 0.3);
    box(group, 1.15, 2.35, 0.17, glass, side * 0.69, 1.5, front + 0.4);
    box(group, 0.06, 0.45, 0.2, frame, side * 0.25, 1.4, front + 0.5);
  }
  const paving = box(group, w, 0.04, 3.8, foundation, 0, 0.02, front + 1.9);
  paving.castShadow = false;
  for (let step = 0; step < 3; step++) {
    box(group, 4.1, 0.15, 1.8 - step * 0.5, foundation, 0,
      0.075 + step * 0.15, front + 0.9 - step * 0.25);
  }
  photo(group, textures.marketName, w * 0.24, 0.65, 0, 7.15, front + 0.19);
  photo(group, textures.marketPoster, w * 0.23, 6.2, -w * 0.37, 4.5, front + 0.19);
  photo(group, textures.marketPosterRight, w * 0.15, 5.8, w * 0.4, 4.35, front + 0.19);
  for (const side of [-1, 1]) {
    for (const y of [2.4, 5.2]) {
      box(group, 0.08, 0.9, d, orange, side * (w / 2 + 0.05), y, 0);
    }
    for (let i = 0; i < 4; i++) for (const y of [2.3, 5.5]) {
      const z = -front + d * (i + 1) / 5;
      box(group, 0.12, 1.2, 1.15, frame, side * (w / 2 + 0.05), y, z);
      box(group, 0.14, 0.95, 0.9, glass, side * (w / 2 + 0.12), y, z);
    }
  }
  return group;
}

function versal(points, textures) {
  const { group, w, d } = footprint(points, true, [-0.83, -0.55]);
  textures.versalFacade.repeat.set(w / 2.5, 6);
  const wall = new THREE.MeshStandardMaterial({ map: textures.versalFacade, roughness: 1 });
  const base = new THREE.MeshStandardMaterial({ color: 0x82776c, roughness: 1 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xe9e6d6, roughness: 0.85 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x607879, metalness: 0.1, roughness: 0.3 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x817e70, roughness: 0.95 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x514d43, metalness: 0.35, roughness: 0.7 });
  const dormer = new THREE.MeshStandardMaterial({ color: 0x365466, roughness: 0.9 });
  const height = 6.7, front = d / 2;
  box(group, w, height, d, wall, 0, height / 2, 0);
  box(group, w + 0.05, 0.65, d + 0.05, base, 0, 0.325, 0);
  photo(group, textures.versalSign, 0.85, 2.8, -w / 2 + 0.45, 4.85, front + 0.03);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 6; i++) for (const y of [2.1, 4.9]) {
      const x = -w / 2 + (i + 1) * w / 7;
      box(group, 1.35, 1.65, 0.08, trim, x, y, side * (front + 0.04));
      box(group, 1.12, 1.4, 0.1, glass, x, y, side * (front + 0.1));
      box(group, 0.06, 1.4, 0.12, trim, x, y, side * (front + 0.16));
      if (side === 1 && y > 4 && (i === 1 || i === 4)) {
        box(group, 1.7, 0.13, 0.8, base, x, 3.85, front + 0.4);
        box(group, 1.7, 0.06, 0.06, iron, x, 4.8, front + 0.8);
        for (let bar = -3; bar <= 3; bar++) {
          box(group, 0.04, 0.9, 0.04, iron, x + bar * 0.23, 4.35, front + 0.8);
        }
      }
    }
    const rise = 1.5;
    const slope = box(group, w + 0.8, 0.14, Math.hypot(front, rise) + 0.3, roof,
      0, height + rise / 2, side * d / 4);
    slope.rotation.x = side * Math.atan2(rise, front);
    const gableGeometry = new THREE.BufferGeometry();
    gableGeometry.setAttribute('position', new THREE.Float32BufferAttribute([
      side * w / 2, height, -front, side * w / 2, height, front, side * w / 2, height + rise, 0,
    ], 3));
    gableGeometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2));
    gableGeometry.computeVertexNormals();
    const gable = new THREE.Mesh(gableGeometry, wall.clone());
    gable.material.side = THREE.DoubleSide;
    gable.castShadow = gable.receiveShadow = true;
    group.add(gable);
    for (let i = 0; i < 3; i++) for (const y of [2.1, 4.9]) {
      const z = -front + (i + 1) * d / 4;
      box(group, 0.08, 1.65, 1.35, trim, side * (w / 2 + 0.04), y, z);
      box(group, 0.1, 1.4, 1.12, glass, side * (w / 2 + 0.1), y, z);
    }
  }
  for (const side of [-1, 1]) {
    const x = side * w * 0.3, z = front * 0.55;
    box(group, 2.0, 0.95, 1.4, dormer, x, height + 1.1, z);
    box(group, 1.15, 0.6, 0.08, trim, x, height + 1.1, z + 0.74);
    box(group, 0.9, 0.42, 0.1, glass, x, height + 1.1, z + 0.79);
    box(group, 2.2, 0.12, 1.6, roof, x, height + 1.62, z);
  }
  return group;
}

export function createPhotoBuilding(feature, textures) {
  if (feature?.type !== 'building') return null;
  if (feature.id === '479919966' && feature['addr:street'] === 'улица 50 лет ВЛКСМ') {
    return market(feature.points, textures);
  }
  if (feature.id === '357836759' && feature['addr:street'] === 'улица 50 лет ВЛКСМ') {
    return versal(feature.points, textures);
  }
  return null;
}

export function applyCourtyardPhoto(feature, model, texture) {
  if (feature?.id !== '249515682' || feature['addr:street'] !== 'улица К.Маркса') return;
  const body = model.children.find(child => child.isMesh && Array.isArray(child.material));
  if (!body) throw new Error('Courtyard apartment model has no facade');
  body.material = [body.material[0], new THREE.MeshStandardMaterial({ map: texture, roughness: 1 })];
}

export function isPhotoLaneSegment(feature, a, b) {
  if (feature?.type !== 'road' || feature.highway !== 'service') return false;
  if (feature.id === '250078178') return true;
  if (feature.id !== '358047996') return false;
  const at = (point, x, z) => Math.hypot(point[0] - x, point[1] - z) < 0.2;
  return (at(a, -398.3, -841.2) && at(b, -420.9, -806.5)) ||
    (at(b, -398.3, -841.2) && at(a, -420.9, -806.5));
}
