import { projectPhotoPoint } from './map-photos.js';

// IDs identify the footprints used by the individual models, not photo points.
export const landmarkBuildings = [
  ['110178336', 'Железнодорожный вокзал · Кирова, 27А'],
  ['109516134', 'Дом культуры · Карла Маркса, 12'],
  ['236565260', 'Тихвинский храм · Островского, 27'],
  ['357837692', 'Спорткомплекс «Приютовский» · Первомайская, 20'],
  ['249495397', 'Музыкальная школа · Первомайская, 8А'],
  ['357836759', 'Дом «Версаль» · 50 лет ВЛКСМ, 24'],
  ['479919966', '«Экономаркет» · 50 лет ВЛКСМ, 32/1'],
  ['249515682', 'Дом · Карла Маркса, 9'],
  ['249516557', 'Дом с балконами · Ленина, 10'],
  ['249945666', 'Дом с балконами · Ленина, 1'],
  ['417067256', 'Дом · Горького, 6'],
  ['417067259', 'Дом · Горького, 8'],
  ['417067263', 'Дом · Горького, 10'],
  ['417067283', 'Деревянный дом · Горького, 5'],
];

// A scanline midpoint lies inside even a concave building footprint.
export function footprintPoint(points) {
  if (!Array.isArray(points) || points.length < 3 ||
      points.some(p => !Array.isArray(p) || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) return null;
  const zs = points.map(p => p[1]);
  const minZ = Math.min(...zs), maxZ = Math.max(...zs);
  if (minZ === maxZ) return null;
  let best = null, bestWidth = 0;
  for (const fraction of [0.5, 0.25, 0.75]) {
    const z = minZ + (maxZ - minZ) * fraction;
    const intersections = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      if ((a[1] > z) !== (b[1] > z)) {
        intersections.push(a[0] + (z - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
      }
    }
    intersections.sort((a, b) => a - b);
    for (let i = 0; i + 1 < intersections.length; i += 2) {
      const width = intersections[i + 1] - intersections[i];
      if (width > bestWidth) {
        bestWidth = width;
        best = [(intersections[i] + intersections[i + 1]) / 2, z];
      }
    }
  }
  return best;
}

export function getMapLandmarks(features, origin) {
  const buildings = new Map(features.filter(feature => feature.type === 'building').map(feature => [feature.id, feature]));
  const landmarks = landmarkBuildings.flatMap(([id, title], index) => {
    const point = footprintPoint(buildings.get(id)?.points);
    return point ? [{ id, title, number: index + 1, worldPoint: point }] : [];
  });
  if (Array.isArray(origin) && origin.length >= 2 && origin.slice(0, 2).every(Number.isFinite)) {
    landmarks.push({ id: 'entrance-monument', title: 'Въездной памятник «Приютово»',
      number: landmarkBuildings.length + 1, worldPoint: projectPhotoPoint([53.900895, 53.903816], origin) });
  }
  return landmarks;
}

export function landmarkAtScreenPoint(landmarks, project, x, y, radius = 11) {
  let closest = null, distance = radius;
  for (const landmark of landmarks) {
    const [px, py] = project(landmark.worldPoint);
    const next = Math.hypot(px - x, py - y);
    if (next <= distance) { closest = landmark; distance = next; }
  }
  return closest;
}
