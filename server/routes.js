// server/routes.js
const express  = require('express');
const { v4: uuidv4 } = require('uuid');
const rateLimit = require('express-rate-limit');
const { Workspace, Feedback, ActionItem } = require('./models');
const { analyseSentiment } = require('./sentiment');

const router = express.Router();

// ── RATE LIMITERS ─────────────────────────────────────────────────────────
const submitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,  // 15 min
  max: 20,
  message: { error: 'Too many submissions. Try again later.' }
});

const authLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: { error: 'Too many auth attempts.' }
});

// ── HELPERS ───────────────────────────────────────────────────────────────
function generateWsCode(name) {
  const slug = name.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,4).padEnd(4,'X');
  const rand = Math.random().toString(36).substring(2,6).toUpperCase();
  return slug + rand;
}

function generateToken() {
  return 'anon_' + uuidv4().replace(/-/g,'').slice(0,10);
}

// ═══════════════════════════════════════════════════════════════════════════
// WORKSPACE ROUTES
// ═══════════════════════════════════════════════════════════════════════════

// POST /api/workspaces — create workspace
router.post('/workspaces', async (req, res) => {
  try {
    const { name, passcode } = req.body;
    if (!name || !passcode) return res.status(400).json({ error: 'Name and passcode required' });
    if (passcode.length < 6)  return res.status(400).json({ error: 'Passcode must be ≥ 6 chars' });

    let code, exists = true;
    while (exists) {
      code  = generateWsCode(name);
      exists = await Workspace.exists({ code });
    }

    const ws = await Workspace.create({ name: name.trim(), code, passcode });
    res.status(201).json({ code: ws.code, name: ws.name });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/workspaces/:code — check workspace exists (public info only)
router.get('/workspaces/:code', async (req, res) => {
  try {
    const ws = await Workspace.findOne({ code: req.params.code.toUpperCase() }, 'name code');
    if (!ws) return res.status(404).json({ error: 'Workspace not found' });
    res.json({ name: ws.name, code: ws.code });
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/workspaces/:code/auth — verify manager passcode
router.post('/workspaces/:code/auth', authLimiter, async (req, res) => {
  try {
    const ws = await Workspace.findOne({ code: req.params.code.toUpperCase() });
    if (!ws) return res.status(404).json({ error: 'Workspace not found' });
    if (req.body.passcode !== ws.passcode) return res.status(401).json({ error: 'Incorrect passcode' });
    // In production: return a short-lived JWT here instead
    res.json({ ok: true, workspaceName: ws.name });
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// FEEDBACK ROUTES
// ═══════════════════════════════════════════════════════════════════════════

// GET /api/workspaces/:code/feedback — list feedback (anonymous)
router.get('/workspaces/:code/feedback', async (req, res) => {
  try {
    const { filter, search, sort = 'newest' } = req.query;
    const query = { workspaceCode: req.params.code.toUpperCase() };
    if (filter && filter !== 'all') query.sentiment = filter;
    if (search) query.text = { $regex: search, $options: 'i' };

    const sortOpt = sort === 'upvotes' ? { upvotes: -1 } : { createdAt: -1 };

    const items = await Feedback.find(query, '-__v')
      .sort(sortOpt)
      .limit(100)
      .lean();

    // Never expose the token in list view — only return tokenPrefix for display
    const safe = items.map(f => ({
      _id: f._id,
      tokenPrefix: f.token.slice(0,12) + '…',
      category:  f.category,
      sentiment: f.sentiment,
      text:      f.text,
      upvotes:   f.upvotes,
      createdAt: f.createdAt,
    }));

    res.json(safe);
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/workspaces/:code/feedback — submit feedback
router.post('/workspaces/:code/feedback', submitLimiter, async (req, res) => {
  try {
    const { text, category } = req.body;
    if (!text || text.trim().length < 10)
      return res.status(400).json({ error: 'Feedback must be at least 10 characters' });

    const ws = await Workspace.findOne({ code: req.params.code.toUpperCase() });
    if (!ws) return res.status(404).json({ error: 'Workspace not found' });

    const { label: sentiment } = analyseSentiment(text);
    const token = generateToken();

    const fb = await Feedback.create({
      workspaceCode: ws.code,
      token,
      category: category || 'other',
      sentiment,
      text: text.trim().slice(0, 500),
    });

    // Return the full token ONCE — never returned again
    res.status(201).json({
      token,
      sentiment,
      _id: fb._id,
      category: fb.category,
      createdAt: fb.createdAt,
    });
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/feedback/token/:token — delete by token (user self-delete)
router.delete('/feedback/token/:token', async (req, res) => {
  try {
    const result = await Feedback.findOneAndDelete({ token: req.params.token });
    if (!result) return res.status(404).json({ error: 'Token not found' });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/workspaces/:code/feedback/:id/upvote — toggle upvote
router.post('/workspaces/:code/feedback/:id/upvote', async (req, res) => {
  try {
    const { delta } = req.body; // +1 or -1
    const fb = await Feedback.findByIdAndUpdate(
      req.params.id,
      { $inc: { upvotes: delta === -1 ? -1 : 1 } },
      { new: true }
    );
    if (!fb) return res.status(404).json({ error: 'Not found' });
    res.json({ upvotes: fb.upvotes });
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// ANALYTICS (manager only — in prod, guard with JWT middleware)
// ═══════════════════════════════════════════════════════════════════════════

// GET /api/workspaces/:code/analytics
router.get('/workspaces/:code/analytics', async (req, res) => {
  try {
    const code = req.params.code.toUpperCase();

    const [total, sentimentAgg, categoryAgg, weeklyAgg] = await Promise.all([
      Feedback.countDocuments({ workspaceCode: code }),

      Feedback.aggregate([
        { $match: { workspaceCode: code } },
        { $group: { _id: '$sentiment', count: { $sum: 1 } } }
      ]),

      Feedback.aggregate([
        { $match: { workspaceCode: code } },
        { $group: { _id: '$category', count: { $sum: 1 } } }
      ]),

      // Last 7 days, grouped by day
      Feedback.aggregate([
        { $match: {
            workspaceCode: code,
            createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) }
          }
        },
        { $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            count: { $sum: 1 },
            positive: { $sum: { $cond: [{ $eq: ['$sentiment','positive'] }, 1, 0] } }
          }
        },
        { $sort: { _id: 1 } }
      ]),
    ]);

    // Build sentiment map
    const sentMap = { positive: 0, neutral: 0, negative: 0 };
    sentimentAgg.forEach(s => { sentMap[s._id] = s.count; });

    // Health score: weighted average
    const healthScore = total
      ? Math.round(((sentMap.positive * 100 + sentMap.neutral * 50) / total))
      : 50;

    res.json({ total, sentiment: sentMap, categories: categoryAgg, weekly: weeklyAgg, healthScore });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ═══════════════════════════════════════════════════════════════════════════
// ACTION ITEMS
// ═══════════════════════════════════════════════════════════════════════════

// GET /api/workspaces/:code/actions
router.get('/workspaces/:code/actions', async (req, res) => {
  try {
    const items = await ActionItem.find(
      { workspaceCode: req.params.code.toUpperCase() },
      '-__v'
    ).sort({ createdAt: -1 }).lean();
    res.json(items);
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/workspaces/:code/actions
router.post('/workspaces/:code/actions', async (req, res) => {
  try {
    const { text, urgency } = req.body;
    if (!text) return res.status(400).json({ error: 'Text required' });
    const ws = await Workspace.findOne({ code: req.params.code.toUpperCase() });
    if (!ws) return res.status(404).json({ error: 'Workspace not found' });
    const item = await ActionItem.create({
      workspaceCode: ws.code,
      text: text.trim().slice(0, 200),
      urgency: ['high','medium','low'].includes(urgency) ? urgency : 'medium',
    });
    res.status(201).json(item);
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /api/actions/:id — toggle done
router.patch('/actions/:id', async (req, res) => {
  try {
    const item = await ActionItem.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Not found' });
    item.done = !item.done;
    await item.save();
    res.json(item);
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/actions/:id
router.delete('/actions/:id', async (req, res) => {
  try {
    await ActionItem.findByIdAndDelete(req.params.id);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
