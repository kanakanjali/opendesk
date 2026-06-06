// tests/api.test.js
// Integration tests using supertest — no real MongoDB required (uses jest mocking).
// Run: npm test

const request = require('supertest');
const { createApp } = require('../server/app');
const { analyseSentiment } = require('../server/sentiment');

// ── Mock mongoose so tests run without a real DB ───────────────────────────
jest.mock('../server/models', () => {
  const store = { workspaces: {}, feedback: {}, actions: {} };

  const WorkspaceMock = {
    create: jest.fn(async (data) => {
      const ws = { ...data, _id: 'ws1' };
      store.workspaces[ws.code] = ws;
      return ws;
    }),
    findOne: jest.fn(async ({ code }) => store.workspaces[code] || null),
    exists:  jest.fn(async ({ code }) => !!store.workspaces[code]),
  };

  const makeChain = (items) => {
    const chain = {
      sort:  () => chain,
      skip:  () => chain,
      limit: () => chain,
      lean:  async () => items.map(({ token: _t, __v: _v, ...f }) => f),
      then:  (resolve) => resolve(items),
    };
    return chain;
  };

  const FeedbackMock = {
    _items: [],
    create: jest.fn(async (data) => {
      const fb = { ...data, _id: 'fb' + Date.now(), upvotes: 0, createdAt: new Date() };
      FeedbackMock._items.push(fb);
      return fb;
    }),
    find: jest.fn(() => makeChain(FeedbackMock._items)),
    findOne: jest.fn(async (query = {}) => {
      if (query._id) return FeedbackMock._items.find(f => f._id === query._id) || null;
      if (query.token) return FeedbackMock._items.find(f => f.token === query.token) || null;
      return null;
    }),
    findOneAndDelete: jest.fn(async ({ token }) => {
      const idx = FeedbackMock._items.findIndex(f => f.token === token);
      if (idx === -1) return null;
      return FeedbackMock._items.splice(idx, 1)[0];
    }),
    countDocuments: jest.fn(async () => FeedbackMock._items.length),
    aggregate: jest.fn(async () => []),
  };

  const ActionMock = {
    _items: [],
    create: jest.fn(async (data) => {
      const item = { ...data, _id: 'act' + Date.now(), done: false, createdAt: new Date() };
      ActionMock._items.push(item);
      return item;
    }),
    find: jest.fn(async () => ActionMock._items),
    findById: jest.fn(async (id) => {
      const item = ActionMock._items.find(a => a._id === id);
      if (!item) return null;
      return { ...item, save: jest.fn(async function() { Object.assign(item, this); }) };
    }),
  };

  return { Workspace: WorkspaceMock, Feedback: FeedbackMock, ActionItem: ActionMock };
});

// ── Mock bcryptjs ──────────────────────────────────────────────────────────
jest.mock('bcryptjs', () => ({
  hash:    jest.fn(async (pw) => 'hashed_' + pw),
  compare: jest.fn(async (pw, hash) => hash === 'hashed_' + pw),
}));

let app;
let managerToken;
const WS_CODE = 'TESTABCD';
const PASSCODE = 'secret123';

beforeAll(async () => {
  app = createApp();

  // Seed a workspace
  const { Workspace } = require('../server/models');
  const bcrypt = require('bcryptjs');
  Workspace._store = Workspace._store || {};
  await Workspace.create({
    code: WS_CODE,
    name: 'Test Workspace',
    passcodeHash: await bcrypt.hash(PASSCODE, 1),
  });
});

// ── HEALTH ────────────────────────────────────────────────────────────────
describe('GET /api/health', () => {
  it('returns 200 with ok:true', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });
});

// ── WORKSPACE ─────────────────────────────────────────────────────────────
describe('POST /api/workspaces', () => {
  it('creates a workspace and returns code + name', async () => {
    const res = await request(app)
      .post('/api/workspaces')
      .send({ name: 'Engineering', passcode: 'mypass1' });
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('code');
    expect(res.body).toHaveProperty('name', 'Engineering');
  });

  it('rejects short passcode', async () => {
    const res = await request(app)
      .post('/api/workspaces')
      .send({ name: 'Test', passcode: '123' });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/6/);
  });

  it('rejects missing name', async () => {
    const res = await request(app)
      .post('/api/workspaces')
      .send({ passcode: 'secret123' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/workspaces/:code', () => {
  it('returns workspace info', async () => {
    const res = await request(app).get(`/api/workspaces/${WS_CODE}`);
    expect(res.status).toBe(200);
    expect(res.body.code).toBe(WS_CODE);
  });

  it('returns 404 for unknown code', async () => {
    const res = await request(app).get('/api/workspaces/UNKNOWN');
    expect(res.status).toBe(404);
  });
});

// ── AUTH ──────────────────────────────────────────────────────────────────
describe('POST /api/workspaces/:code/auth', () => {
  it('returns JWT for correct passcode', async () => {
    const res = await request(app)
      .post(`/api/workspaces/${WS_CODE}/auth`)
      .send({ passcode: PASSCODE });
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('token');
    managerToken = res.body.token;
  });

  it('rejects wrong passcode', async () => {
    const res = await request(app)
      .post(`/api/workspaces/${WS_CODE}/auth`)
      .send({ passcode: 'wrongpass' });
    expect(res.status).toBe(401);
  });
});

// ── FEEDBACK ──────────────────────────────────────────────────────────────
describe('POST /api/workspaces/:code/feedback', () => {
  it('submits feedback and returns a token', async () => {
    const res = await request(app)
      .post(`/api/workspaces/${WS_CODE}/feedback`)
      .send({ text: 'The team communication is great and very collaborative.', category: 'culture' });
    expect(res.status).toBe(201);
    expect(res.body).toHaveProperty('token');
    expect(res.body).toHaveProperty('sentiment');
    expect(res.body).toHaveProperty('signals');  // explainability field
  });

  it('rejects short feedback', async () => {
    const res = await request(app)
      .post(`/api/workspaces/${WS_CODE}/feedback`)
      .send({ text: 'Too short' });
    expect(res.status).toBe(400);
  });
});

describe('GET /api/workspaces/:code/feedback', () => {
  it('returns feedback list without exposing tokens', async () => {
    const res = await request(app).get(`/api/workspaces/${WS_CODE}/feedback`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    // Token must never appear in the list response
    res.body.forEach(f => expect(f).not.toHaveProperty('token'));
  });
});

// ── ANALYTICS (protected) ─────────────────────────────────────────────────
describe('GET /api/workspaces/:code/analytics', () => {
  it('requires auth', async () => {
    const res = await request(app).get(`/api/workspaces/${WS_CODE}/analytics`);
    expect(res.status).toBe(401);
  });

  it('returns analytics when authenticated', async () => {
    const res = await request(app)
      .get(`/api/workspaces/${WS_CODE}/analytics`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('total');
    expect(res.body).toHaveProperty('sentiment');
    expect(res.body).toHaveProperty('healthScore');
  });
});

// ── SENTIMENT ENGINE ──────────────────────────────────────────────────────
describe('analyseSentiment()', () => {
  it('detects positive feedback', () => {
    const r = analyseSentiment('The team is great and very collaborative');
    expect(r.label).toBe('positive');
    expect(r.score).toBeGreaterThan(60);
  });

  it('detects negative feedback', () => {
    const r = analyseSentiment('Terrible management and toxic culture causing burnout');
    expect(r.label).toBe('negative');
    expect(r.score).toBeLessThan(40);
  });

  it('handles negation correctly', () => {
    const r = analyseSentiment('The environment is not toxic and never hostile');
    // "not toxic" and "never hostile" should flip negative words to positive
    expect(r.score).toBeGreaterThanOrEqual(50);
  });

  it('returns confidence and signals fields', () => {
    const r = analyseSentiment('Great team, very motivated');
    expect(r).toHaveProperty('confidence');
    expect(r).toHaveProperty('signals');
    expect(Array.isArray(r.signals)).toBe(true);
  });

  it('returns neutral for empty input', () => {
    const r = analyseSentiment('');
    expect(r.label).toBe('neutral');
    expect(r.score).toBe(50);
  });
});
