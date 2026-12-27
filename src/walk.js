import * as THREE from 'three';

export function createWalkAnimation(person) {
  let source;
  person.traverse(object => { if (object.isMesh && !source) source = object; });
  if (!source || !source.geometry.attributes.position) throw new Error('Character mesh has no positions');

  const geometry = source.geometry.clone();
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const height = max.y - min.y;
  if (!(height > 0)) throw new Error('Character mesh has invalid height');
  const centre = (min.x + max.x) / 2;
  const hip = min.y + height * 0.48;
  const positions = geometry.attributes.position;
  const indices = [], weights = [];
  for (let i = 0; i < positions.count; i++) {
    const legWeight = THREE.MathUtils.clamp((hip - positions.getY(i)) / (height * 0.10), 0, 1);
    const rightWeight = THREE.MathUtils.clamp(0.5 + (positions.getX(i) - centre) / (height * 0.06), 0, 1);
    indices.push(0, 1, 2, 0);
    weights.push(1 - legWeight, legWeight * (1 - rightWeight), legWeight * rightWeight, 0);
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  const mesh = new THREE.SkinnedMesh(geometry, source.material);
  mesh.position.copy(source.position);
  mesh.quaternion.copy(source.quaternion);
  mesh.scale.copy(source.scale);
  mesh.castShadow = source.castShadow;
  mesh.receiveShadow = source.receiveShadow;
  const root = new THREE.Bone();
  const left = new THREE.Bone(), right = new THREE.Bone();
  left.position.set(centre - height * 0.06, hip, 0);
  right.position.set(centre + height * 0.06, hip, 0);
  root.add(left, right);
  mesh.add(root);
  const parent = source.parent;
  parent.remove(source);
  parent.add(mesh);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([root, left, right]));
  mesh.frustumCulled = false;

  let phase = 0;
  return {
    update(dt, moving, running) {
      if (moving) phase += dt * (running ? 11 : 8);
      const swing = moving ? Math.sin(phase) * (running ? 0.62 : 0.42) : 0;
      const blend = 1 - Math.exp(-12 * dt);
      left.rotation.x = THREE.MathUtils.lerp(left.rotation.x, swing, blend);
      right.rotation.x = THREE.MathUtils.lerp(right.rotation.x, -swing, blend);
    },
  };
}
