import assert from 'node:assert/strict';
import test from 'node:test';
import { Mesh, MeshStandardMaterial, Scene } from 'three';
import { buildWorld, createAvatar } from '../src/world.js';

test('the default mannequin paint is replaced by an opaque solid custom color', () => {
  const avatar = createAvatar();
  const skinColors = () => {
    const values: string[] = [];
    avatar.group.traverse((object) => {
      if (object instanceof Mesh && object.material instanceof MeshStandardMaterial) {
        assert.equal(object.material.map, null);
        values.push(object.material.color.getHexString());
      }
    });
    return values;
  };
  assert.ok(skinColors().includes('83bda8'));
  avatar.paint('#112233', '#445566', 'solid');
  assert.ok(skinColors().includes('112233'));
  assert.ok(!skinColors().includes('83bda8'));
});

test('the mannequin lowers and widens from stand to crouch to flat, then recovers', () => {
  const avatar = createAvatar();
  const body = avatar.group.children[0]!;
  const settle = (pose: 'stand' | 'crouch' | 'flat') => {
    avatar.pose(pose);
    for (let frame = 0; frame < 60; frame++) avatar.animate(frame / 60, false);
    return body.scale.clone();
  };
  const stand = settle('stand');
  const crouch = settle('crouch');
  const flat = settle('flat');
  assert.ok(stand.y > crouch.y && crouch.y > flat.y);
  assert.ok(stand.x < crouch.x && crouch.x < flat.x);
  assert.ok(settle('stand').distanceTo(stand) < 0.00001);
});

test('repainting disposes pattern textures and unloading disposes shared scene resources once', (t) => {
  const context = {
    fillRect() {},
    strokeRect() {},
    fillText() {},
    beginPath() {},
    closePath() {},
    ellipse() {},
    fill() {},
    moveTo() {},
    lineTo() {},
  };
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement(tag: string) {
        assert.equal(tag, 'canvas');
        return { width: 0, height: 0, getContext: () => context };
      },
    },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'document', previous);
    else Reflect.deleteProperty(globalThis, 'document');
  });

  const avatar = createAvatar();
  avatar.paint('#112233', '#445566', 'stripes');
  const maps = new Set();
  avatar.group.traverse((child) => {
    if (
      child instanceof Mesh &&
      child.material instanceof MeshStandardMaterial &&
      child.material.map
    )
      maps.add(child.material.map);
  });
  assert.equal(maps.size, 1);
  let repaintDisposals = 0;
  avatar.group.traverse((child) => {
    if (
      child instanceof Mesh &&
      child.material instanceof MeshStandardMaterial &&
      child.material.map
    )
      child.material.map.addEventListener('dispose', onRepaint);
  });
  function onRepaint() {
    repaintDisposals++;
  }
  avatar.paint('#112233', '#445566', 'spots');
  assert.equal(repaintDisposals, 1);

  const scene = new Scene();
  const world = buildWorld(scene);
  const disposalCounts = new Map<object, number>();
  scene.traverse((child) => {
    if (!(child instanceof Mesh)) return;
    for (const resource of [child.geometry, ...[child.material].flat()]) {
      if (disposalCounts.has(resource)) continue;
      disposalCounts.set(resource, 0);
      resource.addEventListener('dispose', () => {
        disposalCounts.set(resource, disposalCounts.get(resource)! + 1);
      });
    }
  });
  assert.ok(disposalCounts.size > 50);
  world.dispose();
  assert.equal(scene.children.length, 0);
  assert.ok([...disposalCounts.values()].every((count) => count === 1));
  const replacement = buildWorld(scene);
  assert.ok(scene.children.length > 0);
  replacement.dispose();
  assert.equal(scene.children.length, 0);
});
