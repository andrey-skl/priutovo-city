import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createPhotoLandmark } from '../src/photo-landmarks.js';

const features = JSON.parse(readFileSync(new URL('../public/map.json', import.meta.url))).features;

test('the church model occupies its mapped footprint without replacing Gorky houses', () => {
  const feature = features.find(item => item.id === '236565260');
  const model = createPhotoLandmark(feature);
  assert.ok(model);
  const bounds = new THREE.Box3().setFromObject(model);
  const xs = feature.points.map(point => point[0]);
  const zs = feature.points.map(point => point[1]);
  assert.ok(bounds.min.x >= Math.min(...xs) - 2 && bounds.max.x <= Math.max(...xs) + 2);
  assert.ok(bounds.min.z >= Math.min(...zs) - 2 && bounds.max.z <= Math.max(...zs) + 2);
  assert.ok(bounds.max.y > 16);
  const houses = features.filter(item => item.type === 'building' && item['addr:street'] === 'улица Горького');
  assert.ok(houses.length > 0);
  assert.ok(houses.every(house => createPhotoLandmark(house) === null));
});

test('the sports complex is placed on its own mapped footprint', () => {
  const feature = features.find(item => item.id === '357837692');
  const model = createPhotoLandmark(feature);
  assert.ok(model);
  const bounds = new THREE.Box3().setFromObject(model);
  const xs = feature.points.map(point => point[0]);
  const zs = feature.points.map(point => point[1]);
  assert.ok(bounds.min.x >= Math.min(...xs) - 3 && bounds.max.x <= Math.max(...xs) + 3);
  assert.ok(bounds.min.z >= Math.min(...zs) - 3 && bounds.max.z <= Math.max(...zs) + 3);
  assert.ok(bounds.max.y >= 13);
  const front = new THREE.Vector3(0, 0, 1).applyQuaternion(model.quaternion);
  assert.ok(front.dot(new THREE.Vector3(-0.55, 0, 0.84).normalize()) > 0.99);
});
