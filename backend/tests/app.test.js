'use strict';

const mongoose = require('mongoose');
const request = require('supertest');
const app = require('../src/app');
const { connectDB } = require('../src/config/db');

describe('StudentHub Backend API', () => {
  beforeAll(async () => {
    const uri = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/studenthub_test';
    await connectDB(uri);
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  test('GET /api/health returns 200 ok when database is connected', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('success', true);
    expect(res.body).toHaveProperty('data.status', 'ok');
  });

  test('GET /api/search/status returns ranking weights', async () => {
    const res = await request(app).get('/api/search/status');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('data');
  });

  test('GET /api/colleges and /api/categories return 200', async () => {
    const [collegesRes, categoriesRes] = await Promise.all([
      request(app).get('/api/colleges'),
      request(app).get('/api/categories'),
    ]);
    expect(collegesRes.status).toBe(200);
    expect(categoriesRes.status).toBe(200);
  });

  test('GET /api/users/me rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/users/me');
    expect(res.status).toBe(401);
  });

  test('POST /api/auth/login rejects malformed body with 4xx', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'not-an-email' });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
  });
});
