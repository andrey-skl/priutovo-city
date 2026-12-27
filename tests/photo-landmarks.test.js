import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createPhotoLandmark } from '../src/photo-landmarks.js';
import { createStation } from '../src/station.js';
import { createCultureHouse } from '../src/culture-house.js';
import { createResidential } from '../src/residential.js';
import { createPhotoBuilding, applyCourtyardPhoto, isPhotoLaneSegment } from '../src/photo-buildings.js';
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

test('photographed shop and house use the right footprints and face their streets', () => {
  const textures = Object.fromEntries(['marketName', 'marketPoster', 'marketPosterRight',
    'versalFacade', 'versalSign'].map(name => [name, new THREE.Texture()]));
  for (const [id, front, maps] of [
    ['479919966', [-0.55, 0.84], [textures.marketName, textures.marketPoster, textures.marketPosterRight]],
    ['357836759', [-0.83, -0.55], [textures.versalFacade, textures.versalSign]],
  ]) {
    const feature = features.find(item => item.id === id);
    const model = createPhotoBuilding(feature, textures);
    const bounds = new THREE.Box3().setFromObject(model);
    const xs = feature.points.map(point => point[0]);
    const zs = feature.points.map(point => point[1]);
    const margin = id === '479919966' ? 5 : 2;
    assert.ok(bounds.min.x >= Math.min(...xs) - margin && bounds.max.x <= Math.max(...xs) + margin);
    assert.ok(bounds.min.z >= Math.min(...zs) - margin && bounds.max.z <= Math.max(...zs) + margin);
    assert.ok(new THREE.Vector3(0, 0, 1).applyQuaternion(model.quaternion)
      .dot(new THREE.Vector3(front[0], 0, front[1]).normalize()) > 0.99);
    for (const map of maps) {
      const meshes = [];
      model.traverse(object => { if (object.isMesh && object.material.map === map) meshes.push(object); });
      assert.equal(meshes.length, map === textures.versalFacade ? 3 : 1);
      if (map !== textures.versalFacade) assert.ok(meshes[0].position.z > 0);
    }
  }
  const houses = features.filter(item => item['addr:street'] === 'улица Горького');
  assert.ok(houses.every(house => createPhotoBuilding(house, textures) === null));
  assert.ok(createResidential(features.find(item => item.id === '357836759')));
  assert.equal(createResidential(features.find(item => item.id === '479919966')), null);
});

test('culture and courtyard photo textures are confined to their intended models', () => {
  const culture = features.find(item => item.name === 'Дом культуры и отдыха');
  const windowTexture = new THREE.Texture();
  const model = createCultureHouse(culture.points, [-0.55, 0.84], null, windowTexture);
  const windows = [];
  model.traverse(object => { if (object.isMesh && object.material.map === windowTexture) windows.push(object); });
  assert.equal(windows.length, 12);
  const wing = model.children[1];
  const wingFront = wing.position.z + wing.geometry.parameters.depth / 2;
  assert.ok(windows.every(window => window.position.z > wingFront));
  const courtyard = features.find(item => item.id === '249515682');
  const apartment = createResidential(courtyard);
  const brick = new THREE.Texture();
  applyCourtyardPhoto(courtyard, apartment, brick);
  assert.equal(apartment.children[0].material[1].map, brick);
  const gorky = features.find(item => item['addr:street'] === 'улица Горького' && createResidential(item));
  const house = createResidential(gorky);
  const original = house.children[0].material;
  applyCourtyardPhoto(gorky, house, brick);
  assert.equal(house.children[0].material, original);
});

test('photo dirt is restricted to the service lane near the photo point', () => {
  const road = features.find(item => item.id === '358047996');
  assert.equal(isPhotoLaneSegment(road, road.points[2], road.points[3]), true);
  assert.equal(isPhotoLaneSegment(road, road.points[3], road.points[2]), true);
  assert.equal(isPhotoLaneSegment(road, road.points[0], road.points[1]), false);
  const gorky = features.find(item => item.type === 'road' && item.name === 'улица Горького');
  assert.equal(isPhotoLaneSegment(gorky, gorky.points[0], gorky.points[1]), false);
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
