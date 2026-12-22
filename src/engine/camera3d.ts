/**
 * Minimal damped 3D orbit/zoom camera with gentle idle drift and auto-return.
 */

export interface CameraState {
  yaw: number;
  pitch: number;
  dist: number;
  targetYaw: number;
  targetPitch: number;
  targetDist: number;
  homeYaw: number;
  homePitch: number;
  homeDist: number;
  centerY: number;
  idleTimer: number;
  autoOrbit: boolean;
}

export function createCamera(
  homeYaw = 0.24,
  homePitch = 0.22,
  homeDist = 5.4,
  centerY = 0.9
): CameraState {
  return {
    yaw: homeYaw,
    pitch: homePitch,
    dist: homeDist,
    targetYaw: homeYaw,
    targetPitch: homePitch,
    targetDist: homeDist,
    homeYaw,
    homePitch,
    homeDist,
    centerY,
    idleTimer: 0,
    autoOrbit: true,
  };
}

export function updateCamera(cam: CameraState, dt: number, time: number, isOrbiting: boolean): void {
  const clampedDt = Math.min(dt, 0.05);

  if (isOrbiting) {
    cam.idleTimer = 0;
  } else {
    cam.idleTimer += clampedDt;
    if (cam.autoOrbit) {
      if (cam.idleTimer > 2.4) {
        // Gentle slow breathing sway around home angle
        const blend = Math.min(1, (cam.idleTimer - 2.4) * 0.45);
        const swayYaw = cam.homeYaw + Math.sin(time * 0.23) * 0.34;
        const swayPitch = cam.homePitch + Math.sin(time * 0.17 + 0.8) * 0.08;
        cam.targetYaw += (swayYaw - cam.targetYaw) * blend * clampedDt * 1.15;
        cam.targetPitch += (swayPitch - cam.targetPitch) * blend * clampedDt * 1.15;
      }
    } else if (cam.idleTimer > 6.0) {
      cam.targetYaw += (cam.homeYaw - cam.targetYaw) * clampedDt * 0.4;
      cam.targetPitch += (cam.homePitch - cam.targetPitch) * clampedDt * 0.4;
    }
  }

  const damp = 1 - Math.exp(-clampedDt * 8.5);
  cam.yaw += (cam.targetYaw - cam.yaw) * damp;
  cam.pitch += (cam.targetPitch - cam.pitch) * damp;
  cam.dist += (cam.targetDist - cam.dist) * damp;
}

export function orbitCamera(cam: CameraState, dx: number, dy: number): void {
  cam.targetYaw -= dx * 0.0065;
  cam.targetPitch = Math.max(-0.55, Math.min(1.22, cam.targetPitch + dy * 0.0055));
  cam.idleTimer = 0;
}

export function zoomCamera(cam: CameraState, delta: number): void {
  const next = cam.targetDist * Math.exp(delta * 0.0011);
  cam.targetDist = Math.max(2.9, Math.min(9.5, next));
  cam.idleTimer = 0;
}

export function buildViewProjMatrix(
  cam: CameraState,
  aspect: number,
  fovRad = 0.68
): { viewProj: Float32Array; eye: [number, number, number]; right: [number, number, number]; up: [number, number, number] } {
  const cp = Math.cos(cam.pitch);
  const sp = Math.sin(cam.pitch);
  const cy = Math.cos(cam.yaw);
  const sy = Math.sin(cam.yaw);

  const eyeX = cam.dist * cp * sy;
  const eyeY = cam.centerY + cam.dist * sp;
  const eyeZ = cam.dist * cp * cy;

  // Forward (from eye to target)
  let fx = -eyeX;
  let fy = cam.centerY - eyeY;
  let fz = -eyeZ;
  const fLen = Math.hypot(fx, fy, fz) || 1;
  fx /= fLen;
  fy /= fLen;
  fz /= fLen;

  // Right = normalize(forward x worldUp)
  let rx = -fz;
  let ry = 0;
  let rz = fx;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  rx /= rLen;
  ry /= rLen;
  rz /= rLen;

  // True up = right x forward
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;

  // View matrix (column-major)
  const tx = -(rx * eyeX + ry * eyeY + rz * eyeZ);
  const ty = -(ux * eyeX + uy * eyeY + uz * eyeZ);
  const tz = fx * eyeX + fy * eyeY + fz * eyeZ;

  // Perspective matrix (column-major)
  const f = 1 / Math.tan(fovRad * 0.5);
  const near = 0.25;
  const far = 30.0;
  const nf = 1 / (near - far);
  const p0 = f / Math.max(0.25, aspect);
  const p5 = f;
  const p10 = (far + near) * nf;
  const p14 = 2 * far * near * nf;

  // Multiply P * V
  const out = new Float32Array(16);
  out[0] = p0 * rx;
  out[1] = p5 * ux;
  out[2] = p10 * -fx;
  out[3] = fx;

  out[4] = p0 * ry;
  out[5] = p5 * uy;
  out[6] = p10 * -fy;
  out[7] = fy;

  out[8] = p0 * rz;
  out[9] = p5 * uz;
  out[10] = p10 * -fz;
  out[11] = fz;

  out[12] = p0 * tx;
  out[13] = p5 * ty;
  out[14] = p10 * tz + p14;
  out[15] = -tz;

  return {
    viewProj: out,
    eye: [eyeX, eyeY, eyeZ],
    right: [rx, ry, rz],
    up: [ux, uy, uz],
  };
}

export function projectPoint(
  vp: Float32Array,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number
): { sx: number; sy: number; w: number; ndcX: number; ndcY: number } | null {
  const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12];
  const cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13];
  const cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
  if (cw <= 0.1) return null;
  const ndcX = cx / cw;
  const ndcY = cy / cw;
  return {
    sx: (ndcX * 0.5 + 0.5) * width,
    sy: (0.5 - ndcY * 0.5) * height,
    w: cw,
    ndcX,
    ndcY,
  };
}
