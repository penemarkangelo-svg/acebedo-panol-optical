import { distance } from "./acuityMath";

// Use the middle of the face for position so a covered eye does not set the scale.
export function getFacePositionAnchor(landmarks) {
  const forehead = landmarks?.[10];
  const nose = landmarks?.[1];
  const chin = landmarks?.[152];
  if (!forehead || !nose || !chin) return null;

  const height = chin.y - forehead.y;
  if (height <= 0 || ![nose.x, nose.y, height].every(Number.isFinite)) return null;
  return { x: nose.x, y: nose.y, height };
}

/*
 * Relative (not absolute) face measurements, compared against later frames.
 * We do not claim an exact physical distance.
 */
export function getRelativeFaceMetrics(landmarks) {
  if (!landmarks || landmarks.length < 264) return null;

  const a = landmarks[33];
  const b = landmarks[263];

  if (!a || !b) return null;

  const eyeDistance = distance(a.x, a.y, b.x, b.y);

  if (!Number.isFinite(eyeDistance) || eyeDistance <= 0) return null;

  const xs = landmarks.map((p) => p.x);
  const ys = landmarks.map((p) => p.y);

  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  return {
    eyeDistance,
    faceWidth: maxX - minX,
    faceHeight: maxY - minY,
    centerX: (minX + maxX) / 2,
    centerY: (minY + maxY) / 2,
  };
}

export function getMovementMessage({
  scaleExceeded,
  xExceeded,
  yExceeded,
  scaleRatio,
}) {
  if (scaleExceeded) {
    return scaleRatio > 1
      ? "You are leaning too close to the screen. Please sit back."
      : "You are leaning too far from the screen. Please move closer.";
  }

  if (xExceeded || yExceeded) {
    return "Center your face inside the guide.";
  }

  return "Please return to your original viewing distance.";
}
