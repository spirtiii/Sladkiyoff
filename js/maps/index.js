import industrial from './industrial.js';
import desert from './desert.js';
import city from './city.js';
import warehouse from './warehouse.js';

export const MAPS = [industrial, desert, city, warehouse];
export const MAP_BY_ID = Object.fromEntries(MAPS.map(m => [m.id, m]));

export const MODES = {
  tdm: { id: 'tdm', name: 'КОМАНДНЫЙ БОЙ', short: 'TDM', desc: '5 на 5. Первая команда, набравшая 40 убийств, побеждает.', scoreLimit: 40, teamSize: 5 },
  ffa: { id: 'ffa', name: 'ВСЕ ПРОТИВ ВСЕХ', short: 'FFA', desc: 'Каждый сам за себя. Нужно 20 убийств.', scoreLimit: 20, bots: 7 },
  training: { id: 'training', name: 'ТРЕНИРОВКА', short: 'ТРЕН', desc: 'Боты не стреляют. Отрабатывайте стрельбу и движение.', scoreLimit: 0, bots: 6 },
};

export const DIFFICULTIES = {
  easy: { id: 'easy', name: 'ЛЕГКО' },
  normal: { id: 'normal', name: 'НОРМАЛЬНО' },
  hard: { id: 'hard', name: 'СЛОЖНО' },
  expert: { id: 'expert', name: 'ЭКСПЕРТ' },
};
