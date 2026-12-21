// 突進の進路と当たり判定は、本人の移動と対人戦のホストで共用する。
export function startDash(act, origin, dx, dz) {
  return { kind: 'dash', act, x: origin.x, z: origin.z, dx, dz, dur: act.dur, t: 0, distance: 0, hit: new Set() };
}

export function advanceDash(d, elapsed, world, targets, onHit) {
  const { act, dx, dz } = d;
  const x = d.x, z = d.z;
  const goal = act.range * Math.min(1, elapsed / d.dur);
  // フレームが遅いときも木や橋の縁を通り抜けないよう、短い区間に分けて調べる。
  while (d.distance < goal) {
    const step = Math.min(0.25, goal - d.distance);
    const nx = d.x + dx * step, nz = d.z + dz * step;
    const [cx, cz] = world.collide(nx, nz, 0.45);
    if (!world.walkable(nx, nz) || Math.hypot(cx - nx, cz - nz) > 0.001) {
      d.stopped = true;
      break;
    }
    d.x = nx; d.z = nz; d.distance += step;
  }
  const length = Math.hypot(d.x - x, d.z - z);
  for (const e of targets) {
    if (e.dead || d.hit.has(e)) continue;
    const along = Math.max(0, Math.min(length, (e.x - x) * dx + (e.z - z) * dz));
    if (Math.hypot(e.x - x - dx * along, e.z - z - dz * along) <= (e.radius ?? 0.65) + act.radius) {
      d.hit.add(e);
      onHit(e);
    }
  }
  return !d.stopped && elapsed < d.dur;
}
