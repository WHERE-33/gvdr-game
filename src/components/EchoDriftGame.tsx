import { useRef, useEffect, useState, useCallback } from "react";

interface Point {
  x: number;
  y: number;
}

interface Echo {
  path: Point[];
  currentIndex: number;
  color: string;
  spawnTime: number;
}

interface Orb {
  x: number;
  y: number;
  radius: number;
  pulse: number;
  color: string;
}

const CANVAS_W = 800;
const CANVAS_H = 600;
const PLAYER_SIZE = 8;
const ORB_COUNT = 5;
const ECHO_DELAY = 60; // frames before echo starts replaying
const TRAIL_LENGTH = 40;

const COLORS = {
  cyan: "hsl(180, 100%, 50%)",
  magenta: "hsl(300, 100%, 60%)",
  yellow: "hsl(55, 100%, 55%)",
  white: "hsl(180, 100%, 90%)",
  void: "hsl(240, 20%, 4%)",
  voidLight: "hsl(240, 15%, 10%)",
};

function randomOrb(): Orb {
  const colors = [COLORS.magenta, COLORS.yellow, COLORS.cyan];
  return {
    x: 60 + Math.random() * (CANVAS_W - 120),
    y: 60 + Math.random() * (CANVAS_H - 120),
    radius: 10,
    pulse: Math.random() * Math.PI * 2,
    color: colors[Math.floor(Math.random() * colors.length)],
  };
}

function dist(a: Point, b: Point) {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

export default function EchoDriftGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [gameState, setGameState] = useState<"menu" | "playing" | "gameover">("menu");
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(() => {
    return parseInt(localStorage.getItem("echodrift-highscore") || "0", 10);
  });

  const gameRef = useRef({
    player: { x: CANVAS_W / 2, y: CANVAS_H / 2 },
    velocity: { x: 0, y: 0 },
    trail: [] as Point[],
    fullPath: [] as Point[],
    echoes: [] as Echo[],
    orbs: [] as Orb[],
    score: 0,
    frame: 0,
    keys: new Set<string>(),
    speed: 3,
    echoSpawnInterval: 300,
    lastEchoSpawn: 0,
    alive: true,
    particles: [] as { x: number; y: number; vx: number; vy: number; life: number; color: string }[],
  });

  const startGame = useCallback(() => {
    const g = gameRef.current;
    g.player = { x: CANVAS_W / 2, y: CANVAS_H / 2 };
    g.velocity = { x: 0, y: 0 };
    g.trail = [];
    g.fullPath = [];
    g.echoes = [];
    g.orbs = Array.from({ length: ORB_COUNT }, randomOrb);
    g.score = 0;
    g.frame = 0;
    g.speed = 3;
    g.echoSpawnInterval = 300;
    g.lastEchoSpawn = 0;
    g.alive = true;
    g.particles = [];
    setScore(0);
    setGameState("playing");
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      gameRef.current.keys.add(e.key);
      if (e.key === " " || e.key === "Enter") {
        if (gameState === "menu" || gameState === "gameover") {
          startGame();
        }
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      gameRef.current.keys.delete(e.key);
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [gameState, startGame]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    let animId: number;

    const echoColors = [
      "hsl(300, 100%, 60%)",
      "hsl(260, 100%, 65%)",
      "hsl(340, 100%, 55%)",
      "hsl(200, 100%, 55%)",
      "hsl(30, 100%, 55%)",
    ];

    function spawnParticles(x: number, y: number, color: string, count: number) {
      const g = gameRef.current;
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 1 + Math.random() * 3;
        g.particles.push({
          x, y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: 30 + Math.random() * 20,
          color,
        });
      }
    }

    function update() {
      const g = gameRef.current;
      if (!g.alive) return;

      g.frame++;
      const keys = g.keys;

      // Input
      let ax = 0, ay = 0;
      if (keys.has("ArrowLeft") || keys.has("a")) ax -= 1;
      if (keys.has("ArrowRight") || keys.has("d")) ax += 1;
      if (keys.has("ArrowUp") || keys.has("w")) ay -= 1;
      if (keys.has("ArrowDown") || keys.has("s")) ay += 1;

      // Normalize
      const mag = Math.sqrt(ax * ax + ay * ay);
      if (mag > 0) { ax /= mag; ay /= mag; }

      g.velocity.x = g.velocity.x * 0.85 + ax * g.speed * 0.4;
      g.velocity.y = g.velocity.y * 0.85 + ay * g.speed * 0.4;

      g.player.x += g.velocity.x;
      g.player.y += g.velocity.y;

      // Wall bounce
      if (g.player.x < PLAYER_SIZE) { g.player.x = PLAYER_SIZE; g.velocity.x *= -0.5; }
      if (g.player.x > CANVAS_W - PLAYER_SIZE) { g.player.x = CANVAS_W - PLAYER_SIZE; g.velocity.x *= -0.5; }
      if (g.player.y < PLAYER_SIZE) { g.player.y = PLAYER_SIZE; g.velocity.y *= -0.5; }
      if (g.player.y > CANVAS_H - PLAYER_SIZE) { g.player.y = CANVAS_H - PLAYER_SIZE; g.velocity.y *= -0.5; }

      // Record path
      g.fullPath.push({ x: g.player.x, y: g.player.y });
      g.trail.push({ x: g.player.x, y: g.player.y });
      if (g.trail.length > TRAIL_LENGTH) g.trail.shift();

      // Spawn echoes
      if (g.frame - g.lastEchoSpawn > g.echoSpawnInterval && g.fullPath.length > ECHO_DELAY) {
        g.echoes.push({
          path: [...g.fullPath],
          currentIndex: 0,
          color: echoColors[g.echoes.length % echoColors.length],
          spawnTime: g.frame,
        });
        g.lastEchoSpawn = g.frame;
        // Speed up
        g.echoSpawnInterval = Math.max(120, g.echoSpawnInterval - 20);
        g.speed = Math.min(5.5, g.speed + 0.15);
      }

      // Update echoes
      for (const echo of g.echoes) {
        if (echo.currentIndex < echo.path.length - 1) {
          echo.currentIndex += 1;
          const ep = echo.path[echo.currentIndex];
          // Collision with player
          if (dist(ep, g.player) < PLAYER_SIZE * 2.5) {
            g.alive = false;
            spawnParticles(g.player.x, g.player.y, COLORS.cyan, 30);
            const finalScore = g.score;
            setGameState("gameover");
            setHighScore(prev => {
              const newHigh = Math.max(prev, finalScore);
              localStorage.setItem("echodrift-highscore", String(newHigh));
              return newHigh;
            });
          }
        }
      }

      // Orb collection
      for (let i = g.orbs.length - 1; i >= 0; i--) {
        const orb = g.orbs[i];
        orb.pulse += 0.08;
        if (dist(orb, g.player) < orb.radius + PLAYER_SIZE) {
          g.score += 10;
          setScore(g.score);
          spawnParticles(orb.x, orb.y, orb.color, 12);
          g.orbs[i] = randomOrb();
        }
      }

      // Update particles
      for (let i = g.particles.length - 1; i >= 0; i--) {
        const p = g.particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.96;
        p.vy *= 0.96;
        p.life--;
        if (p.life <= 0) g.particles.splice(i, 1);
      }
    }

    function drawGlow(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string) {
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, "transparent");
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    function draw() {
      const g = gameRef.current;

      // Clear
      ctx.fillStyle = COLORS.void;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      // Grid
      ctx.strokeStyle = "hsl(240, 15%, 8%)";
      ctx.lineWidth = 1;
      for (let x = 0; x < CANVAS_W; x += 40) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, CANVAS_H); ctx.stroke();
      }
      for (let y = 0; y < CANVAS_H; y += 40) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(CANVAS_W, y); ctx.stroke();
      }

      // Border
      ctx.strokeStyle = "hsl(180, 100%, 30%)";
      ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, CANVAS_W - 2, CANVAS_H - 2);

      if (gameState === "menu") {
        // Title screen
        ctx.textAlign = "center";
        ctx.font = "700 48px Orbitron, sans-serif";
        ctx.fillStyle = COLORS.cyan;
        ctx.shadowColor = COLORS.cyan;
        ctx.shadowBlur = 30;
        ctx.fillText("ECHO DRIFT", CANVAS_W / 2, CANVAS_H / 2 - 60);
        ctx.shadowBlur = 0;

        ctx.font = "16px 'Share Tech Mono', monospace";
        ctx.fillStyle = COLORS.white;
        ctx.fillText("Dodge your own echoes. Collect orbs.", CANVAS_W / 2, CANVAS_H / 2);

        ctx.fillStyle = COLORS.magenta;
        const blink = Math.sin(Date.now() / 400) > 0;
        if (blink) ctx.fillText("[ PRESS ENTER OR SPACE TO START ]", CANVAS_W / 2, CANVAS_H / 2 + 50);

        ctx.font = "14px 'Share Tech Mono', monospace";
        ctx.fillStyle = COLORS.yellow;
        ctx.fillText("WASD / Arrow Keys to move", CANVAS_W / 2, CANVAS_H / 2 + 100);

        if (highScore > 0) {
          ctx.fillStyle = "hsl(55, 100%, 55%)";
          ctx.fillText(`HIGH SCORE: ${highScore}`, CANVAS_W / 2, CANVAS_H / 2 + 140);
        }
      } else {
        // Draw echo trails
        for (const echo of g.echoes) {
          const start = Math.max(0, echo.currentIndex - TRAIL_LENGTH);
          ctx.beginPath();
          ctx.strokeStyle = echo.color;
          ctx.lineWidth = 2;
          ctx.globalAlpha = 0.4;
          for (let i = start; i <= echo.currentIndex && i < echo.path.length; i++) {
            const p = echo.path[i];
            if (i === start) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.stroke();
          ctx.globalAlpha = 1;

          // Echo head
          if (echo.currentIndex < echo.path.length) {
            const ep = echo.path[echo.currentIndex];
            const echoGlow = echo.color.replace("hsl(", "hsla(").replace(")", ", 0.3)");
            drawGlow(ctx, ep.x, ep.y, 20, echoGlow);
            ctx.fillStyle = echo.color;
            ctx.beginPath();
            ctx.arc(ep.x, ep.y, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Player trail
        if (g.trail.length > 1) {
          ctx.beginPath();
          ctx.strokeStyle = COLORS.cyan;
          ctx.lineWidth = 3;
          ctx.globalAlpha = 0.6;
          for (let i = 0; i < g.trail.length; i++) {
            const p = g.trail[i];
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        // Player
        if (g.alive) {
          drawGlow(ctx, g.player.x, g.player.y, 30, "hsla(180, 100%, 50%, 0.3)");
          ctx.fillStyle = COLORS.cyan;
          ctx.shadowColor = COLORS.cyan;
          ctx.shadowBlur = 15;
          ctx.beginPath();
          ctx.arc(g.player.x, g.player.y, PLAYER_SIZE, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }

        // Orbs
        for (const orb of g.orbs) {
          const r = orb.radius + Math.sin(orb.pulse) * 3;
          const orbGlow = orb.color.replace("hsl(", "hsla(").replace(")", ", 0.2)");
          drawGlow(ctx, orb.x, orb.y, r * 3, orbGlow);
          ctx.fillStyle = orb.color;
          ctx.shadowColor = orb.color;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(orb.x, orb.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }

        // Particles
        for (const p of g.particles) {
          ctx.globalAlpha = p.life / 50;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // Game over overlay
        if (gameState === "gameover") {
          ctx.fillStyle = "hsla(240, 20%, 4%, 0.7)";
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

          ctx.textAlign = "center";
          ctx.font = "700 40px Orbitron, sans-serif";
          ctx.fillStyle = COLORS.magenta;
          ctx.shadowColor = COLORS.magenta;
          ctx.shadowBlur = 20;
          ctx.fillText("SIGNAL LOST", CANVAS_W / 2, CANVAS_H / 2 - 40);
          ctx.shadowBlur = 0;

          ctx.font = "20px 'Share Tech Mono', monospace";
          ctx.fillStyle = COLORS.white;
          ctx.fillText(`Score: ${g.score}`, CANVAS_W / 2, CANVAS_H / 2 + 10);

          ctx.fillStyle = COLORS.yellow;
          ctx.font = "14px 'Share Tech Mono', monospace";
          const blink = Math.sin(Date.now() / 400) > 0;
          if (blink) ctx.fillText("[ PRESS ENTER OR SPACE TO RETRY ]", CANVAS_W / 2, CANVAS_H / 2 + 60);
        }
      }
    }

    function loop() {
      if (gameState === "playing") update();
      draw();
      animId = requestAnimationFrame(loop);
    }

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [gameState, highScore]);

  return (
    <div className="flex flex-col items-center gap-6">
      <div className="flex items-center justify-between w-[800px]">
        <h1 className="text-2xl font-bold text-primary" style={{ textShadow: "0 0 20px hsl(180 100% 50% / 0.5)" }}>
          ECHO DRIFT
        </h1>
        <div className="flex gap-6 text-sm">
          <span className="text-foreground">SCORE: <span className="text-primary font-bold">{score}</span></span>
          <span className="text-muted-foreground">HIGH: <span className="text-neon-yellow font-bold">{highScore}</span></span>
          <span className="text-muted-foreground">ECHOES: <span className="text-accent font-bold">{gameRef.current.echoes.length}</span></span>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        className="rounded-lg border border-border"
        style={{ 
          boxShadow: "0 0 40px hsl(180 100% 50% / 0.1), inset 0 0 40px hsl(240 20% 4% / 0.5)",
          imageRendering: "auto",
        }}
      />
      <p className="text-xs text-muted-foreground">
        Every move spawns echoes that replay your path. Survive your own ghosts.
      </p>
    </div>
  );
}
