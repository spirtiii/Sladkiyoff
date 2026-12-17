// Player profile: lifetime stats, achievements and recent match history (localStorage).
const KEY = 'sladkiyoff.profile.v2';

export const ACHIEVEMENTS = [
  { id: 'first_blood', name: 'Первая кровь', desc: 'Сделайте первое убийство', icon: '✦', test: s => s.kills >= 1 },
  { id: 'veteran', name: 'Ветеран', desc: '100 убийств за всё время', icon: '★', test: s => s.kills >= 100 },
  { id: 'headhunter', name: 'Охотник за головами', desc: '50 попаданий в голову', icon: '◎', test: s => s.headshots >= 50 },
  { id: 'streak5', name: 'Неудержимый', desc: 'Серия из 5 убийств без смерти', icon: '⚡', test: s => s.bestStreak >= 5 },
  { id: 'streak10', name: 'Легенда', desc: 'Серия из 10 убийств без смерти', icon: '♛', test: s => s.bestStreak >= 10 },
  { id: 'sniper', name: 'Снайпер', desc: '10 убийств из AWP', icon: '⌖', test: s => (s.weaponKills.awp || 0) >= 10 },
  { id: 'blade', name: 'Тихая смерть', desc: 'Убийство ножом', icon: '†', test: s => (s.weaponKills.knife || 0) >= 1 },
  { id: 'boom', name: 'Подрывник', desc: 'Убийство гранатой', icon: '✸', test: s => (s.weaponKills.grenade || 0) >= 1 },
  { id: 'winner', name: 'Победитель', desc: 'Выиграйте матч', icon: '🏆', test: s => s.wins >= 1 },
  { id: 'tourist', name: 'Турист', desc: 'Сыграйте на всех 4 картах', icon: '⌂', test: s => Object.keys(s.mapsPlayed).length >= 4 },
  { id: 'expert', name: 'Эксперт', desc: 'Победа на сложности «Эксперт»', icon: '♜', test: s => s.expertWins >= 1 },
  { id: 'marksman', name: 'Меткий стрелок', desc: 'Точность 50%+ в матче (от 30 выстрелов)', icon: '◉', test: s => s.bestAccuracy >= 0.5 },
];

const EMPTY = () => ({
  stats: { kills: 0, deaths: 0, headshots: 0, shots: 0, hits: 0, matches: 0, wins: 0, expertWins: 0,
    bestStreak: 0, bestAccuracy: 0, playTime: 0, weaponKills: {}, mapsPlayed: {} },
  achievements: {}, history: [], xp: 0,
});

export class Profile {
  constructor() {
    this.data = EMPTY();
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (saved) this.data = { ...EMPTY(), ...saved, stats: { ...EMPTY().stats, ...saved.stats } };
    } catch { /* keep empty */ }
  }
  get stats() { return this.data.stats; }
  get level() { return 1 + Math.floor(Math.sqrt(this.data.xp / 120)); }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* ignore */ } }

  /** Records a finished match; returns newly unlocked achievements. */
  recordMatch(m) {
    const s = this.data.stats;
    s.kills += m.kills; s.deaths += m.deaths; s.headshots += m.headshots;
    s.shots += m.shots; s.hits += m.hits; s.matches++; s.playTime += m.duration;
    if (m.won) s.wins++;
    if (m.won && m.difficulty === 'expert') s.expertWins++;
    s.bestStreak = Math.max(s.bestStreak, m.bestStreak);
    if (m.shots >= 30) s.bestAccuracy = Math.max(s.bestAccuracy, m.hits / m.shots);
    for (const [w, n] of Object.entries(m.weaponKills)) s.weaponKills[w] = (s.weaponKills[w] || 0) + n;
    s.mapsPlayed[m.map] = (s.mapsPlayed[m.map] || 0) + 1;
    const xp = m.kills * 100 + m.headshots * 25 + (m.won ? 500 : 150);
    this.data.xp += xp;
    this.data.history.unshift({ ...m, xp, date: Date.now() });
    this.data.history.length = Math.min(this.data.history.length, 12);
    const unlocked = this.checkAchievements();
    this.save();
    return { xp, unlocked };
  }
  checkAchievements() {
    const fresh = [];
    for (const a of ACHIEVEMENTS) {
      if (!this.data.achievements[a.id] && a.test(this.data.stats)) { this.data.achievements[a.id] = Date.now(); fresh.push(a); }
    }
    return fresh;
  }
  reset() { this.data = EMPTY(); this.save(); }
}
