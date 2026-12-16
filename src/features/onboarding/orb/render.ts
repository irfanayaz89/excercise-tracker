'worklet';
// Runs on the UI thread (see OrbScene.tsx): every function here is a worklet.
import type { ExpoWebGLRenderingContext } from 'expo-gl';
import { ACC, INK, LIGHT_PALETTE, N, rotationRoll, type Scene } from './scene';
import { BOX_VS, DOT_FS, DOT_VS, GLOW_FS, LIGHT_FS, QUAD_VS, SPRITE_FS, SPRITE_VS } from './shaders';

type GL = ExpoWebGLRenderingContext;

function program(gl: GL, vs: string, fs: string, uniforms: string[]) {
  const mk = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    return s;
  };
  const p = gl.createProgram()!;
  gl.attachShader(p, mk(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'link');
  const U: Record<string, WebGLUniformLocation | null> = {};
  for (const n of uniforms) U[n] = gl.getUniformLocation(p, n);
  return { p, U };
}

const QUAD = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);

/**
 * The dots, their glow and the apps' threads, drawn into a transparent view the size of the
 * picture. Sizes are in screen points; `ratio` is pixels per point.
 */
export function createOrbRenderer(gl: GL, hookShapes: { phone: Float32Array; clock: Float32Array }, heldShape: Float32Array) {
  const dots = program(gl, DOT_VS, DOT_FS, [
    'u_res', 'u_dpr', 'u_c', 'u_R', 'u_t', 'u_spin', 'u_tilt', 'u_roll', 'u_scale', 'u_dim', 'u_w', 'u_wSl', 'u_days',
    'u_fill', 'u_rings', 'u_all', 'u_sweep', 'u_ap', 'u_focus', 'u_ink', 'u_acc', 'u_wB', 'u_bYaw', 'u_wH',
    'u_sO[0]', 'u_sX[0]', 'u_sY[0]', 'u_sZ[0]', 'u_bl', 'u_hk', 'u_hb', 'u_hYaw', 'u_pk', 'u_pYaw', 'u_wP',
  ]);
  const glow = program(gl, BOX_VS, GLOW_FS, ['u_box', 'u_res', 'u_dpr', 'u_c', 'u_R', 'u_glow', 'u_acc']);
  const spr = program(gl, SPRITE_VS, SPRITE_FS, ['u_res', 'u_dpr']);

  // Each dot's fixed place on the sphere.
  const base = new Float32Array(N * 4);
  const hash = (v: number) => {
    const s = Math.sin(v * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  for (let i = 0; i < N; i++) {
    base[i * 4] = (i * 0.6180339887) % 1;
    base[i * 4 + 1] = (i + 0.5) / N;
    base[i * 4 + 2] = hash(i + 1);
    base[i * 4 + 3] = hash(i * 1.37 + 9.1);
  }
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, base, gl.STATIC_DRAW);
  const qb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, qb);
  gl.bufferData(gl.ARRAY_BUFFER, QUAD, gl.STATIC_DRAW);
  // The body: each dot's mix (changes with the build, and for the floor, mat or bar's dots) and
  // its part and light (changes when the lit muscles do).
  const kbuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, kbuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(N * 4), gl.DYNAMIC_DRAW);
  const mbuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, mbuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(N * 4), gl.DYNAMIC_DRAW);
  // The first screen's phone and clock never change shape: uploaded once.
  const hpbuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, hpbuf);
  gl.bufferData(gl.ARRAY_BUFFER, hookShapes.phone, gl.STATIC_DRAW);
  const hcbuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, hcbuf);
  gl.bufferData(gl.ARRAY_BUFFER, hookShapes.clock, gl.STATIC_DRAW);
  const hhbuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, hhbuf);
  gl.bufferData(gl.ARRAY_BUFFER, heldShape, gl.STATIC_DRAW);
  const sbuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, sbuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(600 * 7), gl.DYNAMIC_DRAW);
  const aUv = gl.getAttribLocation(dots.p, 'a_uv');
  const aR = gl.getAttribLocation(dots.p, 'a_r');
  const aK = gl.getAttribLocation(dots.p, 'a_k');
  const aM = gl.getAttribLocation(dots.p, 'a_m');
  const aHP = gl.getAttribLocation(dots.p, 'a_hp');
  const aHC = gl.getAttribLocation(dots.p, 'a_hc');
  const aHH = gl.getAttribLocation(dots.p, 'a_hh');
  const aQ = gl.getAttribLocation(glow.p, 'a_q');
  const aP = gl.getAttribLocation(spr.p, 'a_p');
  const aS = gl.getAttribLocation(spr.p, 'a_s');
  const aC = gl.getAttribLocation(spr.p, 'a_c');
  const off = (...locs: number[]) => locs.forEach((l) => l >= 0 && gl.disableVertexAttribArray(l));

  return {
    draw(s: Scene, W: number, H: number, ratio: number, reduce: boolean) {
      const r = s.r;
      const x = r.x;
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      const cx = W / 2;
      const cy = x.cy * r.k;
      const R = x.R * r.k;

      // Glow.
      gl.useProgram(glow.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, qb);
      gl.enableVertexAttribArray(aQ);
      gl.vertexAttribPointer(aQ, 2, gl.FLOAT, false, 0, 0);
      // The glow is gone (under 0.2%) beyond 2.6 of its radii: shade only that box.
      const gr = R * 1.25 * 2.6;
      const clipX = (v: number) => Math.max(-1, Math.min(1, (v / W) * 2 - 1));
      const clipY = (v: number) => Math.max(-1, Math.min(1, 1 - (v / H) * 2));
      gl.uniform4f(glow.U.u_box, clipX(cx - gr), clipY(cy + gr), clipX(cx + gr), clipY(cy - gr));
      gl.uniform2f(glow.U.u_res, W, H);
      gl.uniform1f(glow.U.u_dpr, ratio);
      gl.uniform2f(glow.U.u_c, cx, cy);
      gl.uniform1f(glow.U.u_R, R * 1.25);
      gl.uniform1f(glow.U.u_glow, Math.min(1, x.glow * x.dim + r.hookFlash * 0.3 * x.wH));
      gl.uniform3f(glow.U.u_acc, ACC[0], ACC[1], ACC[2]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      off(aQ);

      // Threads from the apps, under the dots.
      if (r.spriteCount > 0) {
        gl.useProgram(spr.p);
        gl.bindBuffer(gl.ARRAY_BUFFER, sbuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, r.sprites.subarray(0, r.spriteCount * 7));
        gl.enableVertexAttribArray(aP);
        gl.vertexAttribPointer(aP, 2, gl.FLOAT, false, 28, 0);
        gl.enableVertexAttribArray(aS);
        gl.vertexAttribPointer(aS, 1, gl.FLOAT, false, 28, 8);
        gl.enableVertexAttribArray(aC);
        gl.vertexAttribPointer(aC, 4, gl.FLOAT, false, 28, 12);
        gl.uniform2f(spr.U.u_res, W, H);
        gl.uniform1f(spr.U.u_dpr, ratio);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArrays(gl.POINTS, 0, r.spriteCount);
        off(aP, aS, aC);
        gl.blendFunc(gl.ONE, gl.ONE);
      }

      // Dots: additive light.
      const U = dots.U;
      gl.useProgram(dots.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(aUv);
      gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 0);
      gl.enableVertexAttribArray(aR);
      gl.vertexAttribPointer(aR, 2, gl.FLOAT, false, 16, 8);
      const b = r.body;
      gl.bindBuffer(gl.ARRAY_BUFFER, kbuf);
      if (b.coefDirty) {
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.coef);
        b.coefDirty = false;
        b.propDirty = false;
      } else if (b.propDirty) {
        gl.bufferSubData(gl.ARRAY_BUFFER, b.propStart * 16, b.coef.subarray(b.propStart * 4));
        b.propDirty = false;
      }
      gl.enableVertexAttribArray(aK);
      gl.vertexAttribPointer(aK, 4, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, mbuf);
      if (b.metaDirty) {
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.meta);
        b.metaDirty = false;
      }
      gl.enableVertexAttribArray(aM);
      gl.vertexAttribPointer(aM, 4, gl.FLOAT, false, 0, 0);
      gl.uniform3fv(U['u_sO[0]'], b.O);
      gl.uniform3fv(U['u_sX[0]'], b.X);
      gl.uniform3fv(U['u_sY[0]'], b.Y);
      gl.uniform3fv(U['u_sZ[0]'], b.Z);
      gl.uniform4f(U.u_bl, b.lit[0], b.lit[1], b.lit[2], b.lit[3]);
      gl.bindBuffer(gl.ARRAY_BUFFER, hpbuf);
      gl.enableVertexAttribArray(aHP);
      gl.vertexAttribPointer(aHP, 4, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, hcbuf);
      gl.enableVertexAttribArray(aHC);
      gl.vertexAttribPointer(aHC, 4, gl.FLOAT, false, 0, 0);
      const h = r.hook;
      gl.uniform4f(U.u_hk, h.u[0], h.u[1], h.u[2], h.u[3]);
      gl.uniform4f(U.u_hb, h.beads[0], h.beads[1], h.beads[2], h.beads[3]);
      gl.uniform1f(U.u_hYaw, h.yaw);
      gl.bindBuffer(gl.ARRAY_BUFFER, hhbuf);
      gl.enableVertexAttribArray(aHH);
      gl.vertexAttribPointer(aHH, 4, gl.FLOAT, false, 0, 0);
      const hd = r.held;
      gl.uniform4f(U.u_pk, hd.u[0], hd.u[1], hd.u[2], hd.u[3]);
      gl.uniform1f(U.u_pYaw, hd.yaw);
      gl.uniform1f(U.u_wP, x.wP);
      gl.uniform2f(U.u_res, W, H);
      gl.uniform1f(U.u_dpr, ratio);
      gl.uniform2f(U.u_c, cx, cy);
      gl.uniform1f(U.u_R, R);
      gl.uniform1f(U.u_t, r.clock);
      gl.uniform1f(U.u_spin, r.spin);
      gl.uniform1f(U.u_tilt, x.tilt);
      gl.uniform1f(U.u_roll, rotationRoll(x.rollOn, r.clock, reduce));
      gl.uniform1f(U.u_scale, 1);
      gl.uniform1f(U.u_dim, x.dim);
      gl.uniform4f(U.u_w, x.wS, x.wR, x.wL, 0);
      gl.uniform1f(U.u_wSl, x.wSl);
      gl.uniform2f(U.u_days, x.days, x.daysOn);
      gl.uniform2f(U.u_fill, x.level, x.fillOn);
      gl.uniform3f(U.u_rings, x.rings, x.mark, x.markOn);
      gl.uniform1f(U.u_all, x.all);
      gl.uniform2f(U.u_sweep, r.sweepY, x.sweepOn);
      gl.uniform1f(U.u_focus, x.focus);
      gl.uniform1f(U.u_ap, x.ap + (reduce ? 0 : 0.035 * Math.sin(r.clock * 0.8)));
      gl.uniform3f(U.u_ink, INK[0], INK[1], INK[2]);
      gl.uniform3f(U.u_acc, ACC[0], ACC[1], ACC[2]);
      gl.uniform1f(U.u_wB, x.wB);
      gl.uniform1f(U.u_bYaw, r.bodyYaw);
      gl.uniform1f(U.u_wH, x.wH);
      gl.drawArrays(gl.POINTS, 0, N);
      off(aUv, aR, aK, aM, aHP, aHC, aHH);
      gl.flush();
      gl.endFrameEXP();
    },
  };
}

/** What the light field reads from a scene: its settings, the clock and how far it has drifted. */
export type LightState = { r: Pick<Scene['r'], 'light' | 'clock' | 'lightPhase'> };

/** The Living light field, drawn small and scaled up by its view (it is soft, so this costs nothing to the eye). */
export function createLightRenderer(gl: GL) {
  const names = ['uRes', 'uT', 'uPhase', 'uDark', 'uEnergy', 'uGlow', 'uGlowY', 'uGlowW', 'uSharp', 'uHor', 'uLine', 'uDawn', 'uCool', 'uC0', 'uC1', 'uC2', 'uC3'];
  const pr = program(gl, QUAD_VS, LIGHT_FS, names);
  const qb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, qb);
  gl.bufferData(gl.ARRAY_BUFFER, QUAD, gl.STATIC_DRAW);
  const aL = gl.getAttribLocation(pr.p, 'a_q');
  return {
    gl,
    draw(s: LightState) {
      const r = s.r;
      const L = r.light;
      const U = pr.U;
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      gl.viewport(0, 0, w, h);
      gl.useProgram(pr.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, qb);
      gl.enableVertexAttribArray(aL);
      gl.vertexAttribPointer(aL, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(U.uRes, w, h);
      gl.uniform1f(U.uT, r.clock);
      gl.uniform1f(U.uPhase, r.lightPhase);
      gl.uniform1f(U.uDark, L.dark);
      gl.uniform1f(U.uEnergy, L.energy);
      gl.uniform1f(U.uGlow, L.glow);
      gl.uniform1f(U.uGlowY, L.glowY);
      gl.uniform1f(U.uGlowW, L.glowW);
      gl.uniform1f(U.uSharp, L.sharp);
      gl.uniform1f(U.uHor, L.hor);
      gl.uniform1f(U.uLine, L.line);
      gl.uniform1f(U.uDawn, L.dawn);
      gl.uniform1f(U.uCool, L.cool);
      const P = LIGHT_PALETTE;
      gl.uniform3f(U.uC0, P[0][0], P[0][1], P[0][2]);
      gl.uniform3f(U.uC1, P[1][0], P[1][1], P[1][2]);
      gl.uniform3f(U.uC2, P[2][0], P[2][1], P[2][2]);
      gl.uniform3f(U.uC3, P[3][0], P[3][1], P[3][2]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(aL);
      gl.flush();
      gl.endFrameEXP();
    },
  };
}
