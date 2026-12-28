import { randomUUID } from 'node:crypto';
import { bosses, chapters } from './kaptainEncounters.js';

const fleet = [
  { name: 'Git Rebase', crew: 90, ability: 'Whenever only the captain remains, hire 10 sailors for free.' },
  { name: 'Auto Increment', crew: 100, ability: 'One sailor joins at the start of every encounter.' },
  { name: 'Stack Overflow', crew: 200, ability: 'A double complement of sailors. No special ability.' }
];
const seas = ['The Singing Shoals', 'The Crooked Strait', 'The Black Meridian'];
const losses = [24, 36, 50];

function shuffle(items) {
  const copy = [...items];

  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));

    [copy[i], copy[j]] = [copy[j], copy[i]];
  }

  return copy;
}

function encounter(creature, chapter, hazard, boss = false) {
  const [clue, answer] = shuffle(creature.situations)[0];

  return {
    name: creature.name,
    sighting: creature.sighting,
    clue,
    options: shuffle(creature.situations.map(([, order]) => order)),
    answer,
    chapter: chapter + 1,
    sea: seas[chapter],
    loss: boss ? 80 : hazard === 'ambush' ? 10 : losses[chapter],
    lethal: hazard !== 'raid',
    boss
  };
}

export function resetKaptain(state) {
  state.voyage = randomUUID();
  state.fleet = fleet;
  state.phase = 'ships';
  state.turn = 0;
  state.orders = {};
  state.ready = {};
  state.report = null;
  state.encounter = null;
  state.deck = [];
  state.captains = {};

  for (const id of Object.keys(state.participants)) {
    if (state.participants[id]) {
      state.captains[id] = { ship: null, crew: 0 };
    }
  }
}

function sail(state) {
  state.phase = 'orders';
  state.turn += 1;
  state.encounter = state.deck.shift();
  state.report = null;
  state.orders = {};
  state.ready = {};

  for (const captain of Object.values(state.captains)) {
    if (captain.ship === 1) {
      captain.crew += 1;
    }
  }
}

function resolveOrders(state) {
  const { answer, loss, lethal, boss } = state.encounter;
  const results = {};
  const survivors = [];

  for (const [id, captain] of Object.entries(state.captains)) {
    const order = state.orders[id];
    const before = captain.crew;

    // A raid targets sailors. A shipwreck can take the captain as well.
    if (order !== answer) {
      captain.crew = Math.max(lethal ? 0 : 1, before - loss);
    }

    results[id] = { order, lost: before - captain.crew };

    if (captain.crew > 0) {
      survivors.push(id);
    }
  }

  state.report = { answer, results };
  state.phase = 'report';

  if (boss || survivors.length < Object.keys(state.captains).length) {
    state.status = 'finished';
    state.winner = survivors.length === 1 ? survivors[0] : 'tie';

    if (state.mode === 'solo' && !survivors.length) {
      state.winner = 'sea';
    }
  }
}

export function playKaptain(state, id, action) {
  const captain = state.captains[id];
  const ids = Object.keys(state.captains);
  const invalid = { ok: false, error: 'That order is no longer available.' };

  if (!captain || action?.voyage !== state.voyage || action.turn !== state.turn) {
    return invalid;
  }

  if (state.phase === 'ships' && action.type === 'ship') {
    if (captain.ship !== null || !Number.isInteger(action.ship) || !fleet[action.ship]) {
      return invalid;
    }

    captain.ship = action.ship;
    captain.crew = fleet[action.ship].crew;

    if (ids.every((key) => state.captains[key].ship !== null)) {
      state.deck = chapters.flatMap((group, chapter) => {
        // An ambush can be survived with exactly ten emergency recruits.
        const hazards = shuffle(['raid', 'raid', 'wreck', 'wreck', 'ambush']);

        return shuffle(group).map((enemy, index) => encounter(enemy, chapter, hazards[index]));
      });
      state.deck.push(encounter(shuffle(bosses)[0], 2, 'wreck', true));
      sail(state);
    }
  } else if (state.phase === 'orders' && !state.orders[id]) {
    if (action.type === 'hire' && captain.ship === 0 && captain.crew === 1) {
      captain.crew += 10;
    } else if (action.type === 'order' && state.encounter.options.includes(action.order)) {
      state.orders[id] = action.order;

      if (ids.every((key) => state.orders[key])) {
        resolveOrders(state);
      }
    } else {
      return invalid;
    }
  } else if (state.phase === 'report' && action.type === 'next' && !state.ready[id]) {
    state.ready[id] = true;

    if (ids.every((key) => state.ready[key])) {
      sail(state);
    }
  } else {
    return invalid;
  }

  return { ok: true };
}

// Both captains get identical clues. Keep future encounters and orders private.
export function hideKaptainSecrets(snapshot) {
  delete snapshot.deck;

  if (snapshot.encounter) {
    delete snapshot.encounter.answer;
  }

  snapshot.submitted = Object.keys(snapshot.orders ?? {});
  delete snapshot.orders;
}
