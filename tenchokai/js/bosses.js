// ホストで狙いを確定し、全員が同じ座標・長さの予告から攻撃を再生する。
export const BOSS_HINTS = {
  gust: '翼風　扇の外へ逃げよう',
  dive: '急降下　着地点から離れよう',
  clock: '暗転　時計回りの針を避けよう',
  storm: '雷の床　同じ場所に3回落雷',
};

export function specialAttack(e, tgt, nx, nz, power, world) {
  const origin = { x: e.x, z: e.z };
  if (e.type === 'oogumo') {
    if (e.phase === 1) {
      return { ...origin, move: 'gust', k: 'cone', dx: nx, dz: nz, r: 14, ang: 1.45, dl: 1.45, pw: power * 0.65 };
    }
    if (e.phase === 2) {
      // 着地点も予告の中心も同じ場所にする。島の端や岩へのめり込みを防ぐ。
      const [x, z] = world.collide(tgt.x, tgt.z, e.radius * 0.8);
      if (world.walkable(x, z)) return { move: 'dive', k: 'circle', fromX: e.x, fromZ: e.z, x, z, r: 4, dl: 1.55, pw: power * 1.55 };
    }
  }
  if (e.type === 'nox' && e.phase === 2) {
    const start = Math.atan2(nz, nx) - Math.PI / 3;
    return { ...origin, move: 'clock', k: 'rect', start, dx: Math.cos(start), dz: Math.sin(start),
      len: 14, w: 1.8, dl: 1.15, sweep: 3, pw: power * 1.5 };
  }
  if (e.type === 'raishoking' && e.phase === 1) {
    const pts = [0, -6.5, 6.5].map(d => [tgt.x - nz * d, tgt.z + nx * d])
      .filter(([x, z]) => world.walkable(x, z));
    return { move: 'storm', k: 'multi', pts, r: 2.7, dl: 1.35, pulses: 3, interval: 1.25, pw: power * 0.8 };
  }
  return null;
}

// 針の向きと当たり判定は同じ角度を使う。予告の後、3秒かけて半周する。
export function turnHand(sh, elapsed) {
  const angle = sh.start + Math.PI * Math.min(1, Math.max(0, elapsed / sh.sweep));
  sh.dx = Math.cos(angle);
  sh.dz = Math.sin(angle);
  return angle;
}
