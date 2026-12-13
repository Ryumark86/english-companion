import { STORIES, STORY_LEVELS } from './lessons.js';
import { comparePhrase, scoreLabel as scoreText } from './shadow.js';

const $ = (sel) => document.querySelector(sel);

const chatEl = $('#chat');
const inputEl = $('#input');
const sendBtn = $('#sendBtn');
const micBtn = $('#micBtn');
const levelEl = $('#level');
const voiceToggle = $('#voiceToggle');
const statusEl = $('#status');
const avatarWrap = $('#avatarWrap');
const avatarEl = $('#avatar');
const composer = $('#composer');
const studyView = $('#studyView');
const progressView = $('#progressView');
const chatView = $('#chat');
const dueBadge = $('#dueBadge');
const reviewSummary = $('#reviewSummary');
const reviewEmpty = $('#reviewEmpty');
const reviewEmptyText = $('#reviewEmptyText');
const reviewCard = $('#reviewCard');
const reviewWrong = $('#reviewWrong');
const reviewRight = $('#reviewRight');
const reviewCounter = $('#reviewCounter');
const revealBtn = $('#revealBtn');
const reviewActions = $('#reviewActions');

const storiesView = $('#storiesView');
const playerView = $('#playerView');
const levelChips = $('#levelChips');
const storyList = $('#storyList');
const storySummary = $('#storySummary');
const playerBack = $('#playerBack');
const playerTitle = $('#playerTitle');
const playerMeta = $('#playerMeta');
const playerCounter = $('#playerCounter');
const phraseEn = $('#phraseEn');
const phraseEs = $('#phraseEs');
const translationBtn = $('#translationBtn');
const listenBtn = $('#listenBtn');
const recordBtn = $('#recordBtn');
const shadowResult = $('#shadowResult');
const scoreNum = $('#scoreNum');
const scoreLabelEl = $('#scoreLabel');
const scoreWords = $('#scoreWords');
const scoreTip = $('#scoreTip');
const prevBtn = $('#prevBtn');
const nextBtn = $('#nextBtn');
const speedSel = $('#speedSel');
const hideToggle = $('#hideToggle');
const autoMicBtn = $('#autoMic');
const autoMicLabel = $('#autoMicLabel');
const playAllBtn = $('#playAllBtn');
const finishPanel = $('#finishPanel');
const finishQuestions = $('#finishQuestions');
const restartBtn = $('#restartBtn');
const storyProgressText = $('#storyProgressText');
const storyBar = $('#storyBar');
const pinGate = $('#pinGate');
const pinForm = $('#pinForm');
const pinInput = $('#pinInput');
const pinSubmit = $('#pinSubmit');
const pinError = $('#pinError');

const GREETING = "Hi! I'm Emma, your English tutor. Let's practice together. How are you today?";

const store = {
  load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch {
      return fallback;
    }
  },
  save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* almacenamiento lleno o bloqueado */
    }
  },
};

let messages = store.load('ec_messages', []);
let level = store.load('ec_level', 'B1');
let voiceOn = store.load('ec_voice', true);
let reviews = store.load('ec_reviews', []);
let stats = store.load('ec_stats', { days: {} });
if (!stats.days) stats.days = {};
let busy = false;

let storyProgress = store.load('ec_story_progress', {});
let storyFilter = store.load('ec_story_filter', level);
if (storyFilter !== 'all' && !STORY_LEVELS.includes(storyFilter)) storyFilter = 'all';
let openStoryId = null;
let phraseIndex = 0;
let hidePhrase = store.load('ec_hide_phrase', false);
let phraseRevealed = false;
let playingAll = false;
let autoMic = store.load('ec_auto_mic', true);
let autoSeq = 0;

const DAY_MS = 86400000;

/* ---------- Estado visual ---------- */
function setStatus(text, live = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle('live', live);
}

function setSpeaking(on) {
  avatarEl.classList.toggle('speaking', on);
  avatarWrap.classList.toggle('speaking', on);
}

function setListening(on) {
  avatarEl.classList.toggle('listening', on);
  avatarWrap.classList.toggle('listening', on);
}

/* ---------- Progreso y datos ---------- */
function dayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function bumpStat(field, amount = 1) {
  const key = dayKey();
  if (!stats.days[key]) {
    stats.days[key] = { messages: 0, corrections: 0, reviews: 0, shadowing: 0, stories: 0 };
  }
  stats.days[key][field] = (stats.days[key][field] || 0) + amount;
  store.save('ec_stats', stats);
}

function activityOf(day) {
  if (!day) return 0;
  return (
    (day.messages || 0) +
    (day.corrections || 0) +
    (day.reviews || 0) +
    (day.shadowing || 0) +
    (day.stories || 0)
  );
}

function dueReviews() {
  const now = Date.now();
  return reviews.filter((r) => r.due <= now);
}

function updateDueBadge() {
  const count = dueReviews().length;
  dueBadge.textContent = count > 99 ? '99+' : String(count);
  dueBadge.hidden = count === 0;
}

function correctionOf(text) {
  const match = text.match(/correction\s*:\s*([\s\S]*)$/i);
  return match ? match[1].trim() : '';
}

function logCorrection(wrong, assistantText) {
  const correction = correctionOf(assistantText);
  const phrase = (wrong || '').trim();
  if (!correction || !phrase) return;

  const key = `${phrase.toLowerCase()}||${correction.toLowerCase()}`;
  if (reviews.some((r) => r.key === key)) return;

  reviews.push({
    key,
    wrong: phrase,
    correction,
    due: Date.now(),
    interval: 0,
    ease: 2.5,
    reps: 0,
    lapses: 0,
    createdAt: Date.now(),
  });
  if (reviews.length > 300) reviews = reviews.slice(-300);
  store.save('ec_reviews', reviews);
  bumpStat('corrections');
  updateDueBadge();
}

function backfillCorrections() {
  let lastUser = '';
  for (const m of messages) {
    if (m.role === 'user') {
      lastUser = m.content;
    } else if (m.role === 'assistant') {
      logCorrection(lastUser, m.content);
      lastUser = '';
    }
  }
}

/* ---------- Repaso (repeticion espaciada simple) ---------- */
let reviewQueue = [];
let currentReview = null;
let reviewTotal = 0;

function renderReviewStart() {
  reviewQueue = dueReviews().sort((a, b) => a.due - b.due);
  currentReview = null;
  reviewTotal = reviewQueue.length;

  if (!reviewQueue.length) {
    reviewCard.hidden = true;
    reviewEmpty.hidden = false;
    revealBtn.hidden = false;
    reviewActions.hidden = true;

    if (!reviews.length) {
      reviewEmptyText.textContent =
        'Aun no hay correcciones. Habla con Emma y, cuando te corrija, apareceran aqui para repasar.';
    } else {
      const next = Math.min(...reviews.map((r) => r.due));
      if (next > Date.now()) {
        const when = new Date(next);
        const date = when.toLocaleDateString();
        const time = when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        reviewEmptyText.textContent = `Todo al dia. Proximo repaso: ${date} a las ${time}.`;
      } else {
        reviewEmptyText.textContent = 'Todo al dia. Buen trabajo.';
      }
    }
    reviewSummary.textContent = reviews.length
      ? `${reviews.length} correcciones guardadas.`
      : 'Practica lo que Emma te corregio.';
    return;
  }

  reviewEmpty.hidden = true;
  reviewCard.hidden = false;
  reviewSummary.textContent = `${reviewQueue.length} para repasar de ${reviews.length} guardadas.`;
  showNextReview();
}

function showNextReview() {
  currentReview = reviewQueue.shift() || null;

  if (!currentReview) {
    renderReviewStart();
    return;
  }

  reviewWrong.textContent = currentReview.wrong;
  reviewRight.textContent = 'Toca "Mostrar correccion" cuando quieras verla.';
  reviewRight.classList.add('hidden-answer');
  revealBtn.hidden = false;
  reviewActions.hidden = true;

  const done = reviewTotal - reviewQueue.length;
  reviewCounter.textContent = reviewTotal ? `${done} de ${reviewTotal}` : '';
}

function gradeReview(item, grade) {
  const now = Date.now();
  item.reps = (item.reps || 0) + 1;
  item.last = now;

  if (grade === 'again') {
    item.interval = 10 / 1440;
    item.lapses = (item.lapses || 0) + 1;
    item.ease = Math.max(1.3, (item.ease || 2.5) - 0.2);
  } else if (grade === 'hard') {
    item.interval = item.interval ? Math.max(0.5, item.interval * 1.2) : 0.33;
    item.ease = Math.max(1.3, (item.ease || 2.5) - 0.05);
  } else {
    item.interval = item.interval ? Math.max(1, item.interval * (item.ease || 2.5)) : 1;
    item.ease = Math.min(3, (item.ease || 2.5) + 0.05);
  }

  item.due = now + item.interval * DAY_MS;
  store.save('ec_reviews', reviews);
  bumpStat('reviews');
  updateDueBadge();
}

revealBtn.addEventListener('click', () => {
  if (!currentReview) return;
  reviewRight.textContent = currentReview.correction;
  reviewRight.classList.remove('hidden-answer');
  revealBtn.hidden = true;
  reviewActions.hidden = false;
});

document.querySelectorAll('[data-grade]').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!currentReview) return;
    gradeReview(currentReview, btn.dataset.grade);
    showNextReview();
  });
});

/* ---------- Historias (shadowing) ---------- */
function currentStory() {
  return STORIES.find((s) => s.id === openStoryId) || null;
}

function currentPhrase() {
  const story = currentStory();
  return story ? story.phrases[phraseIndex] : null;
}

function savedStory(id) {
  return storyProgress[id] || {};
}

function stampStory(id, patch) {
  storyProgress[id] = { ...savedStory(id), ...patch, updatedAt: Date.now() };
  store.save('ec_story_progress', storyProgress);
}

function renderStoryList() {
  levelChips.innerHTML = '';

  const options = [{ key: 'all', label: 'Todos' }, ...STORY_LEVELS.map((l) => ({ key: l, label: l }))];
  options.forEach(({ key, label }) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip level' + (storyFilter === key ? ' active' : '');
    btn.textContent = key === 'all' ? label : `Nivel ${label}`;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', storyFilter === key ? 'true' : 'false');
    btn.addEventListener('click', () => {
      storyFilter = key;
      store.save('ec_story_filter', key);
      renderStoryList();
    });
    levelChips.append(btn);
  });

  const shown = STORIES.filter((s) => storyFilter === 'all' || s.level === storyFilter);
  const doneCount = STORIES.filter((s) => savedStory(s.id).done).length;
  storySummary.textContent = `${STORIES.length} historias · ${doneCount} completadas · elige una y repite frase por frase.`;

  storyList.innerHTML = '';
  if (!shown.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.innerHTML = '<p>No hay historias en este nivel todavía.</p>';
    storyList.append(empty);
    return;
  }

  shown.forEach((story) => {
    const saved = savedStory(story.id);
    const total = story.phrases.length;
    const done = Boolean(saved.done);
    const position = Math.min(saved.last ?? 0, total - 1);

    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'story-card';
    card.dataset.story = story.id;

    const emoji = document.createElement('span');
    emoji.className = 'story-emoji';
    emoji.textContent = story.emoji;

    const info = document.createElement('span');
    info.className = 'story-info';

    const title = document.createElement('h3');
    title.append(document.createTextNode(story.title));
    const pill = document.createElement('span');
    pill.className = 'level-pill';
    pill.textContent = story.level;
    title.append(pill);
    if (done) {
      const check = document.createElement('span');
      check.className = 'story-check';
      check.textContent = '✓ Hecha';
      title.append(check);
    }

    const meta = document.createElement('p');
    meta.textContent = `${total} frases · ${story.minutes} min${
      saved.attempts ? ` · ${saved.attempts} intentos` : ''
    }`;

    info.append(title, meta);

    if (done || saved.last) {
      const progress = document.createElement('span');
      progress.className = 'story-progress';

      const label = document.createElement('span');
      label.style.fontSize = '0.7rem';
      label.style.color = 'var(--muted)';
      label.textContent = done ? 'Completada' : `Frases ${position + 1} de ${total}`;

      const track = document.createElement('span');
      track.className = 'track';
      const fill = document.createElement('span');
      fill.className = 'fill';
      fill.style.display = 'block';
      const ratio = (done ? total : position) / total;
      fill.style.width = `${Math.max(4, Math.round(ratio * 100))}%`;
      track.append(fill);

      progress.append(label, track);
      info.append(progress);
    }

    card.append(emoji, info);
    card.addEventListener('click', () => openStory(story.id));
    storyList.append(card);
  });
}

function openStory(id, restart = false) {
  const story = STORIES.find((s) => s.id === id);
  if (!story) return;

  stopPlayAll();
  stopSpeaking();

  openStoryId = id;
  const saved = savedStory(id);
  const resumeAt = saved.done ? 0 : saved.last || 0;
  phraseIndex = restart ? 0 : Math.min(resumeAt, story.phrases.length - 1);
  finishPanel.hidden = true;

  showView('player');
  renderPhrase();
  playerView.scrollTop = 0;
}

function renderPhrase({ auto = true } = {}) {
  const story = currentStory();
  const phrase = currentPhrase();
  if (!story || !phrase) return;

  playerTitle.textContent = `${story.emoji} ${story.title}`;
  playerMeta.textContent = `Nivel ${story.level} · ${story.phrases.length} frases · ${story.minutes} min`;
  playerCounter.textContent = `Frase ${phraseIndex + 1} de ${story.phrases.length}`;

  phraseEn.textContent = phrase.en;
  phraseEs.textContent = phrase.es;
  phraseEs.hidden = true;
  translationBtn.hidden = false;
  translationBtn.textContent = 'Ver traducción';

  phraseRevealed = !hidePhrase;
  phraseEn.classList.toggle('blurred', hidePhrase && !phraseRevealed);
  phraseEn.classList.toggle('clickable', hidePhrase && !phraseRevealed);

  shadowResult.hidden = true;
  scoreWords.innerHTML = '';
  scoreTip.textContent = '';

  prevBtn.disabled = phraseIndex === 0;
  prevBtn.style.opacity = phraseIndex === 0 ? '0.45' : '';
  nextBtn.textContent = phraseIndex === story.phrases.length - 1 ? 'Terminar' : 'Siguiente';

  hideToggle.textContent = hidePhrase ? 'Escucha primero: ON' : 'Escucha primero';
  hideToggle.classList.toggle('on', hidePhrase);

  if (!savedStory(story.id).done) {
    stampStory(story.id, { last: phraseIndex });
  }

  if (auto) runAutoPractice();
}

function finishStory() {
  const story = currentStory();
  if (!story) return;

  cancelAutoPractice();
  stopShadowListening();
  stopSpeaking();
  stopPlayAll();

  const wasDone = Boolean(savedStory(story.id).done);
  stampStory(story.id, { done: true, last: story.phrases.length - 1, finishedAt: Date.now() });
  if (!wasDone) bumpStat('stories');

  finishQuestions.innerHTML = '';
  story.questions.forEach((question, index) => {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = `${index + 1}. ${question.q}`;
    const answer = document.createElement('p');
    answer.textContent = question.a;
    details.append(summary, answer);
    finishQuestions.append(details);
  });

  finishPanel.hidden = false;
  finishPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  setStatus('Historia completada', true);
}

/* TTS de una frase, con promesa para poder encadenar el modo automatico */
let phraseSpeakToken = 0;

function speechRate() {
  const value = Number.parseFloat(speedSel.value);
  return Number.isFinite(value) ? value : 1;
}

function speakPhrase(text, rate = 1) {
  return new Promise((resolve) => {
    if (!voiceOn) {
      setStatus('Voz OFF: actívala arriba para escuchar');
      resolve();
      return;
    }
    if (!('speechSynthesis' in window)) {
      resolve();
      return;
    }

    const token = ++phraseSpeakToken;
    window.speechSynthesis.cancel();

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = rate;
    utter.pitch = 1.02;
    const voice = pickVoice();
    if (voice) utter.voice = voice;

    let settled = false;
    let guard = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(guard);
      if (token === phraseSpeakToken) setSpeaking(false);
      resolve();
    };

    utter.onstart = () => setSpeaking(true);
    utter.onend = finish;
    utter.onerror = finish;
    guard = setTimeout(finish, 25000);

    try {
      window.speechSynthesis.speak(utter);
    } catch {
      finish();
    }
  });
}

function stopSpeaking() {
  phraseSpeakToken += 1;
  window.speechSynthesis?.cancel();
  setSpeaking(false);
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function updatePlayAllLabel() {
  playAllBtn.textContent = playingAll ? 'Detener' : 'Escuchar la historia';
  playAllBtn.classList.toggle('record', playingAll);
}

function stopPlayAll() {
  if (!playingAll) return;
  playingAll = false;
  updatePlayAllLabel();
}

async function playWholeStory() {
  const story = currentStory();
  if (!story) return;

  if (!voiceOn) {
    setStatus('Voz OFF: actívala arriba para escuchar la historia');
    return;
  }

  if (playingAll) {
    playingAll = false;
    updatePlayAllLabel();
    stopSpeaking();
    return;
  }

  cancelAutoPractice();
  stopShadowListening();

  playingAll = true;
  updatePlayAllLabel();

  for (let i = phraseIndex; i < story.phrases.length; i += 1) {
    if (!playingAll) break;
    phraseIndex = i;
    renderPhrase({ auto: false });
    await speakPhrase(story.phrases[i].en, speechRate());
    if (!playingAll) break;
    await wait(650);
  }

  if (playingAll) {
    playingAll = false;
    updatePlayAllLabel();
    if (!busy) setStatus('En linea', true);
  }
}

/* STT para shadowing: compara lo que dijiste con la frase objetivo */
let shadowRecognition = null;
let shadowListening = false;

function showShadowResult(transcript) {
  const phrase = currentPhrase();
  const story = currentStory();
  if (!phrase || !story) return;

  const result = comparePhrase(phrase.en, transcript);

  shadowResult.hidden = false;
  scoreNum.textContent = `${result.score}%`;
  scoreLabelEl.textContent = scoreText(result.score);

  scoreWords.innerHTML = '';
  result.words.forEach(({ word, hit }) => {
    const chip = document.createElement('span');
    chip.className = 'word ' + (hit ? 'hit' : 'miss');
    chip.textContent = word;
    scoreWords.append(chip);
  });

  const lines = [];
  if (result.score >= 85) lines.push('Muy bien: se entiende con claridad.');
  else if (result.score >= 60) lines.push('Bien. Repite las palabras en ámbar para afinar.');
  else lines.push('Escucha otra vez y repite más despacio, sin prisa.');

  if (result.missing.length) {
    const shown = result.missing.slice(0, 5).join(', ');
    lines.push(`Te faltó: ${shown}${result.missing.length > 5 ? '…' : ''}.`);
  }
  if (result.heard) lines.push(`Te escuché: “${result.heard}”.`);

  scoreTip.textContent = lines.join(' ');

  const saved = savedStory(story.id);
  stampStory(story.id, {
    attempts: (saved.attempts || 0) + 1,
    best: Math.max(saved.best || 0, result.score),
    last: phraseIndex,
  });
  bumpStat('shadowing');
}

/* ---------- Modo automatico: Emma lee y abre el microfono ---------- */
function updateAutoMicUI() {
  if (autoMicBtn.disabled) {
    autoMicLabel.textContent = 'Micrófono no disponible';
    autoMicBtn.classList.remove('on');
    autoMicBtn.classList.add('off');
    return;
  }
  autoMicLabel.textContent = autoMic ? 'Micrófono automático: ON' : 'Micrófono automático: OFF';
  autoMicBtn.classList.toggle('on', autoMic);
  autoMicBtn.classList.toggle('off', !autoMic);
  autoMicBtn.setAttribute('aria-pressed', autoMic ? 'true' : 'false');
}

function cancelAutoPractice() {
  autoSeq += 1;
}

function stopShadowListening() {
  if (!shadowListening) return;
  try {
    shadowRecognition?.stop();
  } catch {
    /* ignorar */
  }
}

function setAutoMic(on) {
  autoMic = on;
  store.save('ec_auto_mic', autoMic);
  updateAutoMicUI();
  if (!autoMic) {
    cancelAutoPractice();
    stopShadowListening();
  }
}

function startShadowListening() {
  if (!shadowRecognition || shadowListening) return false;
  try {
    shadowRecognition.start();
    return true;
  } catch {
    return false;
  }
}

async function runAutoPractice() {
  if (playerView.hidden || document.hidden) return;

  const token = ++autoSeq;
  const phrase = currentPhrase();
  if (!phrase) return;

  stopShadowListening();

  if (voiceOn) {
    await speakPhrase(phrase.en, speechRate());
    if (token !== autoSeq || playerView.hidden || document.hidden) return;
    await wait(300);
    if (token !== autoSeq || playerView.hidden || document.hidden) return;
  }

  if (!autoMic) return;
  if (!shadowRecognition || shadowListening || document.hidden) return;

  const allowed = await ensureMicPermission();
  if (token !== autoSeq || !autoMic || playerView.hidden || document.hidden) return;
  if (!allowed) {
    setAutoMic(false);
    return;
  }

  if (!startShadowListening()) {
    setStatus('No pude activar el micrófono. Toca «Repetir y comparar».');
  }
}

autoMicBtn.addEventListener('click', async () => {
  if (autoMic) {
    setAutoMic(false);
    setStatus('Micrófono apagado');
    return;
  }

  setAutoMic(true);
  stopPlayAll();
  stopSpeaking();
  const token = ++autoSeq;
  const allowed = await ensureMicPermission();
  if (token !== autoSeq || !autoMic || playerView.hidden) return;
  if (!allowed) {
    setAutoMic(false);
    return;
  }
  startShadowListening();
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  cancelAutoPractice();
  stopShadowListening();
  stopSpeaking();
  stopPlayAll();
});

playerBack.addEventListener('click', () => {
  cancelAutoPractice();
  stopShadowListening();
  stopSpeaking();
  stopPlayAll();
  openStoryId = null;
  showView('stories');
});

prevBtn.addEventListener('click', () => {
  if (phraseIndex === 0) return;
  cancelAutoPractice();
  stopShadowListening();
  stopSpeaking();
  stopPlayAll();
  phraseIndex -= 1;
  renderPhrase();
});

nextBtn.addEventListener('click', () => {
  const story = currentStory();
  if (!story) return;
  if (phraseIndex < story.phrases.length - 1) {
    cancelAutoPractice();
    stopShadowListening();
    stopSpeaking();
    stopPlayAll();
    phraseIndex += 1;
    renderPhrase();
  } else {
    finishStory();
  }
});

listenBtn.addEventListener('click', () => {
  const phrase = currentPhrase();
  if (!phrase) return;
  cancelAutoPractice();
  stopShadowListening();
  stopPlayAll();
  speakPhrase(phrase.en, speechRate());
});

recordBtn.addEventListener('click', async () => {
  if (!shadowRecognition) return;
  cancelAutoPractice();
  if (shadowListening) {
    shadowRecognition.stop();
    return;
  }
  stopPlayAll();
  stopSpeaking();
  const allowed = await ensureMicPermission();
  if (!allowed) return;
  startShadowListening();
});

translationBtn.addEventListener('click', () => {
  const phrase = currentPhrase();
  if (!phrase) return;
  phraseEs.textContent = phrase.es;
  phraseEs.hidden = false;
  translationBtn.hidden = true;
});

phraseEn.addEventListener('click', () => {
  if (!phraseEn.classList.contains('blurred')) return;
  phraseRevealed = true;
  phraseEn.classList.remove('blurred');
  phraseEn.classList.remove('clickable');
});

hideToggle.addEventListener('click', () => {
  hidePhrase = !hidePhrase;
  store.save('ec_hide_phrase', hidePhrase);
  phraseRevealed = !hidePhrase;
  phraseEn.classList.toggle('blurred', hidePhrase);
  phraseEn.classList.toggle('clickable', hidePhrase);
  hideToggle.textContent = hidePhrase ? 'Escucha primero: ON' : 'Escucha primero';
  hideToggle.classList.toggle('on', hidePhrase);
});

playAllBtn.addEventListener('click', () => {
  playWholeStory();
});

restartBtn.addEventListener('click', () => {
  if (openStoryId) openStory(openStoryId, true);
});

/* ---------- Progreso ---------- */
function computeStreak() {
  const active = (date) => activityOf(stats.days[dayKey(date)]) > 0;
  const cursor = new Date();
  if (!active(cursor)) cursor.setDate(cursor.getDate() - 1);

  let streak = 0;
  while (active(cursor)) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function renderProgress() {
  const today = stats.days[dayKey()] || {};
  const totals = Object.values(stats.days).reduce(
    (acc, day) => {
      acc.messages += day.messages || 0;
      return acc;
    },
    { messages: 0 }
  );

  $('#statStreak').textContent = computeStreak();
  $('#statActive').textContent = Object.keys(stats.days).length;
  $('#statMessages').textContent = totals.messages;
  $('#statReviews').textContent = today.reviews || 0;
  $('#statCorrections').textContent = reviews.length;
  $('#statMastered').textContent = reviews.filter((r) => (r.interval || 0) >= 21).length;

  const chart = $('#weekChart');
  chart.innerHTML = '';
  const days = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push({
      value: activityOf(stats.days[dayKey(d)]),
      label: ['D', 'L', 'M', 'X', 'J', 'V', 'S'][d.getDay()],
    });
  }

  const max = Math.max(1, ...days.map((d) => d.value));
  days.forEach((d) => {
    const col = document.createElement('div');
    col.className = 'col';

    const num = document.createElement('span');
    num.className = 'num';
    num.textContent = d.value ? String(d.value) : '';

    const bar = document.createElement('div');
    bar.className = 'bar' + (d.value ? '' : ' zero');
    bar.style.height = `${Math.max(4, Math.round((d.value / max) * 74))}px`;

    const label = document.createElement('span');
    label.className = 'lbl';
    label.textContent = d.label;

    col.append(num, bar, label);
    chart.append(col);
  });

  const pending = dueReviews().length;
  $('#progressDue').textContent = pending
    ? `${pending} correcciones pendientes de repaso.`
    : 'Sin correcciones pendientes. Sigue practicando.';

  const doneStories = STORIES.filter((s) => savedStory(s.id).done).length;
  const repeatedToday = today.shadowing || 0;
  storyProgressText.textContent = `${doneStories} de ${STORIES.length} historias completadas${
    repeatedToday ? ` · ${repeatedToday} frases repetidas hoy` : ''
  }.`;
  storyBar.style.width = `${Math.round((doneStories / STORIES.length) * 100)}%`;
}

/* ---------- Render ---------- */
function scrollToEnd() {
  chatEl.scrollTop = chatEl.scrollHeight;
}

function renderBubble(el, text) {
  const idx = text.search(/correction\s*:/i);
  if (idx >= 0) {
    const main = text.slice(0, idx).trim();
    const corr = text.slice(idx).trim();
    el.textContent = '';
    const mainNode = document.createElement('span');
    mainNode.textContent = main;
    const corrNode = document.createElement('span');
    corrNode.className = 'correction';
    corrNode.textContent = corr;
    el.append(mainNode, corrNode);
  } else {
    el.textContent = text;
  }
}

function addMessage(role, content) {
  const wrap = document.createElement('div');
  wrap.className = `msg ${role}`;
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = content;
  wrap.appendChild(bubble);
  chatEl.appendChild(wrap);
  scrollToEnd();
  return { wrap, bubble };
}

function addTyping() {
  const wrap = document.createElement('div');
  wrap.className = 'msg bot typing';
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.innerHTML = '<span class="dot"></span><span class="dot"></span><span class="dot"></span>';
  wrap.appendChild(bubble);
  chatEl.appendChild(wrap);
  scrollToEnd();
  return wrap;
}

function renderConversation() {
  chatEl.innerHTML = '';
  if (messages.length === 0) {
    messages.push({ role: 'assistant', content: GREETING });
  }
  messages.forEach((m) => addMessage(m.role === 'assistant' ? 'bot' : 'user', m.content));
  scrollToEnd();
}

/* ---------- Envío y streaming ---------- */
async function send() {
  const text = inputEl.value.trim();
  if (!text || busy) return;

  inputEl.value = '';
  autoGrow();

  messages.push({ role: 'user', content: text });
  store.save('ec_messages', messages);
  bumpStat('messages');
  addMessage('user', text);

  const typing = addTyping();
  busy = true;
  sendBtn.disabled = true;
  setStatus('Pensando...');

  let full = '';
  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, level }),
    });

    if (res.status === 401) {
      typing.remove();
      setStatus('Ingresa el PIN para continuar');
      askPin();
      return;
    }

    if (!res.ok || !res.body) {
      let msg = `Error ${res.status}`;
      try {
        const err = await res.json();
        if (err.error) msg = err.error;
      } catch {}
      throw new Error(msg);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let bubble = null;

    const ensureBubble = () => {
      if (!bubble) {
        typing.classList.remove('typing');
        bubble = typing.querySelector('.bubble');
        bubble.textContent = '';
      }
      return bubble;
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sep;
      while ((sep = buffer.indexOf('\n\n')) !== -1) {
        const raw = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        const line = raw.trim();
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (!data) continue;

        let obj;
        try {
          obj = JSON.parse(data);
        } catch {
          continue;
        }
        if (obj.error) throw new Error(obj.error);
        if (obj.token) {
          full += obj.token;
          renderBubble(ensureBubble(), full);
          scrollToEnd();
        }
      }
    }

    if (!bubble) {
      ensureBubble().textContent = full || '(sin respuesta)';
    }

    messages.push({ role: 'assistant', content: full });
    store.save('ec_messages', messages);
    logCorrection(text, full);

    setStatus('En linea', true);
    speak(full);
  } catch (err) {
    typing.classList.remove('typing');
    const bubble = typing.querySelector('.bubble');
    bubble.textContent = `Lo siento, hubo un problema: ${err.message}`;
    setStatus('Error de conexion');
  } finally {
    busy = false;
    sendBtn.disabled = false;
    inputEl.focus();
  }
}

/* ---------- Voz: texto a voz ---------- */
let voices = [];
function loadVoices() {
  voices = window.speechSynthesis?.getVoices?.() || [];
}
function pickVoice() {
  if (!voices.length) loadVoices();
  const en = voices.filter((v) => /^en[-_]/i.test(v.lang));
  const preferred =
    en.find((v) => /google us english|samantha|aria|zira|jenny|female/i.test(v.name)) ||
    en.find((v) => /en[-_]us/i.test(v.lang)) ||
    en[0];
  return preferred || null;
}

function speak(text) {
  if (!voiceOn || !('speechSynthesis' in window)) return;
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return;

  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(clean);
  utter.lang = 'en-US';
  utter.rate = 0.95;
  utter.pitch = 1.05;
  const voice = pickVoice();
  if (voice) utter.voice = voice;

  utter.onstart = () => {
    setSpeaking(true);
    setStatus('Hablando...');
  };
  utter.onend = () => {
    setSpeaking(false);
    if (!busy) setStatus('En linea', true);
  };
  utter.onerror = () => {
    setSpeaking(false);
    if (!busy) setStatus('En linea', true);
  };
  window.speechSynthesis.speak(utter);
}

if ('speechSynthesis' in window) {
  loadVoices();
  window.speechSynthesis.onvoiceschanged = loadVoices;
}

/* ---------- Voz: reconocimiento (STT) ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let recognizing = false;
let micGranted = false;

function micErrorHelp(err) {
  if (!window.isSecureContext) {
    return 'Microfono: abre la URL https de Tailscale, no la IP http';
  }
  switch (err && err.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Permiso denegado: candado > Permisos > Microfono > Permitir';
    case 'NotFoundError':
      return 'No encontre un microfono en este dispositivo';
    case 'NotReadableError':
      return 'El microfono esta ocupado por otra app';
    default:
      return 'No pude activar el microfono, revisa los permisos';
  }
}

async function ensureMicPermission() {
  if (micGranted) return true;
  if (!window.isSecureContext) {
    setStatus('Necesitas la URL https de Tailscale para el microfono');
    micBtn.title = 'Abre la URL https de Tailscale';
    return false;
  }
  if (!navigator.mediaDevices?.getUserMedia) return true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((track) => track.stop());
    micGranted = true;
    return true;
  } catch (err) {
    const msg = micErrorHelp(err);
    setStatus(msg);
    micBtn.title = msg;
    return false;
  }
}

if (SR) {
  recognition = new SR();
  recognition.lang = 'en-US';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  recognition.continuous = false;

  recognition.onstart = () => {
    recognizing = true;
    micBtn.classList.add('recording');
    setListening(true);
    setStatus('Escuchando...');
  };
  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    inputEl.value = transcript;
    autoGrow();
    send();
  };
  recognition.onerror = (event) => {
    if (event.error === 'not-allowed') {
      setStatus('Permiso denegado: candado > Permisos > Microfono > Permitir');
    } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
      setStatus('No te escuche, intenta de nuevo');
    }
  };
  recognition.onend = () => {
    recognizing = false;
    micBtn.classList.remove('recording');
    setListening(false);
    if (!busy) setStatus('En linea', true);
  };
} else {
  micBtn.disabled = true;
  micBtn.title = 'Reconocimiento de voz no disponible en este navegador';
}

/* Reconocimiento para el modo shadowing (usa la misma frase objetivo) */
if (SR) {
  shadowRecognition = new SR();
  shadowRecognition.lang = 'en-US';
  shadowRecognition.interimResults = false;
  shadowRecognition.maxAlternatives = 1;
  shadowRecognition.continuous = false;

  shadowRecognition.onstart = () => {
    shadowListening = true;
    recordBtn.classList.add('recording');
    recordBtn.textContent = 'Escuchando...';
    setListening(true);
    setStatus('Repite la frase en inglés');
  };

  shadowRecognition.onresult = (event) => {
    const transcript = event.results?.[0]?.[0]?.transcript || '';
    showShadowResult(transcript);
  };

  shadowRecognition.onerror = (event) => {
    if (event.error === 'aborted') return;
    shadowResult.hidden = false;
    scoreNum.textContent = '—';
    scoreLabelEl.textContent = '';
    scoreWords.innerHTML = '';
    if (event.error === 'not-allowed') {
      scoreTip.textContent = 'Permiso de micrófono denegado. Actívalo desde el candado del navegador.';
    } else if (event.error === 'no-speech') {
      scoreTip.textContent = 'No te escuché. Acércate al micrófono e inténtalo otra vez.';
    } else {
      scoreTip.textContent = 'No pude usar el micrófono. Revisa los permisos.';
    }
  };

  shadowRecognition.onend = () => {
    shadowListening = false;
    recordBtn.classList.remove('recording');
    recordBtn.textContent = 'Repetir y comparar';
    setListening(false);
    if (!busy) setStatus('En linea', true);
  };
} else {
  recordBtn.disabled = true;
  recordBtn.title = 'Reconocimiento de voz no disponible en este navegador';
  autoMicBtn.disabled = true;
  autoMicBtn.classList.remove('on');
  autoMicBtn.classList.add('off');
  autoMicLabel.textContent = 'Micrófono no disponible';
}

micBtn.addEventListener('click', async () => {
  if (!recognition) return;
  if (recognizing) {
    recognition.stop();
    return;
  }
  window.speechSynthesis?.cancel();
  setSpeaking(false);
  const allowed = await ensureMicPermission();
  if (!allowed) return;
  try {
    recognition.start();
  } catch {
    /* ya estaba iniciando */
  }
});

/* ---------- Controles ---------- */
function autoGrow() {
  inputEl.style.height = 'auto';
  inputEl.style.height = `${Math.min(inputEl.scrollHeight, 140)}px`;
}

inputEl.addEventListener('input', autoGrow);
inputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    send();
  }
});
sendBtn.addEventListener('click', send);

levelEl.value = level;
levelEl.addEventListener('change', () => {
  level = levelEl.value;
  store.save('ec_level', level);
  setStatus(`Nivel ${level}`, true);
});

function updateVoiceToggle() {
  voiceToggle.textContent = voiceOn ? 'Voz: ON' : 'Voz: OFF';
  voiceToggle.classList.toggle('on', voiceOn);
  voiceToggle.classList.toggle('off', !voiceOn);
}
voiceToggle.addEventListener('click', () => {
  voiceOn = !voiceOn;
  store.save('ec_voice', voiceOn);
  updateVoiceToggle();
  if (!voiceOn) {
    window.speechSynthesis?.cancel();
    setSpeaking(false);
  }
});

/* ---------- Navegacion ---------- */
function showView(name) {
  const tabName = name === 'player' ? 'stories' : name;
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.classList.toggle('active', tab.dataset.view === tabName);
  });

  chatView.hidden = name !== 'chat';
  studyView.hidden = name !== 'study';
  progressView.hidden = name !== 'progress';
  storiesView.hidden = name !== 'stories';
  playerView.hidden = name !== 'player';
  composer.hidden = name !== 'chat';

  if (name !== 'player') {
    cancelAutoPractice();
    stopShadowListening();
    stopPlayAll();
    stopSpeaking();
  }

  if (name !== 'chat' && recognizing) {
    recognition?.stop();
  }

  if (name === 'study') renderReviewStart();
  if (name === 'progress') renderProgress();
  if (name === 'stories') {
    renderStoryList();
    storiesView.scrollTop = 0;
  }
  if (name === 'chat') {
    scrollToEnd();
  }
}

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => showView(tab.dataset.view));
});

/* ---------- Acceso con PIN ---------- */
let pinPending = null;

function fetchTimeout(url, options = {}, ms = 8000) {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return fetch(url, { ...options, signal: AbortSignal.timeout(ms) });
  }
  return fetch(url, options);
}

function askPin() {
  if (pinPending) return pinPending.promise;

  let resolveFn;
  const promise = new Promise((resolve) => {
    resolveFn = resolve;
  });
  pinPending = { promise, resolve: resolveFn };

  pinGate.hidden = false;
  pinError.textContent = '';
  pinInput.value = '';
  pinSubmit.disabled = false;
  setTimeout(() => pinInput.focus(), 60);
  return promise;
}

async function checkAccess() {
  try {
    const res = await fetchTimeout('/api/health', { cache: 'no-store' }, 8000);
    if (!res.ok) return true;
    const health = await res.json();
    if (!health.pinRequired) return true;
  } catch {
    // Si Render esta despertando o no hay red, no bloqueamos la app.
    // El chat pedira el PIN si el servidor responde 401.
    return true;
  }

  try {
    const res = await fetchTimeout('/api/auth', { cache: 'no-store' }, 8000);
    if (res.ok) return true;
  } catch {
    /* se pide el PIN igualmente */
  }

  return askPin();
}

pinForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const pin = pinInput.value.trim();
  if (!pin) return;

  pinSubmit.disabled = true;
  pinError.textContent = 'Comprobando...';

  try {
    const res = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });

    if (res.ok) {
      const pending = pinPending;
      pinPending = null;
      pinGate.hidden = true;
      pinError.textContent = '';
      pinInput.value = '';
      setStatus('En linea', true);
      pending?.resolve(true);
      return;
    }

    const data = await res.json().catch(() => ({}));
    pinError.textContent =
      res.status === 429
        ? data.error || 'Demasiados intentos. Espera unos minutos.'
        : 'PIN incorrecto. Inténtalo otra vez.';
    pinInput.select();
  } catch {
    pinError.textContent = 'No pude conectar con el servidor.';
  } finally {
    pinSubmit.disabled = false;
  }
});

/* ---------- Init ---------- */
async function init() {
  await checkAccess();
  updateVoiceToggle();
  updateAutoMicUI();
  renderConversation();
  backfillCorrections();
  updateDueBadge();
  renderStoryList();
  setInterval(updateDueBadge, 60000);
  autoGrow();

  try {
    const res = await fetch('/api/health');
    const health = await res.json();
    if (!health.configured) {
      setStatus('Falta la API key de Groq');
      addMessage('bot', 'Aviso: aun no hay API key configurada. Abre el archivo server/.env y pega tu clave de Groq, luego reinicia el servidor.');
    } else {
      setStatus('En linea', true);
    }
  } catch {
    setStatus('Sin conexion con el servidor');
  }
}

init();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* la app funciona igual sin cache offline */
    });
  });
}
