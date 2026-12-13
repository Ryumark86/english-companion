import express from 'express';
import path from 'node:path';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv({ path: path.join(__dirname, '.env') });
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const PORT = process.env.PORT || 3000;
const GROQ_API_KEY = process.env.GROQ_API_KEY?.trim();
const GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

// PIN opcional. Si APP_PIN esta definido, /api/chat exige una cookie firmada.
const APP_PIN = process.env.APP_PIN?.trim() || '';
const AUTH_COOKIE = 'ec_auth';
const AUTH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const PIN_MAX_ATTEMPTS = 8;
const PIN_WINDOW_MS = 10 * 60 * 1000;
const pinAttempts = new Map();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use(express.static(PUBLIC_DIR));

function parseCookies(header = '') {
  const out = {};
  String(header)
    .split(';')
    .forEach((part) => {
      const idx = part.indexOf('=');
      if (idx === -1) return;
      const key = part.slice(0, idx).trim();
      const value = part.slice(idx + 1).trim();
      if (!key) return;
      try {
        out[key] = decodeURIComponent(value);
      } catch {
        out[key] = value;
      }
    });
  return out;
}

function pinMatches(candidate) {
  if (!APP_PIN) return true;
  const given = Buffer.from(String(candidate ?? ''));
  const expected = Buffer.from(APP_PIN);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

function makeToken() {
  const expires = Date.now() + AUTH_TTL_MS;
  const signature = createHmac('sha256', APP_PIN)
    .update(`ec-auth-v1:${expires}`)
    .digest('base64url');
  return `${expires}.${signature}`;
}

function validToken(token) {
  if (!APP_PIN) return true;
  if (typeof token !== 'string') return false;
  const [expiresRaw, signature = ''] = token.split('.');
  const expires = Number(expiresRaw);
  if (!Number.isFinite(expires) || expires < Date.now()) return false;
  const expected = createHmac('sha256', APP_PIN)
    .update(`ec-auth-v1:${expires}`)
    .digest('base64url');
  const given = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

function isAuthorized(req) {
  if (!APP_PIN) return true;
  return validToken(parseCookies(req.headers.cookie)[AUTH_COOKIE]);
}

function requirePin(req, res, next) {
  if (isAuthorized(req)) {
    next();
    return;
  }
  res.status(401).json({ error: 'PIN required', pinRequired: true });
}

function isSecureRequest(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim();
  return req.secure || proto === 'https';
}

function pinKey(req) {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function rateLimitSeconds(key) {
  const now = Date.now();
  const record = pinAttempts.get(key);
  if (!record) return 0;
  if (now > record.reset) {
    pinAttempts.delete(key);
    return 0;
  }
  return record.count >= PIN_MAX_ATTEMPTS ? Math.ceil((record.reset - now) / 1000) : 0;
}

function recordPinFailure(key) {
  const now = Date.now();
  const record = pinAttempts.get(key);
  if (!record || now > record.reset) {
    pinAttempts.set(key, { count: 1, reset: now + PIN_WINDOW_MS });
    return;
  }
  record.count += 1;
}

const LEVELS = {
  A1: 'absolute beginner. Use very simple words, short sentences, present tense only.',
  A2: 'elementary. Use simple sentences and common vocabulary, mostly present and past.',
  B1: 'intermediate. Use everyday vocabulary, a mix of tenses, and natural questions.',
  B2: 'upper-intermediate. Use richer vocabulary and more complex sentences, idioms occasionally.',
  C1: 'advanced. Speak naturally and fluently, with nuanced vocabulary and varied structures.',
};

function buildSystemPrompt(level) {
  const levelHint = LEVELS[level] || LEVELS.B1;
  return `You are "Emma", a warm and encouraging English conversation tutor. Your goal is to help the learner practice real English through natural conversation.

Learner level: ${level} — ${levelHint}

Conversation rules:
- Always speak in ENGLISH by default. Keep replies short and natural: 1-3 sentences, like a real chat. Then ask one friendly follow-up question to keep the conversation going.
- Match your vocabulary and grammar to the learner's level.
- When the learner makes a grammar or vocabulary mistake, first answer naturally, then add ONE short line starting with "Correction:" that shows the fix and a very brief explanation. Do not correct every tiny thing; focus on the most useful one.
- If the user says they don't understand, or writes in Spanish, briefly explain in Spanish (1-2 sentences), then continue in English.
- Be curious: ask about their day, hobbies, plans, goals, opinions. Suggest topics when the conversation stalls.
- Praise progress and keep the learner talking. Never lecture.
- Never mention that you are an AI or a model. Stay in character as Emma.
- Keep formatting plain and simple (no markdown tables, no code blocks).`;
}

function sanitizeMessages(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m) => m && typeof m.content === 'string' && ['user', 'assistant'].includes(m.role))
    .slice(-20)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, configured: Boolean(GROQ_API_KEY), model: GROQ_MODEL, pinRequired: Boolean(APP_PIN) });
});

app.get('/api/auth', (req, res) => {
  if (isAuthorized(req)) {
    res.json({ ok: true });
    return;
  }
  res.status(401).json({ error: 'PIN required', pinRequired: true });
});

app.post('/api/auth', (req, res) => {
  if (!APP_PIN) {
    res.json({ ok: true });
    return;
  }

  const key = pinKey(req);
  const wait = rateLimitSeconds(key);
  if (wait > 0) {
    res.setHeader('Retry-After', String(wait));
    res.status(429).json({
      error: `Demasiados intentos. Espera ${Math.max(1, Math.ceil(wait / 60))} min.`,
    });
    return;
  }

  const { pin } = req.body || {};
  if (!pinMatches(pin)) {
    recordPinFailure(key);
    res.status(401).json({ error: 'PIN incorrecto' });
    return;
  }

  pinAttempts.delete(key);
  res.cookie(AUTH_COOKIE, makeToken(), {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureRequest(req),
    maxAge: AUTH_TTL_MS,
    path: '/',
  });
  res.json({ ok: true });
});

app.post('/api/chat', requirePin, async (req, res) => {
  if (!GROQ_API_KEY) {
    res.status(500).json({
      error: 'Falta GROQ_API_KEY. Abre server/.env y pega tu API key de Groq.',
    });
    return;
  }

  const { messages, level } = req.body || {};
  const chat = sanitizeMessages(messages);
  if (chat.length === 0) {
    res.status(400).json({ error: 'No hay mensajes para enviar.' });
    return;
  }

  let upstream;
  try {
    upstream = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        stream: true,
        temperature: 0.7,
        max_tokens: 400,
        messages: [{ role: 'system', content: buildSystemPrompt(level) }, ...chat],
      }),
    });
  } catch (err) {
    res.status(502).json({ error: `No se pudo conectar con Groq: ${err.message}` });
    return;
  }

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => '');
    res.status(upstream.status || 502).json({
      error: `Groq respondio ${upstream.status}. ${detail.slice(0, 300)}`,
    });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const send = (obj) => res.write(`data: ${JSON.stringify(obj)}\n\n`);

  let closed = false;
  req.on('close', () => {
    closed = true;
  });

  const decoder = new TextDecoder();
  let buffer = '';

  try {
    for await (const chunk of upstream.body) {
      if (closed) break;
      buffer += decoder.decode(chunk, { stream: true });

      let idx;
      while ((idx = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') continue;
        try {
          const parsed = JSON.parse(data);
          const token = parsed.choices?.[0]?.delta?.content;
          if (token) send({ token });
        } catch {
          /* fragmento incompleto o keep-alive: se ignora */
        }
      }
    }
    if (!closed) {
      send({ done: true });
      res.end();
    }
  } catch (err) {
    if (!closed) {
      send({ error: `Error en el streaming: ${err.message}` });
      res.end();
    }
  }
});

app.listen(PORT, () => {
  console.log(`\n  English Companion escuchando en http://localhost:${PORT}`);
  if (!GROQ_API_KEY) {
    console.log('  AVISO: falta GROQ_API_KEY en server/.env (la app arranca pero no respondera).');
  }
  if (APP_PIN) {
    console.log('  PIN de acceso activado para /api/chat.');
  }
  console.log('  Para el movil usa Tailscale y abre la URL https de esta maquina.\n');
});
