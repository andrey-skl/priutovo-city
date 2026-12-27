import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { bridgeHeight, bridgeMovementHeight, createOverpass, isOverpassRoadSegment } from '../src/overpass.js';

const features = JSON.parse(readFileSync(new URL('../public/map.json', import.meta.url))).features;
const route = [[-468.3, 838.1], [-563.6, 769.5], [-615.7, 732.8], [-679.4, 683.3]];

test('bridge replaces exactly the mapped road segments over the railway', () => {
  const selected = features.filter(f => f.type === 'road').flatMap(f =>
    f.points.slice(1).map((b, i) => ({ road: f, a: f.points[i], b })))
    .filter(({ road, a, b }) => isOverpassRoadSegment(road, a, b));
  assert.deepEqual(selected.map(item => item.road.id).sort(), ['128915684', '128915685', '55338587']);
  const materials = { road: new THREE.MeshBasicMaterial(), stripe: new THREE.MeshBasicMaterial() };
  assert.ok(createOverpass(features, materials).children.length > 10);
  assert.throws(() => createOverpass(features.filter(f => f.id !== '128915685'), materials), /Missing bridge road segment/);
});

test('ramps connect smoothly and the road crosses above the railway', () => {
  let height = 0;
  for (let i = 1; i < route.length; i++) {
    const [a, b] = [route[i - 1], route[i]];
    for (let step = 0; step <= 100; step++) {
      const t = step / 100, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
      const next = bridgeMovementHeight(x, z, height);
      assert.notEqual(next, null);
      assert.ok(Math.abs(next - height) < 0.6);
      height = next;
    }
  }
  assert.ok(height < 1e-6);
  assert.ok(bridgeHeight(-597.45, 745.65) > 8);
  assert.equal(bridgeHeight(-500, 600), 0);
});

test('bridge edges prevent falling but ground-level travel can pass underneath', () => {
  assert.equal(bridgeMovementHeight(-585, 765, 8.5), null);
  assert.equal(bridgeMovementHeight(-597.45, 745.65, 0), 0);
  assert.ok(bridgeHeight(-597.45, 745.65) > 8);
});
