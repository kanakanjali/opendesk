// server/sentiment.js
// Keyword-based NLP sentiment scorer
// Returns 'positive' | 'neutral' | 'negative' and a numeric score 0–100

const POSITIVE_WORDS = [
  'great','good','excellent','love','amazing','awesome','fantastic','helpful',
  'productive','efficient','supportive','clear','transparent','flexible','fair',
  'improve','better','well','appreciate','happy','engaged','motivated','inspired',
  'innovative','collaborative','effective','positive','reward','recognize',
  'balanced','trust','respect','growth','opportunity','empower','success'
];

const NEGATIVE_WORDS = [
  'bad','poor','terrible','hate','awful','frustrating','slow','unclear',
  'confusion','burnout','overwork','unproductive','toxic','unfair','bias',
  'micromanage','ignore','dismiss','disrespect','lack','missing','broken',
  'problem','issue','concern','difficult','stress','pressure','overtime',
  'underpaid','understaffed','inconsistent','disorganized','confusing','hostile'
];

const INTENSIFIERS = ['very','really','extremely','absolutely','completely','totally'];
const NEGATORS     = ['not','never','no','nothing','nobody','neither','nor'];

/**
 * Analyse a string and return { label, score }
 * score is 0–100 (100 = fully positive, 50 = neutral, 0 = fully negative)
 */
function analyseSentiment(text) {
  const tokens = text.toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/);

  let pos = 0, neg = 0;
  let intensify = false, negate = false;

  tokens.forEach(word => {
    if (INTENSIFIERS.includes(word)) { intensify = true; return; }
    if (NEGATORS.includes(word))     { negate    = true; return; }

    const weight = intensify ? 2 : 1;
    intensify = false;

    if (POSITIVE_WORDS.includes(word)) {
      negate ? (neg += weight) : (pos += weight);
    } else if (NEGATIVE_WORDS.includes(word)) {
      negate ? (pos += weight) : (neg += weight);
    }
    negate = false;
  });

  const total = pos + neg;
  let score = 50;
  if (total > 0) score = Math.round((pos / total) * 100);

  const label = score >= 60 ? 'positive' : score <= 40 ? 'negative' : 'neutral';
  return { label, score };
}

module.exports = { analyseSentiment };
