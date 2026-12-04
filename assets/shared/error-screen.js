(function () {
  function initErrorScreen(options) {
    const opts = options || {};
    const canvas = opts.canvas || document.getElementById('bg-canvas');
    const backButton = opts.backButton || document.getElementById('action-back');

    if (backButton && !backButton.__errorBackBound) {
      backButton.__errorBackBound = true;
      backButton.addEventListener('click', function () {
        if (window.history.length > 1) window.history.back();
        else window.location.href = '/';
      });
    }

    if (!canvas || canvas.__errorCanvasBound) return;
    canvas.__errorCanvasBound = true;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let particles = [];

    const pointer = {
      x: -9999,
      y: -9999,
      targetX: -9999,
      targetY: -9999,
      active: false
    };

    function initParticles() {
      particles = [];
      const count = Math.min(Math.max(Math.floor((width * height) / 14000), 36), 110);
      for (let i = 0; i < count; i++) {
        particles.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.35,
          vy: (Math.random() - 0.5) * 0.35,
          size: Math.random() * 1.4 + 0.8,
          alpha: Math.random() * 0.35 + 0.15
        });
      }
    }

    function resizeCanvas() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initParticles();
    }

    function renderParticles() {
      const linkDist = 115;
      const linkDistSq = linkDist * linkDist;
      const mouseRadius = 140;
      const mouseRadiusSq = mouseRadius * mouseRadius;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;

        if (p.x < -10) p.x = width + 10;
        if (p.x > width + 10) p.x = -10;
        if (p.y < -10) p.y = height + 10;
        if (p.y > height + 10) p.y = -10;

        if (pointer.active) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < mouseRadiusSq && distSq > 1e-6) {
            const dist = Math.sqrt(distSq);
            const push = (1 - dist / mouseRadius) * 0.65;
            p.x += (dx / dist) * push;
            p.y += (dy / dist) * push;
          }
        }

        ctx.fillStyle = 'rgba(212, 212, 216, ' + p.alpha.toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();

        for (let j = i + 1; j < particles.length; j++) {
          const p2 = particles[j];
          const dx = p.x - p2.x;
          const dy = p.y - p2.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < linkDistSq) {
            const lineAlpha = (1 - Math.sqrt(distSq) / linkDist) * 0.12;
            ctx.strokeStyle = 'rgba(161, 161, 170, ' + lineAlpha.toFixed(4) + ')';
            ctx.lineWidth = 0.75;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
          }
        }
      }
    }

    function animate() {
      if (!canvas.isConnected) return;
      ctx.clearRect(0, 0, width, height);
      if (pointer.active) {
        pointer.x += (pointer.targetX - pointer.x) * 0.2;
        pointer.y += (pointer.targetY - pointer.y) * 0.2;
      }
      renderParticles();
      requestAnimationFrame(animate);
    }

    window.addEventListener('mousemove', function (e) {
      if (!pointer.active) {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
      }
      pointer.targetX = e.clientX;
      pointer.targetY = e.clientY;
      pointer.active = true;
    }, { passive: true });

    window.addEventListener('mouseleave', function () { pointer.active = false; });

    window.addEventListener('touchstart', function (e) {
      const t = e.touches && e.touches[0];
      if (t) {
        pointer.x = pointer.targetX = t.clientX;
        pointer.y = pointer.targetY = t.clientY;
        pointer.active = true;
      }
    }, { passive: true });

    window.addEventListener('touchmove', function (e) {
      const t = e.touches && e.touches[0];
      if (t) {
        pointer.targetX = t.clientX;
        pointer.targetY = t.clientY;
        pointer.active = true;
      }
    }, { passive: true });

    window.addEventListener('touchend', function () { pointer.active = false; });
    window.addEventListener('resize', resizeCanvas);

    resizeCanvas();
    animate();
  }

  window.initErrorScreen = initErrorScreen;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      if (document.getElementById('bg-canvas')) initErrorScreen();
    });
  } else if (document.getElementById('bg-canvas')) {
    initErrorScreen();
  }
})();
