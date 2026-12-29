require('dotenv').config();
console.log('DATABASE_URL есть?', process.env.DATABASE_URL ? 'да' : 'НЕТ');
const express = require('express');
const { Pool } = require('pg');

const app = express();
app.use(express.json());
app.use(express.static('public'));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

app.get('/', (req, res) => {
  res.send('Сервер часов работает!');
});

app.get('/api/test-db', async (req, res) => {
  try {
    const result = await pool.query('SELECT NOW()');
    res.json({ ok: true, time: result.rows[0].now });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ---------- 1. Веб-страница/приложение отправляет команду ----------
// POST /api/command  body: { "type": "face", "value": "1" }
app.post('/api/command', async (req, res) => {
  const { type, value } = req.body;
  if (!type || value === undefined) {
    return res.status(400).json({ ok: false, error: 'нужны type и value' });
  }
  try {
    await pool.query(
      'INSERT INTO commands (type, value) VALUES ($1, $2)',
      [type, String(value)]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ---------- 2. Часы спрашивают: есть ли для меня команды? ----------
// GET /api/poll
app.get('/api/poll', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, type, value FROM commands WHERE done = FALSE ORDER BY id ASC'
    );
    const ids = result.rows.map(r => r.id);
    if (ids.length > 0) {
      await pool.query(
        'UPDATE commands SET done = TRUE WHERE id = ANY($1)',
        [ids]
      );
    }
    res.json({ ok: true, commands: result.rows });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ---------- 3. Часы отправляют свой статус ----------
// POST /api/status  body: { "clockFace": 1, "battery": 85 }
app.post('/api/status', async (req, res) => {
  const { clockFace, battery } = req.body;
  try {
    await pool.query(
      `UPDATE device_status
       SET clock_face = COALESCE($1, clock_face),
           battery = COALESCE($2, battery),
           last_seen = NOW()
       WHERE id = 1`,
      [clockFace, battery]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ---------- 4. Веб-страница читает статус часов ----------
// GET /api/status
app.get('/api/status', async (req, res) => {
  try {
    const result = await pool.query('SELECT * FROM device_status WHERE id = 1');
    res.json({ ok: true, status: result.rows[0] });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Сервер запущен на порту ${PORT}`);
});