import * as THREE from 'three';
import { isOverpassRoadSegment } from './overpass.js';

function hash(text) {
  let value = 2166136261;
  for (const char of String(text)) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return value >>> 0;
}

function randomFor(key) {
  let state = hash(key);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function streetStyle(feature) {
  const unpaved = ['gravel', 'ground', 'unpaved', 'dirt', 'sand'].includes(feature.surface) ||
    (!feature.surface && feature.highway === 'track');
  const main = ['secondary', 'tertiary'].includes(feature.highway);
  const variation = hash(feature.name || feature.id) % 3;
  return { surface: unpaved ? 'dirt' : !main && variation === 2 ? 'damaged' : `asphalt${variation}`,
    main, wear: unpaved ? 0.6 : main ? 0.35 : 0.8 };
}

function distanceToSegment(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = THREE.MathUtils.clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}

function inside(x, z, polygon) {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i], [xj, zj] = polygon[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) result = !result;
  }
  return result;
}

function potholeGeometry() {
  const positions = [0, 0.002, 0], colors = [0.1, 0.1, 0.1, 1], uvs = [0.5, 0.5], indices = [];
  const n = 12;
  for (let ring = 0; ring < 3; ring++) for (let i = 0; i < n; i++) {
    const angle = i * 2 * Math.PI / n;
    const uneven = 0.85 + 0.15 * Math.sin(i * 5 + 0.4) + 0.08 * Math.cos(i * 3);
    const radius = uneven * [0.3, 0.43, 0.52][ring];
    const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
    positions.push(x, ring === 1 ? 0.009 : 0.003, z);
    colors.push(0.12, 0.12, 0.12, [1, 0.65, 0][ring]);
    uvs.push(x + 0.5, z + 0.5);
  }
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    indices.push(0, 1 + next, 1 + i);
    for (let ring = 0; ring < 2; ring++) {
      const start = 1 + ring * n;
      indices.push(start + i, start + next, start + n + i, start + next, start + n + next, start + n + i);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const crownBranches = [
  [0, 3.8, 0, 1], [1.1, 4, 0, 0.9], [-1.1, 4.1, 0, 0.9], [0, 4, 1.1, 0.9], [0, 4.1, -1.1, 0.9],
  [0, 5.25, 0, 0.75], [0.55, 4.9, 0.55, 0.7], [-0.55, 5, -0.55, 0.7],
  [0.55, 5, -0.55, 0.7], [-0.55, 4.9, 0.55, 0.7],
];
export const TREE_CROWN_PARTS = crownBranches.length * 3;

export function placeTreeCrown(mesh, index, dummy, x, z, scale, angle) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  crownBranches.forEach(([bx, y, bz, size], branch) => {
    for (let j = 0; j < 3; j++) {
      dummy.position.set(x + (bx * cos - bz * sin) * scale, y * scale,
        z + (bx * sin + bz * cos) * scale);
      dummy.rotation.set(0, angle + branch * 0.63 + j * Math.PI / 3, 0);
      dummy.scale.setScalar(scale * 0.35 * size);
      dummy.updateMatrix();
      mesh.setMatrixAt(index * TREE_CROWN_PARTS + branch * 3 + j, dummy.matrix);
    }
  });
}

export function createStreetDetails(features, roads, buildings, rails, clearAreas, textures) {
  const holes = [], bushes = [], trees = [];
  const buildingBounds = buildings.map(points => ({
    points,
    minX: Math.min(...points.map(p => p[0])) - 4,
    maxX: Math.max(...points.map(p => p[0])) + 4,
    minZ: Math.min(...points.map(p => p[1])) - 4,
    maxZ: Math.max(...points.map(p => p[1])) + 4,
  }));
  function free(x, z, tree) {
    if (roads.some(road => distanceToSegment(x, z, road.a, road.b) < road.width / 2 + (tree ? 2 : 0.55))) return false;
    if (rails.some(rail => distanceToSegment(x, z, rail.a, rail.b) < 9)) return false;
    if (clearAreas.some(area => inside(x, z, area))) return false;
    return !buildingBounds.some(({ points, minX, maxX, minZ, maxZ }) => {
      if (x < minX || x > maxX || z < minZ || z > maxZ) return false;
      return inside(x, z, points) || points.some((point, index) =>
        index && distanceToSegment(x, z, points[index - 1], point) < (tree ? 3 : 1.5));
    });
  }
  for (const feature of features) {
    if (feature.type !== 'road') continue;
    const style = streetStyle(feature);
    const width = style.main ? 8 : feature.highway === 'service' ? 4 : 6;
    for (let i = 1; i < feature.points.length; i++) {
      const a = feature.points[i - 1], b = feature.points[i];
      if (isOverpassRoadSegment(feature, a, b)) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      if (length < 3) continue;
      const rng = randomFor(`${feature.id}:${i}`);
      const nx = -dz / length, nz = dx / length;
      const numHoles = Math.floor(length / 22 * style.wear + rng());
      for (let j = 0; j < numHoles; j++) {
        const t = (j + 0.2 + rng() * 0.6) / numHoles;
        const offset = (rng() - 0.5) * (width - 1.5);
        holes.push({ x: a[0] + dx * t + nx * offset, z: a[1] + dz * t + nz * offset,
          size: 0.5 + rng() * 1.4, stretch: 0.65 + rng() * 0.8, angle: rng() * Math.PI });
      }
      if (!feature.name || length < 10) continue;
      const count = Math.floor(length / 32 + rng());
      for (let j = 0; j < count; j++) {
        const t = (j + 0.2 + rng() * 0.6) / count;
        const side = rng() < 0.5 ? -1 : 1;
        const tree = rng() < (style.main ? 0.22 : 0.34);
        const offset = side * (width / 2 + (tree ? 3.2 : 1.15));
        const x = a[0] + dx * t + nx * offset, z = a[1] + dz * t + nz * offset;
        if (free(x, z, tree)) (tree ? trees : bushes).push({ x, z, scale: tree ? 0.7 + rng() * 0.6 : 0.65 + rng() * 0.75, angle: rng() * Math.PI });
      }
    }
  }
  const group = new THREE.Group(), dummy = new THREE.Object3D();
  if (holes.length) {
    const mesh = new THREE.InstancedMesh(potholeGeometry(), new THREE.MeshStandardMaterial({
      vertexColors: true, transparent: true, depthWrite: false, roughness: 1,
    }), holes.length);
    const decalGeometry = new THREE.PlaneGeometry(1, 1);
    decalGeometry.rotateX(-Math.PI / 2);
    const decals = new THREE.InstancedMesh(decalGeometry, new THREE.MeshStandardMaterial({
      map: textures.potholeDecal, color: 0x77736e, transparent: true, alphaTest: 0.05, depthWrite: false, roughness: 1,
    }), holes.length);
    holes.forEach((hole, index) => {
      dummy.position.set(hole.x, 0.04, hole.z);
      dummy.rotation.set(0, hole.angle, 0);
      dummy.scale.set(hole.size * 0.75, 1, hole.size * hole.stretch * 0.75);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      dummy.position.y = 0.052;
      dummy.scale.set(hole.size * 1.7, 1, hole.size * hole.stretch * 0.85);
      dummy.updateMatrix();
      decals.setMatrixAt(index, dummy.matrix);
    });
    mesh.receiveShadow = true;
    mesh.name = 'street-potholes';
    decals.receiveShadow = true;
    decals.name = 'street-damage-decals';
    group.add(mesh, decals);
  }
  const foliageGeometry = new THREE.PlaneGeometry(6.5, 6);
  const uv = foliageGeometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 0.43);
  const foliage = new THREE.MeshStandardMaterial({
    map: textures.leaves, alphaMap: textures.leavesAlpha,
    alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1,
  });
  function addFoliage(items, name) {
    if (!items.length) return;
    const mesh = new THREE.InstancedMesh(foliageGeometry, foliage, items.length * 3);
    mesh.name = name;
    items.forEach((item, index) => {
      for (let j = 0; j < 3; j++) {
        dummy.position.set(item.x, 0.7 * item.scale, item.z);
        dummy.rotation.set(0, item.angle + j * Math.PI / 3, 0);
        dummy.scale.setScalar(item.scale * 0.26);
        dummy.updateMatrix();
        mesh.setMatrixAt(index * 3 + j, dummy.matrix);
      }
    });
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }
  addFoliage(bushes, 'street-bushes');
  if (trees.length) {
    const crowns = new THREE.InstancedMesh(foliageGeometry, foliage, trees.length * TREE_CROWN_PARTS);
    crowns.name = 'street-tree-crowns';
    trees.forEach((tree, index) => placeTreeCrown(crowns, index, dummy, tree.x, tree.z, tree.scale, tree.angle));
    crowns.castShadow = crowns.receiveShadow = true;
    group.add(crowns);
    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.35, 3, 5), textures.barkMaterial, trees.length);
    trunks.name = 'street-tree-trunks';
    trees.forEach((tree, index) => {
      dummy.position.set(tree.x, 1.5 * tree.scale, tree.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(tree.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(index, dummy.matrix);
    });
    trunks.castShadow = true;
    group.add(trunks);
  }
  return group;
}
