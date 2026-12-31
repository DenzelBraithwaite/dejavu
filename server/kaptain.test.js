import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  createArcadeSessions,
  getArcadeSnapshot,
  joinArcadeGame,
  leaveArcadeGame,
  performArcadeAction,
  voteArcadeRematch
} from './arcadeSessions.js';
import { bosses, chapters } from './kaptainEncounters.js';
import { outcomes } from './kaptainOutcomes.js';

function voyage(players) {
  const sessions = createArcadeSessions();
  const game = sessions.kaptain;

  function act(player, type, details = {}) {
    return performArcadeAction(sessions, 'kaptain', player, {
      turn: game.turn,
      voyage: game.voyage,
      type,
      ...details
    });
  }

  for (const id of players) {
    const mode = players.length === 1 ? 'solo' : 'versus';

    assert.ok(joinArcadeGame(sessions, 'kaptain', id, id, mode).ok);
  }

  return { game, act, sessions };
}

function wrongOrder(game) {
  return game.encounter.options.find((order) => game.encounter.costs[order] > 0);
}

function safeOrder(game) {
  return game.encounter.options.find((order) => game.encounter.costs[order] === 0);
}

function setPenalty(game, amount) {
  const order = wrongOrder(game);

  game.encounter.costs[order] = amount;
  return order;
}

test('All clues have distinct orders and every chapter draws its five creatures once', () => {
  for (const enemy of [...chapters.flat(), ...bosses]) {
    assert.ok(enemy.fieldNotes);

    for (const { costs, explanation } of enemy.situations) {
      const losses = Object.values(costs);

      assert.equal(Object.keys(costs).length, 4);
      assert.ok(losses.every((value) => Number.isInteger(value) && value >= 0));
      assert.ok(losses.includes(0) && Math.max(...losses) > 0);
      assert.ok(explanation);
    }

    assert.equal(new Set(enemy.orders).size, 4);
    assert.equal(new Set(enemy.situations.map(({ clue }) => clue)).size, enemy.situations.length);
  }

  const { game, act, sessions } = voyage(['p2']);

  assert.ok(act('p2', 'ship', { ship: 1 }).ok);
  assert.equal(joinArcadeGame(sessions, 'kaptain', 'p1', 'Guest', 'solo').ok, false);

  const cards = [game.encounter, ...game.deck];

  for (const [index, group] of chapters.entries()) {
    const actual = cards.slice(index * 5, index * 5 + 5);

    assert.deepEqual(new Set(actual.map((card) => card.name)), new Set(group.map((enemy) => enemy.name)));
  }

  assert.equal(cards.length, 16);
  assert.ok(bosses.some((boss) => boss.name === cards[15].name));

  for (let turn = 1; turn <= 16; turn += 1) {
    assert.equal(game.captains.p2.crew, 100 + turn);
    assert.ok(act('p2', 'order', { order: safeOrder(game) }).ok);

    if (turn < 16) {
      assert.ok(act('p2', 'next').ok);

      if (turn % 5 === 0) {
        assert.equal(game.phase, 'shore');
        assert.ok(act('p2', 'study').ok);
        assert.ok(act('p2', 'depart').ok);
      }
    }
  }

  assert.equal(game.winner, 'p2');
  assert.equal(game.status, 'finished');
  assert.ok(voteArcadeRematch(sessions, 'kaptain', 'p2', true).ok);
  assert.equal(game.phase, 'ships');
  assert.equal(game.captains.p2.ship, null);
});

test('Only the lone captain can recruit, repeatedly, and lethal hits can end a run', () => {
  const { game, act } = voyage(['p1']);

  act('p1', 'ship', { ship: 0 });
  assert.equal(game.captains.p1.crew, 90);
  assert.equal(act('p1', 'hire').ok, false);

  for (const lethal of [false, true]) {
    game.encounter.lethal = lethal;
    act('p1', 'order', { order: setPenalty(game, lethal ? 10 : 100) });
    act('p1', 'next');
    assert.equal(game.captains.p1.crew, 1);
    assert.ok(act('p1', 'hire').ok);
    assert.equal(game.captains.p1.crew, 11);
    assert.equal(act('p1', 'hire').ok, false);
  }

  game.encounter.lethal = true;
  act('p1', 'order', { order: setPenalty(game, 11) });
  assert.equal(game.winner, 'sea');
});

test('Duels conceal orders, reject duplicates and resolve simultaneous losses fairly', () => {
  for (const tie of [true, false]) {
    const { game, act, sessions } = voyage(['p1', 'p2']);

    act('p1', 'ship', { ship: 2 });
    assert.equal(game.captains.p1.crew, 200);
    act('p2', 'ship', { ship: 2 });
    game.encounter.lethal = true;

    const order = setPenalty(game, 200);

    assert.equal(act('p1', 'order', { order: 'invalid' }).ok, false);
    assert.ok(act('p1', 'order', { order }).ok);
    assert.equal(act('p1', 'order', { order }).ok, false);

    const snapshot = getArcadeSnapshot(sessions, 'kaptain', 'p2');

    assert.deepEqual(snapshot.submitted, ['p1']);
    assert.equal(snapshot.orders, undefined);
    assert.equal(snapshot.encounter.costs, undefined);
    assert.equal(snapshot.encounter.explanation, undefined);
    assert.equal(snapshot.bestiary, undefined);
    assert.equal(snapshot.deck, undefined);
    assert.equal(snapshot.captains.p1.crew, 200);
    assert.ok(act('p2', 'order', { order: tie ? order : safeOrder(game) }).ok);
    assert.equal(game.winner, tie ? 'tie' : 'p2');
    leaveArcadeGame(sessions, 'kaptain', 'p2');
    assert.equal(game.status, 'waiting');
    leaveArcadeGame(sessions, 'kaptain', 'p1');
    assert.equal(game.status, 'menu');
  }
});

test('Shore leave grants one private action per captain and waits for both departures', () => {
  const { game, act, sessions } = voyage(['p1', 'p2']);
  const guide = getArcadeSnapshot(sessions, 'kaptain', 'p1').bestiary;

  assert.deepEqual(guide.map((section) => section.entries.length), [5, 5, 5, 3]);
  act('p1', 'ship', { ship: 0 });
  act('p2', 'ship', { ship: 2 });

  for (let turn = 1; turn <= 5; turn += 1) {
    assert.equal(act('p1', 'study').ok, false);
    act('p1', 'order', { order: safeOrder(game) });
    act('p2', 'order', { order: safeOrder(game) });
    act('p1', 'next');
    act('p2', 'next');
  }

  assert.equal(act('p2', 'depart').ok, false);
  assert.ok(act('p1', 'study').ok);
  assert.equal(act('p1', 'recruit').ok, false);
  assert.deepEqual(getArcadeSnapshot(sessions, 'kaptain', 'p1').bestiary, guide);
  assert.equal(getArcadeSnapshot(sessions, 'kaptain', 'p2').bestiary, undefined);
  assert.ok(act('p2', 'recruit').ok);
  assert.equal(act('p2', 'recruit').ok, false);
  assert.equal(act('p2', 'study').ok, false);
  assert.equal(game.captains.p2.crew, 215);
  assert.ok(act('p2', 'depart').ok);
  assert.equal(game.turn, 5);
  assert.ok(act('p1', 'depart').ok);
  assert.equal(game.turn, 6);
  assert.equal(getArcadeSnapshot(sessions, 'kaptain', 'p1').bestiary, undefined);
});

test('Multiple safe orders and different penalties resolve by order even after shuffling', () => {
  const { game, act } = voyage(['p1', 'p2']);

  act('p1', 'ship', { ship: 2 });
  act('p2', 'ship', { ship: 2 });

  for (const losses of [[0, 0, 0, 10], [6, 42, 0, 30]]) {
    const { options } = game.encounter;

    game.encounter.costs = Object.fromEntries(options.map((order, index) => [order, losses[index]]));
    act('p1', 'order', { order: options[0] });
    act('p2', 'order', { order: options[1] });
    assert.equal(game.report.results.p1.lost, losses[0]);
    assert.equal(game.report.results.p2.lost, losses[1]);
    assert.equal(game.report.results.p1.safe, losses[0] === 0);
    assert.equal(game.report.results.p2.safe, losses[1] === 0);
    act('p1', 'next');
    act('p2', 'next');
  }
});

test('Every riddle has a matching illustration and text alternative', () => {
  const artwork = readFileSync(new URL('../public/media/minigames/kaptain-scenes.svg', import.meta.url), 'utf8');
  const scenes = new Set();

  for (const creature of [...chapters.flat(), ...bosses]) {
    for (const { scene, description } of creature.situations) {
      assert.ok(description?.trim());
      assert.ok(artwork.includes(`<symbol id="scene-${scene}"`), scene);
      scenes.add(scene);
    }
  }

  assert.equal(scenes.size, 73);
});

test('Every sighting has distinct safe and dangerous endings', () => {
  for (const creature of [...chapters.flat(), ...bosses]) {
    for (const { scene } of creature.situations) {
      assert.ok(outcomes[scene]?.safe.trim(), scene);
      assert.ok(outcomes[scene]?.danger.trim(), scene);
      assert.notEqual(outcomes[scene].safe, outcomes[scene].danger);
    }
  }
});

test('Each captain gets their own ending only after both orders are sealed', () => {
  const { game, act, sessions } = voyage(['p1', 'p2']);

  act('p1', 'ship', { ship: 0 });
  act('p2', 'ship', { ship: 2 });

  const story = outcomes[game.encounter.scene];

  act('p1', 'order', { order: safeOrder(game) });

  const pending = JSON.stringify(getArcadeSnapshot(sessions, 'kaptain', 'p2'));

  assert.ok(!pending.includes(story.safe));
  assert.ok(!pending.includes(story.danger));
  act('p2', 'order', { order: wrongOrder(game) });
  assert.equal(game.report.results.p1.narrative, story.safe);
  assert.equal(game.report.results.p2.narrative, story.danger);

  const { report } = getArcadeSnapshot(sessions, 'kaptain', 'p2');

  assert.equal(report.safeOrders, undefined);
  assert.equal(report.explanation, undefined);
  assert.deepEqual(report.results.p1, { lost: 0 });
  assert.equal(report.results.p2.narrative, story.danger);
});

test('Rusalka rewards need and calls out greed only when her offer is taken', () => {
  const rusalka = chapters.flat().find((enemy) => enemy.name === 'Rusalka');
  const take = 'Take her leak-sealing fibers';
  const repair = 'Use your own repair supplies';

  for (const scene of ['fiber', 'stocked']) {
    const { game, act } = voyage(['p1', 'p2']);
    const situation = rusalka.situations.find((item) => item.scene === scene);

    act('p1', 'ship', { ship: 2 });
    act('p2', 'ship', { ship: 2 });
    game.encounter = { ...situation, options: Object.keys(situation.costs) };
    act('p1', 'order', { order: take });
    act('p2', 'order', { order: repair });

    const { p1, p2 } = game.report.results;

    assert.equal(p1.safe, scene === 'fiber');
    assert.equal(p2.safe, scene === 'stocked');
    assert.equal(p1.narrative.includes('Greedy captain'), scene === 'stocked');
    assert.doesNotMatch(p2.narrative, /Greedy captain/);
  }
});
