"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Point3D } from "@/types/game";

/**
 * HandSkeleton3D
 *
 * WebGL (no 3D library) renderer for the 21-joint BDSL49 hand skeleton:
 *   • joint spheres  (teal, wrist slightly larger)
 *   • bone cylinders (teal) along MediaPipe connections
 *   • orbit camera (drag to rotate, slow auto-rotation)
 *   • webglcontextlost / webglcontextrestored handling — reports loss via
 *     onContextLost so the parent can fall back to the 2D canvas view.
 *
 * Coordinates are the normalized MediaPipe-style [x, y, z] landmarks. A small
 * model-view-projection camera orbits the wrist-centred hand.
 */

const HAND_CONNECTIONS: [number, number][] = [
  // Thumb
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  // Index
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  // Middle
  [0, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  // Ring
  [0, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  // Pinky
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  // Palm bridge
  [5, 9],
  [9, 13],
  [13, 17],
];

const WRIST_IDX = 0;
const FINGERTIPS = new Set([4, 8, 12, 16, 20]);

// Colors (0..1)
const BONE_COLOR: [number, number, number] = [0.078, 0.722, 0.655]; // #14B8A6 teal
const JOINT_COLOR: [number, number, number] = [0.973, 0.451, 0.086]; // #F97316 orange
const WRIST_COLOR: [number, number, number] = [0.2, 0.88, 0.78]; // brighter teal for wrist
const TIP_COLOR: [number, number, number] = [1, 1, 1]; // white tips

const BONE_RADIUS = 0.045;
const JOINT_RADIUS = 0.06;
const WRIST_RADIUS = 0.075;
const TIP_RADIUS = 0.07;
const AUTO_ROTATE_SPEED = 0.0004; // rad per ms
const DRAG_SENSITIVITY = 0.005;

// ---------- tiny column-major mat4 helpers ----------

type Mat4 = Float32Array;

function m4Identity(): Mat4 {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

function m4Copy(m: Mat4): Mat4 {
  return new Float32Array(m);
}

function m4Multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      out[i + j * 4] =
        a[i] * b[j * 4] +
        a[i + 4] * b[j * 4 + 1] +
        a[i + 8] * b[j * 4 + 2] +
        a[i + 12] * b[j * 4 + 3];
    }
  }
  return out;
}

function m4Translate(m: Mat4, v: [number, number, number]): Mat4 {
  const out = m4Copy(m);
  out[12] = m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12];
  out[13] = m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13];
  out[14] = m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14];
  return out;
}

function m4Scale(m: Mat4, v: [number, number, number]): Mat4 {
  const out = m4Copy(m);
  for (let i = 0; i < 4; i++) out[i] *= v[0]; // column 0
  for (let i = 4; i < 8; i++) out[i] *= v[1]; // column 1
  for (let i = 8; i < 12; i++) out[i] *= v[2]; // column 2
  return out;
}

function m4RotateAxis(m: Mat4, rad: number, axis: [number, number, number]): Mat4 {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  const t = 1 - c;
  const len = Math.sqrt(axis[0] * axis[0] + axis[1] * axis[1] + axis[2] * axis[2]) || 1;
  const x = axis[0] / len;
  const y = axis[1] / len;
  const z = axis[2] / len;
  const r = new Float32Array([
    t * x * x + c, t * y * x + s * z, t * z * x - s * y, 0,
    t * x * y - s * z, t * y * y + c, t * z * y + s * x, 0,
    t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0,
    0, 0, 0, 1,
  ]);
  return m4Multiply(m, r);
}

function m4Perspective(fovy: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1.0 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);
  const out = m4Identity();
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = (2 * far * near) * nf;
  out[15] = 0;
  return out;
}

function m4LookAt(
  eye: [number, number, number],
  center: [number, number, number],
  up: [number, number, number],
): Mat4 {
  const z = normalize(sub(eye, center));
  const x = normalize(cross(up, z));
  const y = cross(z, x);
  const out = m4Identity();
  out[0] = x[0];
  out[1] = x[1];
  out[2] = x[2];
  out[3] = 0;
  out[4] = y[0];
  out[5] = y[1];
  out[6] = y[2];
  out[7] = 0;
  out[8] = z[0];
  out[9] = z[1];
  out[10] = z[2];
  out[11] = 0;
  out[12] = -(x[0] * eye[0] + x[1] * eye[1] + x[2] * eye[2]);
  out[13] = -(y[0] * eye[0] + y[1] * eye[1] + y[2] * eye[2]);
  out[14] = -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]);
  out[15] = 1;
  return out;
}

/** Rotation matrix that rotates unit vector `from` onto unit vector `to`. */
function m4FromRotationBetween(
  from: [number, number, number],
  to: [number, number, number],
): Mat4 {
  const f = normalize(from);
  const t = normalize(to);
  const c = dot(f, t);
  const s = Math.sqrt(Math.max(0, 1 - c * c));
  if (c > 0.99999) return m4Identity();
  if (c < -0.99999) {
    // 180 degrees about any perpendicular axis
    const axis: [number, number, number] =
      Math.abs(f[0]) > 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0);
    return m4RotateAxis(m4Identity(), Math.PI, normalize(cross(f, axis)));
  }
  const v = cross(f, t);
  const h = (1 - c) / (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  const out = m4Identity();
  out[0] = c + h * v[0] * v[0];
  out[1] = h * v[1] * v[0] + s * v[2];
  out[2] = h * v[2] * v[0] - s * v[1];
  out[4] = h * v[0] * v[1] - s * v[2];
  out[5] = c + h * v[1] * v[1];
  out[6] = h * v[2] * v[1] + s * v[0];
  out[8] = h * v[0] * v[2] + s * v[1];
  out[9] = h * v[1] * v[2] - s * v[0];
  out[10] = c + h * v[2] * v[2];
  return out;
}

// ---------- small vec3 ops ----------

function sub(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot(a: [number, number, number], b: [number, number, number]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(
  a: [number, number, number],
  b: [number, number, number],
): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalize(v: [number, number, number]): [number, number, number] {
  const len = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function vec3(x: number, y: number, z: number): [number, number, number] {
  return [x, y, z];
}

// ---------- geometry builders ----------

interface Geometry {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array;
}

/**
 * Geometry uploaded to WebGL buffers, with the index count needed for
 * drawElements.
 */
interface BufferedGeometry {
  positions: WebGLBuffer;
  normals: WebGLBuffer;
  indices: WebGLBuffer;
  count: number;
}

function createSphere(
  radius: number,
  latBands: number,
  longBands: number,
): Geometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let lat = 0; lat <= latBands; lat++) {
    const theta = (lat * Math.PI) / latBands;
    const sinTheta = Math.sin(theta);
    const cosTheta = Math.cos(theta);
    for (let long = 0; long <= longBands; long++) {
      const phi = (long * 2 * Math.PI) / longBands;
      const sinPhi = Math.sin(phi);
      const cosPhi = Math.cos(phi);
      const x = cosPhi * sinTheta;
      const y = cosTheta;
      const z = sinPhi * sinTheta;
      normals.push(x, y, z);
      positions.push(x * radius, y * radius, z * radius);
    }
  }

  for (let lat = 0; lat < latBands; lat++) {
    for (let long = 0; long < longBands; long++) {
      const a = lat * (longBands + 1) + long;
      const b = a + 1;
      const c = a + (longBands + 1);
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  return {
    positions: Float32Array.from(positions),
    normals: Float32Array.from(normals),
    indices: Uint16Array.from(indices),
  };
}

function createCylinder(
  radius: number,
  height: number,
  radialSegments: number,
): Geometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const h = height / 2;

  // Side vertices: two rings (top/bottom) + normals pointing outward.
  for (let seg = 0; seg <= radialSegments; seg++) {
    const angle = (seg * 2 * Math.PI) / radialSegments;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const nx = cos;
    const nz = sin;
    // top
    positions.push(cos * radius, h, sin * radius);
    normals.push(nx, 0, nz);
    // bottom
    positions.push(cos * radius, -h, sin * radius);
    normals.push(nx, 0, nz);
  }

  // Side quads -> two triangles each.
  for (let seg = 0; seg < radialSegments; seg++) {
    const i0 = seg * 2; // top of seg
    const i1 = i0 + 1; // bottom of seg
    const i2 = i0 + 2; // top of next
    const i3 = i1 + 2; // bottom of next
    indices.push(i0, i1, i2);
    indices.push(i2, i1, i3);
  }

  // Top cap: triangle fan around center.
  const topCenter = positions.length / 3;
  positions.push(0, h, 0);
  normals.push(0, 1, 0);
  for (let seg = 0; seg <= radialSegments; seg++) {
    const angle = (seg * 2 * Math.PI) / radialSegments;
    positions.push(Math.cos(angle) * radius, h, Math.sin(angle) * radius);
    normals.push(0, 1, 0);
    if (seg > 0) {
      indices.push(topCenter, topCenter + seg, topCenter + seg + 1);
    }
  }

  // Bottom cap: triangle fan around center.
  const bottomCenter = positions.length / 3;
  positions.push(0, -h, 0);
  normals.push(0, -1, 0);
  for (let seg = 0; seg <= radialSegments; seg++) {
    const angle = (seg * 2 * Math.PI) / radialSegments;
    positions.push(Math.cos(angle) * radius, -h, Math.sin(angle) * radius);
    normals.push(0, -1, 0);
    if (seg > 0) {
      indices.push(bottomCenter, bottomCenter + seg + 1, bottomCenter + seg);
    }
  }

  return {
    positions: Float32Array.from(positions),
    normals: Float32Array.from(normals),
    indices: Uint16Array.from(indices),
  };
}

// ---------- shader sources ----------

const VERTEX_SHADER = `
  attribute vec3 aPosition;
  attribute vec3 aNormal;
  uniform mat4 uMVMatrix;
  uniform mat4 uPMatrix;
  uniform vec3 uColor;
  varying vec3 vNormal;
  varying vec3 vColor;
  void main(void) {
    gl_Position = uPMatrix * uMVMatrix * vec4(aPosition, 1.0);
    vNormal = normalize(mat3(uMVMatrix) * aNormal);
    vColor = uColor;
  }
`;

const FRAGMENT_SHADER = `
  precision mediump float;
  varying vec3 vNormal;
  varying vec3 vColor;
  uniform vec3 uLightDir;
  void main(void) {
    float diff = max(dot(normalize(vNormal), uLightDir), 0.0);
    vec3 lit = vColor * (0.35 + 0.65 * diff);
    gl_FragColor = vec4(lit, 1.0);
  }
`;

interface HandSkeleton3DProps {
  landmarks: Point3D[] | null;
  mirrored?: boolean;
  onContextLost?: () => void;
}

export function HandSkeleton3D({
  landmarks,
  mirrored = true,
  onContextLost,
}: HandSkeleton3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const glRef = useRef<WebGLRenderingContext | null>(null);
  const progRef = useRef<WebGLProgram | null>(null);
  const locRef = useRef<{
    uMV: WebGLUniformLocation | null;
    uP: WebGLUniformLocation | null;
    uColor: WebGLUniformLocation | null;
    uLight: WebGLUniformLocation | null;
    aPos: number;
    aNorm: number;
  } | null>(null);
  const geoRef = useRef<{ sphere: BufferedGeometry; cylinder: BufferedGeometry } | null>(null);
  const frameRef = useRef<number | null>(null);
  const mountedRef = useRef(false);
  const ctxLostRef = useRef(false);
  const landmarksRef = useRef<Point3D[] | null>(null);
  const orbitRef = useRef({
    az: 0.6,
    el: 0.5,
    dist: 1.9,
    dragging: false,
    lastX: 0,
    lastY: 0,
  });
  const [contextLost, setContextLost] = useState(false);

  // Keep the context-loss callback in a ref so `initGL` (and the effect that
  // owns the WebGL context) stays referentially stable even when the parent
  // passes an inline handler (which would otherwise re-init GL every render).
  const onContextLostRef = useRef(onContextLost);
  onContextLostRef.current = onContextLost;

  landmarksRef.current = landmarks;

  const initGL = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let gl = canvas.getContext(
      "webgl",
      { antialias: true, alpha: true, premultipliedAlpha: true },
    ) as WebGLRenderingContext | null;
    if (!gl) {
      gl = canvas.getContext("experimental-webgl") as WebGLRenderingContext | null;
    }
    if (!gl) {
      ctxLostRef.current = true;
      setContextLost(true);
      onContextLostRef.current?.();
      return;
    }
    glRef.current = gl;
    ctxLostRef.current = false;
    setContextLost(false);

    // Compile program
    const compile = (type: number, source: string): WebGLShader => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, source);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.error("Shader compile failed:", gl.getShaderInfoLog(sh));
        gl.deleteShader(sh);
        throw new Error("WebGL shader compile failed");
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.error("Program link failed:", gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      throw new Error("WebGL program link failed");
    }
    gl.useProgram(prog);
    progRef.current = prog;

    locRef.current = {
      uMV: gl.getUniformLocation(prog, "uMVMatrix"),
      uP: gl.getUniformLocation(prog, "uPMatrix"),
      uColor: gl.getUniformLocation(prog, "uColor"),
      uLight: gl.getUniformLocation(prog, "uLightDir"),
      aPos: gl.getAttribLocation(prog, "aPosition"),
      aNorm: gl.getAttribLocation(prog, "aNormal"),
    };

    // Geometry buffers (created once)
    const sphere = createSphere(1, 14, 28);
    const cylinder = createCylinder(1, 1, 12);

    const buf = (data: ArrayBufferView) => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return b;
    };
    const ibuf = (data: Uint16Array) => {
      const b = gl.createBuffer()!;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data, gl.STATIC_DRAW);
      return b;
    };

    geoRef.current = {
      sphere: {
        positions: buf(sphere.positions),
        normals: buf(sphere.normals),
        indices: ibuf(sphere.indices),
        count: sphere.indices.length,
      },
      cylinder: {
        positions: buf(cylinder.positions),
        normals: buf(cylinder.normals),
        indices: ibuf(cylinder.indices),
        count: cylinder.indices.length,
      },
    };

    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0.039, 0.051, 0.071, 1); // #0A0D12
  }, []);

  const resize = useCallback(() => {
    const gl = glRef.current;
    const canvas = canvasRef.current;
    if (!gl || !canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
  }, []);

  const draw = useCallback(() => {
    const gl = glRef.current;
    const prog = progRef.current;
    const loc = locRef.current;
    const geo = geoRef.current;
    if (!gl || !prog || !loc || !geo) return;
    resize();

    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(prog);

    const canvas = canvasRef.current!;
    const aspect = canvas.width / canvas.height || 1;
    const proj = m4Perspective((60 * Math.PI) / 180, aspect, 0.01, 10);

    const orb = orbitRef.current;
    // Orbit camera position.
    const cosEl = Math.cos(orb.el);
    const eye: [number, number, number] = [
      orb.dist * cosEl * Math.sin(orb.az),
      orb.dist * Math.sin(orb.el),
      orb.dist * cosEl * Math.cos(orb.az),
    ];
    const view = m4LookAt(eye, [0, 0, 0], [0, 1, 0]);

    const lightDir = normalize(vec3(0.5, 1, 0.5));
    gl.uniform3fv(loc.uLight, lightDir);

    const lm = landmarksRef.current;
    if (!lm || lm.length !== 21) {
      // Nothing to draw yet; still keep the camera alive.
      frameRef.current = requestAnimationFrame(animate);
      return;
    }

    // Mirrored: flip X so the reference hand matches the user's preferred hand.
    const pts = lm.map((p) => (mirrored ? { x: -p.x, y: p.y, z: p.z } : p));

    // Center the skeleton roughly on the wrist (landmark 0).
    const wrist = pts[WRIST_IDX];
    const centered: [number, number, number][] = pts.map((p) =>
      vec3(p.x - wrist.x, p.y - wrist.y, p.z - wrist.z)
    );

    const setColor = (c: [number, number, number]) =>
      gl.uniform3fv(loc.uColor, c);

    const drawGeo = (
      g: BufferedGeometry,
      model: Mat4,
      color: [number, number, number],
    ) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, g.positions);
      gl.enableVertexAttribArray(loc.aPos);
      gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, g.normals);
      gl.enableVertexAttribArray(loc.aNorm);
      gl.vertexAttribPointer(loc.aNorm, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.indices);

      const mv = m4Multiply(view, model);
      gl.uniformMatrix4fv(loc.uMV, false, mv);
      gl.uniformMatrix4fv(loc.uP, false, proj);
      setColor(color);
      gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, 0);
    };

    // Draw bones.
    setColor(BONE_COLOR);
    for (const [aIdx, bIdx] of HAND_CONNECTIONS) {
      const a = centered[aIdx];
      const b = centered[bIdx];
      const dir: [number, number, number] = vec3(
        b[0] - a[0],
        b[1] - a[1],
        b[2] - a[2]
      );
      const length = Math.sqrt(dir[0] * dir[0] + dir[1] * dir[1] + dir[2] * dir[2]);
      if (length < 1e-4) continue;
      const mid: [number, number, number] = vec3(
        (a[0] + b[0]) / 2,
        (a[1] + b[1]) / 2,
        (a[2] + b[2]) / 2
      );
      const rot = m4FromRotationBetween(
        vec3(0, 1, 0),
        vec3(dir[0] / length, dir[1] / length, dir[2] / length)
      );
      const scale = m4Scale(m4Identity(), vec3(BONE_RADIUS, length, BONE_RADIUS));
      const tr = m4Multiply(m4Translate(m4Identity(), mid), rot);
      const model = m4Multiply(tr, scale);
      drawGeo(geo.cylinder, model, BONE_COLOR);
    }

    // Draw joints.
    for (let i = 0; i < centered.length; i++) {
      const p = centered[i];
      const isTip = FINGERTIPS.has(i);
      const isWrist = i === WRIST_IDX;
      const r = isWrist ? WRIST_RADIUS : isTip ? TIP_RADIUS : JOINT_RADIUS;
      const model = m4Multiply(
        m4Translate(m4Identity(), p),
        m4Scale(m4Identity(), vec3(r, r, r))
      );
      const color = isWrist ? WRIST_COLOR : isTip ? TIP_COLOR : JOINT_COLOR;
      drawGeo(geo.sphere, model, color);
    }

    frameRef.current = requestAnimationFrame(animate);
  }, [resize]);

  let animateTs = 0;
  const animate = useCallback(
    (now: number) => {
      if (!mountedRef.current || ctxLostRef.current) return;
      const dt = animateTs ? now - animateTs : 0;
      animateTs = now;
      const orb = orbitRef.current;
      if (!orb.dragging) {
        orb.az += AUTO_ROTATE_SPEED * dt;
      }
      // Clamp elevation.
      const maxEl = (85 * Math.PI) / 180;
      orb.el = Math.min(maxEl, Math.max(-maxEl, orb.el));
      draw();
    },
    [draw],
  );

  // ---------- lifecycle ----------

  useEffect(() => {
    mountedRef.current = true;
    initGL();

    const canvas = canvasRef.current;
    if (!canvas) return;

    const onLost = (evt: Event) => {
      evt.preventDefault();
      ctxLostRef.current = true;
      setContextLost(true);
      onContextLostRef.current?.();
    };
    const onRestored = () => {
      ctxLostRef.current = false;
      setContextLost(false);
      initGL();
    };
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);

    const onPointerDown = (e: PointerEvent) => {
      orbitRef.current.dragging = true;
      orbitRef.current.lastX = e.clientX;
      orbitRef.current.lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      const orb = orbitRef.current;
      if (!orb.dragging) return;
      const dx = e.clientX - orb.lastX;
      const dy = e.clientY - orb.lastY;
      orb.lastX = e.clientX;
      orb.lastY = e.clientY;
      orb.az += dx * DRAG_SENSITIVITY;
      orb.el -= dy * DRAG_SENSITIVITY;
    };
    const onPointerUp = () => {
      orbitRef.current.dragging = false;
    };
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("pointerleave", onPointerUp);

    frameRef.current = requestAnimationFrame(animate);

    return () => {
      mountedRef.current = false;
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerUp);
      const gl = glRef.current;
      if (gl) {
        const prog = progRef.current;
        if (prog) gl.deleteProgram(prog);
        const geo = geoRef.current;
        if (geo) {
          const del = (b: WebGLBuffer | null) => b && gl.deleteBuffer(b);
          del(geo.sphere.positions);
          del(geo.sphere.normals);
          del(geo.sphere.indices);
          del(geo.cylinder.positions);
          del(geo.cylinder.normals);
          del(geo.cylinder.indices);
        }
        glRef.current = null;
      }
    };
  }, [initGL, draw, animate]);

  return (
    <div
      className="relative w-full h-full min-h-[240px] bg-[#0A0D12]"
      style={{ touchAction: "none" }}
    >
      <canvas
        ref={canvasRef}
        className="block w-full h-full"
        aria-label="3D hand skeleton"
      />
      {contextLost && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-2xl bg-[#0A0D12]/90 backdrop-blur">
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-orange-500/30 bg-orange-500/10">
            <span className="text-orange-400">⚠</span>
          </div>
          <p className="text-xs font-bold text-orange-400">
            WebGL context lost — falling back to 2D
          </p>
        </div>
      )}
    </div>
  );
}
