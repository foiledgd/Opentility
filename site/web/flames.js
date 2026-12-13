// A time-continuous heat field projected onto the actual key centres. The
// render clock is controlled by the ordinary RGB preview and can be paused.
// No random state, timers or USB writes live in this effect.
function flamePixel(point, tint, seconds) {
  const height = (4 - point.y) / 4;
  // Heat rises. The upper tips drift sideways farther than the core.
  const t = seconds - height * 0.65;
  const x = point.cx + height * Math.sin(point.cx * 0.82 + t * 3.3) * 0.78;
  const tongues =
    0.22 * Math.sin(1.42 * x + 3.1 * t) +
    0.13 * Math.cos(2.26 * x - 4.5 * t) +
    0.09 * Math.sin(0.48 * x + 6.2 * t) +
    0.06 * Math.sin(point.seed * 19 + t * 10);
  const heat = clamp(0.91 - 0.78 * height + tongues * (0.45 + 0.75 * height), 0, 1);
  // A channel's contribution falls faster in the cooler region. At high
  // temperatures the brightest keys acquire a pale centre in the same tint.
  const core = Math.max(...tint);
  const light = clamp((heat - 0.63) * 2.6, 0, 1);
  return tint.map((c) => {
    const hot = c + (core - c) * light * (0.3 + 0.7 * Math.sqrt(c / 255));
    const falloff = heat ** (1.6 - 1.1 * (c / 255));
    return Math.round(hot * Math.min(1, 1.42 * falloff));
  });
}
