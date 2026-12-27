import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createGorkyFence, createGorkyFenceLines, createOtherStreetFenceLines, createGorkyGasPipe, createResidential } from '../src/residential.js';
import { createWalkAnimation } from '../src/walk.js';

const features = JSON.parse(readFileSync(new URL('../public/map.json', import.meta.url))).features;
const roads = features.filter(f => f.type === 'road').flatMap(f =>
  f.points.slice(1).map((b, i) => ({ a: f.points[i], b, name: f.name,
    width: ['secondary', 'tertiary'].includes(f.highway) ? 8 : f.highway === 'service' ? 4 : 6 })));

test('neighboring houses share a design and have distinct fences', () => {
  const houses = ['417067256', '417067259', '417067263'].map(id => features.find(f => f.id === id));
  const { group, coveredIds } = createGorkyFenceLines(features, roads);
  const colors = houses.map(house => {
    assert.equal(createResidential(house, { roads }).userData.residential.referenceHouse, true);
    assert.ok(coveredIds.has(house.id));
    const section = group.children.find(child => child.userData.fenceLine.houseId === house.id);
    assert.ok(section);
    return section.material.color.getHex();
  });
  assert.equal(new Set(colors).size, 3);
  const sections = group.children.filter(child => houses.some(house => house.id === child.userData.fenceLine.houseId))
    .sort((a, b) => a.userData.fenceLine.from - b.userData.fenceLine.from);
  assert.ok(sections.every(section => section.userData.fenceLine.side === sections[0].userData.fenceLine.side));
  const endpoint = (mesh, sign) => new THREE.Vector3(sign * mesh.geometry.parameters.width / 2, 0, 0)
    .applyEuler(mesh.rotation).add(mesh.position);
  for (let i = 1; i < sections.length; i++) {
    assert.ok(endpoint(sections[i - 1], 1).distanceTo(endpoint(sections[i], -1)) < 1e-6);
  }
  assert.deepEqual(new Set(group.children.map(child => child.userData.fenceLine.side)), new Set([0, 1]));
  const addressedHouses = features.filter(f => f.type === 'building' && f['addr:street'] === 'улица Горького');
  assert.ok(addressedHouses.length > 0);
  for (const house of addressedHouses) assert.ok(coveredIds.has(house.id) || createGorkyFence(house, roads), house.id);
});

test('the three reference houses retain the original pale and red brick texture', () => {
  const materials = ['417067256', '417067259', '417067263'].map(id =>
    createResidential(features.find(feature => feature.id === id), { roads }).children[0].material[1]);
  assert.ok(materials.every(material => material === materials[0]));
  const texture = materials[0].map;
  const pixel = (x, y) => Array.from(texture.image.data.slice((y * 64 + x) * 4, (y * 64 + x) * 4 + 3));
  assert.deepEqual(pixel(1, 1), [215, 205, 185]);
  assert.deepEqual(pixel(1, 9), [170, 105, 80]);
  assert.deepEqual(pixel(1, 0), [127, 120, 110]);
  assert.equal(texture.repeat.y, 1);
});

test('fence lines leave an opening only on the side of an intersecting road', () => {
  const street = { type: 'road', name: 'улица Горького', points: [[0, 0], [100, 0]] };
  const house = (id, x, z) => ({
    type: 'building', id, building: 'house', 'addr:street': 'улица Горького',
    points: [[x, z], [x + 8, z], [x + 8, z + 8], [x, z + 8], [x, z]],
  });
  const buildings = [house('a', 10, 20), house('b', 75, 20), house('c', 10, -28), house('d', 75, -28)];
  const segments = [
    { a: [0, 0], b: [100, 0], name: street.name, width: 6 },
    { a: [50, 0], b: [50, 30], name: 'Cross street', width: 6 },
  ];
  const { group } = createGorkyFenceLines([street, ...buildings], segments);
  const onSide = side => group.children.filter(child => child.userData.fenceLine.side === side)
    .sort((a, b) => a.userData.fenceLine.from - b.userData.fenceLine.from);
  const ranges = side => onSide(side).map(child => child.userData.fenceLine);
  assert.ok(ranges(1).some((section, i, all) => i && section.from - all[i - 1].to >= 9));
  assert.ok(ranges(1).every(section => section.to <= 45.5 || section.from >= 54.5));
  assert.ok(ranges(0).every((section, i, all) => !i || Math.abs(section.from - all[i - 1].to) < 1e-6));
});

test('fence sections meet at a bend in the mapped street', () => {
  const street = { type: 'road', name: 'улица Горького', points: [[0, 0], [50, 0], [100, 20]] };
  const house = (id, x, z) => ({
    type: 'building', id, building: 'house', 'addr:street': street.name,
    points: [[x, z], [x + 8, z], [x + 8, z + 8], [x, z + 8], [x, z]],
  });
  const segments = street.points.slice(1).map((b, i) => ({ a: street.points[i], b, name: street.name, width: 6 }));
  const { group } = createGorkyFenceLines([street, house('a', 10, 20), house('b', 75, 35)], segments);
  const sections = group.children.sort((a, b) => a.userData.fenceLine.from - b.userData.fenceLine.from);
  assert.ok(sections.length >= 3);
  const endpoint = (mesh, sign) => new THREE.Vector3(sign * mesh.geometry.parameters.width / 2, 0, 0)
    .applyEuler(mesh.rotation).add(mesh.position);
  for (let i = 1; i < sections.length; i++) {
    assert.ok(endpoint(sections[i - 1], 1).distanceTo(endpoint(sections[i], -1)) < 1e-6);
  }
});

test('the photographed timber house has a timber facade and picket fence', () => {
  const house = features.find(f => f.id === '417067283');
  const model = createResidential(house, { roads });
  assert.equal(model.userData.residential.referenceTimber, true);
  assert.ok(model.children[0].material[1].map);
  const { group } = createGorkyFenceLines(features, roads);
  const fence = group.children.find(child => child.userData.fenceLine.houseId === house.id);
  assert.ok(fence);
  assert.ok(fence.material.alphaTest > 0);
  assert.ok(fence.material.map.image.data.some((value, i) => i % 4 === 3 && value === 0));
});

test('other streets have varied houses and fences that avoid roads and buildings', () => {
  const street = { type: 'road', name: 'Тестовая улица', points: [[0, 0], [100, 0]] };
  const house = (id, x) => ({
    type: 'building', id, building: 'house', 'addr:street': street.name,
    points: [[x, 20], [x + 8, 20], [x + 8, 28], [x, 28], [x, 20]],
  });
  const buildings = [house('a', 10), house('b', 75)];
  const shed = { type: 'building', id: 'shed', building: 'garage',
    points: [[48, 8], [52, 8], [52, 12], [48, 12], [48, 8]] };
  const segments = [
    { a: [0, 0], b: [100, 0], name: street.name, width: 6 },
    { a: [35, 0], b: [35, 30], name: 'Cross street', width: 6 },
  ];
  const { group, coveredIds } = createOtherStreetFenceLines([street, ...buildings, shed], segments);
  assert.ok(buildings.every(building => coveredIds.has(building.id)));
  assert.ok(group.children.length > 0);
  for (const section of group.children.map(child => child.userData.fenceLine)) {
    assert.ok(section.to <= 30.5 || section.from >= 39.5);
    assert.ok(section.to <= 47.75 || section.from >= 52.25);
  }
  const models = Array.from({ length: 10 }, (_, i) =>
    createResidential(house(`sample-${i}`, i * 17), { roads: segments }));
  const walls = models.map(model => model.children[0].material[1]);
  assert.ok(new Set(walls).size >= 3);
  assert.ok(walls.some(wall => wall.map) && walls.some(wall => !wall.map));
  assert.ok(models.some(model => model.children.some(child => child.name === 'front-door')));
});

test('fence rows join street segments even when mapped in reverse directions', () => {
  const name = 'Тестовая улица';
  const streets = [
    { type: 'road', name, points: [[50, 0], [0, 0]] },
    { type: 'road', name, points: [[100, 0], [50, 0]] },
  ];
  const house = (id, x) => ({ type: 'building', id, building: 'house', 'addr:street': name,
    points: [[x, 20], [x + 8, 20], [x + 8, 28], [x, 28], [x, 20]] });
  const roads = streets.map(street => ({ a: street.points[0], b: street.points[1], name, width: 6 }));
  const { group } = createOtherStreetFenceLines([...streets, house('a', 10), house('b', 75)], roads);
  const sections = group.children.sort((a, b) => a.userData.fenceLine.from - b.userData.fenceLine.from);
  assert.ok(sections.length >= 2);
  for (let i = 1; i < sections.length; i++) {
    assert.ok(Math.abs(sections[i].userData.fenceLine.from - sections[i - 1].userData.fenceLine.to) < 1e-6);
  }
});

test('mapped residential streets receive fence sections beyond Gorky', (t) => {
  const { group } = createOtherStreetFenceLines(features, roads);
  const houseIds = new Set(group.children.map(child => child.userData.fenceLine.houseId));
  const streets = new Set(features.filter(feature => houseIds.has(feature.id)).map(feature => feature['addr:street']));
  t.diagnostic(`${houseIds.size} houses across ${streets.size} streets have generated fence sections`);
  assert.ok(houseIds.size > 200, `Only ${houseIds.size} houses have fence sections`);
  assert.ok(streets.size > 10, `Only ${streets.size} streets have fence sections`);
  assert.ok(group.children.some(child => child.material.alphaTest > 0) &&
    group.children.some(child => child.material.alphaTest === 0));
  assert.ok(group.children.every(child => Number.isFinite(child.position.x) && Number.isFinite(child.position.z) &&
    child.geometry.parameters.width > 0));
});

test('apartment balconies project out from the mapped footprint', () => {
  const apartment = { type: 'building', id: 'block', building: 'apartments', 'building:levels': 5,
    points: [[0, 0], [24, 0], [24, 10], [0, 10], [0, 0]] };
  const model = createResidential(apartment);
  const slab = model.children.find(child => child.isInstancedMesh && child.geometry.type === 'BoxGeometry');
  assert.ok(slab && slab.count > 0);
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3();
  slab.getMatrixAt(0, matrix);
  position.setFromMatrixPosition(matrix);
  assert.ok(position.x < 0 || position.x > 24 || position.z < 0 || position.z > 10);
});

test('gas pipe segments join across the mapped street', () => {
  const streets = features.filter(f => f.type === 'road' && f.name === 'улица Горького');
  const segments = createGorkyGasPipe(streets).children.filter(child => child.userData.pipelineSegment);
  assert.equal(segments.length, streets.reduce((sum, road) => sum + road.points.length - 1, 0));
  const endpoint = (mesh, sign) => new THREE.Vector3(0, sign * mesh.scale.y / 2, 0)
    .applyQuaternion(mesh.quaternion).add(mesh.position);
  for (let i = 1; i < segments.length; i++) {
    assert.ok(endpoint(segments[i - 1], 1).distanceTo(endpoint(segments[i], -1)) < 1e-6);
  }
});

test('walking moves leg vertices and stopping returns them to rest', () => {
  const person = new THREE.Group();
  person.add(new THREE.Mesh(new THREE.BoxGeometry(0.8, 2, 0.4), new THREE.MeshBasicMaterial()));
  const walk = createWalkAnimation(person);
  const mesh = person.children[0], positions = mesh.geometry.attributes.position;
  const index = Array.from({ length: positions.count }, (_, i) => i)
    .find(i => positions.getX(i) > 0.1 && positions.getY(i) < -0.9);
  const sample = () => {
    person.updateMatrixWorld(true);
    mesh.skeleton.update();
    return mesh.applyBoneTransform(index, new THREE.Vector3().fromBufferAttribute(positions, index));
  };
  const rest = sample();
  walk.update(0.2, true, false);
  assert.ok(sample().distanceTo(rest) > 0.1);
  walk.update(1, false, false);
  assert.ok(sample().distanceTo(rest) < 0.001);
});
