export function createBackroomsScene({ runWebGLShader }, fallbackFn) {
  // =========================================================
  // 34. ENDLESS BACKROOMS CORRIDORS (WEBGL) [backrooms]
  // =========================================================
  function sceneBackroomsWalkShader() {
    const frag = `
      precision highp float;
      uniform vec2 u_res;
      uniform float u_time;
      uniform float u_seed;
      uniform vec3 u_mouse;
      uniform float u_pulse;
      uniform vec3 u_bg;
      uniform vec3 u_mid;
      uniform vec3 u_fg;

      mat2 rot(float a) {
        float c = cos(a), s = sin(a);
        return mat2(c, -s, s, c);
      }

      float hash2(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float sdBox(vec3 p, vec3 b) {
        vec3 q = abs(p) - b;
        return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
      }

      // Corridor & branching rooms: open hallways along x = 4*k and z = 4*m
      float map(vec3 p) {
        float floorDist = p.y + 1.25;
        float ceilDist = 1.25 - p.y;
        float roomPlanes = min(floorDist, ceilDist);

        vec2 cellId = floor(p.xz / 4.0);
        vec2 qxz = mod(p.xz, 4.0) - 2.0;
        float h = hash2(cellId + floor(u_seed));

        // Some cells are completely open rooms (h > 0.78), others are partitioned walls/pillars
        float structure = 10.0;
        if (h <= 0.78) {
          float pillar = sdBox(vec3(qxz.x, p.y, qxz.y), vec3(1.18, 1.35, 1.18));

          if (h > 0.45) {
            // Wide archway opening along Z
            float doorZ = sdBox(vec3(qxz.x, p.y + 0.18, qxz.y), vec3(0.58, 1.0, 1.35));
            pillar = max(pillar, -doorZ);
          } else if (h > 0.22) {
            // Wide archway opening along X
            float doorX = sdBox(vec3(qxz.x, p.y + 0.18, qxz.y), vec3(1.35, 1.0, 0.58));
            pillar = max(pillar, -doorX);
          }
          structure = pillar;
        }

        // Carve a guaranteed organic clearance around the meandering walk path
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

        // Organic meandering walk through the rooms & corridors
        vec2 posXZ = getPathXZ(u_time);
        vec2 dir = normalize(getPathXZ(u_time + 0.12) - getPathXZ(u_time - 0.12));
        float glance = sin(u_time * 0.43) * 0.26;
        float baseYaw = atan(-dir.x, dir.y) + glance;

        // Gentle walking head-bob + subtle handheld camera shake (non-interactive)
        float bob = sin(u_time * 6.8) * 0.018;
        float shakeX = sin(u_time * 11.7) * 0.0025 + sin(u_time * 23.3) * 0.0012;
        float shakeY = cos(u_time * 14.1) * 0.0025 + cos(u_time * 27.9) * 0.0012;
        float shakeYaw = sin(u_time * 9.3) * 0.004 + cos(u_time * 19.7) * 0.002;
        float shakePitch = cos(u_time * 12.9) * 0.003 + sin(u_time * 22.1) * 0.0015;
        float shakeRoll = sin(u_time * 6.2) * 0.0045 + sin(u_time * 16.4) * 0.002;

        vec3 ro = vec3(posXZ.x + shakeX, -0.1 + bob + shakeY, posXZ.y);

        // Autonomous camera ray (no mouse look)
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

          // Drop-ceiling acoustic tile grid + square fluorescent light panels
          float isCeil = smoothstep(0.8, 0.95, -n.y);
          vec2 cGrid = abs(fract((p.xz + 1.0) * 0.5) - 0.5);
          float lightPanel = isCeil * step(cGrid.x, 0.22) * step(cGrid.y, 0.22);
          vec2 tileGrid = abs(fract(p.xz * 1.0) - 0.5);
          float ceilTiles = isCeil * smoothstep(0.025, 0.0, min(tileGrid.x, tileGrid.y)) * 0.14;
          float flicker = 0.92 + 0.08 * sin(u_time * 24.0 + hash2(floor((p.xz + 1.0) * 0.5)) * 40.0);

          // Patterned Backrooms wallpaper, vertical seams, baseboard & crown molding
          float isWall = 1.0 - abs(n.y);
          float wallCoord = p.x * abs(n.z) + p.z * abs(n.x);
          float wpStripe = 0.5 + 0.5 * sin(wallCoord * 16.0);
          float wpChevron = 0.5 + 0.5 * sin(p.y * 18.0 + abs(fract(wallCoord * 2.5) - 0.5) * 12.0);
          float wallpaper = isWall * (wpStripe * 0.07 + wpChevron * 0.05);
          float baseboard = isWall * smoothstep(-1.05, -1.22, p.y);
          float crown = isWall * smoothstep(1.12, 1.24, p.y);

          // Damp carpet grain on floor (no tile lines)
          float isFloor = smoothstep(0.8, 0.95, n.y);
          float carpet = isFloor * hash2(floor(p.xz * 18.0)) * 0.08;

          // Overhead lighting falloff + atmospheric fog
          float ceilLight = 0.32 + 0.68 * (0.5 + 0.5 * sin(p.x * 1.57) * sin(p.z * 1.57));
          float diff = max(0.14, dot(n, normalize(vec3(0.2, 0.9, 0.25))));
          float fog = exp(-t * 0.13);

          lum = (diff * 0.36 * ceilLight + lightPanel * 0.95 * flicker + ceilTiles + wallpaper + baseboard * 0.22 + crown * 0.18 + carpet) * fog;
          lum = clamp(lum, 0.0, 1.0);
        }

        // Subtle found-footage film grain & vignette
        float grain = (hash2(gl_FragCoord.xy + fract(u_time) * 100.0) - 0.5) * 0.045;
        float vig = smoothstep(1.35, 0.35, length(uv));
        lum = clamp((lum + grain) * (0.45 + 0.55 * vig), 0.0, 1.0);

        vec3 col = mix(u_bg, u_mid, smoothstep(0.02, 0.45, lum));
        col = mix(col, u_fg, smoothstep(0.42, 0.95, lum));
        gl_FragColor = vec4(col, 1.0);
      }
    `;
    runWebGLShader(frag, fallbackFn);
  }

  return sceneBackroomsWalkShader;
}
