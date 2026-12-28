import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bridgeHeight, isOverpassRoadSegment } from './overpass.js';

const trafficClasses = new Set(['secondary', 'secondary_link', 'tertiary', 'tertiary_link', 'unclassified', 'residential', 'living_street']);

export function buildTrafficGraph(features) {
  const nodes = new Map(), edges = [];
  const node = point => {
    const key = `${point[0]},${point[1]}`;
    if (!nodes.has(key)) nodes.set(key, { point, edges: [] });
    return nodes.get(key);
  };
  for (const feature of features) {
    if (feature.type !== 'road' || !trafficClasses.has(feature.highway) || ['private', 'no'].includes(feature.access)) continue;
    for (let i = 1; i < feature.points.length; i++) {
      const a = node(feature.points[i - 1]), b = node(feature.points[i]);
      const length = Math.hypot(b.point[0] - a.point[0], b.point[1] - a.point[1]);
      if (length < 0.1) continue;
      const edge = { a, b, length, bridge: isOverpassRoadSegment(feature, a.point, b.point) };
      edges.push(edge);
      a.edges.push(edge);
      b.edges.push(edge);
    }
  }
  return { nodes, edges };
}

function floatGeometry(original) {
  const geometry = original.clone();
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const data = new Float32Array(attribute.count * attribute.itemSize);
    for (let i = 0; i < attribute.count; i++) {
      for (let j = 0; j < attribute.itemSize; j++) data[i * attribute.itemSize + j] = attribute.getComponent(i, j);
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(data, attribute.itemSize));
  }
  return geometry;
}

export function prepareTrafficModel(source, { length, forward = '-z', wheels = [] }) {
  source.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(source);
  const size = bounds.getSize(new THREE.Vector3());
  if (!(size.z > 0) || !(size.y > 0)) throw new Error('Traffic model has invalid dimensions');
  const scale = length / size.z;
  const wheelObjects = wheels.map(name => {
    const wheel = source.getObjectByName(name);
    if (!wheel) throw new Error(`Traffic model is missing wheel ${name}`);
    return wheel;
  });
  const pivots = wheelObjects.map(wheel => wheel.getWorldPosition(new THREE.Vector3()));
  const wheelRadii = wheelObjects.map(wheel => new THREE.Box3().setFromObject(wheel).getSize(new THREE.Vector3()).y * scale / 2);
  const buckets = new Map();
  source.traverse(object => {
    if (!object.isMesh) return;
    if (Array.isArray(object.material)) throw new Error('Traffic model uses unsupported multi-material mesh');
    let parent = object, wheelIndex = -1;
    while (parent && wheelIndex < 0) {
      wheelIndex = wheelObjects.indexOf(parent);
      parent = parent.parent;
    }
    const geometry = floatGeometry(object.geometry);
    geometry.applyMatrix4(object.matrixWorld);
    if (object.matrixWorld.determinant() < 0 && geometry.index) {
      const index = geometry.index;
      for (let i = 0; i < index.count; i += 3) {
        const second = index.getX(i + 1);
        index.setX(i + 1, index.getX(i + 2));
        index.setX(i + 2, second);
      }
    }
    if (wheelIndex >= 0) geometry.translate(-pivots[wheelIndex].x, -pivots[wheelIndex].y, -pivots[wheelIndex].z);
    const attributes = Object.keys(geometry.attributes).sort().join(',');
    const key = `${wheelIndex}:${object.material.uuid}:${attributes}:${Boolean(geometry.index)}`;
    if (!buckets.has(key)) buckets.set(key, { wheelIndex, material: object.material, geometries: [] });
    buckets.get(key).geometries.push(geometry);
  });
  const body = new THREE.Group();
  const animatedWheels = pivots.map((pivot, index) => {
    const wheel = new THREE.Group();
    wheel.name = `traffic-wheel-${index}`;
    wheel.position.copy(pivot);
    body.add(wheel);
    return wheel;
  });
  for (const { wheelIndex, material, geometries } of buckets.values()) {
    const geometry = mergeGeometries(geometries);
    if (!geometry) throw new Error(`Unable to batch traffic model material ${material.name}`);
    geometries.forEach(item => item.dispose());
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    (wheelIndex < 0 ? body : animatedWheels[wheelIndex]).add(mesh);
  }
  const scaled = new THREE.Group();
  scaled.scale.setScalar(scale);
  scaled.position.set(-(bounds.min.x + bounds.max.x) * scale / 2, -bounds.min.y * scale,
    -(bounds.min.z + bounds.max.z) * scale / 2);
  scaled.add(body);
  const visual = new THREE.Group();
  if (forward === '+z') visual.rotation.y = Math.PI;
  visual.add(scaled);
  return { visual, wheelRadii };
}

function randomGenerator() {
  let state = 973412;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function lanePosition(edge, from, progress, offset = 1.25) {
  const to = edge.a === from ? edge.b : edge.a;
  const dx = (to.point[0] - from.point[0]) / edge.length;
  const dz = (to.point[1] - from.point[1]) / edge.length;
  const x = from.point[0] + dx * progress - dz * offset;
  const z = from.point[1] + dz * progress + dx * offset;
  return { x, z, y: edge.bridge ? bridgeHeight(x, z) : 0, dx, dz };
}

function nextEdge(edge, from, rng) {
  const at = edge.a === from ? edge.b : edge.a;
  const choices = at.edges.filter(candidate => candidate !== edge);
  if (!choices.length) return { edge, from: at };
  const dx = (at.point[0] - from.point[0]) / edge.length;
  const dz = (at.point[1] - from.point[1]) / edge.length;
  let best = choices[0], bestScore = -Infinity;
  for (const candidate of choices) {
    const destination = candidate.a === at ? candidate.b : candidate.a;
    const dot = (dx * (destination.point[0] - at.point[0]) + dz * (destination.point[1] - at.point[1])) / candidate.length;
    const score = dot + rng() * 1.3;
    if (score > bestScore) { best = candidate; bestScore = score; }
  }
  return { edge: best, from: at };
}

export function createTraffic(features, models, canMove) {
  const graph = buildTrafficGraph(features), group = new THREE.Group();
  if (!graph.edges.length || !models.length) throw new Error('No roads or models available for traffic');
  const rng = randomGenerator();
  const cars = Array.from({ length: 10 }, (_, index) => {
    const model = models[index % models.length], visual = model.visual.clone(true);
    const wheels = model.wheelRadii.map((radius, i) => ({ object: visual.getObjectByName(`traffic-wheel-${i}`), radius }));
    const object = new THREE.Group();
    object.add(visual);
    object.visible = false;
    group.add(object);
    return { object, wheels, edge: null, from: null, progress: 0, speed: 6 + rng() * 4,
      laneOffset: 1.25, blockedTime: 0, passing: false };
  });
  let spawnTimer = 0;
  function spawn(car, target) {
    const candidates = graph.edges.filter(edge => edge.length > 12);
    for (let attempt = 0; attempt < 160; attempt++) {
      const edge = candidates[Math.floor(rng() * candidates.length)];
      if (!edge) return;
      const from = rng() < 0.5 ? edge.a : edge.b;
      const progress = edge.length * (0.12 + rng() * 0.76);
      const point = lanePosition(edge, from, progress);
      const distance = Math.hypot(point.x - target.x, point.z - target.z);
      if (distance < 22 || distance > 155 || !canMove(point.x, point.z)) continue;
      if (cars.some(other => other !== car && other.edge &&
          Math.abs(other.object.position.y - point.y) < 3 &&
          Math.hypot(other.object.position.x - point.x, other.object.position.z - point.z) < 12)) continue;
      car.edge = edge;
      car.from = from;
      car.progress = progress;
      car.laneOffset = 1.25;
      car.blockedTime = 0;
      car.passing = false;
      car.object.position.set(point.x, point.y, point.z);
      car.object.rotation.y = Math.atan2(-point.dx, -point.dz);
      car.object.visible = true;
      return;
    }
  }
  return {
    group, cars,
    update(dt, target, parkedCar = target) {
      spawnTimer -= dt;
      for (const car of cars) {
        if (car.edge && Math.hypot(car.object.position.x - target.x, car.object.position.z - target.z) > 240) {
          car.edge = null;
          car.object.visible = false;
        }
        if (!car.edge) {
          if (spawnTimer <= 0) spawn(car, target);
          continue;
        }
        const current = lanePosition(car.edge, car.from, car.progress, car.laneOffset);
        const otherCars = cars.filter(other => other !== car && other.edge).map(other => other.object.position);
        const obstacles = [...otherCars, target, parkedCar];
        const blocking = obstacles.filter(other => {
          if (Math.abs(other.y - car.object.position.y) > 3) return false;
          const x = other.x - car.object.position.x, z = other.z - car.object.position.z;
          const ahead = x * current.dx + z * current.dz;
          const sideways = Math.abs(x * -current.dz + z * current.dx);
          return ahead > -0.5 && ahead < 7 && sideways < 2.4;
        });
        car.blockedTime = blocking.length ? car.blockedTime + dt : 0;
        if (!car.passing && car.blockedTime > 1 && blocking.every(item => item === target || item === parkedCar) &&
            !otherCars.some(other => Math.hypot(other.x - car.object.position.x, other.z - car.object.position.z) < 18)) {
          car.passing = true;
        }
        if (car.passing) {
          const stillAhead = [target, parkedCar].some(other => {
            const x = other.x - car.object.position.x, z = other.z - car.object.position.z;
            return Math.abs(other.y - car.object.position.y) < 3 &&
              x * current.dx + z * current.dz > -6 && Math.hypot(x, z) < 18;
          });
          if (!stillAhead) car.passing = false;
        }
        car.laneOffset = THREE.MathUtils.lerp(car.laneOffset, car.passing ? -1.25 : 1.25, 1 - Math.exp(-2 * dt));
        if (blocking.length && (!car.passing || blocking.some(item => otherCars.includes(item)))) continue;
        const distance = (blocking.length ? 2 : car.speed) * dt;
        let progress = car.progress + distance;
        let edge = car.edge, from = car.from;
        while (progress >= edge.length) {
          progress -= edge.length;
          const next = nextEdge(edge, from, rng);
          edge = next.edge;
          from = next.from;
        }
        const point = lanePosition(edge, from, progress, car.laneOffset);
        if (!canMove(point.x, point.z)) continue;
        car.edge = edge;
        car.from = from;
        car.progress = progress;
        const old = car.object.position.clone();
        car.object.position.lerp(new THREE.Vector3(point.x, point.y, point.z), 1 - Math.exp(-7 * dt));
        const heading = Math.atan2(-point.dx, -point.dz);
        const delta = Math.atan2(Math.sin(heading - car.object.rotation.y), Math.cos(heading - car.object.rotation.y));
        car.object.rotation.y += delta * (1 - Math.exp(-5 * dt));
        const travelled = car.object.position.distanceTo(old);
        for (const wheel of car.wheels) wheel.object.rotation.x -= travelled / wheel.radius;
      }
      if (spawnTimer <= 0) spawnTimer = 1;
    },
  };
}
