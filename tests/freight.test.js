import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createFreightTrain } from '../src/freight.js';

const features = JSON.parse(readFileSync(new URL('../public/map.json', import.meta.url))).features;

test('freight wagons occupy all mapped sidings near the station and follow the tracks', () => {
  const train = createFreightTrain(features);
  const wagons = train.userData.freightWagons;
  assert.ok(wagons.length > 400);
  assert.ok(train.children.every(mesh => mesh.isInstancedMesh));
  assert.ok(train.children.length < 20);
  const tracks = features.filter(feature => feature.type === 'rail' && feature.service === 'siding');
  for (const track of tracks) assert.ok(wagons.some(wagon => wagon.trackId === track.id), track.id);
  for (const wagon of wagons) {
    const track = features.find(feature => feature.id === wagon.trackId);
    const position = new THREE.Vector2(wagon.x, wagon.z);
    const nearest = track.points.slice(1).map((end, i) => {
      const a = new THREE.Vector2(...track.points[i]), delta = new THREE.Vector2(...end).sub(a);
      const t = THREE.MathUtils.clamp(position.clone().sub(a).dot(delta) / delta.lengthSq(), 0, 1);
      return { distance: position.distanceTo(a.addScaledVector(delta, t)), direction: delta.normalize() };
    }).sort((a, b) => a.distance - b.distance)[0];
    assert.ok(nearest.distance < 1e-6);
    const forward = new THREE.Vector2(Math.sin(wagon.rotation), Math.cos(wagon.rotation));
    assert.ok(forward.dot(nearest.direction) > 0.99);
  }
  assert.ok(train.children.some(child => child.geometry.type === 'CylinderGeometry' && child.geometry.parameters.radiusTop === 1.38));
  assert.throws(() => createFreightTrain([]), /Missing freight train sidings/);
});
