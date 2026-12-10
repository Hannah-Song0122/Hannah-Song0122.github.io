(function () {
  'use strict';

  // ----- Constants -----
  const COLS = 10;
  const ROWS = 20;
  const BLOCK = 30; // pixels per block on the main board canvas

  // ----- DOM references -----
  const boardCanvas = document.getElementById('board');
  const boardCtx = boardCanvas.getContext('2d');
  const nextCanvas = document.getElementById('next');
  const nextCtx = nextCanvas.getContext('2d');

  const scoreEl = document.getElementById('score');
  const levelEl = document.getElementById('level');
  const linesEl = document.getElementById('lines');
  const overlay = document.getElementById('overlay');
  const overlayTitle = document.getElementById('overlay-title');
  const overlayMessage = document.getElementById('overlay-message');
  const restartBtn = document.getElementById('restart-btn');

  // ----- Tetromino definitions -----
  const SHAPES = {
    I: { color: '#00e5ff', matrix: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]] },
    O: { color: '#ffd600', matrix: [[1, 1], [1, 1]] },
    T: { color: '#b388ff', matrix: [[0, 1, 0], [1, 1, 1], [0, 0, 0]] },
    S: { color: '#69f0ae', matrix: [[0, 1, 1], [1, 1, 0], [0, 0, 0]] },
    Z: { color: '#ff5252', matrix: [[1, 1, 0], [0, 1, 1], [0, 0, 0]] },
    J: { color: '#448aff', matrix: [[1, 0, 0], [1, 1, 1], [0, 0, 0]] },
    L: { color: '#ffab40', matrix: [[0, 0, 1], [1, 1, 1], [0, 0, 0]] }
  };
  const KEYS = Object.keys(SHAPES);

  // ----- Game state -----
  let board;
  let current;
  let next;
  let score = 0;
  let level = 1;
  let lines = 0;
  let dropInterval = 1000;
  let dropTimer = 0;
  let lastTime = 0;
  let running = false;
  let paused = false;
  let gameOver = false;
  let rafId = null;

  // ----- Setup helpers -----
  function emptyBoard() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  }

  function randomPiece() {
    const key = KEYS[Math.floor(Math.random() * KEYS.length)];
    const shape = SHAPES[key];
    const matrix = shape.matrix.map(function (row) { return row.slice(); });
    return {
      key: key,
      color: shape.color,
      matrix: matrix,
      x: Math.floor((COLS - matrix[0].length) / 2),
      y: key === 'I' ? -1 : 0
    };
  }

  function collides(piece, dx, dy, matrix) {
    const m = matrix || piece.matrix;
    dx = dx || 0;
    dy = dy || 0;
    for (let r = 0; r < m.length; r++) {
      for (let c = 0; c < m[r].length; c++) {
        if (!m[r][c]) continue;
        const nx = piece.x + c + dx;
        const ny = piece.y + r + dy;
        if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
        if (ny >= 0 && board[ny][nx]) return true;
      }
    }
    return false;
  }

  function rotateMatrix(matrix, dir) {
    const n = matrix.length;
    const m = matrix[0].length;
    const rotated = Array.from({ length: m }, function () { return Array(n).fill(0); });
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < m; c++) {
        if (dir > 0) rotated[c][n - 1 - r] = matrix[r][c];
        else rotated[m - 1 - c][r] = matrix[r][c];
      }
    }
    return rotated;
  }

  function tryRotate(dir) {
    const rotated = rotateMatrix(current.matrix, dir);
    const kicks = [0, -1, 1, -2, 2]; // simple wall kicks
    for (let i = 0; i < kicks.length; i++) {
      const k = kicks[i];
      if (!collides(current, k, 0, rotated)) {
        current.matrix = rotated;
        current.x += k;
        return;
      }
    }
  }

  function move(dx) {
    if (!collides(current, dx, 0)) current.x += dx;
  }

  function softDrop() {
    if (!collides(current, 0, 1)) {
      current.y++;
      score += 1;
      updateStats();
    } else {
      lockPiece();
    }
    dropTimer = 0;
  }

  function hardDrop() {
    let dist = 0;
    while (!collides(current, 0, 1)) {
      current.y++;
      dist++;
    }
    score += dist * 2;
    lockPiece();
    dropTimer = 0;
  }

  function lockPiece() {
    const matrix = current.matrix;
    const color = current.color;
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        if (!matrix[r][c]) continue;
        const y = current.y + r;
        const x = current.x + c;
        if (y < 0) { endGame(); return; }
        board[y][x] = color;
      }
    }
    clearLines();
    if (!gameOver) spawnNext();
  }

  function clearLines() {
    let cleared = 0;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (board[r].every(function (cell) { return cell; })) {
        board.splice(r, 1);
        board.unshift(Array(COLS).fill(null));
        cleared++;
        r++; // re-check the row that slid into this position
      }
    }
    if (cleared > 0) {
      const points = [0, 100, 300, 500, 800][cleared] * level;
      score += points;
      lines += cleared;
      const newLevel = Math.floor(lines / 10) + 1;
      if (newLevel > level) {
        level = newLevel;
        dropInterval = Math.max(100, 1000 - (level - 1) * 90);
      }
      updateStats();
    }
  }

  function spawnNext() {
    current = next;
    next = randomPiece();
    if (collides(current, 0, 0)) { endGame(); return; }
    drawNext();
  }

  function endGame() {
    gameOver = true;
    running = false;
    overlayTitle.textContent = 'Game Over';
    overlayMessage.textContent = 'Score: ' + score + ' · Lines: ' + lines + ' · Level: ' + level;
    overlay.classList.remove('hidden');
    restartBtn.textContent = 'Play Again';
  }

  function updateStats() {
    scoreEl.textContent = score;
    levelEl.textContent = level;
    linesEl.textContent = lines;
  }

  // ----- Rendering -----
  function drawCell(ctx, x, y, size, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(x, y, size, size * 0.18);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(x, y + size * 0.82, size, size * 0.18);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
  }

  function drawBoard() {
    boardCtx.clearRect(0, 0, boardCanvas.width, boardCanvas.height);
    boardCtx.strokeStyle = 'rgba(255,255,255,0.06)';
    for (let c = 1; c < COLS; c++) {
      boardCtx.beginPath();
      boardCtx.moveTo(c * BLOCK, 0);
      boardCtx.lineTo(c * BLOCK, ROWS * BLOCK);
      boardCtx.stroke();
    }
    for (let r = 1; r < ROWS; r++) {
      boardCtx.beginPath();
      boardCtx.moveTo(0, r * BLOCK);
      boardCtx.lineTo(COLS * BLOCK, r * BLOCK);
      boardCtx.stroke();
    }
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (board[r][c]) drawCell(boardCtx, c * BLOCK, r * BLOCK, BLOCK, board[r][c]);
      }
    }
    if (current) {
      for (let r = 0; r < current.matrix.length; r++) {
        for (let c = 0; c < current.matrix[r].length; c++) {
          if (!current.matrix[r][c]) continue;
          const y = current.y + r;
          if (y < 0) continue;
          drawCell(boardCtx, (current.x + c) * BLOCK, y * BLOCK, BLOCK, current.color);
        }
      }
    }
  }

  function drawNext() {
    nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
    if (!next) return;
    const size = 24;
    const m = next.matrix;
    let minR = m.length, maxR = -1, minC = m[0].length, maxC = -1;
    for (let r = 0; r < m.length; r++) {
      for (let c = 0; c < m[r].length; c++) {
        if (m[r][c]) {
          minR = Math.min(minR, r);
          maxR = Math.max(maxR, r);
          minC = Math.min(minC, c);
          maxC = Math.max(maxC, c);
        }
      }
    }
    const w = (maxC - minC + 1) * size;
    const h = (maxR - minR + 1) * size;
    const ox = (nextCanvas.width - w) / 2 - minC * size;
    const oy = (nextCanvas.height - h) / 2 - minR * size;
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (m[r][c]) drawCell(nextCtx, ox + c * size, oy + r * size, size, next.color);
      }
    }
  }

  // ----- Game loop -----
  function loop(time) {
    if (!running) return;
    const delta = time - lastTime;
    lastTime = time;
    if (!paused && !gameOver) {
      dropTimer += delta;
      if (dropTimer > dropInterval) {
        dropTimer = 0;
        if (!collides(current, 0, 1)) current.y++;
        else lockPiece();
      }
      drawBoard();
    }
    rafId = requestAnimationFrame(loop);
  }

  function startGame() {
    board = emptyBoard();
    score = 0;
    level = 1;
    lines = 0;
    dropInterval = 1000;
    dropTimer = 0;
    gameOver = false;
    paused = false;
    running = true;
    current = randomPiece();
    next = randomPiece();
    updateStats();
    drawNext();
    overlay.classList.add('hidden');
    lastTime = performance.now();
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }

  function togglePause() {
    if (gameOver || !running) return;
    paused = !paused;
    if (paused) {
      overlayTitle.textContent = 'Paused';
      overlayMessage.textContent = 'Press P to resume.';
      overlay.classList.remove('hidden');
    } else {
      overlay.classList.add('hidden');
      lastTime = performance.now();
    }
  }

  // ----- Input -----
  document.addEventListener('keydown', function (e) {
    if (e.key === 'p' || e.key === 'P') {
      togglePause();
      return;
    }
    if (paused || gameOver) return;
    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault();
        move(-1);
        break;
      case 'ArrowRight':
        e.preventDefault();
        move(1);
        break;
      case 'ArrowDown':
        e.preventDefault();
        softDrop();
        break;
      case 'ArrowUp':
      case 'x':
      case 'X':
        e.preventDefault();
        tryRotate(1);
        break;
      case 'z':
      case 'Z':
        e.preventDefault();
        tryRotate(-1);
        break;
      case ' ':
        e.preventDefault();
        hardDrop();
        break;
      default:
        return;
    }
    drawBoard();
  });

  restartBtn.addEventListener('click', startGame);

  // ----- Start immediately on page load -----
  startGame();
})();
