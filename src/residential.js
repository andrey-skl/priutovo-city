import * as THREE from 'three';

/**
 * Optional integration: after building the road list and loading surface textures,
 * call createResidential(feature, { roads, surfaceTextures }) before the generic
 * building renderer. Add a non-null result to the scene and still register the
 * original feature.points for collision; otherwise use the existing renderer.
 *
 * Features use the map extract's world-metre [x,z] points and OSM tags. Only
 * explicit residential types and small, unnamed building=yes footprints are
 * handled; named landmarks and other uses are left to the caller. Missing levels
 * are estimates. Generic Gorky styling is a street-level inference from
 * addr:street or the nearest named road. The photo-specific brick house is
 * selected by its OSM footprint ID and the two neighboring houses.
 * The reference house's fence and gas pipe are visual approximations, not
 * surveyed boundaries.
 * Procedural, shared materials avoid per-building texture/material copies.
 */

const brickPixels = new Uint8Array(64 * 64 * 4);
for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
  const row = Math.floor(y / 8);
  const mortar = y % 8 === 0 || (x + (row % 2) * 8) % 16 === 0;
  const variation = ((Math.floor(x / 16) * 19 + row * 11) % 9) - 4;
  const value = mortar ? 174 : 232 + variation;
  brickPixels.set([value, value, value, 255], (y * 64 + x) * 4);
}
const brickTexture = new THREE.DataTexture(brickPixels, 64, 64, THREE.RGBAFormat);
brickTexture.wrapS = brickTexture.wrapT = THREE.RepeatWrapping;
brickTexture.repeat.set(1, 1 / 0.6);
brickTexture.colorSpace = THREE.SRGBColorSpace;
brickTexture.needsUpdate = true;

const timberPixels = new Uint8Array(64 * 64 * 4);
for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
  const grain = ((x * 7 + Math.floor(y / 3) * 17) % 23) < 3 ? -9 : 0;
  const value = y % 16 === 0 ? 150 : 226 + grain - (y % 16 === 1 ? 12 : 0);
  timberPixels.set([value, value, value, 255], (y * 64 + x) * 4);
}
const timberTexture = new THREE.DataTexture(timberPixels, 64, 64, THREE.RGBAFormat);
timberTexture.wrapS = timberTexture.wrapT = THREE.RepeatWrapping;
timberTexture.repeat.set(0.5, 1.25);
timberTexture.colorSpace = THREE.SRGBColorSpace;
timberTexture.needsUpdate = true;

const WALLS = [
  [0x9b7653, timberTexture], [0x78604c, timberTexture],
  [0x8b9380, timberTexture], [0x889da0, timberTexture],
  [0xd7cbb4, brickTexture], [0xc6b399, brickTexture],
  [0xd3cbb9, null], [0xbeb9a8, null],
].map(([color, map]) => new THREE.MeshStandardMaterial({ color, map, roughness: 1 }));
const WALL_GABLES = WALLS.map(material => new THREE.MeshStandardMaterial({
  color: material.color, map: material.map, roughness: 1, side: THREE.DoubleSide,
}));
const BRICKS = [0xd4c3a9, 0xcab59a, 0xddd0b8]
  .map(color => new THREE.MeshStandardMaterial({ color, map: brickTexture, roughness: 1 }));
const referenceBrickPixels = new Uint8Array(64 * 64 * 4);
for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
  const row = Math.floor(y / 8);
  const mortar = y % 8 === 0 || (x + (row % 2) * 16) % 32 === 0;
  const red = row === 1 || row === 6;
  const color = mortar ? [127, 120, 110] : red ? [170, 105, 80] : [215, 205, 185];
  referenceBrickPixels.set([...color, 255], (y * 64 + x) * 4);
}
const referenceBrickTexture = new THREE.DataTexture(referenceBrickPixels, 64, 64, THREE.RGBAFormat);
referenceBrickTexture.wrapS = referenceBrickTexture.wrapT = THREE.RepeatWrapping;
referenceBrickTexture.colorSpace = THREE.SRGBColorSpace;
referenceBrickTexture.needsUpdate = true;
const REFERENCE_BRICK = new THREE.MeshStandardMaterial({
  color: 0xffffff, map: referenceBrickTexture, roughness: 1, side: THREE.DoubleSide,
});
const REFERENCE_TIMBER = new THREE.MeshStandardMaterial({ color: 0xa88050, map: timberTexture, roughness: 1 });
const corrugationPixels = new Uint8Array(16 * 4);
for (let i = 0; i < 16; i++) {
  const value = Math.round(224 + 25 * Math.cos(i * Math.PI / 8));
  corrugationPixels.set([value, value, value, 255], i * 4);
}
const corrugation = new THREE.DataTexture(corrugationPixels, 16, 1, THREE.RGBAFormat);
corrugation.wrapS = corrugation.wrapT = THREE.RepeatWrapping;
corrugation.colorSpace = THREE.SRGBColorSpace;
corrugation.needsUpdate = true;
const ROOFS = [0x687274, 0x6d777c, 0x725952, 0x535f62]
  .map(color => new THREE.MeshStandardMaterial({ color, map: corrugation, roughness: 0.9, side: THREE.DoubleSide }));
const GABLES = [0x557c8b, 0x658692, 0x647b7e]
  .map(color => new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide }));
const REFERENCE_TIMBER_GABLE = new THREE.MeshStandardMaterial({
  color: 0x6a8c94, map: corrugation, roughness: 1, side: THREE.DoubleSide,
});

// Polygon offset makes coplanar facade details visible without extending outside
// the OSM polygon. The frame and glass geometries do not overlap each other.
const facadeMaterial = color => new THREE.MeshStandardMaterial({
  color, roughness: 0.86, side: THREE.DoubleSide, polygonOffset: true,
  polygonOffsetFactor: -1, polygonOffsetUnits: -1,
});
const FRAME = facadeMaterial(0xe4e1d5);
const DARK_FRAME = facadeMaterial(0x514238);
const GLASS = facadeMaterial(0x779096);
const GREEN = facadeMaterial(0x568171);
const WHITE = facadeMaterial(0xd3d9d4);
const BLUE_TRIM = facadeMaterial(0x73999f);
const BALCONY_SLAB = new THREE.MeshStandardMaterial({ color: 0xb7b4a7, roughness: 1 });
const HOUSE_TRIM = new THREE.MeshStandardMaterial({ color: 0x777369, roughness: 1 });
const DOORS = [0x514339, 0x59665b, 0x4c6170, 0x6d5948].map(facadeMaterial);
const WINDOW_FRAMES = [FRAME, facadeMaterial(0xc9d5cf), facadeMaterial(0xabc4bd), facadeMaterial(0xd9d3be)];
const FENCES = [0x392a25, 0x466a50, 0x405e78, 0x745143, 0x77766b, 0x563e57]
  .map(color => new THREE.MeshStandardMaterial({ color, map: corrugation, roughness: 0.9 }));
const picketPixels = new Uint8Array(32 * 32 * 4);
for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
  const board = x < 19;
  const rail = (y >= 7 && y <= 9) || (y >= 23 && y <= 25);
  const value = board ? 190 + (x % 5) * 3 : 155;
  picketPixels.set([value, value, value - 5, board || rail ? 255 : 0], (y * 32 + x) * 4);
}
const picketTexture = new THREE.DataTexture(picketPixels, 32, 32, THREE.RGBAFormat);
picketTexture.wrapS = picketTexture.wrapT = THREE.RepeatWrapping;
picketTexture.colorSpace = THREE.SRGBColorSpace;
picketTexture.needsUpdate = true;
const PICKET_FENCE = new THREE.MeshStandardMaterial({
  color: 0xc2bdb2, map: picketTexture, alphaTest: 0.5, roughness: 1, side: THREE.DoubleSide,
});
for (const texture of [brickTexture, timberTexture, corrugation, picketTexture]) {
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
}
const GAS_PIPE = new THREE.MeshStandardMaterial({ color: 0xdab42b, roughness: 0.65 });

function rectangles(parts) {
  const positions = [];
  for (const [x0, y0, x1, y1] of parts) {
    positions.push(x0, y0, 0, x1, y0, 0, x1, y1, 0,
      x0, y0, 0, x1, y1, 0, x0, y1, 0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const FRAME_GEOMETRY = rectangles([
  [-0.5, -0.5, 0.5, -0.42], [-0.5, 0.42, 0.5, 0.5],
  [-0.5, -0.42, -0.42, 0.42], [0.42, -0.42, 0.5, 0.42],
  [-0.025, -0.42, 0.025, 0.42], [-0.55, -0.56, 0.55, -0.5],
]);
const GLASS_GEOMETRY = rectangles([[-0.42, -0.42, -0.025, 0.42], [0.025, -0.42, 0.42, 0.42]]);
const PANEL_GEOMETRY = rectangles([[-0.5, -0.5, 0.5, 0.5]]);
const DOOR_GEOMETRY = rectangles([[-0.43, -0.5, 0.43, 0.43]]);
const DOOR_FRAME_GEOMETRY = rectangles([
  [-0.5, -0.5, -0.43, 0.5], [0.43, -0.5, 0.5, 0.5], [-0.43, 0.43, 0.43, 0.5],
]);
const BALCONY_GEOMETRY = new THREE.BoxGeometry(1, 1, 1);
const scratch = new THREE.Object3D();

function polygonOf(feature) {
  if (!Array.isArray(feature.points) || feature.points.length > 129) return null;
  const points = [];
  for (const p of feature.points) {
    if (!Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return null;
    if (!points.length || Math.hypot(p[0] - points.at(-1)[0], p[1] - points.at(-1)[1]) > 1e-6) {
      points.push([p[0], p[1]]);
    }
  }
  if (points.length > 1 && Math.hypot(points[0][0] - points.at(-1)[0], points[0][1] - points.at(-1)[1]) < 1e-6) points.pop();
  if (points.length < 3) return null;
  let twiceArea = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    twiceArea += a[0] * b[1] - b[0] * a[1];
  }
  if (Math.abs(twiceArea) < 8) return null;
  // Self-intersecting polygons have no reliable footprint interior.
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    for (let j = i + 1; j < points.length; j++) {
      if (j === i + 1 || (i === 0 && j === points.length - 1)) continue;
      const c = points[j], d = points[(j + 1) % points.length];
      if (cross(a, b, c) * cross(a, b, d) <= 0 && cross(c, d, a) * cross(c, d, b) <= 0 &&
          Math.max(Math.min(a[0], b[0]), Math.min(c[0], d[0])) <= Math.min(Math.max(a[0], b[0]), Math.max(c[0], d[0])) &&
          Math.max(Math.min(a[1], b[1]), Math.min(c[1], d[1])) <= Math.min(Math.max(a[1], b[1]), Math.max(c[1], d[1]))) return null;
    }
  }
  return { points, area: Math.abs(twiceArea) / 2 };
}

function pointSegmentDistance(p, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
}

function segmentDistance(a, b, c, d) {
  const cross = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const abC = cross(a, b, c), abD = cross(a, b, d), cdA = cross(c, d, a), cdB = cross(c, d, b);
  if (abC * abD < 0 && cdA * cdB < 0) return 0;
  return Math.min(pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b));
}

function isGorky(name) {
  if (typeof name !== 'string') return false;
  const s = name.toLocaleLowerCase().replace(/ё/g, 'е').replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ').trim();
  return /^(?:(?:улица|ул|street|st) )?(?:максима )?(?:горького|gorky|gorkogo)(?: (?:улица|ул|street|st))?$/.test(s);
}

function isReferenceHouse(feature) {
  return ['417067256', '417067259', '417067263'].includes(feature.id) &&
    isGorky(feature['addr:street']);
}

function isReferenceTimberHouse(feature) {
  return feature.id === '417067283' && isGorky(feature['addr:street']);
}

function nearestRoad(points, roads) {
  let nearest = null, distance = Infinity, ambiguous = false;
  if (!Array.isArray(roads)) return nearest;
  for (const road of roads) {
    if (!Array.isArray(road?.a) || !Array.isArray(road.b) ||
        ![...road.a.slice(0, 2), ...road.b.slice(0, 2)].every(Number.isFinite) ||
        road.a.length < 2 || road.b.length < 2) continue;
    let d = Infinity;
    for (let i = 0; i < points.length; i++) {
      d = Math.min(d, segmentDistance(points[i], points[(i + 1) % points.length], road.a, road.b));
    }
    // Measure from the road edge, not its centreline.
    d = Math.max(0, d - (Number.isFinite(road.width) ? Math.max(0, road.width) / 2 : 0));
    if (d < distance - 1e-6) {
      distance = d;
      nearest = { road, distance: d };
      ambiguous = false;
    } else if (Math.abs(d - distance) <= 1e-6 && isGorky(road.name) !== isGorky(nearest?.road.name)) {
      ambiguous = true;
    }
  }
  if (nearest) nearest.ambiguous = ambiguous;
  return nearest;
}

function hashPoints(points) {
  let hash = 2166136261;
  for (const [x, z] of points) {
    for (const value of [Math.round(x * 10), Math.round(z * 10)]) {
      hash = Math.imul(hash ^ value, 16777619) >>> 0;
    }
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b);
  return (hash ^ (hash >>> 16)) >>> 0;
}

function fenceMaterial(feature, points) {
  if (isReferenceTimberHouse(feature)) return PICKET_FENCE;
  if (isReferenceHouse(feature)) return FENCES[feature.id === '417067259' ? 0 : feature.id === '417067256' ? 1 : 2];
  const seed = hashPoints(points);
  return (seed >>> 5) % 4 === 0 ? PICKET_FENCE : FENCES[seed % FENCES.length];
}

function fenceGeometry(length, material) {
  const geometry = new THREE.BoxGeometry(length, 1.45, 0.12);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * length / (material === PICKET_FENCE ? 0.18 : 0.3));
  return geometry;
}

export function createGorkyFence(feature, roads) {
  if (!['house', 'detached', 'semidetached_house', 'terrace', 'residential', 'yes'].includes(feature.building)) return null;
  const polygon = polygonOf(feature);
  if (!polygon) return null;
  const { points } = polygon;
  const nearest = nearestRoad(points, roads);
  const street = feature['addr:street'];
  const gorky = street ? isGorky(street) :
    Boolean(nearest && !nearest.ambiguous && nearest.distance <= 30 && isGorky(nearest.road.name));
  if (!gorky) return null;
  const road = nearestRoad(points, roads.filter(item => isGorky(item.name)));
  if (!road) return null;
  const edges = points.map((a, i) => {
    const b = points[(i + 1) % points.length];
    return { a, b, dx: b[0] - a[0], dz: b[1] - a[1],
      distance: pointSegmentDistance([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], road.road.a, road.road.b) };
  });
  edges.sort((a, b) => a.distance - b.distance || Math.hypot(b.dx, b.dz) - Math.hypot(a.dx, a.dz));
  const front = edges[0], frontLength = Math.hypot(front.dx, front.dz);
  if (frontLength < 1) return null;
  const midpoint = [(front.a[0] + front.b[0]) / 2, (front.a[1] + front.b[1]) / 2];
  const { a, b } = road.road, dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((midpoint[0] - a[0]) * dx + (midpoint[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  const towardRoad = [a[0] + t * dx - midpoint[0], a[1] + t * dz - midpoint[1]];
  const distance = Math.hypot(...towardRoad);
  if (distance < 0.1 || road.distance <= 0) return null;
  const offset = Math.min(3, road.distance / 2);
  const material = fenceMaterial(feature, points);
  const fence = new THREE.Mesh(fenceGeometry(frontLength + 2, material), material);
  fence.position.set(midpoint[0] + towardRoad[0] / distance * offset, 0.725,
    midpoint[1] + towardRoad[1] / distance * offset);
  fence.rotation.y = Math.atan2(-front.dz, front.dx);
  fence.castShadow = fence.receiveShadow = true;
  return fence;
}

function gorkyChains(features) {
  const roads = features.filter(feature => feature.type === 'road' && isGorky(feature.name));
  const chains = roads.map(road => road.points.slice());
  for (let i = 0; i < chains.length; i++) {
    for (let j = i + 1; j < chains.length; j++) {
      const end = chains[i].at(-1), start = chains[j][0];
      if (Math.hypot(end[0] - start[0], end[1] - start[1]) < 0.01) {
        chains[i].push(...chains[j].slice(1));
        chains.splice(j, 1);
        j = i;
      }
    }
  }
  return chains;
}

function offsetStreet(points, offset) {
  return points.map(([x, z], i) => {
    const previous = points[Math.max(0, i - 1)], next = points[Math.min(points.length - 1, i + 1)];
    const dx = next[0] - previous[0], dz = next[1] - previous[1], length = Math.hypot(dx, dz);
    if (!length) throw new Error('Invalid street road segment');
    return [x - dz / length * offset, z + dx / length * offset];
  });
}

function buildingFenceGaps(offsetPoints, lengths, buildings) {
  const gaps = [];
  for (let i = 1; i < offsetPoints.length; i++) {
    const a = offsetPoints[i - 1], b = offsetPoints[i], dx = b[0] - a[0], dz = b[1] - a[1];
    for (const polygon of buildings) {
      if (polygon.maxX < Math.min(a[0], b[0]) || polygon.minX > Math.max(a[0], b[0]) ||
          polygon.maxZ < Math.min(a[1], b[1]) || polygon.minZ > Math.max(a[1], b[1])) continue;
      const crossings = [0, 1];
      for (let j = 0; j < polygon.points.length; j++) {
        const c = polygon.points[j], d = polygon.points[(j + 1) % polygon.points.length];
        const ex = d[0] - c[0], ez = d[1] - c[1], cross = dx * ez - dz * ex;
        if (Math.abs(cross) < 1e-8) continue;
        const cx = c[0] - a[0], cz = c[1] - a[1];
        const t = (cx * ez - cz * ex) / cross, u = (cx * dz - cz * dx) / cross;
        if (t > 0 && t < 1 && u >= 0 && u <= 1) crossings.push(t);
      }
      crossings.sort((x, y) => x - y);
      for (let j = 1; j < crossings.length; j++) {
        const mid = (crossings[j - 1] + crossings[j]) / 2;
        const x = a[0] + dx * mid, z = a[1] + dz * mid;
        let inside = false;
        for (let k = 0, l = polygon.points.length - 1; k < polygon.points.length; l = k++) {
          const p = polygon.points[k], q = polygon.points[l];
          if ((p[1] > z) !== (q[1] > z) && x < (q[0] - p[0]) * (z - p[1]) / (q[1] - p[1]) + p[0]) inside = !inside;
        }
        if (inside) {
          const length = lengths[i] - lengths[i - 1];
          gaps.push([lengths[i - 1] + crossings[j - 1] * length - 0.25,
            lengths[i - 1] + crossings[j] * length + 0.25]);
        }
      }
    }
  }
  return gaps;
}

function createFenceLines(features, roads, chains, matchesStreet, { inferUnaddressed = false, obstacles = [], maxHouseGap = Infinity } = {}) {
  const group = new THREE.Group();
  const coveredIds = new Set();
  for (const points of chains) {
    if (points.length < 2) throw new Error('Invalid street road segment');
    const lengths = [0];
    for (let i = 1; i < points.length; i++) {
      const length = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
      if (length < 1e-6) throw new Error('Invalid street road segment');
      lengths.push(lengths.at(-1) + length);
    }
    const houses = [[], []];
    for (const feature of features) {
      if (feature.type !== 'building' || !['house', 'detached', 'semidetached_house', 'terrace', 'residential', 'yes'].includes(feature.building)) continue;
      if (coveredIds.has(feature.id)) continue;
      const polygon = polygonOf(feature);
      if (!polygon) continue;
      const street = feature['addr:street'];
      if (street ? !matchesStreet(street) : !inferUnaddressed) continue;
      const centre = polygon.points.reduce((sum, p) => [sum[0] + p[0] / polygon.points.length, sum[1] + p[1] / polygon.points.length], [0, 0]);
      let closest = null;
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i], dx = b[0] - a[0], dz = b[1] - a[1];
        const length = lengths[i] - lengths[i - 1];
        const t = Math.max(0, Math.min(1, ((centre[0] - a[0]) * dx + (centre[1] - a[1]) * dz) / (length * length)));
        const x = centre[0] - a[0] - t * dx, z = centre[1] - a[1] - t * dz;
        const distance = Math.hypot(x, z);
        if (!closest || distance < closest.distance) closest = { distance, position: lengths[i - 1] + t * length, side: (-dz * x + dx * z) >= 0 ? 1 : 0 };
      }
      if (closest.distance > 50) continue;
      if (!street) {
        const road = nearestRoad(polygon.points, roads);
        if (!road || road.ambiguous || road.distance > 30 || !matchesStreet(road.road.name)) continue;
      }
      houses[closest.side].push({ position: closest.position, feature, polygon: polygon.points });
      coveredIds.add(feature.id);
    }

    for (const side of [0, 1]) {
      const sorted = houses[side].sort((a, b) => a.position - b.position);
      const rows = [];
      for (const house of sorted) {
        const row = rows.at(-1);
        if (!row || house.position - row.at(-1).position > maxHouseGap) rows.push([house]);
        else row.push(house);
      }
      for (const row of rows) {
        const start = Math.max(0, row[0].position - 12);
        const end = Math.min(lengths.at(-1), row.at(-1).position + 12);
        const nearestHouseEdge = Math.min(...row.flatMap(house => house.polygon.flatMap(p =>
          points.slice(1).map((b, i) => pointSegmentDistance(p, points[i], b)))));
        const offset = obstacles.length ? Math.min(10, Math.max(5, nearestHouseEdge - 1)) : 10;
        const offsetPoints = offsetStreet(points, side ? offset : -offset);
        const gaps = buildingFenceGaps(offsetPoints, lengths, obstacles);
        for (let i = 1; i < offsetPoints.length; i++) {
          const a = offsetPoints[i - 1], b = offsetPoints[i], dx = b[0] - a[0], dz = b[1] - a[1];
          for (const road of roads) {
            if (matchesStreet(road.name)) continue;
            const ex = road.b[0] - road.a[0], ez = road.b[1] - road.a[1];
            const cross = dx * ez - dz * ex;
            const sine = Math.abs(cross) / (Math.hypot(dx, dz) * Math.hypot(ex, ez));
            if (!(sine >= 0.25)) continue;
            const ax = road.a[0] - a[0], az = road.a[1] - a[1];
            const t = (ax * ez - az * ex) / cross, u = (ax * dz - az * dx) / cross;
            if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
              const position = lengths[i - 1] + t * (lengths[i] - lengths[i - 1]);
              const halfWidth = (road.width / 2 + 1.5) / sine;
              gaps.push([position - halfWidth, position + halfWidth]);
            }
          }
        }
        const breaks = [start, end, ...lengths.filter(value => value > start && value < end)];
        for (let i = 1; i < row.length; i++) breaks.push((row[i - 1].position + row[i].position) / 2);
        for (const [a, b] of gaps) {
          if (a > start && a < end) breaks.push(a);
          if (b > start && b < end) breaks.push(b);
        }
        breaks.sort((a, b) => a - b);
        const pointAt = position => {
          const i = Math.max(1, lengths.findIndex(value => value >= position));
          const t = (position - lengths[i - 1]) / (lengths[i] - lengths[i - 1]);
          return [THREE.MathUtils.lerp(offsetPoints[i - 1][0], offsetPoints[i][0], t),
            THREE.MathUtils.lerp(offsetPoints[i - 1][1], offsetPoints[i][1], t)];
        };
        for (let i = 1; i < breaks.length; i++) {
          const from = breaks[i - 1], to = breaks[i], middle = (from + to) / 2;
          if (to - from < 0.01 || gaps.some(([a, b]) => middle > a && middle < b)) continue;
          const a = pointAt(from), b = pointAt(to), dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
          const house = row.reduce((best, item) => Math.abs(item.position - middle) < Math.abs(best.position - middle) ? item : best);
          const material = fenceMaterial(house.feature, house.polygon);
          const fence = new THREE.Mesh(fenceGeometry(length, material), material);
          fence.position.set((a[0] + b[0]) / 2, 0.725, (a[1] + b[1]) / 2);
          fence.rotation.y = Math.atan2(-dz, dx);
          fence.castShadow = fence.receiveShadow = true;
          fence.userData.fenceLine = { side, from, to, houseId: house.feature.id };
          group.add(fence);
        }
      }
    }
  }
  return { group, coveredIds };
}

export function createGorkyFenceLines(features, roads) {
  return createFenceLines(features, roads, gorkyChains(features), isGorky, { inferUnaddressed: true });
}

function streetName(name) {
  return typeof name === 'string' ? name.toLocaleLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim() : '';
}

export function createOtherStreetFenceLines(features, roads) {
  const streets = new Map();
  for (const feature of features) {
    if (feature.type !== 'road' || !feature.name || isGorky(feature.name)) continue;
    const name = streetName(feature.name);
    if (!streets.has(name)) streets.set(name, []);
    streets.get(name).push(feature.points);
  }
  const houses = new Map();
  const obstacles = [];
  for (const feature of features) {
    if (feature.type !== 'building') continue;
    const polygon = polygonOf(feature);
    if (!polygon) continue;
    const xs = polygon.points.map(p => p[0]), zs = polygon.points.map(p => p[1]);
    obstacles.push({ points: polygon.points, minX: Math.min(...xs), maxX: Math.max(...xs),
      minZ: Math.min(...zs), maxZ: Math.max(...zs) });
    const name = streetName(feature['addr:street']);
    if (!streets.has(name) || feature.name || polygon.area > 250 ||
        !['house', 'detached', 'semidetached_house', 'terrace', 'residential', 'yes'].includes(feature.building) ||
        Number(feature['building:levels'] || 1) > 2) continue;
    if (!houses.has(name)) houses.set(name, []);
    houses.get(name).push(feature);
  }
  const group = new THREE.Group(), coveredIds = new Set();
  for (const [name, buildings] of houses) {
    const chains = streets.get(name).map(points => points.slice());
    for (let i = 0; i < chains.length; i++) for (let j = i + 1; j < chains.length; j++) {
      const a = chains[i], b = chains[j];
      const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.01;
      if (same(a.at(-1), b[0])) a.push(...b.slice(1));
      else if (same(a.at(-1), b.at(-1))) a.push(...b.slice(0, -1).reverse());
      else if (same(a[0], b.at(-1))) a.unshift(...b.slice(0, -1));
      else if (same(a[0], b[0])) a.unshift(...b.slice(1).reverse());
      else continue;
      chains.splice(j, 1);
      j = i;
    }
    const result = createFenceLines(buildings, roads, chains, roadName => streetName(roadName) === name,
      { obstacles, maxHouseGap: 65 });
    group.add(...result.group.children);
    for (const id of result.coveredIds) coveredIds.add(id);
  }
  return { group, coveredIds };
}

export function createGorkyGasPipe(features) {
  const group = new THREE.Group();
  const tube = new THREE.CylinderGeometry(0.055, 0.055, 1, 8);
  const chains = gorkyChains(features);
  for (const points of chains) {
    const offsetPoints = offsetStreet(points, 6).map(([x, z]) => new THREE.Vector3(x, 3.4, z));
    for (let i = 1; i < offsetPoints.length; i++) {
      const a = offsetPoints[i - 1], b = offsetPoints[i], difference = b.clone().sub(a);
      const segment = new THREE.Mesh(tube, GAS_PIPE);
      segment.userData.pipelineSegment = true;
      segment.position.copy(a).add(b).multiplyScalar(0.5);
      segment.scale.y = difference.length();
      segment.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), difference.normalize());
      group.add(segment);
      for (let distance = 15; distance < segment.scale.y; distance += 30) {
        const support = new THREE.Mesh(tube, GAS_PIPE);
        support.position.copy(a).lerp(b, distance / segment.scale.y);
        support.position.y = 1.7;
        support.scale.y = 3.4;
        group.add(support);
      }
    }
  }
  return group;
}

// Split each triangulated footprint triangle at the roof ridge. This also keeps
// concave footprints inside their original polygon, without a bounding-box roof.
function pitchedRoof(points, height, rise, axis) {
  const across = [-axis[1], axis[0]];
  const project = p => p[0] * across[0] + p[1] * across[1];
  const values = points.map(project), low = Math.min(...values), high = Math.max(...values);
  const middle = (low + high) / 2, half = (high - low) / 2;
  if (half < 0.1) return null;
  const roofY = p => height + rise * Math.max(0, 1 - Math.abs(project(p) - middle) / half);
  const triangles = THREE.ShapeUtils.triangulateShape(points.map(p => new THREE.Vector2(...p)), []);
  const positions = [];
  function clip(poly, sign) {
    const out = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const da = (project(a) - middle) * sign, db = (project(b) - middle) * sign;
      if (da >= 0) out.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const t = da / (da - db);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return out;
  }
  for (const triangle of triangles) for (const sign of [-1, 1]) {
    const poly = clip(triangle.map(i => points[i]), sign);
    for (let i = 1; i + 1 < poly.length; i++) {
      for (const p of [poly[0], poly[i], poly[i + 1]]) positions.push(p[0], roofY(p), p[1]);
    }
  }
  const gable = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const da = project(a) - middle, db = project(b) - middle;
    const edge = [a];
    if (da * db < 0) {
      const t = da / (da - db);
      edge.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    edge.push(b);
    for (let j = 0; j + 1 < edge.length; j++) {
      const p = edge[j], q = edge[j + 1];
      gable.push(p[0], height, p[1], q[0], height, q[1], q[0], roofY(q), q[1],
        p[0], height, p[1], q[0], roofY(q), q[1], p[0], roofY(p), p[1]);
    }
  }
  const makeGeometry = (data, roofSurface = false) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(data, 3));
    const uv = [];
    for (let i = 0; i < data.length; i += 3) {
      if (roofSurface) {
        uv.push((data[i] * axis[0] + data[i + 2] * axis[1]) / 0.35,
          (data[i] * across[0] + data[i + 2] * across[1]) / 4);
      } else {
        uv.push(data[i] * across[0] + data[i + 2] * across[1], 1 - data[i + 1]);
      }
    }
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.computeVertexNormals();
    return geometry;
  };
  return [makeGeometry(positions, true), makeGeometry(gable)];
}

function addInstances(group, geometry, material, transforms) {
  if (!transforms.length) return;
  const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
  transforms.forEach((v, i) => {
    scratch.position.set(v.x, v.y, v.z);
    scratch.rotation.set(0, v.angle, 0);
    scratch.scale.set(v.width, v.height, v.depth ?? 1);
    scratch.updateMatrix();
    mesh.setMatrixAt(i, scratch.matrix);
  });
  mesh.computeBoundingSphere();
  group.add(mesh);
  return mesh;
}

const facadeUV = {
  generateTopUV(_geometry, vertices, a, b, c) {
    return [a, b, c].map(i => new THREE.Vector2(vertices[i * 3], vertices[i * 3 + 1]));
  },
  generateSideWallUV(_geometry, vertices, a, b, c, d) {
    const length = Math.hypot(vertices[b * 3] - vertices[a * 3], vertices[b * 3 + 1] - vertices[a * 3 + 1]);
    return [new THREE.Vector2(0, vertices[a * 3 + 2]), new THREE.Vector2(length, vertices[b * 3 + 2]),
      new THREE.Vector2(length, vertices[c * 3 + 2]), new THREE.Vector2(0, vertices[d * 3 + 2])];
  },
};

export function createResidential(feature, context = {}) {
  if (!feature || (feature.type && feature.type !== 'building') || feature.name) return null;
  if (!['house', 'detached', 'semidetached_house', 'terrace', 'residential', 'apartments', 'yes'].includes(feature.building)) return null;
  const polygon = polygonOf(feature);
  if (!polygon) return null;
  const { points, area } = polygon;
  const rawLevels = feature['building:levels'];
  const levelsValue = rawLevels == null || rawLevels === '' ? NaN : Number(rawLevels);
  if (rawLevels != null && rawLevels !== '' && (!Number.isInteger(levelsValue) || levelsValue < 1 || levelsValue > 6)) return null;
  const apartment = feature.building === 'apartments' || (feature.building === 'residential' && levelsValue >= 3);
  const referenceHouse = !apartment && isReferenceHouse(feature);
  const referenceTimber = !apartment && isReferenceTimberHouse(feature);
  if (!apartment && ((!referenceHouse && area > 250) || levelsValue > 2)) return null;
  const levels = Number.isFinite(levelsValue) ? levelsValue : apartment ? 5 : 1;
  const height = referenceTimber ? 2.7 : levels * 3;
  const road = nearestRoad(points, (referenceHouse || referenceTimber) && Array.isArray(context?.roads)
    ? context.roads.filter(item => isGorky(item.name)) : context?.roads);
  const street = feature['addr:street'];
  const gorky = typeof street === 'string' && street.trim() ? isGorky(street) :
    Boolean(road && !road.ambiguous && road.distance <= 30 && isGorky(road.road.name));
  const seed = hashPoints(points);

  const shape = new THREE.Shape();
  points.forEach(([x, z], i) => i ? shape.lineTo(x, -z) : shape.moveTo(x, -z));
  shape.closePath();
  const group = new THREE.Group();
  group.userData.residential = { kind: apartment ? 'apartments' : 'house', levels, gorkyStreet: gorky, referenceHouse, referenceTimber };
  const wallIndex = (seed >>> 3) % WALLS.length;
  const wall = referenceHouse ? REFERENCE_BRICK : referenceTimber ? REFERENCE_TIMBER :
    apartment ? BRICKS[seed % BRICKS.length] : WALLS[wallIndex];
  const roof = referenceHouse || referenceTimber ? ROOFS[0] : ROOFS[(seed >>> 4) % ROOFS.length];
  const options = { depth: height, bevelEnabled: false };
  if (!referenceHouse) options.UVGenerator = facadeUV;
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, options), [roof, wall]);
  body.rotation.x = -Math.PI / 2;
  body.castShadow = body.receiveShadow = true;
  group.add(body);

  const edges = points.map((a, i) => {
    const b = points[(i + 1) % points.length], dx = b[0] - a[0], dz = b[1] - a[1];
    return { a, b, dx, dz, length: Math.hypot(dx, dz) };
  }).filter(e => e.length > 0.1);
  const longest = edges.reduce((a, b) => a.length >= b.length ? a : b);
  edges.forEach(e => {
    e.distance = road ? pointSegmentDistance([(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], road.road.a, road.road.b) : Infinity;
  });
  edges.sort((a, b) => a.distance - b.distance || b.length - a.length);
  const front = road && road.distance <= 30 ? edges[0] : longest;
  const rise = referenceHouse || referenceTimber ? Math.min(3.2, Math.max(1.3, front.length * 0.25)) :
    Math.min(2.8, Math.max(0.7, Math.sqrt(area) * (0.13 + ((seed >>> 8) % 4) * 0.025)));
  const axis = referenceHouse || referenceTimber ? [-front.dz / front.length, front.dx / front.length] :
    [longest.dx / longest.length, longest.dz / longest.length];
  if (!apartment) {
    const roofParts = pitchedRoof(points, height, rise, axis);
    if (roofParts) {
      const gable = referenceHouse ? REFERENCE_BRICK : referenceTimber ? REFERENCE_TIMBER_GABLE :
        (seed >>> 16) % 4 === 0 ? GABLES[(seed >>> 7) % GABLES.length] : WALL_GABLES[wallIndex];
      for (const [geometry, material] of [[roofParts[0], roof], [roofParts[1], gable]]) {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
      }
    }
  }

  const windows = [], atticWindows = [], greenPanels = [], whitePanels = [], balconySlabs = [];
  const signedArea = points.reduce((sum, p, i) => {
    const next = points[(i + 1) % points.length];
    return sum + p[0] * next[1] - next[0] * p[1];
  }, 0);
  // Limit facade work on complicated polygons; prioritize the street-facing edge.
  for (const edge of edges.slice(0, 4)) {
    if (edge.length < 3) continue;
    const count = (referenceHouse || referenceTimber) && edge === front ? Math.min(3, Math.max(1, Math.floor(edge.length / 2.5))) :
      Math.min(20, Math.max(1, Math.floor(edge.length / (apartment ? 4.5 : 3.2))));
    for (let i = 0; i < count; i++) {
      const t = (i + 1) / (count + 1);
      for (let floor = 0; floor < levels; floor++) {
        const v = { x: edge.a[0] + edge.dx * t, z: edge.a[1] + edge.dz * t,
          y: floor * 3 + (referenceTimber ? 1.42 : 1.65), angle: Math.atan2(-edge.dz, edge.dx),
          width: Math.min((referenceHouse || referenceTimber) && edge === front ? 1.55 : apartment ? 1.25 : 1.1, edge.length / (count + 1) * 0.65), height: 1.25 };
        if (apartment && floor > 0 && (i + (seed % 4)) % 4 === 0) {
          v.width = Math.min(2.1, edge.length / (count + 1) * 0.8);
          v.y += 0.3;
          v.height = 1.1;
          const outward = signedArea > 0 ? -1 : 1;
          const nx = -edge.dz / edge.length * outward, nz = edge.dx / edge.length * outward;
          v.x += nx * 0.65;
          v.z += nz * 0.65;
          const panel = { ...v, y: floor * 3 + 0.95, height: 0.55 };
          ((floor + i + seed) % 3 === 0 ? greenPanels : whitePanels).push(panel);
          balconySlabs.push({ ...v, x: v.x - nx * 0.3, z: v.z - nz * 0.3,
            y: floor * 3 + 0.62, height: 0.12, depth: 0.7 });
        }
        windows.push(v);
      }
    }
  }
  if (referenceHouse && front.length >= 5) {
    const across = [-axis[1], axis[0]];
    const projections = points.map(p => p[0] * across[0] + p[1] * across[1]);
    const low = Math.min(...projections), high = Math.max(...projections), middle = (low + high) / 2, half = (high - low) / 2;
    for (const t of [0.4, 0.6]) {
      const width = Math.min(0.75, front.length * 0.1);
      const x = front.a[0] + front.dx * t, z = front.a[1] + front.dz * t;
      const projection = x * across[0] + z * across[1];
      const clearance = rise * Math.max(0, 1 - (Math.abs(projection - middle) + width / 2) / half);
      if (clearance < 0.65) continue;
      const windowHeight = Math.min(0.9, clearance * 0.65);
      atticWindows.push({ x, z, y: height + clearance * 0.5, width, height: windowHeight, angle: Math.atan2(-front.dz, front.dx) });
    }
  }
  addInstances(group, FRAME_GEOMETRY, referenceHouse ? DARK_FRAME : referenceTimber ? FRAME : WINDOW_FRAMES[(seed >>> 12) % WINDOW_FRAMES.length], windows.concat(atticWindows));
  addInstances(group, GLASS_GEOMETRY, GLASS, windows.concat(atticWindows));
  addInstances(group, PANEL_GEOMETRY, GREEN, greenPanels);
  addInstances(group, PANEL_GEOMETRY, WHITE, whitePanels);
  addInstances(group, BALCONY_GEOMETRY, BALCONY_SLAB, balconySlabs);
  if (!apartment) {
    const trim = [];
    for (const edge of edges) {
      const position = { x: (edge.a[0] + edge.b[0]) / 2, z: (edge.a[1] + edge.b[1]) / 2,
        width: edge.length, depth: 0.14, angle: Math.atan2(-edge.dz, edge.dx) };
      trim.push({ ...position, y: 0.12, height: 0.24 }, { ...position, y: height, height: 0.1 });
    }
    addInstances(group, BALCONY_GEOMETRY, HOUSE_TRIM, trim);
    if (!referenceHouse && !referenceTimber && front.length >= 6) {
      const count = Math.min(20, Math.max(1, Math.floor(front.length / 3.2)));
      const t = (seed >>> 20) % 2 ? 0.12 : 0.88;
      const clearance = Math.min(...Array.from({ length: count }, (_, i) =>
        Math.abs(t - (i + 1) / (count + 1)) * front.length));
      if (clearance >= 1.2) {
        const door = [{ x: front.a[0] + front.dx * t, z: front.a[1] + front.dz * t,
          y: 1.08, width: 1, height: 2.16, angle: Math.atan2(-front.dz, front.dx) }];
        const panel = addInstances(group, DOOR_GEOMETRY, DOORS[(seed >>> 22) % DOORS.length], door);
        panel.name = 'front-door';
        addInstances(group, DOOR_FRAME_GEOMETRY, FRAME, door);
      }
    }
  }
  if (referenceTimber) {
    const angle = Math.atan2(-front.dz, front.dx);
    addInstances(group, PANEL_GEOMETRY, BLUE_TRIM, [0.02, 0.98].map(t => ({
      x: front.a[0] + front.dx * t, z: front.a[1] + front.dz * t,
      y: height / 2, width: 0.12, height, angle,
    })));
  }
  return group;
}
