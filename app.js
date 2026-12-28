(() => {
  'use strict';

  const ROUNDS_PER_GAME = 10;
  const CHOICES_PER_ROUND = 4;

  const ALL_MOVIES = (Array.isArray(window.MOVIES) ? window.MOVIES : []).filter(
    (m) => m && m.frame && !m.excluded
  );

  // Elements
  const viewStart = document.getElementById('view-start');
  const viewQuiz = document.getElementById('view-quiz');
  const viewResult = document.getElementById('view-result');
  const homeBtn = document.getElementById('home-btn');
  const playRandomBtn = document.getElementById('play-random-btn');
  const seedForm = document.getElementById('seed-form');
  const seedInput = document.getElementById('seed-input');

  const roundCounter = document.getElementById('round-counter');
  const scoreCounter = document.getElementById('score-counter');
  const activeSeedCode = document.getElementById('active-seed-code');
  const progressFill = document.getElementById('progress-fill');
  const quizFrameImg = document.getElementById('quiz-frame-img');
  const choicesGrid = document.getElementById('choices-grid');
  const srFeedback = document.getElementById('sr-feedback');
  const nextBtn = document.getElementById('next-btn');
  const nextBtnLabel = document.getElementById('next-btn-label');

  const resultSeedCode = document.getElementById('result-seed-code');
  const resultScoreNum = document.getElementById('result-score-num');
  const resultScoreTotal = document.getElementById('result-score-total');
  const resultHeading = document.getElementById('result-heading');
  const resultDots = document.getElementById('result-dots');
  const resultList = document.getElementById('result-list');
  const resultWatermarkSeed = document.getElementById('result-watermark-seed');
  const replaySeedBtn = document.getElementById('replay-seed-btn');
  const playAgainBtn = document.getElementById('play-again-btn');

  // Inline SVG icon builders (no emojis)
  function createIconSvg(kind, className = '') {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.5');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    if (className) svg.setAttribute('class', className);

    if (kind === 'check') {
      const p = document.createElementNS(ns, 'polyline');
      p.setAttribute('points', '20 6 9 17 4 12');
      svg.append(p);
    } else if (kind === 'x') {
      const l1 = document.createElementNS(ns, 'line');
      l1.setAttribute('x1', '18');
      l1.setAttribute('y1', '6');
      l1.setAttribute('x2', '6');
      l1.setAttribute('y2', '18');
      const l2 = document.createElementNS(ns, 'line');
      l2.setAttribute('x1', '6');
      l2.setAttribute('y1', '6');
      l2.setAttribute('x2', '18');
      l2.setAttribute('y2', '18');
      svg.append(l1, l2);
    } else if (kind === 'external') {
      svg.setAttribute('stroke-width', '2');
      const p1 = document.createElementNS(ns, 'path');
      p1.setAttribute('d', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6');
      const p2 = document.createElementNS(ns, 'polyline');
      p2.setAttribute('points', '15 3 21 3 21 9');
      const l = document.createElementNS(ns, 'line');
      l.setAttribute('x1', '10');
      l.setAttribute('y1', '14');
      l.setAttribute('x2', '21');
      l.setAttribute('y2', '3');
      svg.append(p1, p2, l);
    }
    return svg;
  }

  // Prevent flashing the previous movie's screenshot when loading a new frame
  let frameLoadToken = 0;

  function clearFrameImage() {
    frameLoadToken += 1;
    quizFrameImg.classList.add('is-loading');
    quizFrameImg.removeAttribute('src');
  }

  function setFrameImage(src, altText) {
    const token = ++frameLoadToken;
    quizFrameImg.classList.add('is-loading');
    quizFrameImg.removeAttribute('src');
    quizFrameImg.alt = altText;

    const loader = new Image();
    loader.onload = () => {
      if (token !== frameLoadToken) return;
      quizFrameImg.src = src;
      requestAnimationFrame(() => {
        if (token === frameLoadToken) {
          quizFrameImg.classList.remove('is-loading');
        }
      });
    };
    loader.onerror = () => {
      if (token !== frameLoadToken) return;
      quizFrameImg.src = src;
      quizFrameImg.classList.remove('is-loading');
    };
    loader.src = src;
  }

  // Game state
  let state = {
    seed: '',
    rounds: [],
    index: 0,
    score: 0,
    answered: false,
    history: [],
  };

  // Seeded PRNG (deterministic across browsers)
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(seedInt) {
    let a = seedInt >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function generateSeed() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  function normalizeSeed(raw) {
    const clean = (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (clean === 'KNZ') return 'KNZ';
    const digits = clean.replace(/\D/g, '');
    if (digits.length === 4) return digits;
    if (digits.length > 0) return digits.padStart(4, '0');
    return generateSeed();
  }

  let knzLoadPromise = null;
  function loadKnzMovies() {
    if (Array.isArray(window.KNZ_MOVIES) && window.KNZ_MOVIES.length >= 4) {
      return Promise.resolve(window.KNZ_MOVIES);
    }
    if (!knzLoadPromise) {
      knzLoadPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'knz.js';
        s.onload = () => {
          if (Array.isArray(window.KNZ_MOVIES) && window.KNZ_MOVIES.length >= 4) {
            resolve(window.KNZ_MOVIES);
          } else {
            reject(new Error('KNZ movie list unavailable'));
          }
        };
        s.onerror = () => reject(new Error('Could not load KNZ challenge'));
        document.head.append(s);
      });
    }
    return knzLoadPromise;
  }

  function shuffleWithRng(arr, rng) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function buildRounds(seed, pool, countOverride) {
    const rng = mulberry32(hashSeed(seed));
    const targetCount = countOverride || ROUNDS_PER_GAME;
    const count = Math.min(targetCount, pool.length);
    const chosen = shuffleWithRng(pool, rng).slice(0, count);

    return chosen.map((correct) => {
      const distractors = shuffleWithRng(
        pool.filter((m) => m.id !== correct.id),
        rng
      ).slice(0, CHOICES_PER_ROUND - 1);
      const options = shuffleWithRng([correct, ...distractors], rng);
      return { movie: correct, options };
    });
  }

  // Views
  function showView(name) {
    viewStart.hidden = name !== 'start';
    viewQuiz.hidden = name !== 'quiz';
    viewResult.hidden = name !== 'result';
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function updateUrlSeed(seed) {
    try {
      const url = new URL(window.location.href);
      if (seed) {
        url.searchParams.set('seed', seed);
      } else {
        url.searchParams.delete('seed');
      }
      window.history.replaceState({}, '', url);
    } catch {
      // Ignore on restricted file:// environments
    }
  }

  async function startGame(rawSeed) {
    clearFrameImage();
    const seed = normalizeSeed(rawSeed);
    let pool = ALL_MOVIES;
    let roundCount = ROUNDS_PER_GAME;

    if (seed === 'KNZ') {
      try {
        const knzPool = await loadKnzMovies();
        pool = knzPool.filter((m) => m && m.frame);
        roundCount = pool.length;
      } catch {
        alert('This special seed is not ready yet.');
        return;
      }
    }

    if (pool.length < 4) {
      alert('Not enough movies loaded yet. Make sure movies.js has at least 4 movies.');
      return;
    }

    state = {
      seed,
      rounds: buildRounds(seed, pool, roundCount),
      index: 0,
      score: 0,
      answered: false,
      history: [],
    };
    activeSeedCode.textContent = seed;
    updateUrlSeed(seed);
    renderRound();
    showView('quiz');
  }

  function renderRound() {
    const round = state.rounds[state.index];
    const total = state.rounds.length;
    state.answered = false;

    roundCounter.textContent = `Movie ${state.index + 1} / ${total}`;
    scoreCounter.textContent = String(state.score);
    progressFill.style.inlineSize = `${((state.index + 1) / total) * 100}%`;

    setFrameImage(round.movie.frame, `Frame from movie ${state.index + 1} of ${total}`);

    srFeedback.textContent = '';
    nextBtn.hidden = true;
    nextBtnLabel.textContent = state.index === total - 1 ? 'See Results' : 'Next Movie';

    choicesGrid.innerHTML = '';
    round.options.forEach((opt) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice-btn';
      btn.dataset.movieId = opt.id;

      const lat = document.createElement('span');
      lat.className = 'choice-lat';
      lat.textContent = opt.title_lat;

      const ar = document.createElement('span');
      ar.className = 'choice-ar';
      ar.lang = 'ar';
      ar.dir = 'rtl';
      ar.textContent = opt.title_ar;

      btn.append(lat, ar);
      btn.addEventListener('click', () => handleAnswer(opt, btn));
      choicesGrid.append(btn);
    });
  }

  function handleAnswer(selectedMovie, clickedBtn) {
    if (state.answered) return;
    state.answered = true;

    const round = state.rounds[state.index];
    const isCorrect = selectedMovie.id === round.movie.id;

    if (isCorrect) {
      state.score += 1;
      scoreCounter.textContent = String(state.score);
      srFeedback.textContent = 'Correct answer.';
    } else {
      srFeedback.textContent = 'Incorrect answer.';
    }

    state.history.push({
      movie: round.movie,
      selected: selectedMovie,
      correct: isCorrect,
    });

    // Do not reveal the correct answer when an incorrect option is selected
    const buttons = choicesGrid.querySelectorAll('.choice-btn');
    buttons.forEach((btn) => {
      btn.disabled = true;
      if (btn === clickedBtn) {
        btn.classList.add(isCorrect ? 'is-correct' : 'is-wrong');
      } else {
        btn.classList.add('is-dim');
      }
    });

    nextBtn.hidden = false;
    nextBtn.focus({ preventScroll: true });
  }

  function getVerdict(score, total) {
    const ratio = total ? score / total : 0;
    if (ratio === 1) return 'Perfect score!';
    if (ratio >= 0.8) return 'Great job!';
    if (ratio >= 0.6) return 'Pretty good!';
    if (ratio >= 0.4) return 'Not bad!';
    return 'Time for a movie night';
  }

  function getTimestampUrl(movie) {
    const ts = Number.isFinite(movie.timestamp) && movie.timestamp > 0 ? Math.floor(movie.timestamp) : 0;
    return `https://www.youtube.com/watch?v=${encodeURIComponent(movie.id)}&t=${ts}s`;
  }

  function showResults() {
    clearFrameImage();
    const total = state.rounds.length;
    resultSeedCode.textContent = state.seed;
    resultWatermarkSeed.textContent = state.seed;
    resultScoreNum.textContent = String(state.score);
    resultScoreTotal.textContent = ` / ${total}`;
    resultHeading.textContent = getVerdict(state.score, total);

    resultDots.innerHTML = '';
    resultList.innerHTML = '';

    state.history.forEach((item, idx) => {
      const dot = document.createElement('span');
      dot.className = `dot ${item.correct ? 'ok' : 'bad'}`;
      dot.title = `${idx + 1}. ${item.movie.title_lat}`;
      dot.append(createIconSvg(item.correct ? 'check' : 'x'));
      resultDots.append(dot);

      const li = document.createElement('li');
      const link = document.createElement('a');
      link.className = `result-item-link ${item.correct ? 'ok' : 'bad'}`;
      link.href = getTimestampUrl(item.movie);
      link.target = '_blank';
      link.rel = 'noopener noreferrer';

      const statusIcon = document.createElement('span');
      statusIcon.className = 'result-item-status';
      statusIcon.append(createIconSvg(item.correct ? 'check' : 'x'));

      const titleWrap = document.createElement('span');
      titleWrap.className = 'result-item-title';

      const lat = document.createElement('span');
      lat.className = 'lat';
      lat.textContent = `${idx + 1}. ${item.movie.title_lat}`;

      const ar = document.createElement('span');
      ar.className = 'ar';
      ar.lang = 'ar';
      ar.dir = 'rtl';
      ar.textContent = item.movie.title_ar;

      titleWrap.append(lat, ar);
      link.append(statusIcon, titleWrap, createIconSvg('external', 'result-item-ext'));
      li.append(link);
      resultList.append(li);
    });

    showView('result');
  }

  function advanceRound() {
    if (!state.answered) return;
    if (state.index < state.rounds.length - 1) {
      state.index += 1;
      renderRound();
    } else {
      showResults();
    }
  }

  // Copy button with fallback
  const copyTimers = new WeakMap();
  let lastAnnouncement = '';

  function legacyCopy(text) {
    const previousFocus = document.activeElement;
    const field = Object.assign(document.createElement('textarea'), { value: text });
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
    document.body.append(field);
    field.select();
    try {
      return document.execCommand('copy');
    } finally {
      field.remove();
      previousFocus?.focus({ preventScroll: true });
    }
  }

  function reportCopy(button, ok) {
    const tip = button.nextElementSibling;
    clearTimeout(copyTimers.get(button));
    button.removeAttribute('data-copied');
    button.removeAttribute('data-failed');
    let message = ok ? 'Copied!' : 'Copy failed';
    if (message === lastAnnouncement) message += '\u00A0';
    lastAnnouncement = message;

    if (tip) tip.textContent = '';
    void button.offsetWidth;
    button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
    requestAnimationFrame(() => {
      if (tip) tip.textContent = message;
    });

    copyTimers.set(
      button,
      setTimeout(() => {
        button.removeAttribute('data-copied');
        button.removeAttribute('data-failed');
        if (tip) tip.textContent = '';
      }, 2000)
    );
  }

  async function handleCopy(button, target) {
    const text = target.matches('input, textarea')
      ? target.value
      : (target.innerText || target.textContent || '').trim();
    if (!text) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        reportCopy(button, true);
      } else if (legacyCopy(text)) {
        reportCopy(button, true);
      } else {
        reportCopy(button, false);
      }
    } catch {
      reportCopy(button, legacyCopy(text));
    }
  }

  if ('CommandEvent' in window) {
    document.addEventListener(
      'command',
      (event) => {
        if (event.command === '--copy') handleCopy(event.source, event.target);
      },
      true
    );
  } else {
    document.addEventListener('click', (event) => {
      if (event.defaultPrevented) return;
      const button = event.target.closest('button[command="--copy"]');
      if (!button) return;
      const target = document.getElementById(button.getAttribute('commandfor'));
      if (target) handleCopy(button, target);
    });
  }

  // Event wiring
  homeBtn.addEventListener('click', () => {
    clearFrameImage();
    updateUrlSeed('');
    showView('start');
  });

  playRandomBtn.addEventListener('click', () => startGame(generateSeed()));
  playAgainBtn.addEventListener('click', () => startGame(generateSeed()));
  replaySeedBtn.addEventListener('click', () => startGame(state.seed));
  nextBtn.addEventListener('click', advanceRound);

  seedInput.addEventListener('input', () => {
    seedInput.value = seedInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  });

  seedForm.addEventListener('submit', (e) => {
    e.preventDefault();
    startGame(seedInput.value);
  });

  document.addEventListener('keydown', (e) => {
    if (viewQuiz.hidden) return;
    if (e.target.matches('input, textarea')) return;
    if (state.answered && e.key === 'Enter' && document.activeElement !== nextBtn) {
      advanceRound();
    }
  });

  // Auto-load seed from URL if shared
  try {
    const params = new URLSearchParams(window.location.search);
    const urlSeed = params.get('seed');
    if (urlSeed) {
      const normalized = normalizeSeed(urlSeed);
      seedInput.value = normalized;
      startGame(normalized);
    }
  } catch {
    // ignore
  }
})();
