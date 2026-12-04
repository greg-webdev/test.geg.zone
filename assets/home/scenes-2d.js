export function create2DScenes({ bind2DCanvas, chainResize, setRaf, pointer, pulses, getPalette }) {
  // =========================================================
  // 3. 3D LORENZ STRANGE ATTRACTOR [lorenz]
  // =========================================================
  function sceneLorenzAttractor() {
    const { ctx, state } = bind2DCanvas();
    const points = [];
    const maxPoints = 950;

    let x = 0.1 + (Math.random() - 0.5) * 0.2;
    let y = 0.0;
    let z = 0.0;
    const sigma = 10;
    const rho = 28;
    const beta = 8 / 3;
    const dt = 0.0055;

    for (let i = 0; i < maxPoints; i++) {
      const dx = sigma * (y - x) * dt;
      const dy = (x * (rho - z) - y) * dt;
      const dz = (x * y - beta * z) * dt;
      x += dx;
      y += dy;
      z += dz;
      points.push([x, y, z]);
    }

    let rotY = Math.random() * Math.PI * 2;
    let rotX = 0;

    function frame() {
      const pal = getPalette();
      ctx.fillStyle = pal.bgHex;
      ctx.fillRect(0, 0, state.width, state.height);

      const steps = pointer.down ? 4 : 2;
      for (let s = 0; s < steps; s++) {
        const dx = sigma * (y - x) * dt;
        const dy = (x * (rho - z) - y) * dt;
        const dz = (x * y - beta * z) * dt;
        x += dx;
        y += dy;
        z += dz;
        points.push([x, y, z]);
        if (points.length > maxPoints) points.shift();
      }

      const targetRotX = pointer.active ? ((pointer.y / state.height) - 0.5) * 1.2 : 0;
      const spinBoost = pointer.active ? ((pointer.x / state.width) - 0.5) * 0.012 : 0;
      rotY += 0.0018 + spinBoost;
      rotX += (targetRotX - rotX) * 0.06;

      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);

      const cx = state.width * 0.5;
      const cy = state.height * 0.52;
      const scaleBase = Math.min(state.width, state.height) / 54;

      function proj(px, py, pz) {
        const cz = pz - 25;
        const rx = px * cosY - cz * sinY;
        const rz1 = px * sinY + cz * cosY;
        const ry = py * cosX - rz1 * sinX;
        const rz = py * sinX + rz1 * cosX;
        const persp = 90 / (90 + rz);
        return {
          x: cx + rx * scaleBase * persp,
          y: cy - ry * scaleBase * persp
        };
      }

      for (let i = 1; i < points.length; i++) {
        const age = i / points.length;
        const p0 = proj(points[i - 1][0], points[i - 1][1], points[i - 1][2]);
        const p1 = proj(points[i][0], points[i][1], points[i][2]);

        const alpha = Math.min(0.85, Math.pow(age, 1.35) * 0.48 * pal.alphaScale);
        ctx.strokeStyle = `rgba(${pal.rgb}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 0.85 + age * 1.2;

        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }

      const head = points[points.length - 1];
      const hp = proj(head[0], head[1], head[2]);
      ctx.fillStyle = `rgba(${pal.rgb}, 0.9)`;
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, 2.6, 0, Math.PI * 2);
      ctx.fill();

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 4. ISOMETRIC WIREFRAME CUBE WAVE MATRIX [cubes]
  // =========================================================
  function sceneIsometricCubeWave() {
    const { ctx, state } = bind2DCanvas();
    let t = Math.random() * 100;

    function isoProject(x, y, z, cx, cy, size) {
      const sx = cx + (x - z) * size * 0.866;
      const sy = cy + (x + z) * size * 0.5 - y * size;
      return { x: sx, y: sy };
    }

    function drawCube(gx, gy, gz, cx, cy, size, alpha, pal) {
      const h = 0.42;
      const p100 = isoProject(gx + h, gy - h, gz - h, cx, cy, size);
      const p101 = isoProject(gx + h, gy - h, gz + h, cx, cy, size);
      const p001 = isoProject(gx - h, gy - h, gz + h, cx, cy, size);

      const p010 = isoProject(gx - h, gy + h, gz - h, cx, cy, size);
      const p110 = isoProject(gx + h, gy + h, gz - h, cx, cy, size);
      const p111 = isoProject(gx + h, gy + h, gz + h, cx, cy, size);
      const p011 = isoProject(gx - h, gy + h, gz + h, cx, cy, size);

      ctx.fillStyle = pal.bgHex;
      ctx.beginPath();
      ctx.moveTo(p010.x, p010.y);
      ctx.lineTo(p110.x, p110.y);
      ctx.lineTo(p111.x, p111.y);
      ctx.lineTo(p101.x, p101.y);
      ctx.lineTo(p001.x, p001.y);
      ctx.lineTo(p011.x, p011.y);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = `rgba(${pal.rgbSoft}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 0.9;

      ctx.beginPath();
      ctx.moveTo(p010.x, p010.y);
      ctx.lineTo(p110.x, p110.y);
      ctx.lineTo(p111.x, p111.y);
      ctx.lineTo(p011.x, p011.y);
      ctx.closePath();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(p011.x, p011.y);
      ctx.lineTo(p001.x, p001.y);
      ctx.lineTo(p101.x, p101.y);
      ctx.lineTo(p111.x, p111.y);

      ctx.moveTo(p101.x, p101.y);
      ctx.lineTo(p100.x, p100.y);
      ctx.lineTo(p110.x, p110.y);
      ctx.stroke();
    }

    function frame() {
      const pal = getPalette();
      ctx.fillStyle = pal.bgHex;
      ctx.fillRect(0, 0, state.width, state.height);

      t += 0.022;
      const cx = state.width * 0.5;
      const cy = state.height * 0.5;
      const gridRadius = 6;
      const spacing = 1.35;
      const size = Math.min(state.width, state.height) / 24;

      for (let x = -gridRadius; x <= gridRadius; x++) {
        for (let z = -gridRadius; z <= gridRadius; z++) {
          const dist = Math.hypot(x, z);
          if (dist > gridRadius + 0.5) continue;

          const basePt = isoProject(x * spacing, 0, z * spacing, cx, cy, size);
          let hoverLift = 0;
          if (pointer.active) {
            const pd = Math.hypot(basePt.x - pointer.x, basePt.y - pointer.y);
            hoverLift = Math.exp(-pd * 0.012) * (pointer.down ? 2.4 : 1.5);
          }
          for (const p of pulses) {
            const pd = Math.hypot(basePt.x - p.x, basePt.y - p.y);
            hoverLift += Math.sin(pd * 0.035 - p.age * 0.25) * Math.exp(-pd * 0.008) * (1 - p.age / p.maxAge) * 1.8;
          }

          const wave = Math.sin(dist * 0.95 - t) * 1.15 + hoverLift;
          const edgeFade = Math.max(0, 1 - dist / (gridRadius + 0.8));
          const alpha = Math.min(0.85, (0.12 + Math.max(0, (wave + 1.15) * 0.16)) * edgeFade * pal.alphaScale);

          if (alpha > 0.01) {
            drawCube(x * spacing, wave, z * spacing, cx, cy, size, alpha, pal);
          }
        }
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 7. LETTER GLITCH / DECRYPT MATRIX [glitch]
  // =========================================================
  function sceneLetterGlitch() {
    const { ctx, state } = bind2DCanvas();
    let cols = 0, rows = 0;
    let cells = [];
    const glyphs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/\\|<>[]{}+-=*#:.;';
    const cellW = 16;
    const cellH = 22;

    function buildGrid() {
      cols = Math.ceil(state.width / cellW) + 1;
      rows = Math.ceil(state.height / cellH) + 1;
      cells = new Array(cols * rows);
      for (let i = 0; i < cells.length; i++) {
        cells[i] = {
          char: glyphs[Math.floor(Math.random() * glyphs.length)],
          alpha: 0.08 + Math.random() * 0.16,
          highlight: 0
        };
      }
    }

    chainResize(buildGrid);
    buildGrid();

    let scanY = 0;

    function frame() {
      const pal = getPalette();
      ctx.fillStyle = pal.bgHex;
      ctx.fillRect(0, 0, state.width, state.height);

      ctx.font = '12px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      scanY = (scanY + 0.35) % rows;

      const mutations = Math.max(8, Math.floor(cells.length * 0.012));
      for (let m = 0; m < mutations; m++) {
        const idx = Math.floor(Math.random() * cells.length);
        cells[idx].char = glyphs[Math.floor(Math.random() * glyphs.length)];
        if (Math.random() < 0.25) {
          cells[idx].highlight = 0.52;
        }
      }

      for (let r = 0; r < rows; r++) {
        const distScan = Math.abs(r - scanY);
        const scanBoost = distScan < 3.5 ? (1 - distScan / 3.5) * 0.2 : 0;
        const py = r * cellH + cellH * 0.5;

        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const cell = cells[idx];
          const px = c * cellW + cellW * 0.5;

          if (pointer.active) {
            const pd = Math.hypot(px - pointer.x, py - pointer.y);
            if (pd < 85 && Math.random() < 0.22) {
              cell.char = glyphs[Math.floor(Math.random() * glyphs.length)];
              cell.highlight = Math.max(cell.highlight, (1 - pd / 85) * 0.65);
            }
          }

          cell.highlight *= 0.94;
          const a = Math.min(0.88, (cell.alpha + cell.highlight + scanBoost) * 1.15);
          ctx.fillStyle = `rgba(${pal.rgbSoft}, ${a.toFixed(3)})`;
          ctx.fillText(cell.char, px, py);
        }
      }

      setRaf(requestAnimationFrame(frame));
    }
    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 8. DOT GRID HARMONIC RIPPLE [dots]
  // =========================================================
  function sceneDotGridPulse() {
    const { ctx, state } = bind2DCanvas();
    let t = Math.random() * 100;
    const spacing = 26;

    function frame() {
      const pal = getPalette();
      ctx.fillStyle = pal.bgHex;
      ctx.fillRect(0, 0, state.width, state.height);

      t += 0.018;
      const cx = state.width * 0.5;
      const cy = state.height * 0.5;

      const cols = Math.ceil(state.width / spacing) + 1;
      const rows = Math.ceil(state.height / spacing) + 1;

      for (let r = 0; r < rows; r++) {
        const y = r * spacing;
        for (let c = 0; c < cols; c++) {
          const x = c * spacing;
          const dist = Math.hypot(x - cx, y - cy);

          const wave1 = Math.sin(dist * 0.022 - t);
          const wave2 = Math.cos((x - y) * 0.014 + t * 0.6);
          let energy = Math.max(0, (wave1 + wave2) * 0.5);

          let offsetX = 0;
          let offsetY = 0;
          if (pointer.active) {
            const dx = x - pointer.x;
            const dy = y - pointer.y;
            const pd = Math.hypot(dx, dy);
            if (pd < 180 && pd > 0.1) {
              const influence = Math.pow(1 - pd / 180, 2);
              energy = Math.min(1.2, energy + influence * 0.75);
              const push = (pointer.down ? -14 : 10) * influence;
              offsetX += (dx / pd) * push;
              offsetY += (dy / pd) * push;
            }
          }

          for (const p of pulses) {
            const pd = Math.hypot(x - p.x, y - p.y);
            const ring = Math.exp(-Math.abs(pd - p.age * 4.5) * 0.04) * (1 - p.age / p.maxAge);
            energy = Math.min(1.3, energy + ring * 0.9);
          }

          const radius = 1.15 + Math.pow(energy, 1.8) * 2.3;
          const alpha = Math.min(0.88, (0.12 + Math.pow(energy, 1.7) * 0.44) * pal.alphaScale);

          ctx.fillStyle = `rgba(${pal.rgb}, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x + offsetX, y + offsetY, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      setRaf(requestAnimationFrame(frame));
    }
    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 9. THREADS (SILK WAVE STRANDS) [threads]
  // =========================================================
  function sceneThreads() {
    const { ctx, state } = bind2DCanvas();
    let t = Math.random() * 100;
    const threadCount = 36;

    function frame() {
      const pal = getPalette();
      ctx.fillStyle = pal.bgHex;
      ctx.fillRect(0, 0, state.width, state.height);

      t += 0.007;
      const cy = state.height * 0.5;
      const amp = Math.min(state.height * 0.26, 200);
      const steps = 120;

      for (let i = 0; i < threadCount; i++) {
        const norm = i / (threadCount - 1);
        const spread = (norm - 0.5) * 2;
        const alpha = Math.min(0.75, ((1 - Math.abs(spread)) * 0.28 + 0.05) * pal.alphaScale);

        ctx.strokeStyle = `rgba(${pal.rgbSoft}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 0.95;
        ctx.beginPath();

        for (let s = 0; s <= steps; s++) {
          const u = s / steps;
          const x = u * (state.width + 40) - 20;
          const pinch = Math.sin(u * Math.PI);

          const yWave =
            Math.sin(u * 4.5 + t + spread * 1.4) * amp * 0.5 +
            Math.cos(u * 8.0 - t * 0.8 + spread * 2.2) * amp * 0.22;

          let y = cy + (spread * 48 + yWave) * (0.2 + pinch * 0.85);

          if (pointer.active) {
            const dx = x - pointer.x;
            const dy = y - pointer.y;
            const pd = Math.hypot(dx, dy);
            if (pd < 190) {
              const pull = Math.pow(1 - pd / 190, 2) * (pointer.down ? -55 : 42);
              y += (dy >= 0 ? 1 : -1) * pull;
            }
          }

          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        ctx.stroke();
      }

      setRaf(requestAnimationFrame(frame));
    }
    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 10. DEEP GALAXY / PARALLAX STARFIELD [starfield]
  // =========================================================
  function sceneDeepStarfield() {
    const { ctx, state } = bind2DCanvas();
    let stars = [];

    function seedStars() {
      stars = Array.from({ length: 1200 }, () => ({
        x: (Math.random() - 0.5) * state.width * 1.8,
        y: (Math.random() - 0.5) * state.height * 1.8,
        z: Math.random() * 1200 + 50,
        size: Math.random() * 1.5 + 0.5
      }));
    }

    chainResize(seedStars);
    seedStars();

    let steerX = 0;
    let steerY = 0;

    function frame() {
      const pal = getPalette();
      ctx.fillStyle = pal.bgHex;
      ctx.fillRect(0, 0, state.width, state.height);

      const targetSteerX = pointer.active ? ((pointer.x / state.width) - 0.5) * 140 : 0;
      const targetSteerY = pointer.active ? ((pointer.y / state.height) - 0.5) * 140 : 0;
      steerX += (targetSteerX - steerX) * 0.05;
      steerY += (targetSteerY - steerY) * 0.05;

      const cx = state.width * 0.5 - steerX;
      const cy = state.height * 0.5 - steerY;
      const fov = 420;
      const warpSpeed = pointer.down ? 2.4 : 0.85;

      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const prevZ = s.z;
        s.z -= warpSpeed;
        if (s.z <= 20) {
          s.z = 1200;
          s.x = (Math.random() - 0.5) * state.width * 1.8;
          s.y = (Math.random() - 0.5) * state.height * 1.8;
          continue;
        }

        const scale = fov / s.z;
        const prevScale = fov / prevZ;

        const sx = cx + s.x * scale;
        const sy = cy + s.y * scale;
        const px = cx + s.x * prevScale;
        const py = cy + s.y * prevScale;

        const depthAlpha = Math.min(0.9, (1 - s.z / 1200) * 0.72 * pal.alphaScale);
        ctx.strokeStyle = `rgba(${pal.rgb}, ${depthAlpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(0.75, s.size * scale);

        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(sx, sy);
        ctx.stroke();
      }

      setRaf(requestAnimationFrame(frame));
    }
    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 11. VOLUMETRIC TOPOGRAPHIC CANYON + DUST [canyon]
  // =========================================================
  function sceneCanyonTerrain() {
    const { ctx, state } = bind2DCanvas();
    let flyZ = Math.random() * 6000;
    const seed = Math.random() * 200;

    const dust = Array.from({ length: 75 }, () => ({
      x: (Math.random() - 0.5) * 1400,
      y: Math.random() * 260 - 60,
      z: Math.random() * 1400 + 80,
      r: Math.random() * 1.4 + 0.5
    }));

    function getElevation(wx, wz) {
      const canyon = Math.min(1, Math.pow(Math.abs(wx) / 260, 1.85));
      const ridge1 = Math.sin(wx * 0.009 + wz * 0.006 + seed) * 58;
      const ridge2 = Math.cos(wx * 0.021 - wz * 0.013 + seed * 0.5) * 28;
      const detail = Math.sin((wx - wz) * 0.048) * 9;
      return (ridge1 + ridge2 + detail) * (0.12 + canyon * 1.45);
    }

    let camOffsetX = 0;
    let camOffsetY = 0;

    function project(x, y, z) {
      const fov = 460;
      const scale = fov / Math.max(1, z);
      return {
        x: state.width * 0.5 + (x - camOffsetX) * scale,
        y: state.height * 0.47 - (y - camOffsetY) * scale,
        scale
      };
    }

    function frame() {
      const pal = getPalette();
      ctx.fillStyle = pal.bgHex;
      ctx.fillRect(0, 0, state.width, state.height);

      const speed = pointer.down ? 2.8 : 1.4;
      flyZ += speed;

      const targetCamX = pointer.active ? ((pointer.x / state.width) - 0.5) * 220 : 0;
      const targetCamY = pointer.active ? (0.5 - (pointer.y / state.height)) * 90 : 0;
      camOffsetX += (targetCamX - camOffsetX) * 0.06;
      camOffsetY += (targetCamY - camOffsetY) * 0.06;

      const hy = state.height * 0.47;
      const hGrad = ctx.createLinearGradient(0, hy - 90, 0, hy + 110);
      hGrad.addColorStop(0, `rgba(${pal.rgb}, 0)`);
      hGrad.addColorStop(0.5, `rgba(${pal.rgb}, 0.06)`);
      hGrad.addColorStop(1, `rgba(${pal.rgb}, 0)`);
      ctx.fillStyle = hGrad;
      ctx.fillRect(0, hy - 90, state.width, 200);

      const cols = 54;
      const rows = 48;
      const spacing = 30;
      const zOffset = flyZ % spacing;
      const baseRow = Math.floor(flyZ / spacing);
      const maxZ = rows * spacing;

      const grid = new Array(rows);
      for (let r = 0; r < rows; r++) {
        grid[r] = new Array(cols);
        const relZ = (r + 1) * spacing - zOffset;
        const worldZ = (baseRow + r) * spacing;

        for (let c = 0; c < cols; c++) {
          const relX = (c - cols * 0.5) * spacing;
          const elev = getElevation(relX, worldZ);
          const pt = project(relX, elev - 105, relZ);
          pt.elev = elev;
          pt.relZ = relZ;
          grid[r][c] = pt;
        }
      }

      for (let r = rows - 2; r >= 0; r--) {
        const depth = 1 - grid[r][0].relZ / maxZ;
        const fogFade = Math.pow(depth, 1.45);

        for (let c = 0; c < cols - 1; c++) {
          const p00 = grid[r][c];
          const p10 = grid[r][c + 1];
          const p11 = grid[r + 1][c + 1];
          const p01 = grid[r + 1][c];

          ctx.fillStyle = pal.bgHex;
          ctx.beginPath();
          ctx.moveTo(p00.x, p00.y);
          ctx.lineTo(p10.x, p10.y);
          ctx.lineTo(p11.x, p11.y);
          ctx.lineTo(p01.x, p01.y);
          ctx.closePath();
          ctx.fill();

          const ridgeHighlight = Math.max(0, Math.min(0.5, p00.elev / 170));
          const alpha = Math.min(0.9, (0.18 + ridgeHighlight) * fogFade * pal.alphaScale);
          if (alpha < 0.01) continue;

          ctx.strokeStyle = `rgba(${pal.rgb}, ${alpha.toFixed(3)})`;
          ctx.lineWidth = depth > 0.72 ? 1.15 : 0.75;
          ctx.beginPath();
          ctx.moveTo(p01.x, p01.y);
          ctx.lineTo(p00.x, p00.y);
          ctx.lineTo(p10.x, p10.y);
          ctx.stroke();
        }
      }

      for (let i = 0; i < dust.length; i++) {
        const d = dust[i];
        d.z -= speed * 1.15;
        if (d.z < 40) {
          d.z = 1400;
          d.x = (Math.random() - 0.5) * 1400;
        }
        const p = project(d.x, d.y, d.z);
        const alpha = Math.min(0.7, (1 - d.z / 1400) * 0.42 * pal.alphaScale);
        ctx.fillStyle = `rgba(${pal.rgb}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.6, d.r * p.scale * 1.4), 0, Math.PI * 2);
        ctx.fill();
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 12. SILKY CURL-NOISE STREAMLINES (FLOW FIELD) [flow]
  // =========================================================
  function sceneCurlFlowField() {
    const { ctx, state } = bind2DCanvas();
    const seedA = Math.random() * 10;
    const seedB = Math.random() * 10;
    const particleCount = 440;
    const particles = [];

    function resetParticle(p) {
      p.x = Math.random() * state.width;
      p.y = Math.random() * state.height;
      p.px = p.x;
      p.py = p.y;
      p.life = 0;
      p.maxLife = 140 + Math.random() * 220;
      p.speed = 0.65 + Math.random() * 0.6;
      p.alpha = 0.12 + Math.random() * 0.25;
    }

    for (let i = 0; i < particleCount; i++) {
      const p = {};
      resetParticle(p);
      p.life = Math.floor(Math.random() * p.maxLife);
      particles.push(p);
    }

    ctx.fillStyle = getPalette().bgHex;
    ctx.fillRect(0, 0, state.width, state.height);

    let t = 0;

    function fieldAngle(x, y, time) {
      const nx = x * 0.0022;
      const ny = y * 0.0022;
      const v1 = Math.sin(nx * 2.1 + seedA + time * 0.25) + Math.cos(ny * 2.1 + seedB);
      const v2 = Math.sin((nx + ny) * 1.7 - time * 0.18) * 0.8;
      let angle = (v1 + v2) * Math.PI;

      if (pointer.active) {
        const dx = x - pointer.x;
        const dy = y - pointer.y;
        const pd = Math.hypot(dx, dy);
        if (pd < 220) {
          const swirl = Math.atan2(dy, dx) + (pointer.down ? -Math.PI * 0.5 : Math.PI * 0.5);
          const blend = Math.pow(1 - pd / 220, 1.6) * 0.85;
          angle = angle * (1 - blend) + swirl * blend;
        }
      }
      return angle;
    }

    function frame() {
      const pal = getPalette();
      ctx.fillStyle = pal.bgFade;
      ctx.fillRect(0, 0, state.width, state.height);

      t += 0.004;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.px = p.x;
        p.py = p.y;

        const angle = fieldAngle(p.x, p.y, t);
        p.x += Math.cos(angle) * p.speed;
        p.y += Math.sin(angle) * p.speed;
        p.life++;

        const lifeRatio = Math.sin((p.life / p.maxLife) * Math.PI);
        const alpha = Math.min(0.85, p.alpha * lifeRatio * pal.alphaScale);

        ctx.strokeStyle = `rgba(${pal.rgbSoft}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 0.95;
        ctx.beginPath();
        ctx.moveTo(p.px, p.py);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        if (p.life >= p.maxLife || p.x < -20 || p.x > state.width + 20 || p.y < -20 || p.y > state.height + 20) {
          resetParticle(p);
        }
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 13. HARMONIC INTERFERENCE SILK RIBBONS [ribbons]
  // =========================================================
  function sceneInterferenceRibbons() {
    const { ctx, state } = bind2DCanvas();
    let t = Math.random() * 100;
    const ribbonCount = 34;

    function frame() {
      const pal = getPalette();
      ctx.fillStyle = pal.bgHex;
      ctx.fillRect(0, 0, state.width, state.height);

      t += 0.0065;

      const steps = 110;
      const centerY = state.height * 0.5;
      const amp = Math.min(state.height * 0.28, 220);

      for (let r = 0; r < ribbonCount; r++) {
        const normR = r / (ribbonCount - 1);
        const phase = normR * Math.PI * 1.45;
        const alpha = Math.min(0.75, (Math.sin(normR * Math.PI) * 0.28 + 0.05) * pal.alphaScale);

        ctx.strokeStyle = `rgba(${pal.rgbSoft}, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 0.95;
        ctx.beginPath();

        for (let s = 0; s <= steps; s++) {
          const u = s / steps;
          const x = u * (state.width + 60) - 30;
          const envelope = Math.sin(u * Math.PI);

          const yOffset =
            Math.sin(u * 4.2 + t + phase) * amp * 0.55 +
            Math.cos(u * 7.5 - t * 0.7 + phase * 1.6) * amp * 0.28 +
            Math.sin(u * 2.0 + t * 0.4 - phase) * amp * 0.22;

          let y = centerY + yOffset * (0.25 + envelope * 0.85);

          if (pointer.active) {
            const dx = x - pointer.x;
            const dy = y - pointer.y;
            const pd = Math.hypot(dx, dy);
            if (pd < 200) {
              const warp = Math.pow(1 - pd / 200, 2) * (pointer.down ? 55 : -38);
              y += warp * Math.sin(normR * Math.PI);
            }
          }

          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }

        ctx.stroke();
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 14. BREATHING CELLULAR / VORONOI MEMBRANE [cells]
  // =========================================================
  function sceneCellularMembrane() {
    const { ctx, state } = bind2DCanvas();
    const count = 30;
    const cells = Array.from({ length: count }, () => ({
      x: Math.random() * state.width,
      y: Math.random() * state.height,
      vx: (Math.random() - 0.5) * 0.28,
      vy: (Math.random() - 0.5) * 0.28,
      phase: Math.random() * Math.PI * 2
    }));

    function frame() {
      const pal = getPalette();
      ctx.fillStyle = pal.bgHex;
      ctx.fillRect(0, 0, state.width, state.height);

      for (let i = 0; i < cells.length; i++) {
        const c = cells[i];
        c.x += c.vx;
        c.y += c.vy;
        c.phase += 0.015;

        if (pointer.active) {
          const dx = pointer.x - c.x;
          const dy = pointer.y - c.y;
          const pd = Math.hypot(dx, dy);
          if (pd < 220 && pd > 1) {
            const force = (pointer.down ? -0.025 : 0.014) * (1 - pd / 220);
            c.vx += (dx / pd) * force;
            c.vy += (dy / pd) * force;
          }
        }

        c.vx *= 0.992;
        c.vy *= 0.992;

        if (c.x < 40 || c.x > state.width - 40) c.vx *= -1;
        if (c.y < 40 || c.y > state.height - 40) c.vy *= -1;
      }

      const allNodes = pointer.active
        ? [...cells, { x: pointer.x, y: pointer.y, phase: 0, isCursor: true }]
        : cells;

      const maxDist = Math.min(state.width, state.height) * 0.35;
      for (let i = 0; i < allNodes.length; i++) {
        const a = allNodes[i];

        if (!a.isCursor) {
          const pulse = 0.5 + 0.5 * Math.sin(a.phase);
          const dotAlpha = Math.min(0.85, (0.16 + pulse * 0.18) * pal.alphaScale);
          ctx.fillStyle = `rgba(${pal.rgb}, ${dotAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(a.x, a.y, 1.8 + pulse * 0.9, 0, Math.PI * 2);
          ctx.fill();
        }

        for (let j = i + 1; j < allNodes.length; j++) {
          const b = allNodes[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d > 0.001 && d < maxDist) {
            const alpha = Math.min(0.8, Math.pow(1 - d / maxDist, 1.45) * 0.28 * pal.alphaScale);
            ctx.strokeStyle = `rgba(${pal.rgbSoft}, ${alpha.toFixed(4)})`;
            ctx.lineWidth = 0.95;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();

            const mx = (a.x + b.x) * 0.5;
            const my = (a.y + b.y) * 0.5;
            const nx = -(b.y - a.y) / d;
            const ny = (b.x - a.x) / d;
            const halfLen = (1 - d / maxDist) * 26;

            ctx.strokeStyle = `rgba(${pal.rgb}, ${(alpha * 0.8).toFixed(4)})`;
            ctx.beginPath();
            ctx.moveTo(mx - nx * halfLen, my - ny * halfLen);
            ctx.lineTo(mx + nx * halfLen, my + ny * halfLen);
            ctx.stroke();
          }
        }
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 17. VERLET SILK CLOTH MESH [cloth]
  // =========================================================
  function sceneVerletCloth() {
    const { ctx, state } = bind2DCanvas();
    const cols = 34;
    const rows = 22;
    const points = [];
    const links = [];

    function initMesh() {
      points.length = 0;
      links.length = 0;
      const marginX = state.width * 0.1;
      const marginY = state.height * 0.12;
      const spanX = state.width - marginX * 2;
      const spanY = state.height - marginY * 2;
      const dx = spanX / (cols - 1);
      const dy = spanY / (rows - 1);

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = marginX + c * dx;
          const y = marginY + r * dy;
          points.push({
            x, y,
            ox: x, oy: y,
            pinned: r === 0 && (c % 3 === 0 || c === cols - 1)
          });
        }
      }

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          if (c < cols - 1) links.push({ a: idx, b: idx + 1, rest: dx });
          if (r < rows - 1) links.push({ a: idx, b: idx + cols, rest: dy });
        }
      }
    }

    initMesh();
    let lastW = state.width;
    let lastH = state.height;
    let t = 0;

    function frame() {
      if (state.width !== lastW || state.height !== lastH) {
        lastW = state.width;
        lastH = state.height;
        initMesh();
      }

      t += 0.018;
      const pal = getPalette();
      ctx.fillStyle = pal.bgHex;
      ctx.fillRect(0, 0, state.width, state.height);

      // Verlet integration
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        if (p.pinned) continue;

        const vx = (p.x - p.ox) * 0.985;
        const vy = (p.y - p.oy) * 0.985;
        p.ox = p.x;
        p.oy = p.y;

        const wind = Math.sin(t + p.y * 0.008 + p.x * 0.004) * 0.055;
        p.x += vx + wind;
        p.y += vy + 0.065;

        if (pointer.active) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const d = Math.hypot(dx, dy);
          if (d < 150 && d > 0.1) {
            const f = (pointer.down ? -0.45 : 0.35) * (1 - d / 150);
            p.x += (dx / d) * f * 4 + pointer.vx * 0.08 * (1 - d / 150);
            p.y += (dy / d) * f * 4 + pointer.vy * 0.08 * (1 - d / 150);
          }
        }

        for (const pulse of pulses) {
          if (pulse.age < 12) {
            const dx = p.x - pulse.x;
            const dy = p.y - pulse.y;
            const d = Math.hypot(dx, dy);
            const ringR = pulse.age * 18;
            if (Math.abs(d - ringR) < 60 && d > 1) {
              p.x += (dx / d) * 2.2;
              p.y += (dy / d) * 2.2;
            }
          }
        }
      }

      // Constraint relaxation
      for (let iter = 0; iter < 3; iter++) {
        for (let i = 0; i < links.length; i++) {
          const l = links[i];
          const a = points[l.a];
          const b = points[l.b];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 0.0001;
          const diff = (l.rest - dist) / dist * 0.5;
          if (!a.pinned) {
            a.x -= dx * diff;
            a.y -= dy * diff;
          }
          if (!b.pinned) {
            b.x += dx * diff;
            b.y += dy * diff;
          }
        }
      }

      // Draw mesh
      ctx.lineWidth = 0.85;
      for (let i = 0; i < links.length; i++) {
        const l = links[i];
        const a = points[l.a];
        const b = points[l.b];
        const stretch = Math.min(1, Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - l.rest) / 14);
        const alpha = Math.min(0.85, (0.14 + stretch * 0.35) * pal.alphaScale);
        ctx.strokeStyle = `rgba(${pal.rgbSoft}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      // Pinned anchors
      ctx.fillStyle = `rgba(${pal.rgb}, ${Math.min(0.9, 0.4 * pal.alphaScale).toFixed(3)})`;
      for (let i = 0; i < points.length; i++) {
        if (points[i].pinned) {
          ctx.beginPath();
          ctx.arc(points[i].x, points[i].y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 18. BOIDS MURMURATION FLOCK [boids]
  // =========================================================
  function sceneBoidsFlock() {
    const { ctx, state } = bind2DCanvas();
    const count = 110;
    const boids = [];

    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 1.4;
      boids.push({
        x: Math.random() * state.width,
        y: Math.random() * state.height,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd
      });
    }

    function frame() {
      const pal = getPalette();
      ctx.fillStyle = pal.bgFade;
      ctx.fillRect(0, 0, state.width, state.height);

      const maxSpeed = 3.4;
      const minSpeed = 1.3;
      const visualR = 82;
      const sepR = 28;

      for (let i = 0; i < count; i++) {
        const b = boids[i];
        let avgVx = 0, avgVy = 0, cohX = 0, cohY = 0, sepX = 0, sepY = 0;
        let neighbors = 0;

        for (let j = 0; j < count; j++) {
          if (i === j) continue;
          const o = boids[j];
          const dx = o.x - b.x;
          const dy = o.y - b.y;
          const d = Math.hypot(dx, dy);
          if (d < visualR) {
            avgVx += o.vx;
            avgVy += o.vy;
            cohX += o.x;
            cohY += o.y;
            neighbors++;
            if (d < sepR && d > 0.1) {
              sepX -= dx / d;
              sepY -= dy / d;
            }
          }
        }

        if (neighbors > 0) {
          avgVx /= neighbors;
          avgVy /= neighbors;
          cohX = cohX / neighbors - b.x;
          cohY = cohY / neighbors - b.y;
          b.vx += (avgVx - b.vx) * 0.045 + cohX * 0.0025 + sepX * 0.09;
          b.vy += (avgVy - b.vy) * 0.045 + cohY * 0.0025 + sepY * 0.09;
        }

        // Gentle center bias
        const cx = state.width * 0.5;
        const cy = state.height * 0.5;
        b.vx += (cx - b.x) * 0.00018;
        b.vy += (cy - b.y) * 0.00018;

        // Pointer interaction
        if (pointer.active) {
          const dx = pointer.x - b.x;
          const dy = pointer.y - b.y;
          const d = Math.hypot(dx, dy);
          if (d < 220 && d > 1) {
            const sign = pointer.down ? -1 : 1;
            b.vx += (dx / d) * 0.14 * sign;
            b.vy += (dy / d) * 0.14 * sign;
          }
        }

        // Pulse scatter
        for (const p of pulses) {
          if (p.age < 15) {
            const dx = b.x - p.x;
            const dy = b.y - p.y;
            const d = Math.hypot(dx, dy);
            if (d < 200 && d > 1) {
              b.vx += (dx / d) * 0.55;
              b.vy += (dy / d) * 0.55;
            }
          }
        }

        const spd = Math.hypot(b.vx, b.vy) || 1;
        if (spd > maxSpeed) {
          b.vx = (b.vx / spd) * maxSpeed;
          b.vy = (b.vy / spd) * maxSpeed;
        } else if (spd < minSpeed) {
          b.vx = (b.vx / spd) * minSpeed;
          b.vy = (b.vy / spd) * minSpeed;
        }

        b.x += b.vx;
        b.y += b.vy;

        if (b.x < -20) b.x = state.width + 20;
        if (b.x > state.width + 20) b.x = -20;
        if (b.y < -20) b.y = state.height + 20;
        if (b.y > state.height + 20) b.y = -20;

        const ang = Math.atan2(b.vy, b.vx);
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(ang);
        ctx.fillStyle = `rgba(${pal.rgb}, ${Math.min(0.85, 0.34 * pal.alphaScale).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(6.5, 0);
        ctx.lineTo(-4.5, 2.6);
        ctx.lineTo(-2.5, 0);
        ctx.lineTo(-4.5, -2.6);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 19. MORPHING GEODESIC POLYHEDRON [geodesic]
  // =========================================================
  function sceneGeodesicSphere() {
    const { ctx, state } = bind2DCanvas();

    // Build subdivided icosahedron
    const phi = (1 + Math.sqrt(5)) / 2;
    const baseVerts = [
      [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
      [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
      [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1]
    ].map(v => {
      const l = Math.hypot(v[0], v[1], v[2]);
      return [v[0] / l, v[1] / l, v[2] / l];
    });

    let faces = [
      [0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],
      [1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
      [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],
      [4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]
    ];

    const verts = baseVerts.slice();
    const midCache = new Map();
    function getMid(a, b) {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (midCache.has(key)) return midCache.get(key);
      const va = verts[a], vb = verts[b];
      const m = [(va[0] + vb[0]) * 0.5, (va[1] + vb[1]) * 0.5, (va[2] + vb[2]) * 0.5];
      const l = Math.hypot(m[0], m[1], m[2]);
      const idx = verts.length;
      verts.push([m[0] / l, m[1] / l, m[2] / l]);
      midCache.set(key, idx);
      return idx;
    }

    // Subdivide twice for 162 vertices
    for (let s = 0; s < 2; s++) {
      const next = [];
      for (const [a, b, c] of faces) {
        const ab = getMid(a, b);
        const bc = getMid(b, c);
        const ca = getMid(c, a);
        next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
      }
      faces = next;
    }

    const edgeSet = new Set();
    const edges = [];
    for (const [a, b, c] of faces) {
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const k = u < v ? `${u}_${v}` : `${v}_${u}`;
        if (!edgeSet.has(k)) {
          edgeSet.add(k);
          edges.push([u, v]);
        }
      }
    }

    let rotY = 0;
    let rotX = 0.35;
    let t = 0;

    function frame() {
      t += 0.016;
      const pal = getPalette();
      ctx.fillStyle = pal.bgHex;
      ctx.fillRect(0, 0, state.width, state.height);

      const targetRx = pointer.active ? (pointer.y / state.height - 0.5) * 1.4 : 0.35;
      const targetRySpeed = pointer.active ? (pointer.x / state.width - 0.5) * 0.025 : 0.0055;
      rotX += (targetRx - rotX) * 0.05;
      rotY += targetRySpeed + 0.003;

      const pulseBoost = pulses.reduce((acc, p) => acc + (1 - p.age / p.maxAge) * 0.16, 0);
      const baseRadius = Math.min(state.width, state.height) * (0.28 + pulseBoost * 0.18);
      const cx = state.width * 0.5;
      const cy = state.height * 0.5;

      const cosY = Math.cos(rotY), sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX), sinX = Math.sin(rotX);

      const proj = new Array(verts.length);
      for (let i = 0; i < verts.length; i++) {
        const [vx, vy, vz] = verts[i];
        const wave = 1 + 0.14 * Math.sin(vx * 4 + t * 1.8) * Math.cos(vy * 4 - t * 1.3) * Math.sin(vz * 4 + t);
        const x0 = vx * wave;
        const y0 = vy * wave;
        const z0 = vz * wave;

        const x1 = x0 * cosY - z0 * sinY;
        const z1 = x0 * sinY + z0 * cosY;
        const y2 = y0 * cosX - z1 * sinX;
        const z2 = y0 * sinX + z1 * cosX;

        const persp = 3.2 / (3.2 - z2);
        proj[i] = {
          x: cx + x1 * baseRadius * persp,
          y: cy + y2 * baseRadius * persp,
          z: z2
        };
      }

      ctx.lineWidth = 0.85;
      for (let i = 0; i < edges.length; i++) {
        const a = proj[edges[i][0]];
        const b = proj[edges[i][1]];
        const depth = (a.z + b.z) * 0.5;
        const alpha = Math.min(0.85, Math.max(0.05, (depth + 1.1) * 0.18) * pal.alphaScale);
        ctx.strokeStyle = `rgba(${pal.rgbSoft}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      for (let i = 0; i < proj.length; i++) {
        const p = proj[i];
        if (p.z > -0.2) {
          const alpha = Math.min(0.9, (p.z + 0.4) * 0.25 * pal.alphaScale);
          ctx.fillStyle = `rgba(${pal.rgb}, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 1.3 + p.z * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 20. PROCEDURAL TESLA ARCS [arcs]
  // =========================================================
  function sceneTeslaArcs() {
    const { ctx, state } = bind2DCanvas();
    const nodeCount = 16;
    const nodes = [];

    for (let i = 0; i < nodeCount; i++) {
      nodes.push({
        x: Math.random() * state.width,
        y: Math.random() * state.height,
        vx: (Math.random() - 0.5) * 0.7,
        vy: (Math.random() - 0.5) * 0.7
      });
    }

    function drawBolt(x1, y1, x2, y2, displace, depth, alpha) {
      if (depth <= 0 || displace < 2) {
        ctx.strokeStyle = `rgba(${getPalette().rgb}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        return;
      }
      const mx = (x1 + x2) * 0.5 + (Math.random() - 0.5) * displace;
      const my = (y1 + y2) * 0.5 + (Math.random() - 0.5) * displace;
      drawBolt(x1, y1, mx, my, displace * 0.55, depth - 1, alpha);
      drawBolt(mx, my, x2, y2, displace * 0.55, depth - 1, alpha);

      if (depth === 3 && Math.random() < 0.35) {
        const bx = mx + (Math.random() - 0.5) * displace * 1.6;
        const by = my + (Math.random() - 0.5) * displace * 1.6;
        drawBolt(mx, my, bx, by, displace * 0.4, 2, alpha * 0.5);
      }
    }

    let tick = 0;
    function frame() {
      tick++;
      const pal = getPalette();
      ctx.fillStyle = pal.bgFade;
      ctx.fillRect(0, 0, state.width, state.height);

      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < 40 || n.x > state.width - 40) n.vx *= -1;
        if (n.y < 40 || n.y > state.height - 40) n.vy *= -1;

        ctx.fillStyle = `rgba(${pal.rgb}, ${Math.min(0.8, 0.25 * pal.alphaScale).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(n.x, n.y, 2, 0, Math.PI * 2);
        ctx.fill();
      }

      if (tick % 2 === 0) {
        const maxD = Math.min(state.width, state.height) * 0.34;
        ctx.lineWidth = 0.9;
        for (let i = 0; i < nodes.length; i++) {
          for (let j = i + 1; j < nodes.length; j++) {
            const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
            if (d < maxD && Math.random() < 0.28) {
              const alpha = Math.min(0.85, (1 - d / maxD) * 0.45 * pal.alphaScale);
              drawBolt(nodes[i].x, nodes[i].y, nodes[j].x, nodes[j].y, d * 0.22, 4, alpha);
            }
          }

          if (pointer.active) {
            const pd = Math.hypot(nodes[i].x - pointer.x, nodes[i].y - pointer.y);
            if (pd < maxD * 1.15 && Math.random() < (pointer.down ? 0.85 : 0.45)) {
              const alpha = Math.min(0.95, (1 - pd / (maxD * 1.15)) * 0.65 * pal.alphaScale);
              drawBolt(nodes[i].x, nodes[i].y, pointer.x, pointer.y, pd * 0.24, 4, alpha);
            }
          }
        }

        for (const p of pulses) {
          if (p.age < 10) {
            for (let k = 0; k < 4; k++) {
              const ang = Math.random() * Math.PI * 2;
              const len = 80 + Math.random() * 140;
              drawBolt(p.x, p.y, p.x + Math.cos(ang) * len, p.y + Math.sin(ang) * len, 38, 4, 0.65);
            }
          }
        }
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 23. HARMONIC PENDULUM WAVE [pendulum]
  // =========================================================
  function scenePendulumWave() {
    const { ctx, state } = bind2DCanvas();
    const count = 28;
    let t = 0;

    function frame() {
      t += 0.016;
      const pal = getPalette();
      ctx.fillStyle = pal.bgFade;
      ctx.fillRect(0, 0, state.width, state.height);

      const cx = state.width * 0.5;
      const topY = state.height * 0.14;
      const maxLen = state.height * 0.72;
      const minLen = state.height * 0.26;

      const mouseBias = pointer.active ? (pointer.x / state.width - 0.5) * 0.5 : 0;
      const pulseKick = pulses.reduce((acc, p) => acc + (1 - p.age / p.maxAge) * 0.35, 0);

      const pts = [];
      for (let i = 0; i < count; i++) {
        const frac = i / (count - 1);
        const len = minLen + frac * (maxLen - minLen);
        const freq = 0.85 + frac * 0.65;
        const amp = 0.62 + pulseKick * 0.25;
        const angle = Math.sin(t * freq * Math.PI * 0.65) * amp + mouseBias * (0.4 + frac * 0.6);

        const x = cx + Math.sin(angle) * len;
        const y = topY + Math.cos(angle) * len;
        pts.push({ x, y, frac });
      }

      // Connecting phase ribbon
      ctx.strokeStyle = `rgba(${pal.rgbSoft}, ${Math.min(0.65, 0.22 * pal.alphaScale).toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        if (i === 0) ctx.moveTo(pts[i].x, pts[i].y);
        else ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();

      // Strings & bobs
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        ctx.strokeStyle = `rgba(${pal.rgbSoft}, ${Math.min(0.3, 0.07 * pal.alphaScale).toFixed(3)})`;
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.moveTo(cx, topY);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();

        ctx.fillStyle = `rgba(${pal.rgb}, ${Math.min(0.9, (0.28 + 0.25 * (1 - p.frac)) * pal.alphaScale).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 3.2 - p.frac * 1.1, 0, Math.PI * 2);
        ctx.fill();
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 24. TOPOGRAPHIC CONTOUR ELEVATION [topo]
  // =========================================================
  function sceneTopographicContours() {
    const { ctx, state } = bind2DCanvas();
    let t = 0;

    function elevation(x, y, time) {
      const nx = x * 0.0032;
      const ny = y * 0.0032;
      let h =
        Math.sin(nx * 1.7 + time * 0.35) * Math.cos(ny * 1.5 - time * 0.28) +
        0.55 * Math.sin((nx + ny) * 2.4 - time * 0.42) +
        0.35 * Math.cos(nx * 3.1 - ny * 2.2 + time * 0.2);

      if (pointer.active) {
        const dx = x - pointer.x;
        const dy = y - pointer.y;
        const d2 = dx * dx + dy * dy;
        const sign = pointer.down ? -1.4 : 1.1;
        h += sign * Math.exp(-d2 / 26000);
      }

      for (const p of pulses) {
        const d = Math.hypot(x - p.x, y - p.y);
        const ring = p.age * 7;
        h += Math.exp(-Math.pow((d - ring) / 28, 2)) * (1 - p.age / p.maxAge) * 0.9;
      }
      return h;
    }

    let field = new Float32Array(0);
    function frame() {
      t += 0.015;
      const pal = getPalette();
      ctx.fillStyle = pal.bgHex;
      ctx.fillRect(0, 0, state.width, state.height);

      const step = 18;
      const cols = Math.ceil(state.width / step) + 1;
      const rows = Math.ceil(state.height / step) + 1;
      if (field.length !== cols * rows) field = new Float32Array(cols * rows);

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          field[r * cols + c] = elevation(c * step, r * step, t);
        }
      }

      const levels = [-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2, 1.6];
      ctx.lineWidth = 0.95;

      for (let li = 0; li < levels.length; li++) {
        const iso = levels[li];
        const isMajor = li % 2 === 0;
        const alpha = Math.min(0.85, (isMajor ? 0.26 : 0.12) * pal.alphaScale);
        ctx.strokeStyle = `rgba(${pal.rgbSoft}, ${alpha.toFixed(3)})`;
        ctx.beginPath();

        for (let r = 0; r < rows - 1; r++) {
          for (let c = 0; c < cols - 1; c++) {
            const i0 = r * cols + c;
            const v0 = field[i0];
            const v1 = field[i0 + 1];
            const v2 = field[i0 + cols + 1];
            const v3 = field[i0 + cols];

            const x0 = c * step, y0 = r * step;
            const pts = [];
            if ((v0 < iso) !== (v1 < iso)) pts.push([x0 + step * (iso - v0) / (v1 - v0), y0]);
            if ((v1 < iso) !== (v2 < iso)) pts.push([x0 + step, y0 + step * (iso - v1) / (v2 - v1)]);
            if ((v2 < iso) !== (v3 < iso)) pts.push([x0 + step * (iso - v3) / (v2 - v3), y0 + step]);
            if ((v3 < iso) !== (v0 < iso)) pts.push([x0, y0 + step * (iso - v0) / (v3 - v0)]);

            if (pts.length >= 2) {
              ctx.moveTo(pts[0][0], pts[0][1]);
              ctx.lineTo(pts[1][0], pts[1][1]);
              if (pts.length === 4) {
                ctx.moveTo(pts[2][0], pts[2][1]);
                ctx.lineTo(pts[3][0], pts[3][1]);
              }
            }
          }
        }
        ctx.stroke();
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 25. MONOCHROME DIGITAL RAIN [rain]
  // =========================================================
  function sceneMatrixRain() {
    const { ctx, state } = bind2DCanvas();
    const glyphs = '0123456789ABCDEF+-*/=<>[]{}アイウエオカキクケコサシスセソタチツテト';
    const colW = 20;
    let drops = [];

    function initDrops() {
      const cols = Math.ceil(state.width / colW);
      drops = Array.from({ length: cols }, (_, i) => ({
        x: i * colW + colW * 0.5,
        y: Math.random() * state.height,
        speed: 2.2 + Math.random() * 4.2,
        tick: 0
      }));
    }

    initDrops();
    let lastW = state.width;

    function frame() {
      if (state.width !== lastW) {
        lastW = state.width;
        initDrops();
      }

      const pal = getPalette();
      ctx.fillStyle = pal.bgFade;
      ctx.fillRect(0, 0, state.width, state.height);

      ctx.font = '13px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';

      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        d.tick++;
        if (d.tick % 2 === 0) {
          const ch = glyphs[Math.floor(Math.random() * glyphs.length)];
          let boost = 0;
          if (pointer.active) {
            const dist = Math.hypot(d.x - pointer.x, d.y - pointer.y);
            if (dist < 140) boost = (1 - dist / 140) * 0.45;
          }
          for (const p of pulses) {
            const dist = Math.hypot(d.x - p.x, d.y - p.y);
            if (Math.abs(dist - p.age * 10) < 45) boost += 0.4;
          }

          const alpha = Math.min(0.95, (0.28 + boost) * pal.alphaScale);
          ctx.fillStyle = `rgba(${pal.rgb}, ${alpha.toFixed(3)})`;
          ctx.fillText(ch, d.x, d.y);
        }

        d.y += d.speed;
        if (d.y > state.height + 24) {
          d.y = -20 - Math.random() * 140;
          d.speed = 2.2 + Math.random() * 4.2;
        }
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 26. KINETIC MOIRÉ INTERFERENCE [moire]
  // =========================================================
  function sceneMoireInterference() {
    const { ctx, state } = bind2DCanvas();
    let t = 0;

    function drawRingSet(cx, cy, maxR, spacing, alpha, rgb) {
      ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      for (let r = spacing; r < maxR; r += spacing) {
        ctx.moveTo(cx + r, cy);
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
      }
      ctx.stroke();
    }

    function frame() {
      t += 0.014;
      const pal = getPalette();
      ctx.fillStyle = pal.bgHex;
      ctx.fillRect(0, 0, state.width, state.height);

      const cx = state.width * 0.5;
      const cy = state.height * 0.5;
      const maxR = Math.hypot(state.width, state.height) * 0.72;
      const spacing = 13;

      ctx.lineWidth = 0.9;
      const baseAlpha = Math.min(0.65, 0.16 * pal.alphaScale);

      // Lattice 1: slowly drifting center
      const x1 = cx + Math.cos(t * 0.7) * 90;
      const y1 = cy + Math.sin(t * 0.55) * 65;
      drawRingSet(x1, y1, maxR, spacing, baseAlpha, pal.rgbSoft);

      // Lattice 2: counter-orbiting center
      const x2 = cx - Math.cos(t * 0.5) * 105;
      const y2 = cy + Math.sin(t * 0.82) * 75;
      drawRingSet(x2, y2, maxR, spacing + 0.6, baseAlpha, pal.rgbSoft);

      // Lattice 3: pointer-tracked center
      const x3 = pointer.active ? pointer.x : cx + Math.sin(t * 0.4) * 50;
      const y3 = pointer.active ? pointer.y : cy - Math.cos(t * 0.6) * 50;
      drawRingSet(x3, y3, maxR * 0.75, spacing - 0.5, baseAlpha * 1.15, pal.rgb);

      // Click pulse ripples
      for (const p of pulses) {
        const prog = p.age / p.maxAge;
        const r = prog * maxR * 0.5;
        const a = Math.min(0.8, (1 - prog) * 0.45 * pal.alphaScale);
        ctx.strokeStyle = `rgba(${pal.rgb}, ${a.toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 30. GRAVITATIONAL N-BODY ORBIT [orbit]
  // =========================================================
  function sceneNBodyOrbit() {
    const { ctx, state } = bind2DCanvas();
    const bodies = [];
    const cx = state.width * 0.5;
    const cy = state.height * 0.5;

    for (let i = 0; i < 95; i++) {
      const ang = Math.random() * Math.PI * 2;
      const r = 65 + Math.random() * Math.min(state.width, state.height) * 0.36;
      const spd = Math.sqrt(1800 / r) * (0.85 + Math.random() * 0.3);
      bodies.push({
        x: cx + Math.cos(ang) * r,
        y: cy + Math.sin(ang) * r,
        vx: -Math.sin(ang) * spd,
        vy: Math.cos(ang) * spd,
        size: 1.1 + Math.random() * 1.8
      });
    }

    let t = 0;
    function frame() {
      t += 0.014;
      const pal = getPalette();
      ctx.fillStyle = pal.bgFade;
      ctx.fillRect(0, 0, state.width, state.height);

      const cX = state.width * 0.5;
      const cY = state.height * 0.5;
      const attr1 = { x: cX + Math.cos(t) * 60, y: cY + Math.sin(t * 1.3) * 40, m: 1100 };
      const attr2 = pointer.active
        ? { x: pointer.x, y: pointer.y, m: pointer.down ? -1400 : 1400 }
        : { x: cX - Math.cos(t) * 60, y: cY - Math.sin(t * 1.3) * 40, m: 1100 };

      for (const b of bodies) {
        for (const attr of [attr1, attr2]) {
          const dx = attr.x - b.x;
          const dy = attr.y - b.y;
          const d2 = Math.max(400, dx * dx + dy * dy);
          const d = Math.sqrt(d2);
          const f = attr.m / d2;
          b.vx += (dx / d) * f * 0.35;
          b.vy += (dy / d) * f * 0.35;
        }

        for (const p of pulses) {
          if (p.age < 10) {
            const dx = b.x - p.x;
            const dy = b.y - p.y;
            const d = Math.hypot(dx, dy);
            if (d < 220 && d > 1) {
              b.vx += (dx / d) * 0.65;
              b.vy += (dy / d) * 0.65;
            }
          }
        }

        b.vx *= 0.998;
        b.vy *= 0.998;
        b.x += b.vx;
        b.y += b.vy;

        ctx.fillStyle = `rgba(${pal.rgb}, ${Math.min(0.9, 0.36 * pal.alphaScale).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.size, 0, Math.PI * 2);
        ctx.fill();
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 31. FOLDED ORIGAMI MESH [origami]
  // =========================================================
  function sceneOrigamiMesh() {
    const { ctx, state } = bind2DCanvas();
    const cols = 18;
    const rows = 12;
    const jitter = [];
    for (let i = 0; i < cols * rows; i++) {
      jitter.push({ jx: (Math.random() - 0.5) * 26, jy: (Math.random() - 0.5) * 26, phase: Math.random() * Math.PI * 2 });
    }

    let t = 0;
    function frame() {
      t += 0.018;
      const pal = getPalette();
      ctx.fillStyle = pal.bgHex;
      ctx.fillRect(0, 0, state.width, state.height);

      const dx = state.width / (cols - 1);
      const dy = state.height / (rows - 1);
      const pts = new Array(cols * rows);

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const j = jitter[idx];
          let x = c * dx + j.jx + Math.sin(t + j.phase) * 8;
          let y = r * dy + j.jy + Math.cos(t * 0.9 + j.phase) * 8;
          const z = Math.sin(c * 0.5 + t) * Math.cos(r * 0.5 - t * 0.8);

          if (pointer.active) {
            const pdx = x - pointer.x;
            const pdy = y - pointer.y;
            const pd = Math.hypot(pdx, pdy);
            if (pd < 180 && pd > 1) {
              const push = (1 - pd / 180) * (pointer.down ? -24 : 20);
              x += (pdx / pd) * push;
              y += (pdy / pd) * push;
            }
          }

          pts[idx] = { x, y, z };
        }
      }

      ctx.lineWidth = 0.85;
      for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < cols - 1; c++) {
          const i0 = r * cols + c;
          const p0 = pts[i0];
          const p1 = pts[i0 + 1];
          const p2 = pts[i0 + cols + 1];
          const p3 = pts[i0 + cols];

          const tris = [[p0, p1, p2], [p0, p2, p3]];
          for (const [a, b, d] of tris) {
            const avgZ = (a.z + b.z + d.z) / 3;
            const fillA = Math.min(0.22, Math.max(0.01, (avgZ + 1) * 0.045) * pal.alphaScale);
            const strokeA = Math.min(0.75, 0.14 * pal.alphaScale);

            ctx.fillStyle = `rgba(${pal.rgbSoft}, ${fillA.toFixed(3)})`;
            ctx.strokeStyle = `rgba(${pal.rgbSoft}, ${strokeA.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.lineTo(d.x, d.y);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }
        }
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 32. HARMONIC SPIROGRAPH [spiro]
  // =========================================================
  function sceneSpirographHarmonic() {
    const { ctx, state } = bind2DCanvas();
    let t = 0;

    function frame() {
      t += 0.025;
      const pal = getPalette();
      ctx.fillStyle = pal.bgFade;
      ctx.fillRect(0, 0, state.width, state.height);

      const cx = state.width * 0.5;
      const cy = state.height * 0.5;
      const scale = Math.min(state.width, state.height) * 0.32;

      const R = 1.0;
      const r = 0.28 + 0.09 * Math.sin(t * 0.13);
      const d = 0.48 + (pointer.active ? (pointer.x / state.width - 0.5) * 0.35 : 0.15 * Math.cos(t * 0.19));
      const k = (R - r) / r;

      ctx.strokeStyle = `rgba(${pal.rgb}, ${Math.min(0.85, 0.28 * pal.alphaScale).toFixed(3)})`;
      ctx.lineWidth = 1.1;
      ctx.beginPath();

      const steps = 42;
      for (let s = 0; s <= steps; s++) {
        const theta = t + s * 0.06;
        const x = cx + scale * ((R - r) * Math.cos(theta) + d * Math.cos(k * theta));
        const y = cy + scale * ((R - r) * Math.sin(theta) - d * Math.sin(k * theta));
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      for (const p of pulses) {
        const prog = p.age / p.maxAge;
        ctx.strokeStyle = `rgba(${pal.rgbSoft}, ${Math.min(0.6, (1 - prog) * 0.3 * pal.alphaScale).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, prog * 180, 0, Math.PI * 2);
        ctx.stroke();
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  // =========================================================
  // 35. 3D ROTATING DOUBLE HELIX [helix]
  // =========================================================
  function sceneDoubleHelix() {
    const { ctx, state } = bind2DCanvas();
    const pairs = 34;
    let t = 0;

    function frame() {
      t += 0.018;
      const pal = getPalette();
      ctx.fillStyle = pal.bgHex;
      ctx.fillRect(0, 0, state.width, state.height);

      const cx = state.width * 0.5;
      const cy = state.height * 0.5;
      const span = Math.min(state.width, state.height) * 0.72;
      const radius = Math.min(state.width, state.height) * 0.14;
      const tilt = pointer.active ? (pointer.y / state.height - 0.5) * 0.75 : 0.22;
      const twistSpeed = pointer.active ? (pointer.x / state.width - 0.5) * 0.8 : 0.0;
      const pulseExpand = pulses.reduce((acc, p) => acc + (1 - p.age / p.maxAge) * 0.35, 0);

      const strandA = [];
      const strandB = [];

      for (let i = 0; i < pairs; i++) {
        const frac = i / (pairs - 1) - 0.5;
        const yBase = frac * span;
        const angle = frac * Math.PI * 3.4 + t * (1.2 + twistSpeed);
        const r = radius * (1 + pulseExpand * 0.4) * (1 + 0.12 * Math.sin(t * 1.5 + frac * 4));

        const ax = Math.cos(angle) * r;
        const az = Math.sin(angle) * r;
        const bx = Math.cos(angle + Math.PI) * r;
        const bz = Math.sin(angle + Math.PI) * r;

        const ay = yBase * Math.cos(tilt) - az * Math.sin(tilt);
        const az2 = yBase * Math.sin(tilt) + az * Math.cos(tilt);
        const by = yBase * Math.cos(tilt) - bz * Math.sin(tilt);
        const bz2 = yBase * Math.sin(tilt) + bz * Math.cos(tilt);

        const pA = 600 / (600 - az2);
        const pB = 600 / (600 - bz2);

        strandA.push({ x: cx + ax * pA, y: cy + ay * pA, z: az2 / r });
        strandB.push({ x: cx + bx * pB, y: cy + by * pB, z: bz2 / r });
      }

      // Base-pair rungs
      ctx.lineWidth = 0.9;
      for (let i = 0; i < pairs; i++) {
        const a = strandA[i];
        const b = strandB[i];
        const depth = 0.5 + 0.25 * (a.z + b.z);
        const alpha = Math.min(0.6, Math.max(0.06, depth * 0.22) * pal.alphaScale);
        ctx.strokeStyle = `rgba(${pal.rgbSoft}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      // Helical backbone strands & nodes
      for (const strand of [strandA, strandB]) {
        ctx.lineWidth = 1.4;
        for (let i = 0; i < pairs - 1; i++) {
          const p1 = strand[i];
          const p2 = strand[i + 1];
          const alpha = Math.min(0.85, Math.max(0.08, (0.35 + p1.z * 0.22) * pal.alphaScale));
          ctx.strokeStyle = `rgba(${pal.rgb}, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();
        }

        for (let i = 0; i < pairs; i++) {
          const p = strand[i];
          const alpha = Math.min(0.95, Math.max(0.1, (0.4 + p.z * 0.28) * pal.alphaScale));
          ctx.fillStyle = `rgba(${pal.rgb}, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(1.2, 2.4 + p.z * 1.1), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      setRaf(requestAnimationFrame(frame));
    }

    setRaf(requestAnimationFrame(frame));
  }

  return {
    sceneLorenzAttractor,
    sceneIsometricCubeWave,
    sceneLetterGlitch,
    sceneDotGridPulse,
    sceneThreads,
    sceneDeepStarfield,
    sceneCanyonTerrain,
    sceneCurlFlowField,
    sceneInterferenceRibbons,
    sceneCellularMembrane,
    sceneVerletCloth,
    sceneBoidsFlock,
    sceneGeodesicSphere,
    sceneTeslaArcs,
    scenePendulumWave,
    sceneTopographicContours,
    sceneMatrixRain,
    sceneMoireInterference,
    sceneNBodyOrbit,
    sceneOrigamiMesh,
    sceneSpirographHarmonic,
    sceneDoubleHelix
  };
}
