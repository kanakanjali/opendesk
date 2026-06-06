// server/sentiment.js
// Keyword-based NLP sentiment analyser with negation, intensifiers, and confidence scoring.
// Returns { label, score, confidence, signals } — no external dependencies needed.

const POSITIVE_WORDS = new Set([
  'great','good','excellent','love','amazing','awesome','fantastic','helpful',
  'productive','efficient','supportive','clear','transparent','flexible','fair',
  'improve','better','well','appreciate','happy','engaged','motivated','inspired',
  'innovative','collaborative','effective','positive','reward','recognize',
  'balanced','trust','respect','growth','opportunity','empower','success',
  'outstanding','impressive','reliable','responsive','welcoming','encouraging',
  'thriving','enjoyable','rewarding','fulfilling','appreciated','valued',
]);

const NEGATIVE_WORDS = new Set([
  'bad','poor','terrible','hate','awful','frustrating','slow','unclear',
  'confusion','burnout','overwork','unproductive','toxic','unfair','bias',
  'micromanage','ignore','dismiss','disrespect','lack','missing','broken',
  'problem','issue','concern','difficult','stress','pressure','overtime',
  'underpaid','understaffed','inconsistent','disorganized','confusing','hostile',
  'disappointing','exhausting','demoralizing','neglected','undervalued','chaotic',
  'overwhelming','isolating','stagnant','bureaucratic','ineffective',
]);

const INTENSIFIERS = new Set(['very','really','extremely','absolutely','completely','totally','highly','quite']);
const NEGATORS     = new Set(['not','never','no','nothing','nobody','neither','nor','without','barely','hardly']);

// Words that signal a mixed or nuanced statement — lower confidence
const HEDGE_WORDS  = new Set(['sometimes','often','usually','occasionally','partly','somewhat','though','however','but']);

/**
 * Analyse a string and return sentiment data.
 * @param {string} text
 * @returns {{ label: 'positive'|'neutral'|'negative', score: number, confidence: number, signals: string[] }}
 *   score: 0–100 (100 = fully positive, 50 = neutral, 0 = fully negative)
 *   confidence: 0–1 (how certain the model is)
 *   signals: the matched sentiment-bearing words (for explainability)
 */
function analyseSentiment(text) {
  const tokens = text.toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/).filter(Boolean);

  let pos = 0, neg = 0;
  let intensify = false, negate = false;
  let hedged = false;
  const signals = [];

  tokens.forEach(word => {
    if (INTENSIFIERS.has(word)) { intensify = true; return; }
    if (NEGATORS.has(word))     { negate    = true; return; }
    if (HEDGE_WORDS.has(word))  { hedged    = true; return; }

    const weight = intensify ? 2 : 1;
    intensify = false;

    if (POSITIVE_WORDS.has(word)) {
      if (negate) { neg += weight; signals.push(`!${word}`); }
      else        { pos += weight; signals.push(word); }
    } else if (NEGATIVE_WORDS.has(word)) {
      if (negate) { pos += weight; signals.push(`!${word}`); }
      else        { neg += weight; signals.push(`-${word}`); }
    }
    negate = false;
  });

  const total = pos + neg;
  let score = 50;
  if (total > 0) score = Math.round((pos / total) * 100);

  // Confidence: higher signal count = more confident; hedging reduces confidence
  const rawConf = Math.min(total / 4, 1);            // saturates at 4 signals
  const confidence = parseFloat((hedged ? rawConf * 0.7 : rawConf).toFixed(2));

  const label = score >= 60 ? 'positive' : score <= 40 ? 'negative' : 'neutral';
  return { label, score, confidence, signals: signals.slice(0, 5) };
}

module.exports = { analyseSentiment };
