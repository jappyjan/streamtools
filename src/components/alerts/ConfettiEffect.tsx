import { useEffect, useRef } from "react";

interface ConfettiProps {
  active: boolean;
  colors: string[];
  particleCount: number;
  duration: number;
  style: 'cannon' | 'rain' | 'fireworks';
}

interface Particle {
  x: number; y: number;
  vx: number; vy: number;
  w: number; h: number;
  rotation: number; rotationSpeed: number;
  color: string; opacity: number;
  shape: 'rect' | 'circle' | 'star';
}

function drawStar(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const angle = (i * 4 * Math.PI) / 5 - Math.PI / 2;
    const method = i === 0 ? 'moveTo' : 'lineTo';
    ctx[method](cx + r * Math.cos(angle), cy + r * Math.sin(angle));
  }
  ctx.closePath();
  ctx.fill();
}

export default function ConfettiEffect({ active, colors, particleCount, duration, style: confettiStyle }: ConfettiProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!active || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d')!;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;

    const shapes: Particle['shape'][] = ['rect', 'circle', 'star'];
    const particles: Particle[] = [];

    for (let i = 0; i < particleCount; i++) {
      const color = colors[Math.floor(Math.random() * colors.length)];
      const shape = shapes[Math.floor(Math.random() * shapes.length)];
      let x: number, y: number, vx: number, vy: number;

      if (confettiStyle === 'cannon') {
        x = canvas.width / 2;
        y = canvas.height;
        vx = (Math.random() - 0.5) * 20;
        vy = -(Math.random() * 15 + 10);
      } else if (confettiStyle === 'rain') {
        x = Math.random() * canvas.width;
        y = -20 - Math.random() * 200;
        vx = (Math.random() - 0.5) * 2;
        vy = Math.random() * 3 + 2;
      } else { // fireworks
        const cx = canvas.width / 2;
        const cy = canvas.height / 2;
        const angle = Math.random() * Math.PI * 2;
        const speed = Math.random() * 12 + 4;
        x = cx;
        y = cy;
        vx = Math.cos(angle) * speed;
        vy = Math.sin(angle) * speed;
      }

      particles.push({
        x, y, vx, vy,
        w: Math.random() * 8 + 4,
        h: Math.random() * 6 + 3,
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 0.2,
        color, opacity: 1, shape,
      });
    }

    let animId: number;
    const startTime = Date.now();

    const animate = () => {
      const elapsed = Date.now() - startTime;
      if (elapsed > duration) { ctx.clearRect(0, 0, canvas.width, canvas.height); return; }

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const fadeProgress = Math.max(0, (elapsed - duration * 0.7) / (duration * 0.3));

      for (const p of particles) {
        p.x += p.vx;
        p.vy += 0.15; // gravity
        p.vx *= 0.99; // air resistance
        p.y += p.vy;
        p.rotation += p.rotationSpeed;
        p.opacity = 1 - fadeProgress;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = p.opacity;
        ctx.fillStyle = p.color;

        if (p.shape === 'rect') {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        } else if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          drawStar(ctx, 0, 0, p.w / 2);
        }
        ctx.restore();
      }

      animId = requestAnimationFrame(animate);
    };

    animId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(animId);
  }, [active, colors, particleCount, duration, confettiStyle]);

  if (!active) return null;

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 pointer-events-none"
      style={{ zIndex: 9999 }}
    />
  );
}
