export function createWebGLScenes({ runWebGLShader }, fallbacks) {
  // =========================================================
  // 1. BAYER 8x8 DITHER WAVE SHADER (WEBGL) [dither]
  // =========================================================
  function sceneBayerDitherShader() {
    const frag = `
      float bayer8(vec2 p) {
        vec2 P = mod(floor(p), 8.0);
        float idx = 0.0;
        float scale = 32.0;
        for (int i = 0; i < 3; i++) {
          vec2 bit = mod(floor(P / exp2(float(2 - i))), 2.0);
          float m = bit.x * 2.0 + bit.y * 3.0;
          if (m >= 4.0) m -= 4.0;
          idx += m * scale;
          scale *= 0.25;
        }
        return idx / 64.0;
      }

      void main() {
        float pixelSize = 3.0;
        vec2 coord = floor(gl_FragCoord.xy / pixelSize);
        float minDim = min(u_res.x, u_res.y);
        vec2 p = (coord * pixelSize * 2.0 - u_res.xy) / minDim;
        vec2 m = (u_mouse.xy * 2.0 - u_res.xy) / minDim;

        float dMouse = length(p - m);
        float mouseGlow = exp(-dMouse * 2.8) * (0.45 + u_mouse.z * 0.45);
        float ripple = sin(dMouse * 14.0 - u_time * 6.0) * exp(-dMouse * 2.2) * (0.18 + u_pulse * 0.35);

        float t = u_time * 0.35 + u_seed;
        float wave =
          sin(p.x * 2.6 + t) * 0.35 +
          cos(p.y * 2.4 - t * 0.8) * 0.35 +
          sin(length(p) * 3.8 - t * 1.1) * 0.30;

        float lum = clamp((wave + 1.05) * 0.46 + mouseGlow + ripple, 0.0, 1.0);
        float threshold = bayer8(coord);
        float dithered = step(threshold, lum);

        vec3 col = mix(u_bg, u_fg, dithered);
        gl_FragColor = vec4(col, 1.0);
      }
    `;
    runWebGLShader(frag, fallbacks.sceneDotGridPulse);
  }

  // =========================================================
  // 2. OPTICAL CAUSTICS SHADER (WEBGL) [caustics]
  // =========================================================
  function sceneOpticalCausticsShader() {
    const frag = `
      void main() {
        float minDim = min(u_res.x, u_res.y);
        vec2 p = (gl_FragCoord.xy * 2.0 - u_res.xy) / minDim;
        vec2 m = (u_mouse.xy * 2.0 - u_res.xy) / minDim;
        float t = u_time * 0.22 + u_seed;

        vec2 diff = p - m;
        float d = length(diff);
        vec2 lens = diff * exp(-d * 2.4) * (0.65 + u_mouse.z * 0.65 + u_pulse * 0.5);

        vec2 uv = (p - lens) * 2.1;
        float c = 0.0;
        for (int i = 0; i < 4; i++) {
          float fi = float(i) + 1.0;
          uv += vec2(
            sin(uv.y * 1.4 + t * 0.7 + fi),
            cos(uv.x * 1.4 - t * 0.6 + fi * 1.3)
          ) * 0.45;
          c += abs(sin(uv.x + uv.y + t * 0.5));
        }

        float caustic = pow(max(0.0, 1.05 - c * 0.27), 3.0);
        float halo = exp(-d * 3.5) * 0.25 * u_mouse.z;
        vec3 col = mix(u_bg, u_fg, clamp(caustic * 0.95 + halo, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `;
    runWebGLShader(frag, fallbacks.sceneThreads);
  }

  // =========================================================
  // 5. LIQUID SILK / AURORA SHADER (WEBGL) [aurora]
  // =========================================================
  function sceneLiquidAuroraShader() {
    const frag = `
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(cos(0.5), sin(0.5), -sin(0.5), cos(0.5));
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p = rot * p * 2.02 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        float minDim = min(u_res.x, u_res.y);
        vec2 p = (gl_FragCoord.xy * 2.0 - u_res.xy) / minDim;
        vec2 m = (u_mouse.xy * 2.0 - u_res.xy) / minDim;
        float t = u_time * 0.14 + u_seed;

        vec2 toMouse = p - m;
        float dMouse = length(toMouse);
        vec2 swirl = vec2(-toMouse.y, toMouse.x) * exp(-dMouse * 2.2) * (0.45 + u_mouse.z * 0.55 + u_pulse * 0.5);
        vec2 uv = p + swirl;

        vec2 q = vec2(
          fbm(uv * 1.3 + vec2(0.0, t * 0.4)),
          fbm(uv * 1.3 + vec2(5.2, -t * 0.3))
        );

        vec2 r = vec2(
          fbm(uv * 1.8 + 2.4 * q + vec2(1.7, 9.2) + 0.15 * t),
          fbm(uv * 1.8 + 2.4 * q + vec2(8.3, 2.8) - 0.12 * t)
        );

        float f = fbm(uv * 1.5 + 2.2 * r);

        float ribbon = smoothstep(0.30, 0.82, f);
        float ridge = pow(max(0.0, 1.0 - abs(f - 0.55) * 5.0), 2.0);
        float cursorGlow = exp(-dMouse * 3.0) * 0.25 * u_mouse.z;

        vec3 col = mix(u_bg, u_mid, ribbon);
        col = mix(col, u_fg, clamp(ridge * 0.8 + cursorGlow, 0.0, 1.0));

        float grain = (hash(gl_FragCoord.xy + fract(u_time) * 100.0) - 0.5) * 0.018;
        col += grain;

        gl_FragColor = vec4(col, 1.0);
      }
    `;
    runWebGLShader(frag, fallbacks.sceneThreads);
  }

  // =========================================================
  // 6. VORTEX / SWIRL SHADER (WEBGL) [vortex]
  // =========================================================
  function sceneVortexSwirlShader() {
    const frag = `
      void main() {
        float minDim = min(u_res.x, u_res.y);
        vec2 uv = (gl_FragCoord.xy * 2.0 - u_res.xy) / minDim;
        vec2 m = (u_mouse.xy * 2.0 - u_res.xy) / minDim;
        float t = u_time * 0.22 + u_seed;

        vec2 center = mix(vec2(0.0), m, 0.45 * u_mouse.z);
        vec2 rel = uv - center;
        float r = length(rel);
        float a = atan(rel.y, rel.x);

        float swirl = (2.6 + u_pulse * 1.6) * exp(-r * 0.82);
        a += swirl + sin(r * 3.5 - t) * 0.35 + t * 0.25;

        vec2 warped = vec2(cos(a), sin(a)) * r;
        float pattern = sin(warped.x * 5.0 + sin(warped.y * 5.0 + t)) *
                        cos(warped.y * 5.0 - sin(warped.x * 4.0 - t * 0.8));

        float contour = smoothstep(0.02, 0.20, abs(pattern));
        float line = 1.0 - contour;
        float radialFade = smoothstep(1.75, 0.12, r);

        vec3 col = mix(u_bg, u_fg, line * radialFade * 0.9);
        gl_FragColor = vec4(col, 1.0);
      }
    `;
    runWebGLShader(frag, fallbacks.sceneDotGridPulse);
  }

  // =========================================================
  // 15. GRAVITATIONAL LENS / BLACK HOLE (WEBGL) [blackhole]
  // =========================================================
  function sceneBlackHoleShader() {
    const frag = `
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
        vec2 m = (u_mouse.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
        vec2 center = m * 0.22 * u_mouse.z;
        vec2 p = uv - center;

        float r = length(p);

        // Gravitational lensing warp
        float rs = 0.165 + 0.015 * sin(u_time * 0.7 + u_seed);
        float warp = rs / max(r, 0.001);
        vec2 lensed = p * (1.0 + 0.48 * warp * warp);

        // Tilted accretion disk plane (seam-free periodic swirl)
        float tilt = 0.38 + (m.y * 0.18) * u_mouse.z;
        vec2 diskP = vec2(lensed.x, lensed.y / max(0.22, tilt));
        float dr = length(diskP);
        float dAng = dr > 0.0001 ? atan(diskP.y, diskP.x) : 0.0;

        float swirl = dAng + 3.2 / (dr + 0.18) - u_time * (0.85 + 0.35 * u_mouse.z);
        float bands = fbm(vec2(dr * 8.0 - u_time * 0.35 + cos(swirl) * 1.3, sin(swirl) * 1.3 + u_seed));
        float ringMask = smoothstep(0.18, 0.28, dr) * smoothstep(0.95, 0.32, dr);
        float doppler = 0.65 + 0.35 * cos(dAng + 0.6);
        float disk = ringMask * (0.35 + 0.85 * bands) * doppler;

        // Photon sphere & lensed halo
        float photonRing = exp(-abs(r - rs * 1.18) * 34.0) * 1.15;
        float halo = exp(-max(0.0, r - rs) * 4.5) * 0.35;

        // Background lensed stars
        vec2 starUv = lensed * 14.0 + vec2(u_time * 0.04, -u_time * 0.02);
        vec2 sid = floor(starUv);
        vec2 sf = fract(starUv) - 0.5;
        float sh = hash(sid + u_seed);
        float star = step(0.92, sh) * smoothstep(0.18, 0.01, length(sf)) * smoothstep(rs, rs + 0.25, r);

        // Click pulse shockwave
        float pulseRing = exp(-abs(r - (1.0 - u_pulse) * 1.2) * 28.0) * u_pulse * 0.8;

        float lum = clamp(disk * 0.85 + photonRing + halo + star * 0.7 + pulseRing, 0.0, 1.0);

        // Event horizon core
        float horizon = smoothstep(rs * 0.96, rs * 1.03, r);
        vec3 col = mix(u_bg, u_mid, smoothstep(0.0, 0.45, lum));
        col = mix(col, u_fg, smoothstep(0.35, 1.0, lum));
        col = mix(u_bg * 0.85, col, horizon);

        gl_FragColor = vec4(col, 1.0);
      }
    `;
    runWebGLShader(frag, fallbacks.sceneDeepStarfield);
  }

  // =========================================================
  // 16. MORPHING JULIA ORBIT-TRAP (WEBGL) [julia]
  // =========================================================
  function sceneJuliaFractalShader() {
    const frag = `
      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
        vec2 m = (u_mouse.xy - 0.5 * u_res) / min(u_res.x, u_res.y);

        float t = u_time * 0.22 + u_seed;
        float zoom = 1.45 - 0.15 * sin(t * 0.6);
        vec2 z = uv * zoom;

        // Orbiting Julia constant steered gently by pointer
        vec2 c = vec2(
          -0.745 + 0.14 * cos(t) + m.x * 0.16 * u_mouse.z,
          0.186 + 0.14 * sin(t * 1.27) + m.y * 0.16 * u_mouse.z
        );

        float trapMin = 1e5;
        float iter = 0.0;
        const float MAX_IT = 44.0;

        for (int i = 0; i < 44; i++) {
          z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
          float d = dot(z, z);
          float crossTrap = min(abs(z.x), abs(z.y));
          trapMin = min(trapMin, crossTrap + 0.12 * sqrt(d));
          if (d > 16.0) break;
          iter += 1.0;
        }

        float smoothIt = iter / MAX_IT;
        float contour = abs(sin(trapMin * 18.0 - u_time * 1.2));
        float filament = exp(-trapMin * 5.5);

        float r = length(uv);
        float pulseWave = exp(-abs(r - (1.0 - u_pulse) * 1.1) * 24.0) * u_pulse * 0.55;

        float val = clamp(filament * 0.72 + (1.0 - smoothIt) * 0.28 + (1.0 - contour) * 0.18 + pulseWave, 0.0, 1.0);
        vec3 col = mix(u_bg, u_mid, smoothstep(0.05, 0.5, val));
        col = mix(col, u_fg, smoothstep(0.45, 0.98, val));

        gl_FragColor = vec4(col, 1.0);
      }
    `;
    runWebGLShader(frag, fallbacks.sceneDotGridPulse);
  }

  // =========================================================
  // 21. VORONOI CRYSTAL CELLS (WEBGL) [voronoi]
  // =========================================================
  function sceneVoronoiCrystalShader() {
    const frag = `
      vec2 hash2(vec2 p) {
        p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
        return fract(sin(p) * 43758.5453);
      }

      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
        vec2 m = (u_mouse.xy - 0.5 * u_res) / min(u_res.x, u_res.y);

        vec2 diff = uv - m;
        float md = length(diff);
        vec2 dir = md > 0.0001 ? diff / md : vec2(0.0);
        vec2 warped = uv + dir * exp(-md * 4.0) * 0.14 * u_mouse.z;
        vec2 p = warped * 4.5 + vec2(u_time * 0.06, -u_time * 0.04);

        vec2 ip = floor(p);
        vec2 fp = fract(p);

        float d1 = 8.0;
        float d2 = 8.0;
        vec2 bestOffset = vec2(0.0);

        for (int y = -1; y <= 1; y++) {
          for (int x = -1; x <= 1; x++) {
            vec2 g = vec2(float(x), float(y));
            vec2 o = hash2(ip + g + u_seed);
            // Keep jitter <= 0.29 so nearest points never fall outside 3x3 neighborhood
            o = 0.5 + 0.29 * sin(u_time * 0.65 + 6.2831 * o);
            vec2 r = g + o - fp;
            float d = dot(r, r);
            if (d < d1) {
              d2 = d1;
              d1 = d;
              bestOffset = r;
            } else if (d < d2) {
              d2 = d;
            }
          }
        }

        float edgeDist = sqrt(d2) - sqrt(d1);
        float edge = 1.0 - smoothstep(0.015, 0.09, edgeDist);
        float bLen = length(bestOffset);
        vec2 bNorm = bLen > 0.0001 ? bestOffset / bLen : vec2(0.707, 0.707);
        float facet = 0.5 + 0.5 * dot(bNorm, vec2(0.707, 0.707));
        float pulseRing = exp(-abs(md - (1.0 - u_pulse) * 1.1) * 26.0) * u_pulse * 0.7;

        float lum = clamp(edge * 0.85 + facet * 0.22 + pulseRing, 0.0, 1.0);
        vec3 col = mix(u_bg, u_mid, smoothstep(0.0, 0.5, lum));
        col = mix(col, u_fg, smoothstep(0.45, 1.0, lum));

        gl_FragColor = vec4(col, 1.0);
      }
    `;
    runWebGLShader(frag, fallbacks.sceneCellularMembrane);
  }

  // =========================================================
  // 22. INFINITE GEOMETRIC TUNNEL (WEBGL) [tunnel]
  // =========================================================
  function sceneHyperTunnelShader() {
    const frag = `
      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
        vec2 m = (u_mouse.xy - 0.5 * u_res) / min(u_res.x, u_res.y);

        vec2 look = m * 0.45 * u_mouse.z;
        vec2 p = uv - look;

        float r = max(length(p), 0.001);
        float a = atan(p.y, p.x);

        // Twist & perspective depth
        float z = 0.65 / r;
        float twist = a + 0.35 * sin(z * 0.45 - u_time * 0.6 + u_seed) + u_time * 0.12;

        // Octagonal ribbing + longitudinal rails
        float rings = abs(fract(z * 1.2 - u_time * 1.4) - 0.5);
        float rails = abs(fract(twist * 8.0 / 6.2831853) - 0.5);

        float ringLine = smoothstep(0.08, 0.015, rings);
        float railLine = smoothstep(0.07, 0.012, rails);
        float grid = max(ringLine, railLine * 0.75);

        // Depth fog & click pulse wave down tunnel
        float fog = smoothstep(0.04, 0.55, r);
        float pulseWave = exp(-abs(fract(z * 0.25) - (1.0 - u_pulse)) * 18.0) * u_pulse * 0.9;

        float lum = clamp((grid * 0.8 + pulseWave) * fog, 0.0, 1.0);
        vec3 col = mix(u_bg, u_mid, smoothstep(0.0, 0.45, lum));
        col = mix(col, u_fg, smoothstep(0.4, 0.95, lum));

        gl_FragColor = vec4(col, 1.0);
      }
    `;
    runWebGLShader(frag, fallbacks.sceneDeepStarfield);
  }

  // =========================================================
  // 27. RAYMARCHED 3D MONOLITH LATTICE (WEBGL) [raymarch]
  // =========================================================
  function sceneRaymarchSDFShader() {
    const frag = `
      float map(vec3 p) {
        // Subtle twist along Z around the open center corridor
        p.xy *= rot(p.z * 0.045 + sin(u_time * 0.25) * 0.2);

        // Shift X/Y by 2.0 so (0, 0) sits in the open gap between monoliths
        vec3 q = mod(p + vec3(0.0, 0.0, 2.0), 4.0) - 2.0;

        // Hollowed monolith frame (cross-cut cube)
        float outer = sdBox(q, vec3(0.72));
        float cutX = sdBox(q, vec3(1.2, 0.44, 0.44));
        float cutY = sdBox(q, vec3(0.44, 1.2, 0.44));
        float cutZ = sdBox(q, vec3(0.44, 0.44, 1.2));
        float frame = max(outer, -min(cutX, min(cutY, cutZ)));

        // Floating inner octahedron core
        vec3 c = q;
        c.xz *= rot(u_time * 0.8 + p.z * 0.2);
        c.xy *= rot(u_time * 0.5);
        float oct = (abs(c.x) + abs(c.y) + abs(c.z) - 0.38) * 0.57735;

        float d = min(frame, oct);
        // Carve a guaranteed clear corridor around the camera path
        return max(d, 0.72 - length(p.xy));
      }

      vec3 calcNormal(vec3 p) {
        vec2 e = vec2(0.006, 0.0);
        return normalize(vec3(
          map(p + e.xyy) - map(p - e.xyy),
          map(p + e.yxy) - map(p - e.yxy),
          map(p + e.yyx) - map(p - e.yyx)
        ));
      }

      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
        vec2 m = (u_mouse.xy - 0.5 * u_res) / min(u_res.x, u_res.y);

        // Flythrough strictly along the open center corridor
        vec3 ro = vec3(
          sin(u_time * 0.35) * 0.25,
          cos(u_time * 0.28) * 0.25,
          u_time * 1.9 + u_seed
        );
        vec3 rd = normalize(vec3(uv, 1.15));
        rd.xy *= rot(sin(u_time * 0.22) * 0.25);
        rd.xz *= rot(m.x * 0.75 * u_mouse.z + sin(u_time * 0.18) * 0.22);
        rd.yz *= rot(m.y * 0.55 * u_mouse.z + cos(u_time * 0.21) * 0.14);

        float t = 0.0;
        float hit = 0.0;
        float steps = 0.0;
        for (int i = 0; i < 56; i++) {
          vec3 p = ro + rd * t;
          float d = map(p);
          steps = float(i);
          if (d < 0.005) {
            hit = 1.0;
            break;
          }
          if (t > 20.0) break;
          t += d * 0.85;
        }

        float lum = 0.0;
        if (hit > 0.5) {
          vec3 p = ro + rd * t;
          vec3 n = calcNormal(p);

          // Crisp surface grid contour lines (faded with distance to prevent aliasing)
          vec3 g = abs(fract(p * 2.5 - 0.5) - 0.5) / (0.045 + t * 0.025);
          float wire = 1.0 - min(min(g.x, g.y), min(g.y, g.z));
          wire = smoothstep(0.15, 0.85, wire) * exp(-t * 0.22);

          float diff = max(0.0, dot(n, normalize(vec3(0.6, 0.8, -0.5))));
          float rim = pow(max(0.0001, 1.0 - max(0.0, dot(n, -rd))), 2.5);
          float ao = 1.0 - steps / 56.0;
          float fog = exp(-t * 0.13);
          float pulseWave = exp(-abs(fract(t * 0.12) - (1.0 - u_pulse)) * 18.0) * u_pulse * 0.9;

          lum = clamp((diff * 0.35 + rim * 0.55 + wire * 0.42 + pulseWave) * ao * fog, 0.0, 1.0);
        } else {
          // Subtle step-glow silhouette around edges
          lum = clamp((steps / 56.0) * 0.28, 0.0, 1.0);
        }

        vec3 col = mix(u_bg, u_mid, smoothstep(0.0, 0.45, lum));
        col = mix(col, u_fg, smoothstep(0.42, 0.98, lum));
        gl_FragColor = vec4(col, 1.0);
      }
    `;
    runWebGLShader(frag, fallbacks.sceneIsometricCubeWave);
  }

  // =========================================================
  // 28. TURING REACTION STRIPES (WEBGL) [turing]
  // =========================================================
  function sceneTuringReactionShader() {
    const frag = `
      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
        vec2 m = (u_mouse.xy - 0.5 * u_res) / min(u_res.x, u_res.y);

        vec2 diff = uv - m;
        float md = length(diff);
        vec2 dir = md > 0.0001 ? diff / md : vec2(0.0);
        vec2 p = uv * 5.0 + vec2(u_seed * 0.1);
        p += dir * exp(-md * 3.5) * 0.55 * u_mouse.z;

        float t = u_time * 0.25;
        float n1 = noise(p + vec2(sin(t), cos(t * 0.8)));
        float n2 = noise(p * 2.1 - vec2(cos(t * 1.1), sin(t * 0.6)));
        float warp = n1 * 3.2 + n2 * 1.8;

        float stripes = sin(p.x * 2.2 + warp * 2.6 + t * 1.4) * cos(p.y * 2.2 - warp * 2.1 - t);
        float ridge = smoothstep(-0.18, 0.18, stripes);
        float edge = 1.0 - abs(stripes);
        float pulseRing = exp(-abs(md - (1.0 - u_pulse) * 1.15) * 24.0) * u_pulse * 0.7;

        float lum = clamp(ridge * 0.42 + pow(max(0.0001, edge), 4.0) * 0.65 + pulseRing, 0.0, 1.0);
        vec3 col = mix(u_bg, u_mid, smoothstep(0.05, 0.55, lum));
        col = mix(col, u_fg, smoothstep(0.5, 1.0, lum));
        gl_FragColor = vec4(col, 1.0);
      }
    `;
    runWebGLShader(frag, fallbacks.sceneCellularMembrane);
  }

  // =========================================================
  // 29. SACRED GEOMETRY KALEIDOSCOPE (WEBGL) [kaleido]
  // =========================================================
  function sceneKaleidoscopeShader() {
    const frag = `
      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
        vec2 m = (u_mouse.xy - 0.5 * u_res) / min(u_res.x, u_res.y);

        float r0 = length(uv);
        float t = u_time * 0.32 + u_seed;

        // 8-fold polar mirror symmetry
        float a = atan(uv.y, uv.x) + t * 0.25;
        float seg = 6.2831853 / 8.0;
        a = mod(a, seg);
        a = abs(a - seg * 0.5);
        vec2 p = vec2(cos(a), sin(a)) * r0;

        float glow = 0.0;
        for (int i = 0; i < 4; i++) {
          float fi = float(i);
          p = abs(p) - vec2(0.28 + 0.08 * sin(t * 0.7 + fi), 0.18 + m.x * 0.14 * u_mouse.z);
          p *= rot(t * 0.45 + fi * 0.8 + m.y * 0.35 * u_mouse.z);
          float d = min(abs(p.x), abs(p.y));
          float ring = abs(length(p) - 0.22);
          glow += exp(-d * 26.0) * 0.42 + exp(-ring * 32.0) * 0.32;
        }

        float pulseWave = exp(-abs(r0 - (1.0 - u_pulse) * 1.15) * 24.0) * u_pulse * 0.85;
        float lum = clamp(glow * 0.68 + pulseWave, 0.0, 1.0);

        vec3 col = mix(u_bg, u_mid, smoothstep(0.05, 0.48, lum));
        col = mix(col, u_fg, smoothstep(0.45, 0.98, lum));
        gl_FragColor = vec4(col, 1.0);
      }
    `;
    runWebGLShader(frag, fallbacks.sceneInterferenceRibbons);
  }

  // =========================================================
  // 33. ACOUSTIC CHLADNI NODAL PLATES (WEBGL) [chladni]
  // =========================================================
  function sceneChladniPlatesShader() {
    const frag = `
      float chladni(vec2 p, float n, float m) {
        const float PI = 3.14159265;
        return cos(n * PI * p.x) * cos(m * PI * p.y) - cos(m * PI * p.x) * cos(n * PI * p.y);
      }

      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
        vec2 m = (u_mouse.xy - 0.5 * u_res) / min(u_res.x, u_res.y);

        float t = u_time * 0.28 + u_seed;
        float n1 = 3.0 + 2.0 * sin(t * 0.7);
        float m1 = 5.0 + 2.5 * cos(t * 0.53);
        float n2 = 4.0 + 2.5 * cos(t * 0.61);
        float m2 = 7.0 + 2.0 * sin(t * 0.43);

        vec2 p = uv * (1.05 + m.y * 0.25 * u_mouse.z);
        float blend = 0.5 + 0.5 * sin(t * 0.4);
        float val = mix(chladni(p, n1, m1), chladni(p, n2, m2), blend);

        // Sand grain shimmer along nodal lines (where val ~ 0)
        float grain = hash(floor(gl_FragCoord.xy * 0.6) + floor(u_time * 8.0) * 0.01);
        float node = exp(-abs(val) * 11.0);
        float crisp = exp(-abs(val) * 32.0);

        float r = length(uv - m);
        float pulseRing = exp(-abs(r - (1.0 - u_pulse) * 1.15) * 26.0) * u_pulse * 0.75;

        float lum = clamp(node * (0.45 + 0.45 * grain) + crisp * 0.65 + pulseRing, 0.0, 1.0);
        vec3 col = mix(u_bg, u_mid, smoothstep(0.05, 0.5, lum));
        col = mix(col, u_fg, smoothstep(0.45, 0.96, lum));
        gl_FragColor = vec4(col, 1.0);
      }
    `;
    runWebGLShader(frag, fallbacks.sceneInterferenceRibbons);
  }

  // =========================================================
  // 34. ENDLESS BACKROOMS CORRIDORS (WEBGL) [backrooms]
  // =========================================================
  function sceneBackroomsWalkShader() {
    const frag = `
      float map(vec3 p) {
        float floorDist = p.y + 1.25;
        float ceilDist = 1.25 - p.y;
        float roomPlanes = min(floorDist, ceilDist);

        vec2 cellId = floor(p.xz / 4.0);
        vec2 qxz = mod(p.xz, 4.0) - 2.0;
        float h = hash(cellId + floor(u_seed));

        float structure = 10.0;
        if (h <= 0.78) {
          float pillar = sdBox(vec3(qxz.x, p.y, qxz.y), vec3(1.18, 1.35, 1.18));

          if (h > 0.45) {
            float doorZ = sdBox(vec3(qxz.x, p.y + 0.18, qxz.y), vec3(0.58, 1.0, 1.35));
            pillar = max(pillar, -doorZ);
          } else if (h > 0.22) {
            float doorX = sdBox(vec3(qxz.x, p.y + 0.18, qxz.y), vec3(1.35, 1.0, 0.58));
            pillar = max(pillar, -doorX);
          }
          structure = pillar;
        }

        float tPath = p.z / 1.45;
        tPath = (p.z - cos(tPath * 0.33 + u_seed) * 2.2) / 1.45;
        vec2 pathPos = vec2(
          sin(tPath * 0.27 + u_seed) * 3.8 + sin(tPath * 0.61) * 1.4,
          tPath * 1.45 + cos(tPath * 0.33 + u_seed) * 2.2
        );
        structure = max(structure, 1.05 - length(p.xz - pathPos));

        return min(roomPlanes, structure);
      }

      vec2 getPathXZ(float t) {
        return vec2(
          sin(t * 0.27 + u_seed) * 3.8 + sin(t * 0.61) * 1.4,
          t * 1.45 + cos(t * 0.33 + u_seed) * 2.2
        );
      }

      vec3 calcNormal(vec3 p) {
        vec2 e = vec2(0.005, 0.0);
        return normalize(vec3(
          map(p + e.xyy) - map(p - e.xyy),
          map(p + e.yxy) - map(p - e.yxy),
          map(p + e.yyx) - map(p - e.yyx)
        ));
      }

      void main() {
        vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);

        vec2 posXZ = getPathXZ(u_time);
        vec2 dir = normalize(getPathXZ(u_time + 0.12) - getPathXZ(u_time - 0.12));
        float glance = sin(u_time * 0.43) * 0.26;
        float baseYaw = atan(-dir.x, dir.y) + glance;

        float bob = sin(u_time * 6.8) * 0.018;
        float shakeX = sin(u_time * 11.7) * 0.0025 + sin(u_time * 23.3) * 0.0012;
        float shakeY = cos(u_time * 14.1) * 0.0025 + cos(u_time * 27.9) * 0.0012;
        float shakeYaw = sin(u_time * 9.3) * 0.004 + cos(u_time * 19.7) * 0.002;
        float shakePitch = cos(u_time * 12.9) * 0.003 + sin(u_time * 22.1) * 0.0015;
        float shakeRoll = sin(u_time * 6.2) * 0.0045 + sin(u_time * 16.4) * 0.002;

        vec3 ro = vec3(posXZ.x + shakeX, -0.1 + bob + shakeY, posXZ.y);
        vec3 rd = normalize(vec3(uv, 1.05));
        rd.xy *= rot(shakeRoll);
        rd.yz *= rot(shakePitch);
        rd.xz *= rot(baseYaw + shakeYaw);

        float t = 0.0;
        float hit = 0.0;
        for (int i = 0; i < 64; i++) {
          vec3 p = ro + rd * t;
          float d = map(p);
          if (d < 0.004) {
            hit = 1.0;
            break;
          }
          if (t > 24.0) break;
          t += d * 0.9;
        }

        float lum = 0.0;
        if (hit > 0.5) {
          vec3 p = ro + rd * t;
          vec3 n = calcNormal(p);

          float isCeil = smoothstep(0.8, 0.95, -n.y);
          vec2 cGrid = abs(fract((p.xz + 1.0) * 0.5) - 0.5);
          float lightPanel = isCeil * step(cGrid.x, 0.22) * step(cGrid.y, 0.22);
          vec2 tileGrid = abs(fract(p.xz * 1.0) - 0.5);
          float ceilTiles = isCeil * smoothstep(0.025, 0.0, min(tileGrid.x, tileGrid.y)) * 0.14;
          float flicker = 0.92 + 0.08 * sin(u_time * 24.0 + hash(floor((p.xz + 1.0) * 0.5)) * 40.0);

          float isWall = 1.0 - abs(n.y);
          float wallCoord = p.x * abs(n.z) + p.z * abs(n.x);
          float wpStripe = 0.5 + 0.5 * sin(wallCoord * 16.0);
          float wpChevron = 0.5 + 0.5 * sin(p.y * 18.0 + abs(fract(wallCoord * 2.5) - 0.5) * 12.0);
          float wallpaper = isWall * (wpStripe * 0.07 + wpChevron * 0.05);
          float baseboard = isWall * smoothstep(-1.05, -1.22, p.y);
          float crown = isWall * smoothstep(1.12, 1.24, p.y);

          float isFloor = smoothstep(0.8, 0.95, n.y);
          float carpet = isFloor * hash(floor(p.xz * 18.0)) * 0.08;

          float ceilLight = 0.32 + 0.68 * (0.5 + 0.5 * sin(p.x * 1.57) * sin(p.z * 1.57));
          float diff = max(0.14, dot(n, normalize(vec3(0.2, 0.9, 0.25))));
          float fog = exp(-t * 0.13);

          lum = (diff * 0.36 * ceilLight + lightPanel * 0.95 * flicker + ceilTiles + wallpaper + baseboard * 0.22 + crown * 0.18 + carpet) * fog;
          lum = clamp(lum, 0.0, 1.0);
        }

        float grain = (hash(gl_FragCoord.xy + fract(u_time) * 100.0) - 0.5) * 0.045;
        float vig = smoothstep(1.35, 0.35, length(uv));
        lum = clamp((lum + grain) * (0.45 + 0.55 * vig), 0.0, 1.0);

        vec3 col = mix(u_bg, u_mid, smoothstep(0.02, 0.45, lum));
        col = mix(col, u_fg, smoothstep(0.42, 0.95, lum));
        gl_FragColor = vec4(col, 1.0);
      }
    `;
    runWebGLShader(frag, fallbacks.sceneIsometricCubeWave);
  }

  return {
    sceneBayerDitherShader,
    sceneOpticalCausticsShader,
    sceneLiquidAuroraShader,
    sceneVortexSwirlShader,
    sceneBlackHoleShader,
    sceneJuliaFractalShader,
    sceneVoronoiCrystalShader,
    sceneHyperTunnelShader,
    sceneRaymarchSDFShader,
    sceneTuringReactionShader,
    sceneKaleidoscopeShader,
    sceneChladniPlatesShader,
    sceneBackroomsWalkShader
  };
}
