// server/routes.js
const express    = require('express');
const bcrypt     = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const rateLimit  = require('express-rate-limit');

const { Workspace, Feedback, ActionItem } = require('./models');
const { analyseSentiment } = require('./sentiment');
const { signManagerToken, requireManager } = require('./auth');

const router = express.Router();
const BCRYPT_ROUNDS = 10;

// ── RATE LIMITERS ─────────────────────────────────────────────────────────
const submitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { error: 'Too many submissions — try again later.' },
});

const authLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: { error: 'Too many auth attempts — try again later.' },
});

// ── HELPERS ───────────────────────────────────────────────────────────────
function generateWsCode(name) {
  const slug = name.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4).padEnd(4, 'X');
  const rand = Math.random().toString(36).substring(2, 6).toUpperCase();
  return slug + rand;
}

function generateToken() {
  return 'anon_' + uuidv4().replace(/-/g, '').slice(0, 16);
}

/** Escape user input before using in a regex to prevent ReDoS. */
function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Build a feedback query from GET params — safe and validated. */
function buildFeedbackQuery(code, { filter, search }) {
  const query = { workspaceCode: code.toUpperCase() };
  if (filter && filter !== 'all' && ['positive','neutral','negative'].includes(filter)) {
    query.sentiment = filter;
  }
  if (search && typeof search === 'string') {
    const q = search.trim().slice(0, 100);
    if (q.length >= 3) {
      // Prefer MongoDB text index for longer queries
      query.$text = { $search: q };
    } else if (q.length > 0) {
      // Regex fallback for short queries — escaped to prevent ReDoS
      query.text = { $regex: escapeRegex(q), $options: 'i' };
    }
  }
  return query;
}

// ═══════════════════════════════════════════════════════════════════════════
// HEALTH
// ═══════════════════════════════════════════════════════════════════════════
router.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'OpenDesk API', version: '2.0.0' });
});

// ═══════════════════════════════════════════════════════════════════════════
// WORKSPACES
// ═══════════════════════════════════════════════════════════════════════════

// POST /api/workspaces — create workspace
router.post('/workspaces', async (req, res) => {
  try {
    const { name, passcode } = req.body;
    if (!name || typeof name !== 'string') return res.status(400).json({ error: 'Workspace name required' });
    if (!passcode || passcode.length < 6)  return res.status(400).json({ error: 'Passcode must be ≥ 6 characters' });

    let code, exists = true;
    while (exists) {
      code   = generateWsCode(name);
      exists = await Workspace.exists({ code });
    }

    const passcodeHash = await bcrypt.hash(passcode, BCRYPT_ROUNDS);
    const ws = await Workspace.create({ name: name.trim().slice(0, 80), code, passcodeHash });

    res.status(201).json({ code: ws.code, name: ws.name });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/workspaces/:code — public workspace info
router.get('/workspaces/:code', async (req, res) => {
  try {
    const ws = await Workspace.findOne(
      { code: req.params.code.toUpperCase() },
      'name code'
    );
    if (!ws) return res.status(404).json({ error: 'Workspace not found' });
    res.json({ name: ws.name, code: ws.code });
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/workspaces/:code/auth — verify manager passcode → return JWT
router.post('/workspaces/:code/auth', authLimiter, async (req, res) => {
  try {
    const ws = await Workspace.findOne({ code: req.params.code.toUpperCase() });
    if (!ws) return res.status(404).json({ error: 'Workspace not found' });

    const match = await bcrypt.compare(req.body.passcode || '', ws.passcodeHash);
    if (!match) return res.status(401).json({ error: 'Incorrect passcode' });

    const token = signManagerToken({ code: ws.code, name: ws.name });
    res.json({ token, workspaceName: ws.name });
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// FEEDBACK
// ═══════════════════════════════════════════════════════════════════════════

// GET /api/workspaces/:code/feedback
// Query params: filter, search, sort (newest|upvotes), page, limit, includeMeta
router.get('/workspaces/:code/feedback', async (req, res) => {
  try {
    const { sort = 'newest', page = '1', limit = '20', includeMeta } = req.query;
    const pageNum  = Math.max(1, parseInt(page,  10) || 1);
    const limitNum = Math.min(50, Math.max(1, parseInt(limit, 10) || 20));
    const skip     = (pageNum - 1) * limitNum;

    const query = buildFeedbackQuery(req.params.code, req.query);
    const sortOpt = sort === 'upvotes'   ? { upvotes: -1 }
                  : sort === 'relevance' && query.$text ? { score: { $meta: 'textScore' } }
                  : { createdAt: -1 };

    const [items, total] = await Promise.all([
      Feedback.find(query, query.$text ? { score: { $meta: 'textScore' } } : '-token -__v')
        .sort(sortOpt).skip(skip).limit(limitNum).lean(),
      Feedback.countDocuments(query),
    ]);

    // Never expose the full token in list responses — only a short display prefix
    const safe = items.map(({ token: _t, __v: _v, ...f }) => ({
      ...f,
      tokenPrefix: f.tokenPrefix || (String(f.token || '').slice(0, 12) + '…'),
    }));

    if (includeMeta) {
      return res.json({ meta: { total, page: pageNum, limit: limitNum, pages: Math.ceil(total / limitNum) }, items: safe });
    }
    res.json(safe);
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/workspaces/:code/feedback — submit anonymous feedback
router.post('/workspaces/:code/feedback', submitLimiter, async (req, res) => {
  try {
    const { text, category } = req.body;
    if (!text || typeof text !== 'string' || text.trim().length < 10) {
      return res.status(400).json({ error: 'Feedback must be at least 10 characters' });
    }

    const ws = await Workspace.findOne({ code: req.params.code.toUpperCase() }, 'code name');
    if (!ws) return res.status(404).json({ error: 'Workspace not found' });

    const cleanText = text.trim().slice(0, 500);
    const { label: sentiment, score: sentimentScore, signals } = analyseSentiment(cleanText);
    const token = generateToken();

    const fb = await Feedback.create({
      workspaceCode: ws.code,
      token,
      tokenPrefix: token.slice(0, 12) + '…',
      category: ['culture','management','tools','process','other'].includes(category) ? category : 'other',
      sentiment,
      sentimentScore,
      text: cleanText,
    });

    // Return the full token ONCE — it is never returned again
    res.status(201).json({
      token,
      sentiment,
      sentimentScore,
      signals,      // explainability: which words drove the score
      _id: fb._id,
      category: fb.category,
      createdAt: fb.createdAt,
    });
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/feedback/token/:token — user self-delete by token
router.delete('/feedback/token/:token', async (req, res) => {
  try {
    const result = await Feedback.findOneAndDelete({ token: req.params.token });
    if (!result) return res.status(404).json({ error: 'Token not found' });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/workspaces/:code/feedback/:id/upvote
router.post('/workspaces/:code/feedback/:id/upvote', async (req, res) => {
  try {
    const { delta } = req.body;
    const inc = delta === -1 ? -1 : 1;

    // Verify the feedback belongs to this workspace (prevents cross-workspace tampering)
    const fb = await Feedback.findOne({
      _id: req.params.id,
      workspaceCode: req.params.code.toUpperCase(),
    });
    if (!fb) return res.status(404).json({ error: 'Feedback not found' });

    // Guard: never go below 0
    const newCount = Math.max(0, fb.upvotes + inc);
    fb.upvotes = newCount;
    await fb.save();

    res.json({ upvotes: fb.upvotes });
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// ANALYTICS  (manager-protected)
// ═══════════════════════════════════════════════════════════════════════════
router.get('/workspaces/:code/analytics', requireManager, async (req, res) => {
  try {
    const code = req.params.code.toUpperCase();

    // Only allow the authenticated manager to query their own workspace
    if (req.manager.code !== code) {
      return res.status(403).json({ error: 'Access denied' });
    }

    const [total, sentimentAgg, categoryAgg, weeklyAgg, avgScore] = await Promise.all([
      Feedback.countDocuments({ workspaceCode: code }),

      Feedback.aggregate([
        { $match: { workspaceCode: code } },
        { $group: { _id: '$sentiment', count: { $sum: 1 } } },
      ]),

      Feedback.aggregate([
        { $match: { workspaceCode: code } },
        { $group: { _id: '$category', count: { $sum: 1 } } },
      ]),

      Feedback.aggregate([
        { $match: {
            workspaceCode: code,
            createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
        }},
        { $group: {
            _id:      { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            count:    { $sum: 1 },
            positive: { $sum: { $cond: [{ $eq: ['$sentiment', 'positive'] }, 1, 0] } },
        }},
        { $sort: { _id: 1 } },
      ]),

      // Average sentiment score across all feedback (numeric insight)
      Feedback.aggregate([
        { $match: { workspaceCode: code } },
        { $group: { _id: null, avg: { $avg: '$sentimentScore' } } },
      ]),
    ]);

    const sentMap = { positive: 0, neutral: 0, negative: 0 };
    sentimentAgg.forEach(s => { sentMap[s._id] = s.count; });

    const healthScore = total
      ? Math.round((sentMap.positive * 100 + sentMap.neutral * 50) / total)
      : 50;

    const avgSentimentScore = avgScore[0] ? Math.round(avgScore[0].avg) : 50;

    res.json({
      total,
      sentiment: sentMap,
      categories: categoryAgg,
      weekly: weeklyAgg,
      healthScore,
      avgSentimentScore,
    });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// ACTION ITEMS  (manager-protected)
// ═══════════════════════════════════════════════════════════════════════════
router.get('/workspaces/:code/actions', requireManager, async (req, res) => {
  try {
    if (req.manager.code !== req.params.code.toUpperCase()) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const items = await ActionItem.find(
      { workspaceCode: req.params.code.toUpperCase() },
      '-__v'
    ).sort({ done: 1, createdAt: -1 }).lean();
    res.json(items);
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

router.post('/workspaces/:code/actions', requireManager, async (req, res) => {
  try {
    if (req.manager.code !== req.params.code.toUpperCase()) {
      return res.status(403).json({ error: 'Access denied' });
    }
    const { text, urgency } = req.body;
    if (!text || typeof text !== 'string') return res.status(400).json({ error: 'Text required' });

    const item = await ActionItem.create({
      workspaceCode: req.params.code.toUpperCase(),
      text: text.trim().slice(0, 200),
      urgency: ['high','medium','low'].includes(urgency) ? urgency : 'medium',
    });
    res.status(201).json(item);
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

router.patch('/actions/:id', requireManager, async (req, res) => {
  try {
    const item = await ActionItem.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Not found' });
    // Verify ownership
    if (item.workspaceCode !== req.manager.code) return res.status(403).json({ error: 'Access denied' });
    item.done = !item.done;
    await item.save();
    res.json(item);
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

router.delete('/actions/:id', requireManager, async (req, res) => {
  try {
    const item = await ActionItem.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Not found' });
    if (item.workspaceCode !== req.manager.code) return res.status(403).json({ error: 'Access denied' });
    await item.deleteOne();
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
