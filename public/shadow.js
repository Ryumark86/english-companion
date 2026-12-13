// Comparacion entre una frase objetivo y lo que el reconocimiento de voz
// entendio. No usa red: solo normaliza y calcula la subsecuencia comun mas
// larga (LCS) por palabras. Devuelve un porcentaje y el estado de cada palabra.

const EXPANSIONS = {
  "i'm": 'i am',
  "you're": 'you are',
  "he's": 'he is',
  "she's": 'she is',
  "it's": 'it is',
  "we're": 'we are',
  "they're": 'they are',
  "i've": 'i have',
  "you've": 'you have',
  "we've": 'we have',
  "they've": 'they have',
  "i'll": 'i will',
  "you'll": 'you will',
  "he'll": 'he will',
  "she'll": 'she will',
  "it'll": 'it will',
  "we'll": 'we will',
  "they'll": 'they will',
  "i'd": 'i would',
  "you'd": 'you would',
  "he'd": 'he would',
  "she'd": 'she would',
  "we'd": 'we would',
  "they'd": 'they would',
  "don't": 'do not',
  "doesn't": 'does not',
  "didn't": 'did not',
  "isn't": 'is not',
  "aren't": 'are not',
  "wasn't": 'was not',
  "weren't": 'were not',
  "haven't": 'have not',
  "hasn't": 'has not',
  "hadn't": 'had not',
  "won't": 'will not',
  "wouldn't": 'would not',
  "can't": 'cannot',
  "couldn't": 'could not',
  "shouldn't": 'should not',
  "mustn't": 'must not',
  "let's": 'let us',
};

const contractions = new RegExp(
  `\\b(${Object.keys(EXPANSIONS).map((k) => k.replace("'", "['’]")).join('|')})\\b`,
  'g'
);

// Formas sin apostrofe que suele devolver el reconocimiento de voz.
// Solo se incluyen las que no chocan con palabras reales (se excluyen
// "were", "its", "well", "shed", "wed", "ill", "id", "hell", etc.).
const NO_APOSTROPHE = {
  dont: 'do not',
  doesnt: 'does not',
  didnt: 'did not',
  isnt: 'is not',
  arent: 'are not',
  wasnt: 'was not',
  werent: 'were not',
  havent: 'have not',
  hasnt: 'has not',
  hadnt: 'had not',
  wont: 'will not',
  wouldnt: 'would not',
  cant: 'cannot',
  couldnt: 'could not',
  shouldnt: 'should not',
  mustnt: 'must not',
  lets: 'let us',
  im: 'i am',
  youre: 'you are',
  theyre: 'they are',
  weve: 'we have',
  theyve: 'they have',
  ive: 'i have',
  youve: 'you have',
  hes: 'he is',
  shes: 'she is',
};
const noApostrophe = new RegExp(`\\b(${Object.keys(NO_APOSTROPHE).join('|')})\\b`, 'g');

export function normalizeWords(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(contractions, (match) => EXPANSIONS[match.replace('’', "'")] || match)
    .replace(noApostrophe, (match) => NO_APOSTROPHE[match] || match)
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/'/g, '')
    .split(/\s+/)
    .filter(Boolean);
}

export function comparePhrase(target, spoken) {
  const goal = normalizeWords(target);
  const heard = normalizeWords(spoken);

  const rows = goal.length + 1;
  const cols = heard.length + 1;
  const dp = Array.from({ length: rows }, () => new Uint16Array(cols));

  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      dp[i][j] =
        goal[i - 1] === heard[j - 1]
          ? dp[i - 1][j - 1] + 1
          : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }

  const matched = new Array(goal.length).fill(false);
  let i = goal.length;
  let j = heard.length;
  while (i > 0 && j > 0) {
    if (goal[i - 1] === heard[j - 1]) {
      matched[i - 1] = true;
      i -= 1;
      j -= 1;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i -= 1;
    } else {
      j -= 1;
    }
  }

  const words = goal.map((word, index) => ({ word, hit: matched[index] }));
  const hits = words.filter((w) => w.hit).length;
  const total = goal.length;
  const score = total ? Math.round((hits / total) * 100) : 0;
  const missing = words.filter((w) => !w.hit).map((w) => w.word);

  return {
    score,
    words,
    missing,
    hits,
    total,
    heard: heard.join(' '),
  };
}

export function scoreLabel(score) {
  if (score >= 100) return 'Perfecto';
  if (score >= 85) return 'Excelente';
  if (score >= 65) return 'Bien';
  if (score >= 40) return 'Casi';
  return 'Otra vez';
}
