import test from 'node:test';
import assert from 'node:assert/strict';
const { MIN_TEXT_CSS, SMALL_CANVAS_CSS, project, textFloor, unproject, W: CANVAS_W, wrapText } = await import('../.test-build/render.js');
const { FORMATS, setWon, strokeVariant, variantSpec, correctForCurve, serveTypeFor, shotTarget, COURT, courtMargin, gradeTiming, isIn, LINES, MARK_RADIUS, netHeightAt, serviceMargin, SHOTS, solveLaunch, stepBall, TennisSim, TOSS_IDEAL, toMph, toRpm, WINDOW } = await import('../.test-build/sim.js');
const { applyDeadzone, canvasPoint, mapGamepads, padEnd, shotForKey, stickVector } = await import('../.test-build/input.js');
const { fallbackCommentary } = await import('../.test-build/announcer.js');
const { menuAnnouncement, spoken } = await import('../.test-build/a11y.js');
const { GameState } = await import('../.test-build/types.js');
const { Commentator, pointSituation } = await import('../.test-build/commentary.js');
const { bodyPose, samplePose, swingTimeline } = await import('../.test-build/strokes.js');

const seeded = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

function fly(shot, from = { x: 0, y: 11, z: 1 }, tx = 1, ty = -9) {
  const spec = SHOTS[shot];
  const launch = solveLaunch(from, tx, ty, spec.speed, spec);
  const b = { ...from, vx: launch.vx, vy: launch.vy, vz: launch.vz, spin: spec.spin, curve: 0, e: spec.bounceE, f: spec.bounceF, bounces: 0, netted: false };
  let t = 0, apex = 0, netted = false, land = null, reboundApex = 0, landSpeed = 0;
  for (let i = 0; i < 2400 && b.bounces < 2; i++) {
    const event = stepBall(b, 1 / 120);
    t += 1 / 120;
    if (event === 'net') netted = true;
    if (b.bounces === 0) apex = Math.max(apex, b.z);
    if (event === 'bounce' && b.bounces === 1) { land = { x: b.x, y: b.y, t }; landSpeed = Math.hypot(b.vx, b.vy); }
    if (b.bounces === 1) reboundApex = Math.max(reboundApex, b.z);
  }
  return { launch, apex, netted, land, reboundApex, landSpeed };
}

test('every stroke clears the net and lands on its target', () => {
  for (const shot of ['topspin', 'flat', 'slice', 'lob']) {
    const f = fly(shot);
    assert.ok(!f.netted, `${shot} hit the net`);
    assert.ok(Math.abs(f.land.y + 9) < 0.4 && Math.abs(f.land.x - 1) < 0.4, `${shot} landed at ${f.land.x},${f.land.y}`);
  }
  const drop = fly('drop', { x: 0, y: 8, z: 1 }, 0.5, -2.6);
  assert.ok(!drop.netted);
  assert.ok(Math.abs(drop.land.y + 2.6) < 0.4);
});

test('shots are physically different from each other', () => {
  const topspin = fly('topspin'), flat = fly('flat'), slice = fly('slice'), lob = fly('lob');
  assert.ok(flat.land.t < topspin.land.t && topspin.land.t < slice.land.t && slice.land.t < lob.land.t, 'flight time order');
  assert.ok(lob.apex > 6, `lob apex ${lob.apex}`);
  assert.ok(flat.apex < topspin.apex, 'flat flies lower than topspin');
  assert.ok(topspin.reboundApex > slice.reboundApex * 1.5, 'topspin kicks up, slice stays low');
  const drop = fly('drop', { x: 0, y: 8, z: 1 }, 0.5, -2.6);
  assert.ok(drop.landSpeed < 3, 'drop shot dies after bouncing');
});

test('timing grades control quality and direction of error', () => {
  assert.equal(gradeTiming(0).grade, 'perfect');
  assert.equal(gradeTiming(0.08).grade, 'good');
  assert.equal(gradeTiming(-0.15).grade, 'early');
  assert.equal(gradeTiming(0.15).grade, 'late');
  assert.ok(gradeTiming(0).pace > gradeTiming(0.08).pace && gradeTiming(0.08).pace > gradeTiming(0.15).pace);
  assert.ok(gradeTiming(-0.15).lift > 0, 'early sails long');
  assert.ok(gradeTiming(0.15).lift < 0, 'late drops towards the net');
});

function neutralRally(errSeconds, shot = 'topspin', seed = 7, aimX = 0) {
  // A practice feed returned by a scripted swing at a fixed timing error.
  const sim = new TennisSim({ practice: true, rng: seeded(seed) });
  sim.events = [];
  const p = sim.players.near;
  let released = false;
  sim.press('near', shot);
  for (let i = 0; i < 1500; i++) {
    const plan = sim.plans.near;
    if (plan && !released) { p.x = plan.x - 0.5; p.y = plan.y + 0.2; }
    if (plan && !released && sim.t >= plan.t + errSeconds) {
      p.inputX = aimX;
      sim.release('near');
      p.inputX = 0;
      released = true;
    }
    sim.tick(1 / 120);
    const done = sim.events.find(e => e.type === 'call');
    if (done) return { call: done.text, hit: sim.events.find(e => e.type === 'hit' && e.end === 'near') };
  }
  return { call: 'NONE', hit: null };
}

const errorRate = (err, shot) => {
  let errors = 0;
  for (let seed = 1; seed <= 30; seed++) if (neutralRally(err, shot, seed * 131).call !== 'IN') errors++;
  return errors / 30;
};

test('timing decides whether the ball lands in', () => {
  for (const shot of ['topspin', 'flat', 'slice']) {
    assert.equal(errorRate(0, shot), 0, `${shot} on the sweet spot always lands in`);
    assert.equal(errorRate(-0.19, shot), 1, `${shot} badly early sails out`);
    assert.ok(errorRate(0.19, shot) >= 0.5, `${shot} badly late usually misses`);
  }
  assert.ok(errorRate(0.12, 'flat') > errorRate(0.12, 'topspin'), 'flat is riskier than topspin when mistimed');
  assert.equal(neutralRally(0).hit.timing, 'perfect');
  assert.equal(neutralRally(-0.3).call, 'TOO EARLY');
  assert.equal(neutralRally(0.3).call, 'TOO LATE');
  assert.ok(neutralRally(0).hit.mph > neutralRally(0.08).hit.mph, 'perfect hits harder than good');
});

test('standing out of reach misses the ball', () => {
  const sim = new TennisSim({ practice: true, rng: seeded() });
  sim.events = [];
  sim.press('near', 'topspin');
  let released = false;
  for (let i = 0; i < 1500; i++) {
    sim.players.near.x = -8;
    sim.players.near.y = 14;
    const plan = sim.plans.near;
    if (plan && !released && sim.t >= plan.t) { sim.release('near'); released = true; }
    sim.tick(1 / 120);
    if (sim.events.some(e => e.type === 'call')) break;
  }
  assert.ok(sim.events.some(e => e.type === 'call' && e.text === 'OUT OF REACH'));
});

test('tennis scoring counts 15-30-40, deuce and advantage', () => {
  const sim = new TennisSim({ rng: seeded(), firstServer: 'near' });
  const win = end => sim.awardPoint(end, 'test');
  win('near');
  assert.equal(sim.pointLabel('near'), '15');
  win('near'); win('near');
  assert.equal(sim.pointLabel('near'), '40');
  win('far'); win('far'); win('far');
  assert.equal(sim.pointLabel('near'), '40');
  assert.equal(sim.pointLabel('far'), '40');
  win('near');
  assert.equal(sim.pointLabel('near'), 'AD');
  win('far');
  assert.equal(sim.pointLabel('near'), '40');
  win('near'); win('near');
  assert.equal(sim.games.near, 1);
  assert.equal(sim.pointLabel('near'), '0');
  assert.equal(sim.server, 'far', 'serve changes after each game');
});

function cpuMatch(nearLevel, farLevel, seed, maxMinutes = 30) {
  const sim = new TennisSim({ cpu: { near: nearLevel, far: farLevel }, rng: seeded(seed) });
  const rallies = [], reasons = {};
  for (let i = 0; i < 120 * 60 * maxMinutes && !sim.matchWinner; i++) {
    sim.tick(1 / 120);
    for (const e of sim.events) if (e.type === 'point') { rallies.push(e.rally); reasons[e.reason] = (reasons[e.reason] || 0) + 1; }
    sim.events = [];
  }
  return { sim, rallies, reasons };
}

test('two computer players finish a believable match with real rallies', () => {
  const { sim, rallies, reasons } = cpuMatch(1, 1, 11);
  assert.ok(sim.matchWinner, 'match finished');
  const average = rallies.reduce((a, b) => a + b, 0) / rallies.length;
  assert.ok(average >= 2.5, `average rally ${average} ${JSON.stringify(reasons)}`);
  assert.ok(Object.keys(reasons).length >= 2, 'points end in different ways');
});

test('a hard computer player beats an easy one', () => {
  let hardWins = 0;
  for (let seed = 1; seed <= 6; seed++) if (cpuMatch(2, 0, seed * 31).sim.matchWinner === 'near') hardWins++;
  assert.ok(hardWins >= 5, `hard won ${hardWins}/6`);
});

test('a serve needs a timed release and must land in the correct box', () => {
  const sim = new TennisSim({ rng: seeded(), firstServer: 'near' });
  for (let i = 0; i < 120; i++) sim.tick(1 / 120);
  sim.press('near', 'flat');
  assert.notEqual(sim.tossAt, null);
  while (sim.t - sim.tossAt < TOSS_IDEAL) sim.tick(1 / 120);
  sim.release('near');
  for (let i = 0; i < 300 && !sim.events.some(e => e.type === 'bounce'); i++) sim.tick(1 / 120);
  const bounce = sim.events.find(e => e.type === 'bounce');
  assert.ok(bounce.y < 0 && bounce.y > -COURT.serviceLine && bounce.x < 0, `landed ${bounce.x},${bounce.y}`);
  assert.equal(sim.faults, 0);
});

test('a badly mistimed serve faults, and two faults lose the point', () => {
  const sim = new TennisSim({ rng: seeded(), firstServer: 'near' });
  const badServe = () => {
    for (let i = 0; i < 240 && sim.phase !== 'serve'; i++) sim.tick(1 / 120);
    for (let i = 0; i < 120; i++) sim.tick(1 / 120);
    sim.press('near', 'flat');
    while (sim.t - sim.tossAt < TOSS_IDEAL + WINDOW.poor) sim.tick(1 / 120);
    sim.release('near');
    for (let i = 0; i < 240 && sim.phase === 'rally' || i < 12; i++) sim.tick(1 / 120);
  };
  badServe();
  assert.equal(sim.faults, 1);
  badServe();
  assert.equal(sim.points.far, 1);
  assert.equal(sim.faults, 0);
});

test('net height follows the real cord sag', () => {
  assert.equal(netHeightAt(0), COURT.netCentre);
  assert.ok(Math.abs(netHeightAt(COURT.netHalf) - COURT.netPost) < 1e-9);
});

test('readout uses real-world units', () => {
  assert.equal(toMph(30), 67);
  assert.equal(toRpm(-1), 2800);
});

test('keys map to the right player and shot', () => {
  assert.deepEqual(shotForKey('v'), { end: 'near', shot: 'topspin' });
  assert.deepEqual(shotForKey('q'), { end: 'far', shot: 'slice' });
  assert.equal(shotForKey('p'), null);
});

const pad = ({ x = 0, y = 0, pressed = [] } = {}) => ({
  axes: [x, y],
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
});

test('controllers move in two dimensions and hit shots for their own player', () => {
  assert.equal(applyDeadzone(0.1), 0);
  assert.equal(padEnd(0, false), 'near');
  assert.equal(padEnd(0, true), 'far');
  assert.equal(padEnd(1, true), 'near');
  const frame = mapGamepads([pad({ x: 1, y: -1, pressed: [0] }), pad({ pressed: [1] })], { state: 'playing', twoPlayer: true });
  assert.deepEqual(frame.move.far, { x: 1, y: -1 });
  assert.deepEqual([...frame.keys].sort(), ['e', 'z']);
});

test('B goes back in menus but plays a slice in a rally', () => {
  const press = pad({ pressed: [1] });
  assert.ok(mapGamepads([press], { state: 'mode_select', twoPlayer: false }).keys.has('Escape'));
  assert.ok(mapGamepads([press], { state: 'playing', twoPlayer: false }).keys.has('z'));
});

test('local announcer has a line for each shot', () => {
  const base = { kind: 'shot', shooter: 'PLAYER', timing: 'good', scoreLeft: 0, scoreRight: 0, rallyHits: 3, playerRead: '' };
  assert.match(fallbackCommentary({ ...base, shot: 'slice' }), /slice/i);
  assert.match(fallbackCommentary({ ...base, shot: 'lob' }), /lob/i);
  assert.match(fallbackCommentary({ ...base, shot: 'drop' }), /drop/i);
  assert.match(fallbackCommentary({ ...base, shot: 'flat', timing: 'perfect' }), /perfect/i);
});

test('any part of the mark touching the line is in, and just clear of it is out', () => {
  const edgeX = COURT.singlesHalf + LINES.sideline;
  const edgeY = COURT.halfLength + LINES.baseline;
  assert.ok(isIn(courtMargin(COURT.singlesHalf, -9)), 'centre of the sideline');
  assert.ok(isIn(courtMargin(edgeX, -9)), 'outer edge of the sideline');
  assert.ok(isIn(courtMargin(edgeX + MARK_RADIUS - 0.001, -9)), 'mark just touching the sideline');
  assert.ok(!isIn(courtMargin(edgeX + MARK_RADIUS + 0.001, -9)), 'mark just clear of the sideline');
  assert.ok(isIn(courtMargin(1, -edgeY)), 'outer edge of the baseline');
  assert.ok(isIn(courtMargin(1, edgeY + MARK_RADIUS - 0.001)), 'mark just touching the baseline');
  assert.ok(!isIn(courtMargin(1, edgeY + MARK_RADIUS + 0.001)), 'mark just clear of the baseline');
  assert.ok(!isIn(courtMargin(COURT.singlesHalf + 0.5, -9)), 'the doubles alley is out');
});

test('service boxes use the same rule, including the centre line', () => {
  assert.ok(isIn(serviceMargin(0, -5, -1)), 'on the centre line');
  assert.ok(isIn(serviceMargin(LINES.centre, -5, -1)), 'edge of the centre line');
  assert.ok(!isIn(serviceMargin(0.5, -5, -1)), 'wrong box');
  assert.ok(isIn(serviceMargin(-2, -(COURT.serviceLine + LINES.service), -1)), 'on the service line');
  assert.ok(!isIn(serviceMargin(-2, -(COURT.serviceLine + 0.4), -1)), 'long');
});

test('a bounce is recorded where the ball touched down, not a step later', () => {
  // Starts 3 cm above the ground-contact height at 20 m/s down and 30 m/s along the court.
  const b = { x: 0, y: 0, z: 0.063, vx: 0, vy: -30, vz: -20, spin: 0, curve: 0, e: 0.6, f: 0.7, bounces: 0, netted: true };
  const event = stepBall(b, 1 / 60);
  assert.equal(event, 'bounce');
  assert.ok(Math.abs(b.y + 0.045) < 0.01, `touched down at ${b.y}, not a full step's 0.5 m along`);
});

test('curving shots still land where they were aimed', () => {
  const spec = SHOTS.slice;
  const from = { x: -2, y: 12, z: 1 };
  const curve = spec.curve;
  const launch = correctForCurve(from, solveLaunch(from, 3.4, -9, spec.speed, spec), curve, spec, 3.4, -9);
  const b = { ...from, vx: launch.vx, vy: launch.vy, vz: launch.vz, spin: spec.spin, curve, e: spec.bounceE, f: spec.bounceF, bounces: 0, netted: false };
  for (let i = 0; i < 1200 && b.bounces === 0; i++) stepBall(b, 1 / 120);
  assert.ok(Math.abs(b.x - 3.4) < 0.3 && Math.abs(b.y + 9) < 0.5, `landed ${b.x},${b.y}`);
});

test('a perfectly timed shot aimed for the lines lands in, for every stroke and both sides', () => {
  for (const shot of ['topspin', 'flat', 'slice', 'lob', 'drop']) {
    for (const aim of [-1, 1]) {
      for (let seed = 1; seed <= 12; seed++) {
        const result = neutralRally(0, shot, seed * 211, aim);
        assert.equal(result.call, 'IN', `${shot} aim ${aim} seed ${seed}`);
      }
    }
  }
});

const score = (near, far, extra = {}) => ({ points: { near, far }, games: { near: 0, far: 0 }, server: 'near', gamesToWin: 3, ...extra });
const names = { near: 'our player', far: 'the computer' };

test('ordinary points are not big points', () => {
  for (const [near, far] of [[0, 0], [1, 0], [2, 2], [0, 2]]) assert.equal(pointSituation(score(near, far)), null);
});

test('big points are recognised for the right player', () => {
  assert.deepEqual(pointSituation(score(3, 3)), { kind: 'deuce', end: null, chances: 0, advantage: false, repeatDeuce: false });
  assert.equal(pointSituation(score(4, 4)).repeatDeuce, true);
  const hold = pointSituation(score(3, 1));
  assert.equal(hold.kind, 'game-point');
  assert.equal(hold.chances, 2);
  const brk = pointSituation(score(1, 3));
  assert.equal(brk.kind, 'break-point');
  assert.equal(brk.end, 'far');
  assert.equal(pointSituation(score(3, 4)).advantage, true);
  const match = pointSituation(score(3, 0, { games: { near: 2, far: 1 } }));
  assert.equal(match.kind, 'match-point');
  assert.equal(match.chances, 3);
  assert.equal(pointSituation(score(3, 0, { games: { near: 0, far: 2 } })).kind, 'game-point', 'only the leader of the game matters');
});

test('the commentator opens the match and calls big points', () => {
  const voice = new Commentator(names);
  assert.match(voice.opening(false, ', set to hard today'), /Centre Court.*Our player takes on the computer, set to hard today/);
  assert.match(voice.situation(pointSituation(score(1, 3))), /break point/i);
  assert.match(voice.situation(pointSituation(score(3, 3))), /deuce/i);
  assert.match(voice.situation(pointSituation(score(3, 0, { games: { near: 2, far: 0 } }))), /three match points/i);
  assert.match(voice.situation(pointSituation(score(4, 3, { games: { near: 2, far: 0 } }))), /advantage our player.*match point/i);
});

test('the commentator stays quiet on ordinary points and speaks on big results', () => {
  const voice = new Commentator(names);
  const base = { winner: 'near', reason: 'winner', rally: 3, situation: null, gameWon: false, matchWon: false, server: 'near', games: { near: 0, far: 0 } };
  assert.equal(voice.result(base), null);
  assert.match(voice.result({ ...base, rally: 12 }), /rally/i);
  assert.match(voice.result({ ...base, gameWon: true, winner: 'far', games: { near: 0, far: 1 } }), /break.*One game to nil, the computer/i);
  assert.match(voice.result({ ...base, gameWon: true, games: { near: 1, far: 1 } }), /one games all/i);
  assert.match(voice.result({ ...base, matchWon: true, gameWon: true }), /game, set and match, our player/i);
  const savedBreak = { kind: 'break-point', end: 'far', chances: 1, advantage: false, repeatDeuce: false };
  assert.match(voice.result({ ...base, situation: savedBreak }), /saved/i);
  assert.match(voice.result({ ...base, situation: savedBreak, reason: 'ace' }), /ace/i);
  assert.equal(voice.result({ ...base, situation: { kind: 'game-point', end: 'far', chances: 3, advantage: false, repeatDeuce: false } }), null, 'one of three game points is not yet a save');
});

test('the commentator does not repeat itself straight away', () => {
  const voice = new Commentator(names);
  const situation = pointSituation(score(3, 2));
  assert.notEqual(voice.situation(situation), voice.situation(situation));
});

test('a real match produces commentary only on big moments', () => {
  const sim = new TennisSim({ cpu: { near: 1, far: 1 }, rng: seeded(5) });
  let total = 0, big = 0, points = 0;
  let key = '', situation = null, server = sim.server;
  const voice = new Commentator(names);
  for (let i = 0; i < 120 * 60 * 40 && !sim.matchWinner; i++) {
    sim.tick(1 / 120);
    const events = sim.events;
    sim.events = [];
    const point = events.find(e => e.type === 'point');
    if (point) {
      points++;
      const line = voice.result({ winner: point.winner, reason: point.reason, rally: point.rally, situation, gameWon: events.some(e => e.type === 'game'), matchWon: events.some(e => e.type === 'match'), server, games: sim.games });
      if (line) total++;
    }
    const now = `${sim.points.near}-${sim.points.far}-${sim.games.near}-${sim.games.far}`;
    if (sim.phase === 'serve' && sim.faults === 0 && now !== key) {
      key = now;
      server = sim.server;
      situation = pointSituation({ points: sim.points, games: sim.games, server: sim.server, gamesToWin: sim.gamesToWin });
      if (situation) { big++; assert.ok(voice.situation(situation).length > 5); }
    }
  }
  assert.ok(sim.matchWinner);
  assert.ok(big >= 3, `big points ${big}`);
  assert.ok(total >= 3 && total < points, `${total} result lines over ${points} points`);
});

const STRIKE = [0.6, 0.45, 1];
const heightAt = (shot, s, contact = STRIKE, backhand = false) => samplePose(shot, s, contact, backhand).head[2];

test('the racket head is exactly on the ball at contact for every stroke, on both wings', () => {
  for (const shot of ['topspin', 'flat', 'slice', 'lob', 'drop', 'serve']) {
    for (const backhand of [false, true]) {
      const { head } = samplePose(shot, 1, STRIKE, backhand);
      assert.deepEqual(head.map(v => +v.toFixed(6)), STRIKE, `${shot} ${backhand}`);
    }
  }
});

test('topspin swings low to high: under the ball, up the back of it, and over the top', () => {
  assert.ok(heightAt('topspin', 0.6) < STRIKE[2] - 0.3, 'head drops well below the ball');
  assert.ok(heightAt('topspin', 0.92) < STRIKE[2], 'still rising into contact');
  assert.ok(heightAt('topspin', 1.1) > STRIKE[2], 'keeps rising after contact');
  assert.ok(heightAt('topspin', 1.3) > STRIKE[2] + 0.4, 'brushes well above the ball');
  assert.ok(heightAt('topspin', 2) > 1.7, 'finishes up over the shoulder');
  assert.ok(samplePose('topspin', 1, STRIKE).tilt < 0, 'face slightly closed');
});

test('flat swings level, straight through the ball with a square face', () => {
  for (const s of [0.6, 0.8, 0.92, 1.1, 1.2, 1.3]) {
    assert.ok(Math.abs(heightAt('flat', s) - STRIKE[2]) < 0.08, `level at ${s}: ${heightAt('flat', s)}`);
  }
  assert.equal(samplePose('flat', 1, STRIKE).tilt, 0);
  assert.ok(samplePose('flat', 1.3, STRIKE).head[1] > STRIKE[1] + 0.6, 'drives through towards the target');
});

test('slice swings high to low: down and under the ball with an open face', () => {
  assert.ok(heightAt('slice', 0) > STRIKE[2] + 0.6, 'starts high');
  assert.ok(heightAt('slice', 0.92) > STRIKE[2], 'coming down into contact');
  assert.ok(heightAt('slice', 1.1) < STRIKE[2], 'keeps going down after contact');
  assert.ok(heightAt('slice', 2) < STRIKE[2] - 0.2, 'finishes low');
  assert.ok(samplePose('slice', 2, STRIKE).head[1] > STRIKE[1] + 0.5, 'finishes out in front, no wrap');
  assert.ok(samplePose('slice', 2, STRIKE).head[0] > 0, 'stays on the hitting side instead of wrapping across the body');
  assert.ok(samplePose('slice', 1, STRIKE).tilt > 0.4, 'face open under the ball');
});

test('the racket moves in the opposite vertical direction through contact on topspin and slice', () => {
  const rise = shot => heightAt(shot, 1.05) - heightAt(shot, 0.95);
  assert.ok(rise('topspin') > 0.05, 'topspin rises');
  assert.ok(rise('slice') < -0.03, 'slice falls');
  assert.ok(Math.abs(rise('flat')) < Math.abs(rise('topspin')) / 3, 'flat stays level');
  assert.ok(rise('lob') > rise('topspin'), 'lob lifts most steeply');
});

test('the drop shot is compact, and has the most open face', () => {
  const travel = shot => Math.abs(samplePose(shot, 2, STRIKE).head[1] - samplePose(shot, 0, STRIKE).head[1]);
  assert.ok(travel('drop') < travel('slice') / 2);
  assert.ok(samplePose('drop', 1, STRIKE).tilt > samplePose('slice', 1, STRIKE).tilt);
});

test('backhands mirror the forehand path across the body', () => {
  const fore = samplePose('topspin', 0.6, [0, 0.45, 1], false), back = samplePose('topspin', 0.6, [0, 0.45, 1], true);
  assert.ok(Math.abs(fore.head[0] + back.head[0]) < 1e-9);
  assert.ok(Math.abs(fore.head[2] - back.head[2]) < 1e-9);
});

test('a low ball does not push the racket through the court', () => {
  assert.ok(heightAt('topspin', 0.6, [0.6, 0.45, 0.25]) >= 0.12);
});

test('the body coils on the backswing, uncoils through contact, and topspin drives up from the legs', () => {
  assert.ok(bodyPose('flat', 0, 0, false).yaw > 1);
  assert.equal(bodyPose('flat', 1, 0, false).yaw, 0);
  assert.ok(bodyPose('flat', 2, 0, false).yaw < 0);
  assert.ok(bodyPose('flat', 0, 0, true).yaw < -1, 'backhand coils the other way');
  assert.ok(bodyPose('topspin', 0, 0, false).crouch > bodyPose('topspin', 2, 0, false).crouch);
});

test('the swing starts on its own as the ball arrives but waits for the release', () => {
  const load = { phase: 'load', serve: false, pressedAt: 0, contactAt: 0, endsAt: 0 };
  assert.equal(swingTimeline(load, 1, 2).s, 0);
  assert.ok(swingTimeline(load, 1.9, 2).s > 0.3);
  assert.equal(swingTimeline(load, 3, 2).s, 0.85, 'holds short of contact if never released');
  assert.equal(swingTimeline({ ...load, phase: 'forward', contactAt: 2 }, 2, 2).s, 1);
  const follow = swingTimeline({ ...load, phase: 'follow', contactAt: 2, endsAt: 2.4 }, 2.2, null);
  assert.ok(follow.s > 1.5 && follow.ready === 0);
  assert.equal(swingTimeline({ ...load, phase: 'follow', contactAt: 2, endsAt: 2.4 }, 2.4, null).ready, 1);
});

test('screen positions map back to the right spot on the court', () => {
  for (const [x, y] of [[0, -11], [3.5, -6], [-4, -2], [2, 9]]) {
    const screen = project(x, y, 0);
    const ground = unproject(screen.x, screen.y);
    assert.ok(Math.abs(ground.x - x) < 1e-6 && Math.abs(ground.y - y) < 1e-6, `${x},${y} became ${ground.x},${ground.y}`);
  }
});

test('pointed targets stay inside the lines and suit the stroke', () => {
  assert.ok(Math.abs(shotTarget('flat', 9, -30).x) < COURT.singlesHalf);
  assert.ok(shotTarget('flat', 0, -30).depth < COURT.halfLength);
  assert.ok(shotTarget('drop', 0, -11).depth <= 4.5, 'a drop shot cannot be aimed deep');
  assert.ok(shotTarget('lob', 0, -2).depth >= 7.5, 'a lob cannot be aimed short');
});

function aimedShot(shot, target, err = 0, seed = 9) {
  const sim = new TennisSim({ practice: true, rng: seeded(seed) });
  sim.events = [];
  sim.setAim('near', target);
  const p = sim.players.near;
  let released = false, landed = null;
  sim.press('near', shot);
  for (let i = 0; i < 1500 && !landed; i++) {
    const plan = sim.plans.near;
    if (plan && !released) { p.x = plan.x - 0.5; p.y = plan.y + 0.2; p.vx = 0; p.vy = 0; }
    if (plan && !released && sim.t >= plan.t + err) { sim.release('near'); released = true; }
    sim.tick(1 / 120);
    if (released) landed = sim.events.find(e => e.type === 'bounce' && e.y < 0) ?? null;
  }
  return { landed, call: sim.events.find(e => e.type === 'call')?.text };
}

test('a perfect shot lands where the mouse pointed, even while running the other way', () => {
  for (const shot of ['topspin', 'flat', 'slice', 'lob']) {
    for (const target of [{ x: 3.4, y: -9.5 }, { x: -3.4, y: -9.5 }, { x: 2, y: -8 }]) {
      const { landed, call } = aimedShot(shot, target);
      assert.equal(call, 'IN', `${shot} to ${target.x}`);
      assert.ok(Math.abs(landed.x - target.x) < 0.5 && Math.abs(landed.y - target.y) < 0.7, `${shot} aimed ${target.x},${target.y} landed ${landed.x},${landed.y}`);
    }
  }
  const drop = aimedShot('drop', { x: -2, y: -3 });
  assert.ok(Math.abs(drop.landed.x + 2) < 0.5 && Math.abs(drop.landed.y + 3) < 0.6);
});

test('poor timing still sprays a pointed shot, so aiming never replaces timing', () => {
  const inRate = (shot, err) => {
    let good = 0, total = 0;
    for (const x of [3.4, -3.4]) for (let seed = 1; seed <= 15; seed++) {
      total++;
      if (aimedShot(shot, { x, y: -10.3 }, err, seed * 97).call === 'IN') good++;
    }
    return good / total;
  };
  for (const shot of ['topspin', 'flat', 'slice']) {
    assert.equal(inRate(shot, 0), 1, `${shot} perfect always lands in the corners`);
    assert.ok(inRate(shot, -0.15) <= 0.6, `${shot} early misses corners`);
    assert.ok(inRate(shot, 0.15) <= 0.6, `${shot} late misses corners`);
  }
});

test('with no direction held, a wind-up takes small steps to set up beside the ball', () => {
  const sim = new TennisSim({ practice: true, rng: seeded(3) });
  sim.events = [];
  const p = sim.players.near;
  for (let i = 0; i < 400 && !sim.plans.near; i++) sim.tick(1 / 120);
  const plan = sim.plans.near;
  p.x = plan.x - 1.5; p.y = plan.y + 0.6;
  sim.press('near', 'topspin');
  const before = Math.hypot(sim.plans.near.x - p.x, sim.plans.near.y - p.y);
  for (let i = 0; i < 40; i++) sim.tick(1 / 120);
  assert.ok(Math.hypot(sim.plans.near.x - p.x, sim.plans.near.y - p.y) < before);
  assert.ok(Math.hypot(p.vx, p.vy) < 2.4, 'adjustment steps never count as running through the shot');
});

function serveWith(shot) {
  const sim = new TennisSim({ rng: seeded(), firstServer: 'near' });
  for (let i = 0; i < 120; i++) sim.tick(1 / 120);
  sim.press('near', shot);
  while (sim.t - sim.tossAt < TOSS_IDEAL) sim.tick(1 / 120);
  sim.release('near');
  for (let i = 0; i < 20; i++) sim.tick(1 / 120);
  const hit = sim.events.find(e => e.type === 'hit');
  const landing = sim.path.find(s => s.bounces === 1);
  const rebound = Math.max(...sim.path.filter(s => s.bounces === 1).map(s => s.z));
  return { type: hit.shot, mph: hit.mph, rebound, landing };
}

test('the button you hold decides the serve, and each type plays differently', () => {
  const flat = serveWith('flat'), kick = serveWith('topspin'), slice = serveWith('slice');
  assert.equal(flat.type, 'flat');
  assert.equal(kick.type, 'topspin');
  assert.equal(slice.type, 'slice');
  assert.ok(flat.mph > slice.mph && slice.mph > kick.mph, `pace ${flat.mph} ${slice.mph} ${kick.mph}`);
  assert.ok(kick.rebound > flat.rebound * 1.3, `kick jumps: ${kick.rebound} vs ${flat.rebound}`);
  assert.ok(slice.rebound < flat.rebound, `slice stays low: ${slice.rebound} vs ${flat.rebound}`);
  for (const serve of [flat, kick, slice]) assert.ok(serve.landing.y < 0 && serve.landing.y > -COURT.serviceLine && serve.landing.x < 0);
  assert.equal(serveTypeFor('lob'), 'topspin');
  assert.equal(serveTypeFor('drop'), 'slice');
});

test('contact height and bounce decide groundstroke, volley or overhead', () => {
  assert.equal(strokeVariant(1, 1), 'ground');
  assert.equal(strokeVariant(1.2, 0), 'volley');
  assert.equal(strokeVariant(2.6, 0), 'overhead');
  assert.equal(strokeVariant(2.6, 1), 'overhead');
  assert.ok(variantSpec('topspin', 'overhead').speed > SHOTS.flat.speed, 'a smash is the hardest hit in the game');
  assert.ok(variantSpec('topspin', 'volley').speed < SHOTS.topspin.speed, 'a volley is punched, not swung');
  assert.equal(variantSpec('lob', 'overhead'), SHOTS.lob, 'a lob stays a lob');
  assert.equal(variantSpec('drop', 'volley'), SHOTS.drop, 'a drop volley keeps its touch');
});

/** A practice sim where the coach sends one chosen shot to the near half, and the near player waits at a set spot. */
function incoming(shot, ty, standY) {
  const sim = new TennisSim({ practice: true, rng: seeded(4) });
  const spec = SHOTS[shot];
  sim.ball = { ...sim.ball, x: 0, y: -11, z: 1, bounces: 0, netted: false, spin: spec.spin, curve: 0, e: spec.bounceE, f: spec.bounceF };
  const launch = solveLaunch(sim.ball, 0.5, ty, spec.speed * 0.8, spec);
  Object.assign(sim.ball, { vx: launch.vx, vy: launch.vy, vz: launch.vz });
  sim.ballShot = shot;
  sim.events = [];
  sim.players.near.y = standY;
  sim.afterLaunch('far');
  return sim;
}

function strikeAt(sim, shot, pick) {
  const p = sim.players.near;
  // Pick the sample that matches the stroke under test, then stand beside it.
  const target = sim.path.find(pick);
  assert.ok(target, 'a reachable sample exists');
  p.x = target.x - 0.5; p.y = target.y + 0.2;
  sim.press('near', shot);
  let released = false;
  for (let i = 0; i < 1200; i++) {
    p.x = target.x - 0.5; p.y = target.y + 0.2; p.vx = 0; p.vy = 0;
    sim.plans.near = target;
    if (!released && sim.t >= target.t) { sim.release('near'); released = true; }
    sim.tick(1 / 120);
    if (sim.events.some(e => e.type === 'call')) break;
  }
  return { hit: sim.events.find(e => e.type === 'hit' && e.end === 'near'), call: sim.events.find(e => e.type === 'call')?.text };
}

test('a short lob can be smashed away', () => {
  const sim = incoming('lob', 6, 6);
  const { hit, call } = strikeAt(sim, 'topspin', s => s.bounces === 0 && s.z > 2.4 && s.z < 3.1 && s.vz < 0 && s.y > 4);
  assert.equal(hit.variant, 'overhead');
  assert.ok(hit.mph > 75, `smash pace ${hit.mph}`);
  assert.equal(call, 'IN');
});

test('a ball taken in the air at the net is a punched volley that lands in', () => {
  const sim = incoming('topspin', 9, 5);
  const { hit, call } = strikeAt(sim, 'flat', s => s.bounces === 0 && s.y > 4 && s.y < 7 && s.z > 0.9 && s.z < 2);
  assert.equal(hit.variant, 'volley');
  assert.equal(call, 'IN');
});

test('a full set is won by two games, or seven-six through a tiebreak', () => {
  const set = FORMATS.set;
  assert.ok(!setWon(6, 5, set));
  assert.ok(setWon(6, 4, set));
  assert.ok(setWon(7, 5, set));
  assert.ok(setWon(7, 6, set));
  assert.ok(setWon(3, 2, FORMATS.quick));
});

test('six games all goes to a tiebreak: first to seven by two, serve changing every two points', () => {
  const sim = new TennisSim({ rng: seeded(), firstServer: 'near', format: FORMATS.set });
  const win = (end, n = 1) => { for (let i = 0; i < n; i++) sim.awardPoint(end, 'test'); };
  for (let g = 0; g < 6; g++) { win('near', 4); win('far', 4); }
  assert.deepEqual(sim.games, { near: 6, far: 6 });
  assert.ok(sim.inTiebreak);
  assert.equal(sim.pointLabel('near'), '0');
  const first = sim.server;
  win('near');
  assert.notEqual(sim.server, first, 'serve changes after the first point');
  const second = sim.server;
  win('far');
  assert.equal(sim.server, second, 'then holds for a second point');
  win('near');
  assert.notEqual(sim.server, second);
  assert.equal(sim.pointLabel('near'), '2');
  win('near', 4);
  assert.equal(sim.matchWinner, null, 'six points is not enough');
  win('near');
  assert.equal(sim.matchWinner, 'near');
  assert.deepEqual(sim.games, { near: 7, far: 6 });
});

test('match point and tiebreak calls follow the set format', () => {
  const set = { server: 'near', gamesToWin: 6, format: FORMATS.set };
  assert.equal(pointSituation({ ...set, points: { near: 3, far: 0 }, games: { near: 5, far: 4 } }).kind, 'match-point');
  assert.equal(pointSituation({ ...set, points: { near: 3, far: 0 }, games: { near: 5, far: 5 } }).kind, 'game-point', 'six-five does not win a set');
  assert.equal(pointSituation({ ...set, points: { near: 6, far: 5 }, games: { near: 6, far: 6 } }).kind, 'match-point');
  assert.equal(pointSituation({ ...set, points: { near: 5, far: 5 }, games: { near: 6, far: 6 } }), null);
  const voice = new Commentator(names);
  const base = { winner: 'near', reason: 'winner', rally: 3, situation: null, gameWon: true, matchWon: false, server: 'near', games: { near: 6, far: 6 } };
  assert.match(voice.result(base), /six games all.*tiebreak/i);
  assert.match(voice.opening(false, '', 'One full set, with a tiebreak at six games all.'), /one full set/i);
});

test('two computer players finish a full set', () => {
  const sim = new TennisSim({ cpu: { near: 1, far: 1 }, rng: seeded(21), format: FORMATS.set });
  let smashes = 0;
  for (let i = 0; i < 120 * 60 * 90 && !sim.matchWinner; i++) {
    sim.tick(1 / 120);
    for (const e of sim.events) if (e.type === 'hit' && e.variant === 'overhead' && !e.serve) smashes++;
    sim.events = [];
  }
  assert.ok(sim.matchWinner, 'set finished');
  const { near, far } = sim.games;
  assert.ok(setWon(Math.max(near, far), Math.min(near, far), FORMATS.set), `final ${near}-${far}`);
  assert.ok(smashes > 0, 'high balls get put away overhead');
});

test('taps map into canvas units, and taps outside the canvas are ignored', () => {
  // A phone-sized canvas: 323 by 242 CSS pixels showing the 800 by 600 game.
  const rect = { left: 26, top: 387, width: 323, height: 242.25 };
  const centre = canvasPoint(rect, 26 + 161.5, 387 + 121.125, 800, 600);
  assert.ok(Math.abs(centre.x - 400) < 1e-9 && Math.abs(centre.y - 300) < 1e-9);
  // The commentary box under the court must not count as the "tap here to go back" strip.
  assert.equal(canvasPoint(rect, 100, 387 + 260, 800, 600), null);
  assert.equal(canvasPoint(rect, 10, 400, 800, 600), null);
  // Edges still count, and a canvas with no size yet maps nothing.
  assert.deepEqual(canvasPoint(rect, 26, 387, 800, 600), { x: 0, y: 0 });
  assert.equal(canvasPoint({ left: 0, top: 0, width: 0, height: 0 }, 0, 0, 800, 600), null);
});

test('the touch joystick scales with drag distance and caps at full speed', () => {
  assert.deepEqual(stickVector(0, 0), { x: 0, y: 0 });
  const half = stickVector(22.5, 0);
  assert.ok(Math.abs(half.x - 0.5) < 1e-9 && half.y === 0);
  // Dragging far past the ring never runs faster than full speed, in any direction.
  for (const [dx, dy] of [[200, 0], [-90, 90], [0, -400], [30, 40]]) {
    const v = stickVector(dx, dy);
    assert.ok(Math.hypot(v.x, v.y) <= 1 + 1e-9);
  }
  const diagonal = stickVector(-90, 90);
  assert.ok(Math.abs(diagonal.x + Math.SQRT1_2) < 1e-9 && Math.abs(diagonal.y - Math.SQRT1_2) < 1e-9);
});

test('canvas text gets a readable floor on phone-sized canvases and none on desktop', () => {
  // Desktop and laptop sizes keep the designed text sizes exactly.
  for (const width of [SMALL_CANVAS_CSS, 665, 900]) assert.equal(textFloor(width), 0);
  assert.equal(textFloor(0), 0);
  assert.equal(textFloor(Number.NaN), 0);
  // A phone held upright (323 px) and on its side (395 px): the floor shows as at least MIN_TEXT_CSS on screen.
  for (const width of [323, 395, 599]) {
    const floor = textFloor(width);
    assert.ok(floor > 8, `floor ${floor} at ${width}px`);
    assert.ok(Math.abs((floor * width) / CANVAS_W - MIN_TEXT_CSS) < 1e-9);
  }
  // Smaller canvases need bigger canvas text.
  assert.ok(textFloor(323) > textFloor(395));
});

test('wrapText splits prompts at spaces to fit a width', () => {
  const measure = text => text.length * 10;
  assert.deepEqual(wrapText('HOLD FLAT, TOPSPIN OR SLICE - RELEASE IN THE GREEN', 300, measure), [
    'HOLD FLAT, TOPSPIN OR SLICE -',
    'RELEASE IN THE GREEN',
  ]);
  assert.deepEqual(wrapText('SHORT', 300, measure), ['SHORT']);
  // Every line fits unless one word alone is too wide, and no words are lost or reordered.
  const text = 'DRAG TO MOVE - HOLD A SHOT - RELEASE IN THE GREEN';
  for (const width of [60, 120, 200, 1000]) {
    const lines = wrapText(text, width, measure);
    assert.equal(lines.join(' '), text);
    for (const line of lines) assert.ok(measure(line) <= width || !line.includes(' '));
  }
  assert.deepEqual(wrapText('  extra   spaces  ', 1000, measure), ['extra spaces']);
});

test('canvas labels are read as plain words', () => {
  assert.equal(spoken('1 PLAYER  vs  CPU'), '1 player versus CPU');
  assert.equal(spoken('QUICK - FIRST TO 3 GAMES'), 'Quick, first to 3 games');
  assert.equal(spoken('2 PLAYERS  LOCAL'), '2 players local');
});

test('screen readers hear each menu, its highlighted option and how to move', () => {
  const modes = ['1 PLAYER  vs  CPU', '2 PLAYERS  LOCAL', 'TIMING PRACTICE'];
  const mode = menuAnnouncement(GameState.MODE_SELECT, { selection: 1, options: modes, format: 'ONE SET - TIEBREAK AT 6-6' });
  assert.match(mode, /^Select mode\. 2 players local, 2 of 3\./);
  assert.match(mode, /Match: One set, tiebreak at 6-6\./);
  assert.match(mode, /Enter to confirm/);
  const level = menuAnnouncement(GameState.DIFFICULTY, { selection: 2, options: ['EASY', 'MEDIUM', 'HARD'], descriptions: ['a', 'b', 'Fast, accurate'] });
  assert.match(level, /^Select difficulty\. Hard: Fast, accurate, 3 of 3\./);
  assert.match(menuAnnouncement(GameState.PAUSED, { selection: 0, options: ['RESUME', 'QUIT TO MENU'] }), /^Paused\. Resume, 1 of 2\./);
  assert.match(menuAnnouncement(GameState.GAME_OVER, { selection: 0, options: [], result: 'You win, 3 games to 1.' }), /^You win, 3 games to 1\. Press Enter/);
  assert.match(menuAnnouncement(GameState.TITLE, { selection: 0, options: [] }), /Press Enter or tap to start/);
  // A selection out of range is clamped rather than read as "undefined".
  assert.match(menuAnnouncement(GameState.PAUSED, { selection: 9, options: ['RESUME', 'QUIT TO MENU'] }), /Quit to menu, 2 of 2/);
  // During play the commentary speaks; the menu region stays quiet.
  for (const state of [GameState.SERVE, GameState.PLAYING, GameState.GOAL, GameState.COUNTDOWN]) {
    assert.equal(menuAnnouncement(state, { selection: 0, options: modes }), null);
  }
});
