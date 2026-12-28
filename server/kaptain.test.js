import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createArcadeSessions,
  getArcadeSnapshot,
  joinArcadeGame,
  leaveArcadeGame,
  performArcadeAction,
  voteArcadeRematch
} from './arcadeSessions.js';
import { bosses, chapters } from './kaptainEncounters.js';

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
  return game.encounter.options.find((order) => order !== game.encounter.answer);
}

test('All clues have distinct orders and every chapter draws its five creatures once', () => {
  for (const enemy of [...chapters.flat(), ...bosses]) {
    assert.equal(new Set(enemy.situations.map(([, order]) => order)).size, 4);
    assert.equal(new Set(enemy.situations.map(([clue]) => clue)).size, 4);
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
    assert.ok(act('p2', 'order', { order: game.encounter.answer }).ok);

    if (turn < 16) {
      assert.ok(act('p2', 'next').ok);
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
    game.encounter.loss = lethal ? 10 : 100;
    act('p1', 'order', { order: wrongOrder(game) });
    act('p1', 'next');
    assert.equal(game.captains.p1.crew, 1);
    assert.ok(act('p1', 'hire').ok);
    assert.equal(game.captains.p1.crew, 11);
    assert.equal(act('p1', 'hire').ok, false);
  }

  game.encounter.lethal = true;
  act('p1', 'order', { order: wrongOrder(game) });
  assert.equal(game.winner, 'sea');
});

test('Duels conceal orders, reject duplicates and resolve simultaneous losses fairly', () => {
  for (const tie of [true, false]) {
    const { game, act, sessions } = voyage(['p1', 'p2']);

    act('p1', 'ship', { ship: 2 });
    assert.equal(game.captains.p1.crew, 200);
    act('p2', 'ship', { ship: 2 });
    game.encounter.lethal = true;
    game.encounter.loss = 200;

    const order = wrongOrder(game);

    assert.equal(act('p1', 'order', { order: 'invalid' }).ok, false);
    assert.ok(act('p1', 'order', { order }).ok);
    assert.equal(act('p1', 'order', { order }).ok, false);

    const snapshot = getArcadeSnapshot(sessions, 'kaptain', 'p2');

    assert.deepEqual(snapshot.submitted, ['p1']);
    assert.equal(snapshot.orders, undefined);
    assert.equal(snapshot.encounter.answer, undefined);
    assert.equal(snapshot.deck, undefined);
    assert.equal(snapshot.captains.p1.crew, 200);
    assert.ok(act('p2', 'order', { order: tie ? order : game.encounter.answer }).ok);
    assert.equal(game.winner, tie ? 'tie' : 'p2');
    leaveArcadeGame(sessions, 'kaptain', 'p2');
    assert.equal(game.status, 'waiting');
    leaveArcadeGame(sessions, 'kaptain', 'p1');
    assert.equal(game.status, 'menu');
  }
});
