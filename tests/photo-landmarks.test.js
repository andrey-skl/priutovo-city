import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createPhotoLandmark } from '../src/photo-landmarks.js';
import { createStation } from '../src/station.js';
import { mapPhotos, photoAtScreenPoint, projectPhotoPoint } from '../src/map-photos.js';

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

test('the station uses the photo sign on its street side and the photo roof material', () => {
  const feature = features.find(item => item.id === '110178336');
  const photoTexture = new THREE.Texture();
  const roofTexture = new THREE.Texture();
  const model = createStation(feature.points, null, photoTexture, roofTexture);
  const signs = [], roofs = [];
  model.traverse(object => {
    if (object.isMesh && object.material.map === photoTexture) signs.push(object);
    if (object.isMesh && object.material.map === roofTexture) roofs.push(object);
  });
  assert.equal(signs.length, 1);
  assert.ok(signs[0].parent.position.z < 0);
  assert.ok(roofs.length > 0);
  assert.ok(roofs.every(roof => roof.geometry.getAttribute('uv')));
});

test('photo markers use their supplied coordinates and select the nearest photo', () => {
  const origin = [53.89722, 53.93778];
  const photos = mapPhotos.map(photo => ({
    ...photo,
    worldPoint: projectPhotoPoint(photo.point, origin),
  }));
  for (const photo of photos) {
    assert.ok(readFileSync(new URL(`../public/photos/${photo.file}`, import.meta.url)).length > 0);
    const url = new URL(photo.source);
    assert.deepEqual(url.searchParams.get('photos[point]').split(',').map(Number), photo.point);
    assert.equal(photoAtScreenPoint([photo], point => point, ...photo.worldPoint), photo);
  }
  const nearby = [{ worldPoint: [5, 0] }, { worldPoint: [2, 0] }];
  assert.equal(photoAtScreenPoint(nearby, point => point, 0, 0), nearby[1]);
  assert.equal(photoAtScreenPoint(nearby, point => point, 30, 0), null);
});
