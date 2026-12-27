import * as THREE from 'three';

export function footprint(points, chooseLongest, front) {
  const polygon = points.slice(0, -1);
  const edges = polygon.map((a, i) => {
    const b = polygon[(i + 1) % polygon.length];
    return { dx: b[0] - a[0], dz: b[1] - a[1] };
  });
  const edge = edges.reduce((a, b) =>
    (Math.hypot(a.dx, a.dz) >= Math.hypot(b.dx, b.dz)) === chooseLongest ? a : b);
  const length = Math.hypot(edge.dx, edge.dz);
  let axis = [edge.dx / length, edge.dz / length];
  let normal = [-axis[1], axis[0]];
  if (front && normal[0] * front[0] + normal[1] * front[1] < 0) {
    axis = [-axis[0], -axis[1]];
    normal = [-normal[0], -normal[1]];
  }
  const along = polygon.map(([x, z]) => x * axis[0] + z * axis[1]);
  const across = polygon.map(([x, z]) => x * normal[0] + z * normal[1]);
  const minX = Math.min(...along), maxX = Math.max(...along);
  const minZ = Math.min(...across), maxZ = Math.max(...across);
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const w = maxX - minX, d = maxZ - minZ;
  const group = new THREE.Group();
  group.position.set(cx * axis[0] + cz * normal[0], 0, cx * axis[1] + cz * normal[1]);
  group.rotation.y = Math.atan2(-axis[1], axis[0]);
  return { group, w, d };
}

function church(points) {
  const { group, w, d } = footprint(points, true);
  const pixels = new Uint8Array(128 * 64 * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) {
    const row = Math.floor(y / 8), mortar = y % 8 === 0 || (x + (row % 2) * 8) % 16 === 0;
    const variation = ((Math.floor((x + row % 2 * 8) / 16) * 17 + row * 11) % 15) - 7;
    const color = mortar ? [117, 92, 81] : [157 + variation, 70 + variation, 49 + variation];
    pixels.set([...color, 255], (y * 128 + x) * 4);
  }
  const texture = new THREE.DataTexture(pixels, 128, 64, THREE.RGBAFormat);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(12, 9);
  texture.needsUpdate = true;
  const brick = new THREE.MeshStandardMaterial({ color: 0xffffff, map: texture, roughness: 0.95 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xa4553e, roughness: 0.9 });
  const stone = new THREE.MeshStandardMaterial({ color: 0x777976, roughness: 0.9 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x656e6d, roughness: 0.75, side: THREE.DoubleSide });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc3a23d, metalness: 0.75, roughness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x313d3c, metalness: 0.15, roughness: 0.3, side: THREE.DoubleSide });

  function box(width, height, depth, material, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  function cylinder(top, bottom, height, material, x, y, z, segments = 8) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, height, segments), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  function archedWindow(x, y, z, side) {
    const width = 1.35, height = 3.1, radius = width / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-radius, 0);
    shape.lineTo(radius, 0);
    shape.lineTo(radius, height - radius);
    shape.absarc(0, height - radius, radius, 0, Math.PI, false);
    shape.closePath();
    const frame = new THREE.Mesh(new THREE.ShapeGeometry(shape), trim);
    const pane = new THREE.Mesh(new THREE.ShapeGeometry(shape), glass);
    frame.position.set(x, y, z + side * 0.02);
    pane.position.set(x, y + 0.13, z + side * 0.045);
    pane.scale.set(0.76, 0.89, 1);
    if (side < 0) { frame.rotation.y = Math.PI; pane.rotation.y = Math.PI; }
    group.add(frame, pane);
    box(0.09, height - 0.3, 0.06, trim, x, y + height / 2 - 0.08, z + side * 0.06);
    box(width * 0.78, 0.09, 0.06, trim, x, y + 1.5, z + side * 0.06);
  }
  function cross(x, y, z, scale, material) {
    cylinder(0.045 * scale, 0.045 * scale, 1.5 * scale, material, x, y + 0.75 * scale, z, 8);
    box(0.85 * scale, 0.08 * scale, 0.08 * scale, material, x, y + 1.05 * scale, z);
    box(0.55 * scale, 0.07 * scale, 0.07 * scale, material, x, y + 0.5 * scale, z);
  }
  function dome(x, y, z, radius, height, material) {
    const profile = [[0.56, 0], [0.83, 0.07], [1, 0.25], [0.97, 0.42],
      [0.76, 0.61], [0.38, 0.79], [0, 1]].map(([r, h]) => new THREE.Vector2(r * radius, h * height));
    const mesh = new THREE.Mesh(new THREE.LatheGeometry(profile, 32), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    cross(x, y + height, z, radius * 0.48, material);
  }

  const wallHeight = 7.5, roofRise = 2.3;
  box(w, wallHeight, d, brick, 0, wallHeight / 2, 0);
  box(w + 0.12, 0.5, d + 0.12, stone, 0, 0.25, 0);
  for (const side of [-1, 1]) {
    box(w + 0.2, 0.25, 0.2, trim, 0, wallHeight - 0.2, side * d / 2);
    for (const fraction of [-0.31, -0.15, 0.01, 0.17, 0.33]) {
      archedWindow(w * fraction, 1.45, side * d / 2, side);
    }
    for (const fraction of [-0.42, -0.23, -0.07, 0.09, 0.25, 0.42]) {
      box(0.24, wallHeight - 0.5, 0.2, trim, w * fraction, wallHeight / 2, side * d / 2);
    }
    const slopeLength = Math.hypot(d / 2, roofRise);
    const slope = box(w + 0.8, 0.18, slopeLength + 0.4, roof,
      0, wallHeight + roofRise / 2, side * d / 4);
    slope.rotation.x = side * Math.atan2(roofRise, d / 2);
  }
  const gableMaterial = brick.clone();
  gableMaterial.side = THREE.DoubleSide;
  for (const side of [-1, 1]) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([
      side * w / 2, wallHeight, -d / 2,
      side * w / 2, wallHeight, d / 2,
      side * w / 2, wallHeight + roofRise, 0,
    ], 3));
    geometry.computeVertexNormals();
    const gable = new THREE.Mesh(geometry, gableMaterial);
    gable.castShadow = gable.receiveShadow = true;
    group.add(gable);
  }
  const towerX = -w * 0.39;
  box(w * 0.18, 12.6, d * 0.29, brick, towerX, 6.3, 0);
  for (const y of [8.2, 10.5, 12.6]) box(w * 0.19, 0.28, d * 0.31, trim, towerX, y, 0);
  for (const side of [-1, 1]) archedWindow(towerX, 8.7, side * d * 0.145, side);
  cylinder(1.3, 1.6, 2.4, stone, towerX, 13.8, 0);
  dome(towerX, 15, 0, 0.85, 1.4, stone);

  const drumX = w * 0.09;
  cylinder(3.2, 3.2, 3.1, brick, drumX, wallHeight + roofRise + 0.8, 0);
  cylinder(3.3, 3.3, 0.25, trim, drumX, wallHeight + roofRise + 2.35, 0);
  dome(drumX, wallHeight + roofRise + 2.45, 0, 4.1, 4.1, gold);
  return group;
}

function sportsComplex(points) {
  const { group, w, d } = footprint(points, false, [-0.55, 0.84]);
  const wall = new THREE.MeshStandardMaterial({ color: 0xe7e5d7, roughness: 0.9 });
  const ochre = new THREE.MeshStandardMaterial({ color: 0xc3a17a, roughness: 0.9 });
  const roof = new THREE.MeshStandardMaterial({ color: 0x87404a, roughness: 0.8 });
  const frame = new THREE.MeshStandardMaterial({ color: 0xe8e8dc, roughness: 0.8 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x4b535d, roughness: 0.28, metalness: 0.1, side: THREE.DoubleSide });
  const foundation = new THREE.MeshStandardMaterial({ color: 0x766c61, roughness: 0.95 });
  function box(width, height, depth, material, x, y, z) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  }
  const h = 8, rise = 2.4, front = d / 2;
  box(w, h, d, wall, 0, h / 2, 0);
  box(w + 0.1, 0.45, d + 0.1, foundation, 0, 0.225, 0);
  box(w, 1.65, 0.1, ochre, 0, 6.7, front);
  for (const side of [-1, 1]) {
    const slope = box(w + 0.6, 0.16, Math.hypot(d / 2, rise) + 0.3, roof,
      0, h + rise / 2, side * d / 4);
    slope.rotation.x = side * Math.atan2(rise, d / 2);
  }
  for (const side of [-1, 1]) for (const fraction of [0.30, 0.40]) {
    const x = side * w * fraction;
    for (const y of [2.4, 6.8]) {
      box(2.15, 1.2, 0.1, frame, x, y, front + 0.08);
      box(1.9, 0.95, 0.12, glass, x, y, front + 0.15);
      box(0.08, 0.95, 0.15, frame, x, y, front + 0.23);
    }
  }
  for (const side of [-1, 1]) {
    for (const fraction of [-0.36, -0.18, 0, 0.18, 0.36]) for (const y of [2.4, 6.8]) {
      const z = d * fraction;
      box(0.1, 1.2, 2.15, frame, side * (w / 2 + 0.08), y, z);
      box(0.12, 0.95, 1.9, glass, side * (w / 2 + 0.15), y, z);
      box(0.15, 0.95, 0.08, frame, side * (w / 2 + 0.23), y, z);
    }
  }
  for (const fraction of [-0.36, -0.18, 0, 0.18, 0.36]) for (const y of [2.4, 6.8]) {
    const x = w * fraction;
    box(2.15, 1.2, 0.1, frame, x, y, -front - 0.08);
    box(1.9, 0.95, 0.12, glass, x, y, -front - 0.15);
    box(0.08, 0.95, 0.15, frame, x, y, -front - 0.23);
  }
  for (let step = 0; step < 3; step++) {
    box(7, 0.16, 2.4 - step * 0.6, foundation, 0, 0.08 + step * 0.16, front + 1.2 - step * 0.3);
  }
  const half = w * 0.28, base = 4.1, peak = 13;
  const shape = new THREE.Shape();
  shape.moveTo(-half, base);
  shape.lineTo(half, base);
  shape.lineTo(0, peak);
  shape.closePath();
  const glazing = new THREE.Mesh(new THREE.ShapeGeometry(shape), glass);
  glazing.position.z = front + 0.17;
  group.add(glazing);
  for (const fraction of [-0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75]) {
    const available = (peak - base) * (1 - Math.abs(fraction));
    box(0.09, available, 0.1, frame, half * fraction, base + available / 2, front + 0.24);
  }
  for (const y of [5.5, 7, 8.5, 10]) {
    box(half * 2 * (peak - y) / (peak - base), 0.09, 0.1, frame, 0, y, front + 0.24);
  }
  box(0.8, peak - 2.5, 0.3, ochre, 0, (peak + 2.5) / 2, front + 0.3);
  for (const side of [-1, 1]) {
    const beam = box(0.4, Math.hypot(half, peak - base) + 0.5, 0.35, frame,
      side * half / 2, (base + peak) / 2, front + 0.3);
    beam.rotation.z = side * Math.atan2(half, peak - base);
    const canopy = box(Math.hypot(half, peak - base), 0.14, 4, roof,
      side * half / 2, (base + peak) / 2, front - 2);
    canopy.rotation.z = -side * Math.atan2(peak - base, half);
    box(1.5, 2.5, 0.12, frame, side * 2.1, 1.65, front + 0.1);
    box(1.2, 2.1, 0.14, glass, side * 2.1, 1.7, front + 0.18);
  }
  return group;
}

export function createPhotoLandmark(feature) {
  if (feature?.type !== 'building') return null;
  if (feature.id === '236565260' && feature.name === 'Храм Тихвинской Божьей матери') return church(feature.points);
  if (feature.id === '357837692' && feature.name === 'Приютовский') return sportsComplex(feature.points);
  return null;
}
