import { randomUUID } from 'node:crypto';

const PLAYER_IDS = ['p1', 'p2'];
const DEFAULT_TIMED_CHOICE_DURATION_MS = 20_000;
const AGREED_VOTE_REVEAL_MS = 1_500;
const DISAGREED_VOTE_REVEAL_MS = 3_500;
const FINAL_VOTE_RESULT_MS = 1_000;
const RAPID_TRANSITION_WINDOW_MS = 750;
const rapidTransitions = new WeakMap();

const DEFAULT_STATS = {
  p1: {
    muscles: 8,
    toughness: 9,
    speed: 10,
    stealth: 12,
    smarts: 11,
    ocuware: 20,
    cred: 13,
    luck: 4,
    hacking: 6
  },
  p2: {
    muscles: 11,
    toughness: 10,
    speed: 9,
    stealth: 8,
    smarts: 12,
    ocuware: 10,
    cred: 15,
    luck: 2,
    hacking: 17
  }
};

export function createCampaignState(story = null, options = {}) {
  const sessionMode = options.mode === 'singleplayer'
    ? 'singleplayer'
    : 'multiplayer';
  const soloPlayerId = sessionMode === 'singleplayer'
    && PLAYER_IDS.includes(options.soloPlayerId)
    ? options.soloPlayerId
    : null;
  const characters = Array.isArray(options.characters)
    ? structuredClone(options.characters)
    : [];
  const playerCharacters = resolvePlayerCharacters(
    story,
    sessionMode,
    soloPlayerId,
    characters
  );
  const relationshipDefinitions = Array.isArray(story?.relationships)
    ? structuredClone(story.relationships)
    : [];
  const state = {
    version: 1,
    developerMode: Boolean(options.developerMode),
    campaignId: randomUUID(),
    story: story ? structuredClone(story) : null,
    relationshipDefinitions,
    sessionMode,
    soloPlayerId,
    currentScene: {
      p1: '',
      p2: ''
    },
    lastScene: {
      p1: '',
      p2: ''
    },
    players: {
      p1: createPlayerState(
        'p1',
        playerCharacters.p1,
        'Avona',
        DEFAULT_STATS.p1,
        relationshipDefinitions
      ),
      p2: createPlayerState(
        sessionMode === 'singleplayer' ? 'p1' : 'p2',
        playerCharacters.p2,
        'Nova',
        DEFAULT_STATS.p2,
        relationshipDefinitions
      )
    },
    defaultCharacterIds: {
      p1: playerCharacters.p1?.id ?? null,
      p2: playerCharacters.p2?.id ?? null
    },
    characters,
    installedMods: [],
    flags: {},
    inputs: {
      p1: {},
      p2: {}
    },
    checkpoints: {},
    conversations: {},
    votes: {},
    voteResolutions: {},
    minigames: {},
    activeMinigame: null,
    pendingDice: {},
    appliedCompanions: {
      p1: [],
      p2: []
    },
    terminalOutput: {
      p1: [],
      p2: []
    },
    endedPlayers: [],
    deadlines: {},
    transcript: [],
    decisions: [],
    updatedAt: new Date().toISOString()
  };

  if (story) {
    if (sessionMode === 'singleplayer') {
      const singleplayerIds = soloPlayerId ? [soloPlayerId] : PLAYER_IDS;

      for (const playerId of singleplayerIds) {
        setPlayerScene(
          state,
          playerId,
          story.singleplayerInitialSceneId ?? story.initialSceneIds.p1
        );
      }
    } else {
      for (const playerId of PLAYER_IDS) {
        setPlayerScene(state, playerId, story.initialSceneIds[playerId]);
      }
    }
  }

  return state;
}

function createPlayerState(
  playerId,
  character,
  fallbackName,
  fallbackStats,
  relationshipDefinitions
) {
  const defaultName = character?.name ?? fallbackName;

  return {
    characterId: character?.id ?? null,
    defaultName,
    customName: '',
    name: defaultName,
    wallet: Number(character?.wallet ?? 0),
    stats: {
      ...(character?.stats ?? fallbackStats)
    },
    inventory: [],
    itemImages: {},
    knownCharacters: [],
    statusEffects: [],
    relationships: Object.fromEntries(
      relationshipDefinitions
        .filter((relationship) => (
          !relationship.playerId || relationship.playerId === playerId
        ))
        .map((relationship) => [
          relationship.id,
          Number(relationship.initialValue ?? 0)
        ])
    )
  };
}

function resolvePlayerCharacters(story, sessionMode, soloPlayerId, characters) {
  const byId = new Map(characters.map((character) => [character.id, character]));
  const mainCharacterIds = story?.mainCharacterIds ?? {};
  const multiplayer = mainCharacterIds.multiplayer ?? {};
  const soloCharacter = byId.get(mainCharacterIds.singleplayer);

  if (sessionMode === 'singleplayer') {
    return {
      p1: !soloPlayerId || soloPlayerId === 'p1' ? soloCharacter : null,
      p2: !soloPlayerId || soloPlayerId === 'p2' ? soloCharacter : null
    };
  }

  return {
    p1: byId.get(multiplayer.p1),
    p2: byId.get(multiplayer.p2)
  };
}

export function getCampaignSnapshot(state) {
  return {
    ...structuredClone(state),
    serverTime: Date.now()
  };
}

export function restoreCampaignState(candidate) {
  if (!candidate || candidate.version !== 1) {
    throw new Error('Unsupported or invalid save version.');
  }

  if (!candidate.story) {
    throw new Error('Save does not contain a story cartridge.');
  }

  const restoredPlayerIds = candidate.sessionMode === 'singleplayer'
    && PLAYER_IDS.includes(candidate.soloPlayerId)
    ? [candidate.soloPlayerId]
    : PLAYER_IDS;

  for (const playerId of restoredPlayerIds) {
    if (!candidate.endedPlayers?.includes(playerId)
      && !getScene(candidate, candidate.currentScene?.[playerId])) {
      throw new Error(`Save references an unknown scene for ${playerId}.`);
    }
  }

  const restored = structuredClone({
    ...candidate,
    sessionMode: candidate.sessionMode ?? 'multiplayer',
    soloPlayerId: candidate.soloPlayerId ?? null,
    relationshipDefinitions: candidate.relationshipDefinitions
      ?? candidate.story.relationships
      ?? [],
    installedMods: candidate.installedMods ?? [],
    characters: candidate.characters ?? [],
    minigames: candidate.minigames ?? {},
    activeMinigame: candidate.activeMinigame ?? null,
    defaultCharacterIds: candidate.defaultCharacterIds ?? {
      p1: candidate.sessionMode === 'singleplayer'
        ? candidate.story.mainCharacterIds?.singleplayer ?? null
        : candidate.story.mainCharacterIds?.multiplayer?.p1 ?? null,
      p2: candidate.sessionMode === 'singleplayer'
        ? candidate.story.mainCharacterIds?.singleplayer ?? null
        : candidate.story.mainCharacterIds?.multiplayer?.p2 ?? null
    },
    inputs: candidate.inputs ?? {
      p1: {},
      p2: {}
    },
    lastScene: candidate.lastScene ?? {
      p1: candidate.currentScene?.p1 ?? '',
      p2: candidate.currentScene?.p2 ?? ''
    },
    pendingDice: candidate.pendingDice ?? {},
    voteResolutions: candidate.voteResolutions ?? {},
    appliedCompanions: candidate.appliedCompanions ?? {
      p1: [],
      p2: []
    },
    terminalOutput: candidate.terminalOutput ?? {
      p1: [],
      p2: []
    },
    endedPlayers: candidate.endedPlayers ?? []
  });

  for (const playerId of PLAYER_IDS) {
    const relationshipPlayerId = restored.sessionMode === 'singleplayer'
      ? 'p1'
      : playerId;

    restored.players[playerId].relationships ??= {};
    restored.players[playerId].itemImages ??= {};
    restored.players[playerId].defaultName ??= restored.players[playerId].name;
    restored.players[playerId].customName ??= '';
    restored.players[playerId].name = restored.players[playerId].customName
      || restored.players[playerId].defaultName;

    for (const relationship of restored.relationshipDefinitions.filter(
      (definition) => !definition.playerId
        || definition.playerId === relationshipPlayerId
    )) {
      restored.players[playerId].relationships[relationship.id]
        ??= Number(relationship.initialValue ?? 0);
    }
  }

  // Migrate the short-lived persistent image format into the chronological
  // terminal feed. Images now behave exactly like text output and never move.
  for (const playerId of restoredPlayerIds) {
    for (const image of candidate.terminalImages?.[playerId] ?? []) {
      appendTerminalEntry(restored, playerId, {
        kind: 'image',
        sceneId: restored.currentScene[playerId] || 'restored-image',
        speaker: '',
        text: '',
        ...image
      });
    }
  }

  return restored;
}

export function handleCampaignAction(state, playerId, action) {
  if (!PLAYER_IDS.includes(playerId)) {
    return actionError('Only assigned players can interact with the campaign.');
  }

  if (state.sessionMode === 'singleplayer'
    && state.soloPlayerId
    && state.soloPlayerId !== playerId) {
    return actionError('The other player owns this single-player campaign.');
  }

  if (state.endedPlayers?.includes(playerId)) {
    return actionError('This story path has ended.');
  }

  const sceneId = state.currentScene[playerId];
  const scene = getScene(state, sceneId);

  if (!scene) {
    return actionError(`Unknown scene: ${sceneId}`);
  }

  if (action.sceneId !== scene.id) {
    return actionError('That scene is no longer active.');
  }

  if (state.sessionMode !== 'singleplayer'
    && scene.audience
    && scene.audience !== 'both'
    && scene.audience !== playerId) {
    return actionError('This scene belongs to the other player.');
  }

  if (state.developerMode && action.type === 'cancel-timer') {
    delete state.deadlines[playerId];
    state.updatedAt = new Date().toISOString();
    return actionSuccess();
  }

  let result;

  switch (scene.type) {
    case 'dialogue':
    case 'image':
    case 'effect':
    case 'ambience':
      result = handleAdvance(state, playerId, scene, action);
      break;
    case 'choice':
    case 'timed-choice':
      result = handleChoice(state, playerId, scene, action);
      break;
    case 'input':
      result = handleInput(state, playerId, scene, action);
      break;
    case 'checkpoint':
      result = handleCheckpoint(state, playerId, scene, action);
      break;
    case 'conversation':
      result = handleConversation(state, playerId, scene, action);
      break;
    case 'dice-check':
      result = handleDiceCheck(state, playerId, scene, action);
      break;
    case 'vote':
      result = handleVote(state, playerId, scene, action);
      break;
    case 'minigame':
      result = handleMinigameLaunch(state, playerId, scene, action);
      break;
    case 'clear-terminal':
      result = handleClearTerminal(state, playerId, scene, action);
      break;
    case 'ending':
    case 'condition':
      result = actionError('This scene does not accept that action.');
      break;
    default:
      result = actionError(`Unsupported scene type: ${scene.type}`);
  }

  if (result.ok) {
    state.updatedAt = new Date().toISOString();
    initializeDeadlines(state);
  }

  return result;
}

export function resolveDeveloperAutomaticScenes(state) {
  const resolvedScenes = [];

  if (!state.developerMode) {
    return resolvedScenes;
  }

  for (const playerId of activePlayerIds(state)) {
    let traversedScenes = 0;
    let scene = getScene(state, state.currentScene[playerId]);

    // Clear Terminal is intentionally invisible during normal play. The regular
    // terminal client immediately acknowledges it, so the isolated tester must
    // do the same instead of presenting a misleading manual Continue button.
    while (scene?.type === 'clear-terminal') {
      traversedScenes += 1;

      if (traversedScenes > 50) {
        throw new Error('Automatic developer scene chain exceeded 50 nodes. Check the story for a loop.');
      }

      resolvedScenes.push({
        playerId,
        sceneId: scene.id
      });
      handleClearTerminal(state, playerId, scene, {
        type: 'continue-clear-terminal',
        sceneId: scene.id
      });
      scene = getScene(state, state.currentScene[playerId]);
    }
  }

  return resolvedScenes;
}

export function createDeveloperJumpPlan(state, targets = {}) {
  const plans = {};
  const requirements = [];
  const checkpointSets = {};
  const blockingIssues = [];
  const participantIds = activePlayerIds(state);

  for (const playerId of participantIds) {
    const targetId = String(targets[playerId] ?? state.currentScene[playerId] ?? '');
    const path = findDeveloperPath(state.story, playerId, targetId);

    plans[playerId] = {
      targetId,
      pathFound: Boolean(path)
    };
    checkpointSets[playerId] = new Set();

    if (!path) {
      blockingIssues.push(`${playerId.toUpperCase()} has no route from its configured start to ${targetId}.`);
      continue;
    }

    for (const step of path) {
      const requirement = developerRequirementForStep(state, playerId, step);

      if (!requirement) {
        continue;
      }

      requirements.push(requirement);

      if (requirement.missing && requirement.canApply === false) {
        blockingIssues.push(requirement.description);
      }

      if (requirement.kind === 'checkpoint') {
        checkpointSets[playerId].add(requirement.key);
      }
    }
  }

  const checkpointIds = new Set(
    participantIds.flatMap((playerId) => [...checkpointSets[playerId]])
  );

  for (const checkpointId of checkpointIds) {
    if (participantIds.some((playerId) => !checkpointSets[playerId].has(checkpointId))) {
      blockingIssues.push(
        `All test players must be positioned after checkpoint ${checkpointId}, or all must remain before it.`
      );
    }
  }

  if (state.sessionMode === 'multiplayer') {
    const playerOneTarget = getScene(state, plans.p1.targetId);
    const playerTwoTarget = getScene(state, plans.p2.targetId);
    const playerOneShared = playerOneTarget?.audience === 'both';
    const playerTwoShared = playerTwoTarget?.audience === 'both';

    if ((playerOneShared || playerTwoShared) && plans.p1.targetId !== plans.p2.targetId) {
      blockingIssues.push('A Shared-lane destination must be selected for both players together.');
    }
  }

  return {
    ok: blockingIssues.length === 0,
    plans,
    requirements,
    blockingIssues
  };
}

export function jumpDeveloperPlayers(state, targets, applyRequirements = false) {
  if (!state.developerMode) {
    return actionError('Developer jumps are only available in a developer session.');
  }

  const plan = createDeveloperJumpPlan(state, targets);

  if (!plan.ok) {
    return {
      ok: false,
      error: plan.blockingIssues[0],
      plan
    };
  }

  const missingRequirements = plan.requirements.filter(
    (requirement) => requirement.missing
  );

  if (missingRequirements.length > 0 && !applyRequirements) {
    return {
      ok: false,
      error: 'Apply or edit the missing prerequisites before jumping.',
      plan
    };
  }

  for (const requirement of plan.requirements) {
    applyDeveloperRequirement(state, requirement);
  }

  const participantIds = activePlayerIds(state);
  const playerOneTarget = String(targets.p1 ?? state.currentScene.p1);
  const playerTwoTarget = String(targets.p2 ?? state.currentScene.p2);

  state.terminalOutput = {
    p1: [],
    p2: []
  };
  state.pendingDice = {};

  if (state.sessionMode === 'multiplayer'
    && playerOneTarget === playerTwoTarget
    && getScene(state, playerOneTarget)?.audience === 'both') {
    setSharedScene(state, playerOneTarget);
  } else {
    for (const playerId of participantIds) {
      const targetId = playerId === 'p1' ? playerOneTarget : playerTwoTarget;

      setPlayerScene(state, playerId, targetId);
    }
  }

  state.updatedAt = new Date().toISOString();
  initializeDeadlines(state);

  return {
    ok: true,
    plan
  };
}

export function updateDeveloperState(state, update = {}) {
  if (!state.developerMode) {
    return actionError('State editing is only available in a developer session.');
  }

  const playerId = PLAYER_IDS.includes(update.playerId)
    ? update.playerId
    : null;

  if (update.scope === 'flag') {
    const key = String(update.key ?? '').trim();

    if (!key) {
      return actionError('Choose a flag before changing its value.');
    }

    state.flags[key] = update.value;
  } else if (update.scope === 'input' && playerId) {
    const key = normalizeInputKey(update.key);
    state.inputs[playerId][key] = String(update.value ?? '');
  } else if (update.scope === 'stat' && playerId) {
    const key = String(update.key ?? '').trim();

    if (!key) {
      return actionError('Choose a stat before changing its value.');
    }

    state.players[playerId].stats[key] = Number(update.value ?? 0);
  } else if (update.scope === 'relationship' && playerId) {
    const key = String(update.key ?? '').trim();

    if (!key) {
      return actionError('Choose a relationship before changing its value.');
    }

    state.players[playerId].relationships[key] = Number(update.value ?? 0);
  } else if (update.scope === 'inventory' && playerId) {
    state.players[playerId].inventory = Array.isArray(update.value)
      ? update.value.map((item) => String(item).trim()).filter(Boolean)
      : String(update.value ?? '').split(',').map((item) => item.trim()).filter(Boolean);
  } else if (update.scope === 'name' && playerId) {
    const name = String(update.value ?? '').trim().slice(0, 80);
    state.players[playerId].customName = name;
    state.players[playerId].name = name || state.players[playerId].defaultName;
  } else {
    return actionError('Choose a supported test-state field.');
  }

  state.updatedAt = new Date().toISOString();

  return actionSuccess();
}

function findDeveloperPath(story, playerId, targetId) {
  if (!story || !targetId) {
    return null;
  }

  const nodesById = new Map(story.nodes.map((node) => [node.id, node]));
  const singleplayer = story.playModes?.singleplayer
    && story.singleplayerInitialSceneId
    && story.nodes.some((node) => node.id === story.singleplayerInitialSceneId)
    && story.nodes.some((node) => node.id === targetId && node.map === 'singleplayer');
  const startId = singleplayer
    ? story.singleplayerInitialSceneId
    : story.multiplayerStartMode === 'shared'
      ? story.initialSceneIds.p1
      : story.initialSceneIds[playerId];
  const targetMap = singleplayer ? 'singleplayer' : 'multiplayer';
  const pending = [{ nodeId: startId, path: [] }];
  const visited = new Set();

  while (pending.length > 0) {
    const current = pending.shift();

    if (!current || visited.has(current.nodeId)) {
      continue;
    }

    visited.add(current.nodeId);

    if (current.nodeId === targetId) {
      return current.path;
    }

    const node = nodesById.get(current.nodeId);

    if (!node) {
      continue;
    }

    for (const route of developerRoutes(node)) {
      const destination = nodesById.get(route.destinationId);
      const playerCanReachDestination = destination
        && destination.map === targetMap
        && (!destination.audience
          || destination.audience === 'both'
          || destination.audience === playerId);

      if (playerCanReachDestination && !visited.has(route.destinationId)) {
        pending.push({
          nodeId: route.destinationId,
          path: [...current.path, { node, route }]
        });
      }
    }
  }

  return null;
}

function developerRoutes(node) {
  if (node.type === 'dice-check') {
    return [
      { destinationId: node.success, outcome: 'success' },
      { destinationId: node.failure, outcome: 'failure' }
    ].filter((route) => route.destinationId);
  }

  if (node.type === 'condition') {
    return [
      { destinationId: node.trueNext, outcome: 'true' },
      { destinationId: node.falseNext, outcome: 'false' }
    ].filter((route) => route.destinationId);
  }

  if (['choice', 'vote', 'timed-choice'].includes(node.type)) {
    return (node.choices ?? []).filter((choice) => choice.next).map((choice) => ({
      destinationId: choice.next,
      outcome: choice.id,
      label: choice.label
    }));
  }

  if (node.type === 'minigame') {
    return Object.entries(node.resultNext ?? {}).filter(([, destinationId]) => destinationId).map(
      ([outcome, destinationId]) => ({ destinationId, outcome })
    );
  }

  return node.next
    ? [{ destinationId: node.next, outcome: 'next' }]
    : [];
}

function developerRequirementForStep(state, playerId, step) {
  const { node, route } = step;

  if (node.type === 'condition') {
    const expected = route.outcome === 'true';
    const actual = evaluateCondition(state, playerId, node.condition);
    const conditionType = String(node.condition?.type ?? '');
    const canApply = conditionType !== 'playing-as';

    return {
      kind: 'condition',
      playerId,
      sceneId: node.id,
      key: String(node.condition?.key ?? node.condition?.type ?? 'condition'),
      value: node.condition?.value,
      expected,
      missing: actual !== expected,
      canApply,
      description: canApply
        ? `${playerId.toUpperCase()} must take the ${expected ? 'true' : 'false'} route at ${node.id}.`
        : `${playerId.toUpperCase()} cannot take the ${expected ? 'true' : 'false'} “playing as” route at ${node.id}. Choose the branch that matches that player.`,
      condition: structuredClone(node.condition ?? {})
    };
  }

  if (node.type === 'dice-check') {
    const successful = route.outcome === 'success';
    const hasResult = state.decisions.some(
      (decision) => decision.type === 'dice-check'
        && decision.sceneId === node.id
        && decision.playerId === playerId
        && Boolean(decision.successful) === successful
    );

    return {
      kind: 'dice',
      playerId,
      sceneId: node.id,
      key: node.id,
      expected: successful,
      missing: !hasResult,
      description: `${playerId.toUpperCase()} must ${successful ? 'pass' : 'fail'} the dice check at ${node.id}.`
    };
  }

  if (['choice', 'vote', 'timed-choice'].includes(node.type)) {
    const hasDecision = state.decisions.some(
      (decision) => decision.sceneId === node.id
        && decision.choiceId === route.outcome
        && (decision.playerId === playerId || decision.playerId === 'both')
    );

    return {
      kind: 'decision',
      playerId,
      sceneId: node.id,
      key: route.outcome,
      value: route.label,
      missing: !hasDecision,
      description: `${playerId.toUpperCase()} must choose “${route.label ?? route.outcome}” at ${node.id}.`
    };
  }

  if (node.type === 'checkpoint') {
    const checkpointId = node.checkpointId ?? node.id;
    const arrivals = new Set(state.checkpoints[checkpointId] ?? []);
    const participantIds = activePlayerIds(state);

    return {
      kind: 'checkpoint',
      playerId,
      sceneId: node.id,
      key: checkpointId,
      missing: !participantIds.every((participantId) => arrivals.has(participantId)),
      description: participantIds.length === 1
        ? `The player must have cleared checkpoint ${checkpointId}.`
        : `Both players must have cleared checkpoint ${checkpointId}.`
    };
  }

  return null;
}

function applyDeveloperRequirement(state, requirement) {
  if (!requirement.missing) {
    return;
  }

  if (requirement.kind === 'condition') {
    applyDeveloperCondition(state, requirement);
    return;
  }

  if (requirement.kind === 'checkpoint') {
    state.checkpoints[requirement.key] = [...activePlayerIds(state)];
    return;
  }

  if (requirement.kind === 'decision') {
    state.decisions.push({
      type: 'choice',
      playerId: requirement.playerId,
      sceneId: requirement.sceneId,
      choiceId: requirement.key,
      label: requirement.value,
      developerGenerated: true,
      createdAt: new Date().toISOString()
    });
    return;
  }

  if (requirement.kind === 'dice') {
    state.decisions.push({
      type: 'dice-check',
      playerId: requirement.playerId,
      sceneId: requirement.sceneId,
      successful: requirement.expected,
      developerGenerated: true,
      createdAt: new Date().toISOString()
    });
  }
}

function applyDeveloperCondition(state, requirement) {
  const condition = requirement.condition ?? {};
  const player = state.players[requirement.playerId];
  const expected = requirement.expected;

  switch (condition.type) {
    case 'has-item':
      player.inventory = expected
        ? [...new Set([...player.inventory, condition.key])]
        : player.inventory.filter((item) => item !== condition.key);
      break;
    case 'flag-equals':
      if (expected) {
        state.flags[condition.key] = condition.value;
      } else if (state.flags[condition.key] === condition.value) {
        delete state.flags[condition.key];
      }
      break;
    case 'stat-at-least':
      player.stats[condition.key] = expected
        ? Number(condition.value ?? 0)
        : Number(condition.value ?? 0) - 1;
      break;
    case 'relationship-at-least':
      player.relationships[condition.key] = expected
        ? Number(condition.value ?? 0)
        : Number(condition.value ?? 0) - 1;
      break;
    case 'relationship-at-most':
      player.relationships[condition.key] = expected
        ? Number(condition.value ?? 0)
        : Number(condition.value ?? 0) + 1;
      break;
    case 'decision-made':
      if (expected) {
        const [sceneId, choiceId] = String(condition.key ?? '').split(':');
        state.decisions.push({
          type: 'choice',
          playerId: requirement.playerId,
          sceneId,
          choiceId,
          developerGenerated: true,
          createdAt: new Date().toISOString()
        });
      } else {
        state.decisions = state.decisions.filter(
          (decision) => `${decision.sceneId}:${decision.choiceId}` !== condition.key
        );
      }
      break;
    case 'last-dice-success':
      state.decisions.push({
        type: 'dice-check',
        playerId: requirement.playerId,
        sceneId: condition.key || requirement.sceneId,
        successful: expected,
        developerGenerated: true,
        createdAt: new Date().toISOString()
      });
      break;
    default:
      break;
  }
}

function handleMinigameLaunch(state, playerId, scene, action) {
  if (action.type !== 'launch-minigame') {
    return actionError('This scene requires a minigame launch action.');
  }

  const launchState = state.minigames[scene.id] ?? {
    readyPlayers: []
  };
  const readyPlayers = new Set(launchState.readyPlayers);
  readyPlayers.add(playerId);
  launchState.readyPlayers = [...readyPlayers];
  state.minigames[scene.id] = launchState;

  const requiredPlayerCount = state.sessionMode === 'singleplayer'
    ? 1
    : activePlayerIds(state).length;

  if (readyPlayers.size === requiredPlayerCount) {
    state.activeMinigame = {
      id: scene.minigameId,
      sceneId: scene.id,
      ownerPlayerId: playerId,
      perspectivePlayerId: playerId,
      startedAt: new Date().toISOString()
    };
  }

  return actionSuccess();
}

export function completeActiveMinigame(state, resultId) {
  if (!state.activeMinigame) {
    return actionError('No story minigame is active.');
  }

  const scene = getScene(state, state.activeMinigame.sceneId);
  const perspectivePlayerId = state.activeMinigame.perspectivePlayerId;
  const nextSceneId = scene?.resultNext?.[resultId]
    ?? (resultId !== 'cancelled' ? scene?.resultNext?.completed : undefined);

  state.decisions.push({
    type: 'minigame',
    sceneId: scene.id,
    minigameId: state.activeMinigame.id,
    resultId,
    createdAt: new Date().toISOString()
  });
  delete state.minigames[scene.id];
  state.activeMinigame = null;
  if (state.sessionMode === 'singleplayer'
    && !state.soloPlayerId
    && perspectivePlayerId) {
    setPlayerScene(state, perspectivePlayerId, nextSceneId);
  } else {
    setSharedScene(state, nextSceneId);
  }
  state.updatedAt = new Date().toISOString();

  return actionSuccess();
}

function handleAdvance(state, playerId, scene, action) {
  if (['dialogue', 'image'].includes(scene.type)
    && scene.timed
    && action.type === 'start-timer') {
    if (!state.deadlines[playerId]) {
      state.deadlines[playerId] = Date.now()
        + (scene.durationMs ?? DEFAULT_TIMED_CHOICE_DURATION_MS);
    }

    return actionSuccess();
  }

  if (['dialogue', 'image'].includes(scene.type)
    && scene.timed
    && !state.developerMode) {
    return actionError('This scene advances automatically when its timer ends.');
  }

  if (action.type !== 'advance') {
    return actionError('This scene requires an advance action.');
  }

  const transcriptText = scene.type === 'image'
    ? scene.logText ?? scene.alt ?? scene.text ?? ''
    : scene.text ?? '';
  const transcriptSpeaker = scene.type === 'image'
    ? 'Image log'
    : scene.speaker ?? 'Narrator';

  recordTranscript(state, playerId, transcriptText, transcriptSpeaker, scene.id);
  applyEffects(state, playerId, scene.effects ?? []);
  if (scene.type !== 'image') {
    archiveSceneForPlayer(state, playerId, scene);
  }

  setPlayerScene(state, playerId, scene.next);

  return actionSuccess();
}

function handleChoice(state, playerId, scene, action) {
  if ((scene.type === 'timed-choice' || scene.timed) && action.type === 'start-timer') {
    if (!state.deadlines[playerId]) {
      state.deadlines[playerId] = Date.now()
        + (scene.durationMs ?? DEFAULT_TIMED_CHOICE_DURATION_MS);
    }

    return actionSuccess();
  }

  if (action.type !== 'choose') {
    return actionError('This scene requires a choice.');
  }

  const choice = scene.choices?.find((candidate) => candidate.id === action.choiceId);

  if (!choice || !choiceIsAvailable(state, playerId, choice)) {
    return actionError('That choice is not available.');
  }

  applyEffects(state, playerId, choice.effects ?? []);
  const decisionSeverity = ['minor', 'major'].includes(scene.decisionSeverity)
    ? scene.decisionSeverity
    : 'none';

  if (decisionSeverity !== 'none') {
    recordDecision(
      state,
      playerId,
      scene.id,
      choice.id,
      choice.label,
      false,
      decisionSeverity
    );
  }

  const decisionNotice = decisionSeverity === 'none'
    ? ''
    : ` · ${decisionSeverity.toUpperCase()} DECISION REMEMBERED`;
  archiveSceneForPlayer(state, playerId, scene, `> ${choice.label}${decisionNotice}`);

  setPlayerScene(state, playerId, choice.next);

  return actionSuccess();
}

function handleInput(state, playerId, scene, action) {
  if (action.type !== 'submit-input') {
    return actionError('This scene requires text input.');
  }

  const value = String(action.value ?? '').trim().slice(0, scene.maxLength ?? 200);
  const playerPresentation = getPlayerMessagePresentation(state, playerId, scene);

  if (!value) {
    return actionError('Enter a value before continuing.');
  }

  if (scene.saveInput !== false) {
    const inputKey = normalizeInputKey(scene.inputKey || scene.id);

    state.inputs ??= { p1: {}, p2: {} };
    state.inputs[playerId] ??= {};
    state.inputs[playerId][inputKey] = value;
  }
  archiveSceneForPlayer(
    state,
    playerId,
    scene,
    `> ${value}`,
    playerPresentation
  );
  setPlayerScene(state, playerId, scene.next);

  return actionSuccess();
}

function normalizeInputKey(value) {
  return String(value ?? 'input')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    || 'INPUT';
}

function handleCheckpoint(state, playerId, scene, action) {
  if (action.type !== 'arrive-checkpoint') {
    return actionError('This scene requires a checkpoint arrival.');
  }

  const checkpointId = scene.checkpointId ?? scene.id;
  const arrivals = new Set(state.checkpoints[checkpointId] ?? []);

  if (!arrivals.has(playerId)) {
    archiveSceneForPlayer(state, playerId, scene);
  }

  arrivals.add(playerId);
  state.checkpoints[checkpointId] = [...arrivals];

  if (arrivals.size === activePlayerIds(state).length) {
    const checkpointNodes = state.story?.nodes.filter((candidate) => (
      candidate.type === 'checkpoint'
      && (candidate.checkpointId ?? candidate.id) === checkpointId
    )) ?? [];
    const destinations = new Set(
      checkpointNodes.map((candidate) => candidate.next ?? '')
    );

    if (destinations.size > 1) {
      return actionError(
        'Matching checkpoints route to different destinations. Connect every matching checkpoint to the same Shared-lane node.'
      );
    }

    if (!recordRapidTransition(state, `checkpoint:${checkpointId}`)) {
      return actionError(
        'This checkpoint was reached repeatedly without an interactive scene. Check the story routes for a loop.'
      );
    }

    // A later visit must collect a fresh arrival from every player. Keeping
    // old arrivals would let checkpoint cycles resolve without waiting.
    delete state.checkpoints[checkpointId];
    setSharedScene(state, [...destinations][0] ?? scene.next);
  }

  return actionSuccess();
}

function handleConversation(state, playerId, scene, action) {
  if (action.type !== 'send-message') {
    return actionError('This scene requires a conversation message.');
  }

  const conversation = initializeConversation(state, scene);

  if (conversation.activePlayer !== playerId) {
    return actionError('Wait for the other player to speak.');
  }

  const message = String(action.value ?? '').trim().slice(0, 300);
  const playerPresentation = getPlayerMessagePresentation(state, playerId, scene);

  if (!message) {
    return actionError('Enter a message before sending.');
  }

  conversation.messages.push({
    playerId,
    playerName: state.players[playerId].name,
    text: message,
    ...playerPresentation,
    createdAt: new Date().toISOString()
  });
  conversation.messageCounts[playerId] += 1;

  recordTranscript(state, playerId, message, state.players[playerId].name, scene.id);
  state.conversations[scene.id] = conversation;

  if (hasConversationFinished(conversation)) {
    for (const participantId of PLAYER_IDS) {
      archiveSceneForPlayer(state, participantId, scene);

      for (const conversationMessage of conversation.messages) {
        appendTerminalEntry(state, participantId, {
          sceneId: scene.id,
          speaker: conversationMessage.playerName,
          text: conversationMessage.text,
          portrait: conversationMessage.portrait ?? '',
          portraitAlt: conversationMessage.portraitAlt ?? '',
          portraitPosition: conversationMessage.portraitPosition ?? { x: 50, y: 50 }
        });
      }
    }

    setSharedScene(state, scene.next);
  } else {
    conversation.activePlayer = getNextConversationSpeaker(
      playerId,
      conversation
    );
  }

  return actionSuccess();
}

function handleDiceCheck(state, playerId, scene, action) {
  const pendingRoll = state.pendingDice[playerId];
  const spectatorRoll = state.sessionMode === 'multiplayer'
    && scene.spectatorRoll === true
    && ['p1', 'p2'].includes(scene.audience);

  if (action.type === 'close-dice') {
    if (!pendingRoll || pendingRoll.sceneId !== scene.id) {
      return actionError('Roll the dice before closing the dice terminal.');
    }

    const participants = spectatorRoll
      ? PLAYER_IDS.filter(
        (participantId) => state.currentScene[participantId] === scene.id
      )
      : [playerId];

    for (const participantId of participants) {
      archiveSceneForPlayer(
        state,
        participantId,
        scene,
        formatDiceResult(pendingRoll)
      );
      setPlayerScene(state, participantId, pendingRoll.nextSceneId);
    }

    delete state.pendingDice[playerId];

    return actionSuccess();
  }

  if (action.type !== 'roll-dice') {
    return actionError('This scene requires a dice roll.');
  }

  if (pendingRoll) {
    return {
      ok: true,
      result: pendingRoll
    };
  }

  const die = scene.die ?? 20;
  const forcedRoll = state.developerMode
    ? Number(action.forcedRoll)
    : Number.NaN;
  const roll = Number.isInteger(forcedRoll) && forcedRoll >= 1 && forcedRoll <= die
    ? forcedRoll
    : Math.floor(Math.random() * die) + 1;
  const base = Number(state.players[playerId].stats[scene.stat] ?? 0);
  // A luck check already uses luck as its base stat, so it must not receive
  // the same modifier a second time.
  const luck = scene.stat === 'luck'
    ? 0
    : Number(state.players[playerId].stats.luck ?? 0);
  const total = roll + base + luck;
  const successful = total >= (scene.threshold ?? 0);

  state.decisions.push({
    type: 'dice-check',
    sceneId: scene.id,
    playerId,
    die,
    roll,
    stat: scene.stat,
    base,
    luck,
    total,
    threshold: scene.threshold,
    successful,
    createdAt: new Date().toISOString()
  });

  const result = {
    sceneId: scene.id,
    nextSceneId: successful ? scene.success : scene.failure,
    die,
    roll,
    stat: scene.stat,
    base,
    luck,
    total,
    threshold: scene.threshold,
    successful
  };

  state.pendingDice[playerId] = result;

  return {
    ok: true,
    result
  };
}

function handleVote(state, playerId, scene, action) {
  if (action.type !== 'vote') {
    return actionError('This scene requires a vote.');
  }

  const choice = scene.choices?.find((candidate) => candidate.id === action.choiceId);

  if (!choice || !choiceIsAvailable(state, playerId, choice)) {
    return actionError('That vote is not available.');
  }

  if (state.voteResolutions?.[scene.id]) {
    return actionSuccess();
  }

  const votes = state.votes[scene.id] ?? {};

  // Never reuse a response from an earlier visit to this vote. Both players
  // must be caught up on this exact shared scene before it can resolve.
  for (const participantId of PLAYER_IDS) {
    if (state.currentScene[participantId] !== scene.id) {
      delete votes[participantId];
    }
  }

  votes[playerId] = choice.id;
  state.votes[scene.id] = votes;

  if (!votes.p1 || !votes.p2) {
    return actionSuccess();
  }

  const selectedId = votes.p1 === votes.p2
    ? votes.p1
    : [votes.p1, votes.p2][Math.floor(Math.random() * 2)];
  const disagreed = votes.p1 !== votes.p2;
  const startedAt = Date.now();
  const durationMs = disagreed
    ? DISAGREED_VOTE_REVEAL_MS
    : AGREED_VOTE_REVEAL_MS;

  state.voteResolutions ??= {};
  state.voteResolutions[scene.id] = {
    sceneId: scene.id,
    selectedChoiceId: selectedId,
    disagreed,
    startedAt,
    revealAt: startedAt + durationMs - FINAL_VOTE_RESULT_MS,
    resolvesAt: startedAt + durationMs
  };

  return actionSuccess();
}

export function resolveExpiredVoteResolutions(state, now = Date.now()) {
  let changed = false;

  for (const [sceneId, resolution] of Object.entries(state.voteResolutions ?? {})) {
    if (resolution.resolvesAt > now) {
      continue;
    }

    const scene = getScene(state, sceneId);
    const playersAreStillVoting = PLAYER_IDS.every(
      (playerId) => state.currentScene[playerId] === sceneId
    );

    if (!scene || scene.type !== 'vote' || !playersAreStillVoting) {
      delete state.voteResolutions[sceneId];
      delete state.votes[sceneId];
      changed = true;
      continue;
    }

    const selectedChoice = scene.choices?.find(
      (choice) => choice.id === resolution.selectedChoiceId
    );

    if (!selectedChoice) {
      delete state.voteResolutions[sceneId];
      delete state.votes[sceneId];
      changed = true;
      continue;
    }

    applyEffects(state, 'p1', selectedChoice.effects ?? []);
    recordDecision(
      state,
      'both',
      scene.id,
      selectedChoice.id,
      selectedChoice.label,
      resolution.disagreed
    );

    for (const participantId of PLAYER_IDS) {
      archiveSceneForPlayer(
        state,
        participantId,
        scene,
        `> ${selectedChoice.label}${resolution.disagreed ? ' (randomly selected)' : ''}`
      );
    }

    delete state.voteResolutions[sceneId];
    delete state.votes[sceneId];
    setSharedScene(state, selectedChoice.next);
    changed = true;
  }

  if (changed) {
    state.updatedAt = new Date().toISOString();
  }

  return changed;
}

export function resolveExpiredTimedChoices(state, now = Date.now()) {
  let changed = false;

  for (const playerId of PLAYER_IDS) {
    const scene = getScene(state, state.currentScene[playerId]);
    const deadline = state.deadlines[playerId];

    if (!scene
      || (scene.type !== 'timed-choice' && !scene.timed)
      || !deadline
      || deadline > now) {
      continue;
    }

    if (scene.type === 'dialogue' && scene.timed) {
      recordTranscript(state, playerId, scene.text ?? '', scene.speaker ?? 'Narrator', scene.id);
      applyEffects(state, playerId, scene.effects ?? []);
      archiveSceneForPlayer(state, playerId, scene);
      setPlayerScene(state, playerId, scene.next);
      changed = true;
      continue;
    }

    if (scene.type === 'image' && scene.timed) {
      const transcriptText = scene.logText ?? scene.alt ?? scene.text ?? '';

      recordTranscript(state, playerId, transcriptText, 'Image log', scene.id);
      applyEffects(state, playerId, scene.effects ?? []);
      setPlayerScene(state, playerId, scene.next);
      changed = true;
      continue;
    }

    const enabledChoices = scene.choices?.filter(
      (choice) => choiceIsAvailable(state, playerId, choice)
    ) ?? [];
    const fallback = enabledChoices.find(
      (choice) => choice.id === scene.fallbackChoiceId
    ) ?? enabledChoices[Math.floor(Math.random() * enabledChoices.length)];

    if (!fallback) {
      archiveSceneForPlayer(state, playerId, scene);
      markPlayerEnded(state, playerId);
      changed = true;
      continue;
    }

    const decisionSeverity = ['minor', 'major'].includes(scene.decisionSeverity)
      ? scene.decisionSeverity
      : 'none';
    const decisionNotice = decisionSeverity === 'none'
      ? ''
      : ` · ${decisionSeverity.toUpperCase()} DECISION REMEMBERED`;

    applyEffects(state, playerId, fallback.effects ?? []);

    if (decisionSeverity !== 'none') {
      recordDecision(
        state,
        playerId,
        scene.id,
        fallback.id,
        fallback.label,
        true,
        decisionSeverity
      );
    }

    archiveSceneForPlayer(
      state,
      playerId,
      scene,
      `> ${fallback.label} (auto-selected)${decisionNotice}`
    );
    setPlayerScene(state, playerId, fallback.next);
    changed = true;
  }

  if (changed) {
    state.updatedAt = new Date().toISOString();
    initializeDeadlines(state);
  }

  return changed;
}

export function initializeDeadlines(state) {
  for (const playerId of PLAYER_IDS) {
    const scene = getScene(state, state.currentScene[playerId]);

    if (scene?.type !== 'timed-choice' && !scene?.timed) {
      delete state.deadlines[playerId];
    }
  }
}

function setPlayerScene(state, playerId, nextSceneId) {
  if (!nextSceneId) {
    markPlayerEnded(state, playerId);
    return;
  }

  const nextScene = resolveAutomaticNodes(state, playerId, nextSceneId);

  if (!nextScene) {
    markPlayerEnded(state, playerId);
    return;
  }

  state.endedPlayers = (state.endedPlayers ?? []).filter(
    (candidate) => candidate !== playerId
  );
  state.currentScene[playerId] = nextScene.id;
  state.lastScene ??= {
    p1: '',
    p2: ''
  };
  state.lastScene[playerId] = nextScene.id;
  applyAttachedCompanions(state, playerId, nextScene);
  appendSceneImages(state, playerId, nextScene);
  delete state.deadlines[playerId];

  if (nextScene.type === 'conversation') {
    initializeConversation(state, nextScene);
  }
}

function handleClearTerminal(state, playerId, scene, action) {
  if (action.type !== 'continue-clear-terminal') {
    return actionError('This scene clears the terminal automatically.');
  }

  if (!recordRapidTransition(state, `clear-terminal:${playerId}:${scene.id}`)) {
    return actionError(
      'Clear Terminal was reached repeatedly without an interactive scene. Check the story routes for a loop.'
    );
  }

  state.terminalOutput[playerId] = [];
  setPlayerScene(state, playerId, scene.next);
  return actionSuccess();
}

function appendSceneImages(state, playerId, scene) {
  const attachedImages = state.story?.nodes.filter(
    (node) => node.type === 'image'
      && node.attachedTo === scene.id
      && node.src
      && (node.audience === 'both' || node.audience === playerId)
  ) ?? [];
  const imageNodes = scene.type === 'image' && scene.src
    ? [scene]
    : attachedImages;

  if (imageNodes.length === 0) {
    return;
  }

  for (const image of imageNodes) {
    const character = state.characters.find(
      (candidate) => candidate.id === image.characterId
    );
    const expression = image.expression ?? 'normal';

    appendTerminalEntry(state, playerId, {
      kind: 'image',
      sceneId: image.id,
      speaker: character?.name ?? image.speaker ?? '',
      text: image.text ?? '',
      textFormats: image.textFormats ?? [],
      portrait: character?.images?.[expression] ?? image.portrait ?? '',
      portraitPosition: character?.imagePositions?.[expression]
        ?? image.portraitPosition
        ?? { x: 50, y: 50 },
      portraitAlt: character
        ? `${character.name}, ${expression} expression`
        : image.portraitAlt ?? '',
      src: image.src,
      alt: image.alt ?? '',
      logText: image.logText ?? image.alt ?? '',
      imagePositionX: Number(image.imagePositionX ?? 50),
      imagePositionY: Number(image.imagePositionY ?? 50),
      imageBorderColor: image.imageBorderColor ?? '#1472bf'
    });
  }
}

function applyAttachedCompanions(state, playerId, scene) {
  const applied = new Set(state.appliedCompanions?.[playerId] ?? []);
  const companions = state.story?.nodes.filter(
    (node) => node.attachedTo === scene.id
      && (
        node.audience === 'both'
        || node.audience === playerId
        || (state.sessionMode === 'singleplayer' && node.audience === 'p1')
      )
  ) ?? [];

  for (const companion of companions) {
    if (!['effect', 'item-effect', 'story-flag', 'player-state'].includes(companion.type)
      || applied.has(companion.id)) {
      continue;
    }

    const allowedEffects = (companion.effects ?? []).filter((effect) => {
      return state.sessionMode !== 'singleplayer'
        || !['install-mod', 'remove-mod'].includes(effect.type);
    });

    applyEffects(state, playerId, allowedEffects);

    for (const effect of allowedEffects) {
      const announcement = effectAnnouncement(
        effect,
        companion.announcementTemplate,
        companion.playerMessage,
        companion.text
      );

      if (announcement) {
        appendTerminalEntry(state, playerId, {
          sceneId: companion.id,
          speaker: 'SYSTEM',
          text: announcement
        });
      }
    }

    applied.add(companion.id);
  }

  state.appliedCompanions ??= {
    p1: [],
    p2: []
  };
  state.appliedCompanions[playerId] = [...applied];
}

function effectAnnouncement(effect, announcementTemplate, playerMessage, legacyText) {
  const customTemplate = String(announcementTemplate ?? '').trim();
  const customPlayerMessage = String(playerMessage ?? '').trim();
  const customText = String(legacyText ?? '').trim();

  if (customTemplate) {
    return customTemplate.includes('<ITEM>')
      ? customTemplate.replaceAll('<ITEM>', effect.key)
      : `${customTemplate}${effect.key}`;
  }

  if (customPlayerMessage) {
    return customPlayerMessage;
  }

  if (customText && customText !== 'You acquired a new item.') {
    return customText;
  }

  switch (effect.type) {
    case 'add-item':
      return `Acquired item: ${effect.key}.`;
    case 'discover-character':
      return `Character added to your records: ${effect.key}.`;
    case 'install-mod':
      return `Installed mod: ${effect.key}.`;
    default:
      return '';
  }
}

function resolveAutomaticNodes(state, playerId, startingSceneId) {
  let scene = getScene(state, startingSceneId);
  let traversedNodes = 0;

  // Automatic nodes alter state or routing without ever becoming an interactive terminal scene.
  while (
    scene?.type === 'condition'
    || scene?.type === 'change-character'
    || scene?.type === 'label'
  ) {
    traversedNodes += 1;

    if (traversedNodes > 50) {
      throw new Error('Automatic node chain exceeded 50 nodes. Check the story for a loop.');
    }

    if (scene.type === 'change-character') {
      applyCharacterChange(state, playerId, scene);
      scene = getScene(state, scene.next);
      continue;
    }

    // Labels are editor-only annotations. Older cartridges may still route
    // through one, so skip it without rendering anything in the terminal.
    if (scene.type === 'label') {
      scene = getScene(state, scene.next);
      continue;
    }

    const destination = evaluateCondition(state, playerId, scene.condition)
      ? scene.trueNext
      : scene.falseNext;

    scene = getScene(state, destination);
  }

  return scene;
}

function applyCharacterChange(state, playerId, scene) {
  const characterId = scene.resetToDefault
    ? state.defaultCharacterIds?.[playerId]
    : scene.characterId;
  const character = state.characters.find((candidate) => candidate.id === characterId);

  if (!character) {
    return;
  }

  state.players[playerId] = {
    ...state.players[playerId],
    characterId: character.id,
    defaultName: character.name,
    name: state.players[playerId].customName || character.name,
    wallet: Number(character.wallet ?? 0),
    stats: {
      ...character.stats
    }
  };
}

function evaluateCondition(state, playerId, condition = {}) {
  switch (condition.type) {
    case 'has-item':
      return state.players[playerId].inventory.includes(condition.key);
    case 'flag-equals':
      return state.flags[condition.key] === condition.value;
    case 'stat-at-least':
      return Number(state.players[playerId].stats[condition.key] ?? 0)
        >= Number(condition.value ?? 0);
    case 'relationship-at-least':
      return Number(state.players[playerId].relationships?.[condition.key] ?? 0)
        >= Number(condition.value ?? 0);
    case 'relationship-at-most':
      return Number(state.players[playerId].relationships?.[condition.key] ?? 0)
        <= Number(condition.value ?? 0);
    case 'last-dice-success': {
      const lastDiceDecision = [...state.decisions].reverse().find(
        (decision) => decision.type === 'dice-check' && decision.playerId === playerId
      );

      return Boolean(lastDiceDecision?.successful);
    }
    case 'decision-made':
      return state.decisions.some(
        (decision) => decision.playerId === playerId
          && `${decision.sceneId}:${decision.choiceId}` === condition.key
      );
    case 'playing-as':
      return playerId === condition.key;
    default:
      return false;
  }
}

function choiceIsAvailable(state, playerId, choice) {
  return !choice.disabled
    && (!choice.condition || evaluateCondition(state, playerId, choice.condition));
}

function markPlayerEnded(state, playerId) {
  state.lastScene ??= {
    p1: '',
    p2: ''
  };
  state.lastScene[playerId] = state.currentScene[playerId]
    || state.lastScene[playerId]
    || '';
  state.endedPlayers ??= [];
  addUnique(state.endedPlayers, playerId);
  state.currentScene[playerId] = '';
  delete state.deadlines[playerId];
}

function archiveSceneForPlayer(
  state,
  playerId,
  scene,
  response = '',
  responsePresentation = {}
) {
  const text = scene.text ?? scene.prompt ?? '';
  const character = state.characters.find(
    (candidate) => candidate.id === scene.characterId
  );
  const expression = scene.expression ?? 'normal';

  if (text) {
    appendTerminalEntry(state, playerId, {
      sceneId: scene.id,
      speaker: character?.name ?? scene.speaker ?? 'SYSTEM',
      text,
      textFormats: scene.text ? scene.textFormats ?? [] : scene.promptFormats ?? [],
      portrait: character?.images?.[expression] ?? scene.portrait ?? '',
      portraitPosition: character?.imagePositions?.[expression]
        ?? scene.portraitPosition
        ?? { x: 50, y: 50 },
      portraitAlt: character
        ? `${character.name}, ${expression} expression`
        : scene.portraitAlt ?? ''
    });
  }

  if (response) {
    appendTerminalEntry(state, playerId, {
      sceneId: scene.id,
      speaker: state.players[playerId].name,
      text: response,
      ...responsePresentation
    });
  }
}

function getPlayerMessagePresentation(state, playerId, scene) {
  if (!scene.showPlayerPortrait) {
    return {};
  }

  const expression = scene.playerExpression ?? 'normal';
  const player = state.players[playerId];
  const character = state.characters.find(
    (candidate) => candidate.id === player.characterId
  );
  const portrait = character?.images?.[expression] ?? '';

  if (!portrait) {
    return {};
  }

  return {
    portrait,
    portraitAlt: `${player.name}, ${expression} expression`,
    portraitPosition: character?.imagePositions?.[expression] ?? { x: 50, y: 50 }
  };
}

function appendTerminalEntry(state, playerId, entry) {
  state.terminalOutput[playerId].push({
    ...entry,
    createdAt: new Date().toISOString()
  });
}

function formatDiceResult(result) {
  const outcome = result.successful ? 'SUCCESS' : 'FAILURE';
  const luckSummary = result.luck > 0
    ? ` + ${result.luck} luck`
    : '';

  return `> D${result.die}: ${result.roll} + ${result.base} ${result.stat}${luckSummary} = ${result.total} / ${result.threshold} — ${outcome}`;
}

function setSharedScene(state, nextSceneId) {
  for (const playerId of activePlayerIds(state)) {
    setPlayerScene(state, playerId, nextSceneId);
  }
}

function activePlayerIds(state) {
  return state.sessionMode === 'singleplayer' && state.soloPlayerId
    ? [state.soloPlayerId]
    : PLAYER_IDS;
}

function recordRapidTransition(state, key) {
  const now = Date.now();
  const transitionTimes = rapidTransitions.get(state) ?? new Map();
  const previousTransition = transitionTimes.get(key) ?? 0;

  rapidTransitions.set(state, transitionTimes);

  if (now - previousTransition < RAPID_TRANSITION_WINDOW_MS) {
    return false;
  }

  transitionTimes.set(key, now);
  return true;
}

function applyEffects(state, playerId, effects) {
  for (const effect of effects) {
    const value = resolveEffectValue(state, playerId, effect.value);

    switch (effect.type) {
      case 'set-flag':
        state.flags[effect.key] = value;
        break;
      case 'set-player-name':
        state.players[playerId].customName = String(value ?? '').trim();
        state.players[playerId].name = state.players[playerId].customName
          || state.players[playerId].defaultName;
        break;
      case 'add-item':
        addUnique(state.players[playerId].inventory, effect.key);

        if (effect.image) {
          state.players[playerId].itemImages ??= {};
          state.players[playerId].itemImages[effect.key] = effect.image;
        }
        break;
      case 'remove-item':
        state.players[playerId].inventory = state.players[playerId].inventory.filter(
          (item) => item !== effect.key
        );
        delete state.players[playerId].itemImages?.[effect.key];
        break;
      case 'discover-character':
        addUnique(state.players[playerId].knownCharacters, effect.key);
        break;
      case 'adjust-stat':
        state.players[playerId].stats[effect.key] = Number(
          state.players[playerId].stats[effect.key] ?? 0
        ) + Number(value ?? 0);
        break;
      case 'adjust-relationship': {
        const relationshipPlayerId = state.sessionMode === 'singleplayer'
          ? 'p1'
          : playerId;
        state.players[playerId].relationships ??= {};
        const relationship = state.relationshipDefinitions?.find(
          (definition) => definition.id === effect.key
            && (!definition.playerId || definition.playerId === relationshipPlayerId)
        );
        const nextRelationshipValue = Number(
          state.players[playerId].relationships[effect.key] ?? 0
        ) + Number(value ?? 0);
        state.players[playerId].relationships[effect.key] = relationship
          ? Math.min(
            Number(relationship.maximum ?? 5),
            Math.max(Number(relationship.minimum ?? -5), nextRelationshipValue)
          )
          : nextRelationshipValue;
        break;
      }
      case 'install-mod':
        addUnique(state.installedMods, effect.key);
        break;
      case 'remove-mod':
        state.installedMods = state.installedMods.filter(
          (modId) => modId !== effect.key
        );
        break;
      default:
        throw new Error(`Unsupported scene effect: ${effect.type}`);
    }
  }
}

function resolveEffectValue(state, playerId, value) {
  if (typeof value !== 'string') {
    return value;
  }

  return value.replace(/\{([A-Z0-9_]+)\}/g, (token, key) => {
    const inputKey = key.startsWith('INPUT_') ? key.slice(6) : key;
    const savedValue = state.inputs?.[playerId]?.[key]
      ?? state.inputs?.[playerId]?.[inputKey];

    return savedValue === undefined ? token : savedValue;
  });
}

function initializeConversation(state, scene) {
  if (state.conversations[scene.id]) {
    const conversation = state.conversations[scene.id];

    conversation.requiredMessages ??= getRequiredMessageCounts(
      scene,
      conversation.activePlayer
    );
    conversation.messageCounts ??= countConversationMessages(conversation.messages);

    return conversation;
  }

  const preferredFirstPlayer = scene.firstPlayer === 'p1' || scene.firstPlayer === 'p2'
    ? scene.firstPlayer
    : PLAYER_IDS[Math.floor(Math.random() * PLAYER_IDS.length)];
  const requiredMessages = getRequiredMessageCounts(scene, preferredFirstPlayer);
  const activePlayer = getValidFirstSpeaker(
    preferredFirstPlayer,
    requiredMessages
  );

  const conversation = {
    activePlayer,
    messages: [],
    messageCounts: {
      p1: 0,
      p2: 0
    },
    requiredMessages
  };

  state.conversations[scene.id] = conversation;
  return conversation;
}

function getRequiredMessageCounts(scene, firstPlayer) {
  if (scene.messagesPerPlayer) {
    return {
      p1: normalizeMessageCount(scene.messagesPerPlayer.p1),
      p2: normalizeMessageCount(scene.messagesPerPlayer.p2)
    };
  }

  const totalMessages = Math.max(1, Math.floor(scene.messageCount ?? 2));
  const otherPlayer = firstPlayer === 'p1' ? 'p2' : 'p1';
  const requiredMessages = {
    p1: 0,
    p2: 0
  };

  requiredMessages[firstPlayer] = Math.ceil(totalMessages / 2);
  requiredMessages[otherPlayer] = Math.floor(totalMessages / 2);
  return requiredMessages;
}

function normalizeMessageCount(value) {
  return Math.max(0, Math.floor(Number(value ?? 0)));
}

function countConversationMessages(messages) {
  return messages.reduce(
    (counts, message) => {
      counts[message.playerId] += 1;
      return counts;
    },
    {
      p1: 0,
      p2: 0
    }
  );
}

function hasConversationFinished(conversation) {
  return PLAYER_IDS.every(
    (playerId) => conversation.messageCounts[playerId]
      >= conversation.requiredMessages[playerId]
  );
}

function getValidFirstSpeaker(preferredPlayer, requiredMessages) {
  const difference = requiredMessages.p1 - requiredMessages.p2;

  if (Math.abs(difference) > 1) {
    throw new Error(
      'Conversation message quotas must differ by no more than one to alternate turns.'
    );
  }

  if (difference === 1) {
    return 'p1';
  }

  if (difference === -1) {
    return 'p2';
  }

  return preferredPlayer;
}

function getNextConversationSpeaker(currentPlayer, conversation) {
  return currentPlayer === 'p1' ? 'p2' : 'p1';
}

function addUnique(items, value) {
  if (!items.includes(value)) {
    items.push(value);
  }
}

function getScene(state, sceneId) {
  return state.story?.nodes.find((scene) => scene.id === sceneId);
}

function recordTranscript(state, playerId, text, speaker, sceneId = '') {
  if (!text) {
    return;
  }

  state.transcript.push({
    playerId,
    sceneId,
    speaker,
    text,
    createdAt: new Date().toISOString()
  });
}

function recordDecision(
  state,
  playerId,
  sceneId,
  choiceId,
  label,
  randomized = false,
  severity = undefined
) {
  state.decisions.push({
    type: 'choice',
    playerId,
    sceneId,
    choiceId,
    label,
    randomized,
    severity,
    createdAt: new Date().toISOString()
  });
}

function actionSuccess() {
  return {
    ok: true
  };
}

function actionError(message) {
  return {
    ok: false,
    error: message
  };
}
