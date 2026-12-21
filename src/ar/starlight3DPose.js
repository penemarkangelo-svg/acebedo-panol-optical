import { framePlacement } from "./framePlacement.js";
import { Matrix4, Vector3 } from "three";


export const MODEL_WIDTH = 2.52;
export const FACE_OVAL = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];

export function starlightPose(points, videoWidth, videoHeight, width, height, overlayPath, imageWidth = 2, imageHeight = 1) {
  if (!points?.[473] || !points[10] || !points[152] || !videoWidth || !videoHeight || !width || !height) return null;
  const cover = Math.max(width / videoWidth, height / videoHeight);
  const offsetX = (width - videoWidth * cover) / 2, offsetY = (height - videoHeight * cover) / 2;
  if (![33, 133, 362, 263, 127, 356].every(i => points[i])) return null;
  const eyeZ = (points[33].z + points[133].z + points[362].z + points[263].z) / 4;
  const map = (p) => ({ x: p.x * videoWidth * cover + offsetX, y: p.y * videoHeight * cover + offsetY });
  const project = (p) => {
    const screen = map(p);
    return new Vector3(screen.x - width / 2, height / 2 - screen.y, -(p.z - eyeZ) * videoWidth * cover);
  };
  // Use eye sockets, not moving pupils, for rigid head pose.
  const eyes = [project(points[33]).add(project(points[133])).multiplyScalar(0.5), project(points[362]).add(project(points[263])).multiplyScalar(0.5)];
  const right = eyes[1].clone().sub(eyes[0]);
  if (right.length() < 1) return null;
  right.normalize();
  const up = project(points[10]).sub(project(points[152])).normalize();
  const forward = new Vector3().crossVectors(right, up);
  if (forward.length() < 0.1) return null;
  forward.normalize(); up.crossVectors(forward, right).normalize();
  const fit = framePlacement({ path: overlayPath, points, map, imageWidth, imageHeight });
  if (!fit) return null;
  // Match the live canvas roll and projected width. Undo horizontal
  // foreshortening once, since the 3D rotation applies it again.
  const horizontal = Math.hypot(right.x, right.y);
  if (horizontal < 0.1) return null;
  const roll = fit.angle + Math.atan2(right.y, right.x);
  const axis = new Vector3(0, 0, 1);
  for (const v of [right, up, forward]) v.applyAxisAngle(axis, -roll);
  const scale = fit.width / (MODEL_WIDTH * horizontal);
  const position = new Vector3(fit.x - width / 2, height / 2 - fit.y, 0.18 * scale);
  const frontX = (fit.offsetX + fit.width / 2) * MODEL_WIDTH / fit.width;
  const frontY = -(fit.offsetY + fit.height / 2) * MODEL_WIDTH / fit.width;
  const rotation = new Matrix4().makeBasis(right, up, forward);
  // Face mesh does not contain ears. Temple landmarks are approximate anchors.
  const templeY = [127, 356].map(i => project(points[i]).sub(position).dot(up) / scale);
  return { frontX, frontY, project, scale, position, rotation, templeY };
}
