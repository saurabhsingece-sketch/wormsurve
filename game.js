/**
 * FIFO Queue data structure for Wormsurve.
 * Front = oldest tail segment; Rear = newest head segment.
 */
class Queue {
  constructor() {
    this.items = [];
  }

  enqueue(element) {
    this.items.push(element);
  }

  dequeue() {
    if (this.isEmpty()) return null;
    return this.items.shift();
  }

  peekFront() {
    return this.isEmpty() ? null : this.items[0];
  }

  peekRear() {
    return this.isEmpty() ? null : this.items[this.items.length - 1];
  }

  size() {
    return this.items.length;
  }

  isEmpty() {
    return this.items.length === 0;
  }

  toArray() {
    return [...this.items];
  }

  clear() {
    this.items = [];
  }
}

const DIRECTIONS = {
  UP: { dx: 0, dy: -1 },
  DOWN: { dx: 0, dy: 1 },
  LEFT: { dx: -1, dy: 0 },
  RIGHT: { dx: 1, dy: 0 },
};

const OPPOSITE_DIR = {
  UP: "DOWN",
  DOWN: "UP",
  LEFT: "RIGHT",
  RIGHT: "LEFT",
};

const BEST_TIME_STORAGE_KEY = "wormsurve_best_seconds";

class WormsurveGame {
  constructor() {
    // DOM Elements
    this.screenHome = document.getElementById("screen-home");
    this.screenGame = document.getElementById("screen-game");
    this.screenGameOver = document.getElementById("screen-gameover");

    this.btnHome = document.getElementById("btn-home");
    this.btnPause = document.getElementById("btn-pause");
    this.btnStart = document.getElementById("btn-start");
    this.btnResume = document.getElementById("btn-resume");
    this.btnRestartPause = document.getElementById("btn-restart-pause");
    this.btnRestart = document.getElementById("btn-restart");
    this.btnPlayAgain = document.getElementById("btn-play-again");
    this.btnGoHome = document.getElementById("btn-go-home");

    this.statusHeaderPill = document.getElementById("status-header-pill");
    this.pauseOverlay = document.getElementById("pause-overlay");
    this.arenaToast = document.getElementById("arena-toast");

    this.canvas = document.getElementById("arena-canvas");
    this.ctx = this.canvas.getContext("2d");

    this.timerDot = document.getElementById("timer-dot");
    this.timerValue = document.getElementById("timer-value");
    this.statBalls = document.getElementById("stat-balls");
    this.statLength = document.getElementById("stat-length");
    this.statWalls = document.getElementById("stat-walls");
    this.queueOpBadge = document.getElementById("queue-op-badge");
    this.queueNodes = document.getElementById("queue-nodes");

    this.homeBestTime = document.getElementById("home-best-time");
    this.goTime = document.getElementById("go-time");
    this.goBestBadge = document.getElementById("go-best-badge");
    this.goBalls = document.getElementById("go-balls");
    this.goMaxLength = document.getElementById("go-max-length");
    this.goWalls = document.getElementById("go-walls");
    this.goHits = document.getElementById("go-hits");

    // Configuration
    this.tickMs = 165;
    this.gridSize = 12;
    this.initialBallCount = 3;

    // Runtime state
    this.wormQueue = new Queue();
    this.balls = [];
    this.walls = [];
    this.direction = "RIGHT";
    this.pendingDirection = "RIGHT";
    this.elapsedSeconds = 0;
    this.ballsEaten = 0;
    this.maxLength = 0;
    this.wallHits = 0;
    this.isRunning = false;
    this.isPaused = false;
    this.hitFlashFrames = 0;
    this.newestWallKey = null;

    this.tickHandle = null;
    this.timerHandle = null;
    this.toastHandle = null;

    this.bindEvents();
    this.refreshBestTimeDisplay();
  }

  bindEvents() {
    // Segmented setup buttons
    document.querySelectorAll("#speed-options .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#speed-options .seg-btn").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
        this.tickMs = Number(btn.dataset.speed);
      });
    });

    document.querySelectorAll("#grid-options .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#grid-options .seg-btn").forEach((b) => b.classList.remove("is-active"));
        btn.classList.add("is-active");
        this.gridSize = Number(btn.dataset.grid);
      });
    });

    // Screen navigation & action buttons
    this.btnStart.addEventListener("click", () => this.startGame());
    this.btnHome.addEventListener("click", () => this.showHomeScreen());
    this.btnGoHome.addEventListener("click", () => this.showHomeScreen());
    this.btnPlayAgain.addEventListener("click", () => this.startGame());
    this.btnRestart.addEventListener("click", () => this.startGame());
    this.btnRestartPause.addEventListener("click", () => this.startGame());
    this.btnPause.addEventListener("click", () => this.togglePause());
    this.btnResume.addEventListener("click", () => this.togglePause());

    // Keyboard steering
    window.addEventListener("keydown", (e) => {
      if (!this.isRunning) return;

      const keyMap = {
        ArrowUp: "UP",
        KeyW: "UP",
        ArrowDown: "DOWN",
        KeyS: "DOWN",
        ArrowLeft: "LEFT",
        KeyA: "LEFT",
        ArrowRight: "RIGHT",
        KeyD: "RIGHT",
      };

      if (e.code === "Space") {
        e.preventDefault();
        this.togglePause();
        return;
      }

      const nextDir = keyMap[e.code];
      if (nextDir) {
        e.preventDefault();
        this.queueDirection(nextDir);
      }
    });

    // On-screen D-pad
    document.querySelectorAll(".dpad-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!this.isRunning || this.isPaused) return;
        this.queueDirection(btn.dataset.dir);
      });
    });
  }

  queueDirection(nextDir) {
    if (this.wormQueue.size() > 1 && OPPOSITE_DIR[this.direction] === nextDir) {
      return;
    }
    this.pendingDirection = nextDir;
  }

  showHomeScreen() {
    this.stopLoops();
    this.isRunning = false;
    this.isPaused = false;

    this.screenGameOver.classList.add("hidden");
    this.screenGame.classList.add("hidden");
    this.screenHome.classList.remove("hidden");
    this.btnPause.classList.add("hidden");
    this.statusHeaderPill.textContent = "GUIDE";
    this.refreshBestTimeDisplay();
  }

  startGame() {
    this.stopLoops();

    // Switch to Gameplay Screen
    this.screenHome.classList.add("hidden");
    this.screenGameOver.classList.add("hidden");
    this.pauseOverlay.classList.add("hidden");
    this.screenGame.classList.remove("hidden");
    this.btnPause.classList.remove("hidden");
    this.btnPause.textContent = "PAUSE";
    this.statusHeaderPill.textContent = "STATUS";

    // Initialize FIFO Queue & Arena
    this.wormQueue.clear();
    const midY = Math.floor(this.gridSize / 2);
    const startX = Math.max(1, Math.floor(this.gridSize / 3) - 1);

    // Enqueue tail -> head so front is oldest, rear is head
    this.wormQueue.enqueue({ x: startX, y: midY });
    this.wormQueue.enqueue({ x: startX + 1, y: midY });
    this.wormQueue.enqueue({ x: startX + 2, y: midY });

    this.direction = "RIGHT";
    this.pendingDirection = "RIGHT";
    this.elapsedSeconds = 0;
    this.ballsEaten = 0;
    this.maxLength = this.wormQueue.size();
    this.wallHits = 0;
    this.balls = [];
    this.walls = [];
    this.hitFlashFrames = 0;
    this.newestWallKey = null;
    this.isRunning = true;
    this.isPaused = false;

    for (let i = 0; i < this.initialBallCount; i++) {
      this.spawnBall();
    }

    this.timerDot.classList.remove("is-paused");
    this.updateQueueBadge("Initialized — 3 segments in queue", "neutral");
    this.updateStatusUI();
    this.drawArena();

    this.tickHandle = setInterval(() => this.step(), this.tickMs);
    this.timerHandle = setInterval(() => {
      if (!this.isPaused && this.isRunning) {
        this.elapsedSeconds += 1;
        this.timerValue.textContent = this.formatTime(this.elapsedSeconds);
      }
    }, 1000);
  }

  togglePause() {
    if (!this.isRunning) return;
    this.isPaused = !this.isPaused;
    this.pauseOverlay.classList.toggle("hidden", !this.isPaused);
    this.btnPause.textContent = this.isPaused ? "RESUME" : "PAUSE";
    this.timerDot.classList.toggle("is-paused", this.isPaused);
  }

  stopLoops() {
    if (this.tickHandle) {
      clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
    if (this.timerHandle) {
      clearInterval(this.timerHandle);
      this.timerHandle = null;
    }
  }

  step() {
    if (!this.isRunning || this.isPaused) return;

    this.direction = this.pendingDirection;
    const head = this.wormQueue.peekRear();
    if (!head) {
      this.triggerGameOver();
      return;
    }

    const delta = DIRECTIONS[this.direction];
    const nextHead = { x: head.x + delta.dx, y: head.y + delta.dy };

    const outOfBounds =
      nextHead.x < 0 ||
      nextHead.x >= this.gridSize ||
      nextHead.y < 0 ||
      nextHead.y >= this.gridSize;
    const hitWall = this.walls.some((w) => w.x === nextHead.x && w.y === nextHead.y);

    if (outOfBounds || hitWall) {
      // Rule 4: Wall hit removes oldest segment from the front (FIFO dequeue)
      const removed = this.wormQueue.dequeue();
      this.wallHits += 1;
      this.hitFlashFrames = 2;

      if (removed) {
        this.updateQueueBadge(`DEQUEUE(${removed.x},${removed.y}) [WALL HIT]`, "hit");
        this.showToast("Wall hit! Dequeued oldest segment (-1)", "hit");
      }

      this.updateStatusUI();
      this.drawArena();

      if (this.wormQueue.isEmpty()) {
        this.triggerGameOver();
      }
      return;
    }

    // Rule 1: Enqueue new head cell at rear
    this.wormQueue.enqueue(nextHead);

    const eatenIdx = this.balls.findIndex((b) => b.x === nextHead.x && b.y === nextHead.y);
    if (eatenIdx !== -1) {
      // Rule 2 & 3: Ball eaten -> do not dequeue (grows +1), spawn replacement ball + new wall
      this.balls.splice(eatenIdx, 1);
      this.ballsEaten += 1;
      if (this.wormQueue.size() > this.maxLength) {
        this.maxLength = this.wormQueue.size();
      }

      this.spawnBall();
      this.spawnWall(nextHead);

      this.updateQueueBadge(`ENQUEUE(${nextHead.x},${nextHead.y}) [GREW +1]`, "eat");
      this.showToast("Yum! Enqueued head (+1) & spawned wall", "eat");
    } else {
      // Rule 1: No ball eaten -> dequeue oldest segment from front
      this.wormQueue.dequeue();
      this.updateQueueBadge(`ENQ(${nextHead.x},${nextHead.y}) + DEQ(front)`, "neutral");
    }

    if (this.hitFlashFrames > 0) this.hitFlashFrames -= 1;

    this.updateStatusUI();
    this.drawArena();
  }

  getOccupiedKeys(extraKeys = []) {
    const set = new Set(extraKeys);
    this.wormQueue.toArray().forEach((seg) => set.add(`${seg.x},${seg.y}`));
    this.balls.forEach((b) => set.add(`${b.x},${b.y}`));
    this.walls.forEach((w) => set.add(`${w.x},${w.y}`));
    return set;
  }

  pickRandomFreeCell(avoidKeys = []) {
    const occupied = this.getOccupiedKeys(avoidKeys);
    const free = [];
    for (let y = 0; y < this.gridSize; y++) {
      for (let x = 0; x < this.gridSize; x++) {
        if (!occupied.has(`${x},${y}`)) {
          free.push({ x, y });
        }
      }
    }
    if (free.length === 0) return null;
    return free[Math.floor(Math.random() * free.length)];
  }

  spawnBall() {
    const cell = this.pickRandomFreeCell();
    if (cell) this.balls.push(cell);
  }

  spawnWall(headPos) {
    // Keep the single cell directly in front of the worm clear on spawn tick for fairness
    const delta = DIRECTIONS[this.direction];
    const aheadKey = `${headPos.x + delta.dx},${headPos.y + delta.dy}`;
    const cell = this.pickRandomFreeCell([aheadKey]);
    if (cell) {
      this.walls.push(cell);
      this.newestWallKey = `${cell.x},${cell.y}`;
    }
  }

  triggerGameOver() {
    this.stopLoops();
    this.isRunning = false;
    this.btnPause.classList.add("hidden");

    const best = this.getBestSeconds();
    const isNewBest = this.elapsedSeconds > best && this.elapsedSeconds > 0;
    if (isNewBest) {
      this.saveBestSeconds(this.elapsedSeconds);
    }

    this.goTime.textContent = this.formatTime(this.elapsedSeconds);
    this.goBestBadge.classList.toggle("hidden", !isNewBest);
    this.goBalls.textContent = String(this.ballsEaten);
    this.goMaxLength.textContent = String(this.maxLength);
    this.goWalls.textContent = String(this.walls.length);
    this.goHits.textContent = String(this.wallHits);

    this.screenGameOver.classList.remove("hidden");
  }

  updateStatusUI() {
    this.timerValue.textContent = this.formatTime(this.elapsedSeconds);
    this.statBalls.textContent = String(this.ballsEaten);
    this.statLength.textContent = String(this.wormQueue.size());
    this.statWalls.textContent = String(this.walls.length);

    // Render live BODY QUEUE nodes (front -> rear)
    const segments = this.wormQueue.toArray();
    this.queueNodes.innerHTML = "";

    if (segments.length === 0) {
      const emptyEl = document.createElement("span");
      emptyEl.style.fontSize = "0.8rem";
      emptyEl.style.color = "#991b1b";
      emptyEl.style.fontWeight = "800";
      emptyEl.textContent = "EMPTY (0 segments)";
      this.queueNodes.appendChild(emptyEl);
      return;
    }

    segments.forEach((seg, idx) => {
      const node = document.createElement("div");
      const isFront = idx === 0;
      const isRear = idx === segments.length - 1;

      node.className = "q-node";
      if (isFront) node.classList.add("q-node--front");
      if (isRear) node.classList.add("q-node--rear");

      node.title = `${isRear ? "Rear (Head)" : isFront ? "Front (Oldest)" : "Body"} at (${seg.x}, ${seg.y})`;
      node.textContent = isRear ? "H" : String(idx + 1);
      this.queueNodes.appendChild(node);
    });
  }

  updateQueueBadge(text, mode) {
    this.queueOpBadge.textContent = text;
    this.queueOpBadge.classList.remove("is-eat", "is-hit");
    if (mode === "eat") this.queueOpBadge.classList.add("is-eat");
    if (mode === "hit") this.queueOpBadge.classList.add("is-hit");
  }

  showToast(message, type) {
    if (this.toastHandle) clearTimeout(this.toastHandle);
    this.arenaToast.textContent = message;
    this.arenaToast.className = `arena-toast arena-toast--${type}`;
    this.toastHandle = setTimeout(() => {
      this.arenaToast.classList.add("hidden");
    }, 1100);
  }

  drawArena() {
    const ctx = this.ctx;
    const size = this.canvas.width;
    const cell = size / this.gridSize;

    // 1. Checkerboard Grass
    for (let y = 0; y < this.gridSize; y++) {
      for (let x = 0; x < this.gridSize; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? "#6be397" : "#52d381";
        ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }

    // Optional red hit flash tint
    if (this.hitFlashFrames > 0) {
      ctx.fillStyle = "rgba(220, 38, 38, 0.22)";
      ctx.fillRect(0, 0, size, size);
    }

    // 2. Walls (textured brick blocks)
    this.walls.forEach((wall) => {
      const px = wall.x * cell + 2;
      const py = wall.y * cell + 2;
      const pw = cell - 4;
      const ph = cell - 4;
      const isNew = `${wall.x},${wall.y}` === this.newestWallKey;

      ctx.fillStyle = isNew ? "#b45309" : "#9a3412";
      ctx.strokeStyle = "#291203";
      ctx.lineWidth = 2.5;
      this.roundRect(ctx, px, py, pw, ph, 6, true, true);

      // Brick highlight & seam
      ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
      ctx.fillRect(px + 3, py + 3, pw - 6, 4);
      ctx.strokeStyle = "#451a03";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px + 2, py + ph / 2);
      ctx.lineTo(px + pw - 2, py + ph / 2);
      ctx.moveTo(px + pw / 2, py + 2);
      ctx.lineTo(px + pw / 2, py + ph / 2);
      ctx.stroke();
    });

    // 3. Food Balls (shiny cherry/apple balls)
    this.balls.forEach((ball) => {
      const cx = (ball.x + 0.5) * cell;
      const cy = (ball.y + 0.54) * cell;
      const r = cell * 0.31;

      // Stem & leaf
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r + 1);
      ctx.quadraticCurveTo(cx + 3, cy - r - 6, cx + 6, cy - r - 7);
      ctx.stroke();

      ctx.fillStyle = "#16a34a";
      ctx.beginPath();
      ctx.ellipse(cx + 5, cy - r - 4, 4.5, 2.5, -0.4, 0, Math.PI * 2);
      ctx.fill();

      // Ball body
      const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 2, cx, cy, r);
      grad.addColorStop(0, "#fca5a5");
      grad.addColorStop(0.35, "#ef4444");
      grad.addColorStop(1, "#b91c1c");
      ctx.fillStyle = grad;
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Shine
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      ctx.beginPath();
      ctx.arc(cx - r * 0.34, cy - r * 0.34, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
    });

    // 4. Worm Segments (FIFO Queue: front -> rear)
    const segments = this.wormQueue.toArray();
    segments.forEach((seg, idx) => {
      const isHead = idx === segments.length - 1;
      const cx = (seg.x + 0.5) * cell;
      const cy = (seg.y + 0.5) * cell;
      const r = isHead ? cell * 0.4 : cell * 0.36;

      ctx.fillStyle = isHead ? "#fb923c" : "#facc15";
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (isHead) {
        this.drawWormHeadDetails(ctx, cx, cy, r);
      }
    });
  }

  drawWormHeadDetails(ctx, cx, cy, r) {
    const d = DIRECTIONS[this.direction];
    // Forked tongue pointing in movement direction
    const tx = cx + d.dx * (r + 7);
    const ty = cy + d.dy * (r + 7);
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + d.dx * (r - 1), cy + d.dy * (r - 1));
    ctx.lineTo(tx, ty);
    if (d.dx !== 0) {
      ctx.lineTo(tx + d.dx * 4, ty - 4);
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx + d.dx * 4, ty + 4);
    } else {
      ctx.lineTo(tx - 4, ty + d.dy * 4);
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx + 4, ty + d.dy * 4);
    }
    ctx.stroke();

    // Eyes perpendicular to direction
    const perpX = d.dy !== 0 ? 1 : 0;
    const perpY = d.dx !== 0 ? 1 : 0;
    const eyeSpread = r * 0.38;
    const eyeForward = r * 0.18;

    [-1, 1].forEach((side) => {
      const ex = cx + d.dx * eyeForward + perpX * side * eyeSpread;
      const ey = cy + d.dy * eyeForward + perpY * side * eyeSpread;
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(ex, ey, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.arc(ex + d.dx * 1.5, ey + d.dy * 1.5, r * 0.11, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  roundRect(ctx, x, y, w, h, radius, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }

  formatTime(totalSeconds) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  getBestSeconds() {
    try {
      return Number(localStorage.getItem(BEST_TIME_STORAGE_KEY) || 0);
    } catch {
      return 0;
    }
  }

  saveBestSeconds(seconds) {
    try {
      localStorage.setItem(BEST_TIME_STORAGE_KEY, String(seconds));
    } catch {
      // Ignore storage errors in restricted environments
    }
  }

  refreshBestTimeDisplay() {
    const best = this.getBestSeconds();
    this.homeBestTime.innerHTML = `Best Survival Time: <strong>${this.formatTime(best)}</strong>`;
  }
}

window.addEventListener("DOMContentLoaded", () => {
  window.wormsurveApp = new WormsurveGame();
});
