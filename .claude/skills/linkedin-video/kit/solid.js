// Solid things, seen from the front and a little above, as flat shapes on the screen.
// A point is [x, y, z]: x to the right, y up, z towards you. Angles are in degrees.
const RAD = Math.PI / 180;
const n = (value) => Number(value.toFixed(2));

/** Turns a point around the upright axis: with a plus angle its front goes to the right. */
export const spin = ([x, y, z], angle) => {
  const [s, c] = [Math.sin(angle * RAD), Math.cos(angle * RAD)];
  return [x * c + z * s, y, z * c - x * s];
};

/** Tips a point around the axis from left to right: at 90 a thing that lies flat faces you. */
export const tip = ([x, y, z], angle) => {
  const [s, c] = [Math.sin(angle * RAD), Math.cos(angle * RAD)];
  return [x, y * c - z * s, z * c + y * s];
};

/** Where a point is on the screen, for an eye `above` degrees up; nearer than `far` things grow. */
export const view = (above, far = Infinity) => {
  const [s, c] = [Math.sin(above * RAD), Math.cos(above * RAD)];
  return ([x, y, z]) => {
    const near = far === Infinity ? 1 : far / (far - z * c - y * s);
    return [x * near, (z * s - y * c) * near];
  };
};

/** Points of a circle that lies flat at height `y`. */
export const ring = (r, y = 0, count = 72) =>
  Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * 2 * Math.PI;
    return [Math.sin(angle) * r, y, Math.cos(angle) * r];
  });

/** Points of a sheet with round corners that lies flat at height `y`. */
export const sheet = (width, depth, r = 30, y = 0) =>
  [
    [1, 1],
    [1, -1],
    [-1, -1],
    [-1, 1],
  ].flatMap(([right, front], corner) =>
    Array.from({ length: 9 }, (_, i) => {
      const angle = (corner + i / 8) * 90 * RAD;
      return [
        right * (width / 2 - r) + Math.sin(angle) * r,
        y,
        front * (depth / 2 - r) + Math.cos(angle) * r,
      ];
    }),
  );

/** SVG path through screen points; closed unless `open`. */
export const poly = (points, open = false) =>
  `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}${open ? '' : 'Z'}`;

/** Size of a screen shape; below 0 when its points run against the clock. */
export const area = (points) =>
  points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length];
    return sum + (x * ny - nx * y) / 2;
  }, 0);

/** The outline around screen points. Around both faces of a solid it gives the whole solid. */
export function hull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list) => {
    const line = [];
    for (const point of list) {
      while (line.length > 1) {
        const [a, b] = line.slice(-2);
        if ((b[0] - a[0]) * (point[1] - a[1]) > (b[1] - a[1]) * (point[0] - a[0])) break;
        line.pop();
      }
      line.push(point);
    }
    return line.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}
