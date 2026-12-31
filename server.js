import { randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import {
  createCampaignState,
  createDeveloperJumpPlan,
  completeActiveMinigame,
  getCampaignSnapshot,
  handleCampaignAction,
  initializeDeadlines,
  jumpDeveloperPlayers,
  resolveDeveloperAutomaticScenes,
  resolveExpiredTimedChoices,
  resolveExpiredVoteResolutions,
  restoreCampaignState,
  updateDeveloperState
} from './server/gameSession.js';
import {
  createNetRunnersState,
  getNetRunnersSnapshot,
  joinNetRunners,
  leaveNetRunners,
  submitNetRunnersBet,
  updateNetRunners,
  voteNetRunnersRematch,
  voteNetRunnersShuffle
} from './server/netRunnersSession.js';
import {
  createPigzState,
  getPigzSnapshot,
  holdPigz,
  joinPigz,
  leavePigz,
  restartPigz,
  rollPigz,
  submitPigzBet,
  votePigzRematch
} from './server/pigzSession.js';
import {
  createTraceRaceState,
  getTraceRaceSnapshot,
  joinTraceRace,
  leaveTraceRace,
  performTraceRaceAction,
  voteTraceRaceRematch
} from './server/traceRaceSession.js';
import {
  createPacketWarState,
  getPacketWarSnapshot,
  joinPacketWar,
  leavePacketWar,
  passPacketWarTurn,
  playPacketWarCard,
  savePacketWarCard,
  deletePacketWarCard,
  votePacketWarRematch
} from './server/packetWarSession.js';
import {
  createArcadeSessions,
  getArcadeSnapshot,
  joinArcadeGame,
  leaveArcadeGame,
  performArcadeAction,
  restartArcadeGame,
  voteArcadeRematch
} from './server/arcadeSessions.js';
import { createStoryRepository } from './server/storyRepository.js';
import { createCharacterRepository } from './server/characterRepository.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const port = Number(process.env.PORT ?? 6912);
const host = process.env.HOST ?? '0.0.0.0';
const savesDirectory = join(__dirname, 'data', 'saves');
const storyDatabasePath = join(__dirname, 'data', 'dejavu.sqlite');
const storyImageDirectory = join(__dirname, 'public', 'uploads', 'stories');
const characterImageDirectory = join(__dirname, 'public', 'uploads', 'characters');
const builtInCharacterImageDirectory = join(
  __dirname,
  'public',
  'media',
  'characters',
  'portraits'
);
const builtInStoryImageDirectory = join(__dirname, 'public', 'media', 'story');
const musicDirectory = join(__dirname, 'public', 'audio', 'music');
const soundDirectory = join(__dirname, 'public', 'audio', 'sounds');
const reconnectGraceMs = 60_000;
const storyImageExtensions = new Map([
  ['image/avif', 'avif'],
  ['image/gif', 'gif'],
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/svg+xml', 'svg'],
  ['image/webp', 'webp']
]);

const app = express();
const server = createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

const playerSlots = {
  p1: createEmptySlot(),
  p2: createEmptySlot()
};

const storyRepository = createStoryRepository(storyDatabasePath);
const characterRepository = createCharacterRepository(storyDatabasePath);
const characterSelections = {
  p1: null,
  p2: null
};
const storySelections = {
  p1: null,
  p2: null
};
const storySelectionModes = {
  p1: null,
  p2: null
};
const storySeatClaims = {
  p1: null,
  p2: null
};
const storyEditLocks = new Map();
const developerSessions = new Map();
let activeStoryId = null;
let activeStoryMode = null;
let activeSoloPlayerId = null;
let campaignState = createCampaignState();
let netRunnersState = createNetRunnersState();
let pigzState = createPigzState();
let traceRaceState = createTraceRaceState();
let packetWarState = createPacketWarState();
const arcadeSessions = createArcadeSessions();
const storyArcadeSessions = createArcadeSessions();
let billywigCompletionSceneId = null;
const billywigFinishedPlayers = new Set();
const billywigReportedOutcomes = {};
let pigzCompletionSceneId = null;
const pigzFinishedPlayers = new Set();
const storyMinigameFinishedPlayers = {
  kaptain: new Set(),
  'trace-race': new Set(),
  'packet-war': new Set(),
  'lo-hi': new Set(),
  mastermind: new Set(),
  chopsticks: new Set(),
  'firewall-auction': new Set(),
  'drone-relay': new Set()
};
const storyMinigameCompletionScenes = {
  kaptain: null,
  'trace-race': null,
  'packet-war': null,
  'lo-hi': null,
  mastermind: null,
  chopsticks: null,
  'firewall-auction': null,
  'drone-relay': null
};
const chatMessages = [];

initializeDeadlines(campaignState);

app.post(
  '/api/story-assets/images',
  express.raw({
    type: [...storyImageExtensions.keys()],
    limit: '8mb'
  }),
  async (request, response) => {
    const extension = storyImageExtensions.get(request.headers['content-type']);

    if (!extension || !Buffer.isBuffer(request.body) || request.body.length === 0) {
      response.status(415).json({
        error: 'Choose a PNG, JPEG, WebP, GIF, AVIF, or SVG image.'
      });
      return;
    }

    try {
      await mkdir(storyImageDirectory, { recursive: true });
      const fileName = `${randomUUID()}.${extension}`;
      await writeFile(join(storyImageDirectory, fileName), request.body);
      response.status(201).json({
        path: `/uploads/stories/${fileName}`
      });
    } catch (error) {
      console.error('Could not store a story image.', error);
      response.status(500).json({
        error: 'The image could not be stored on the host.'
      });
    }
  }
);

app.get('/api/story-assets/images', async (_request, response) => {
  try {
    await mkdir(storyImageDirectory, { recursive: true });
    const [storyEntries, characterEntries] = await Promise.all([
      readdir(storyImageDirectory, { withFileTypes: true }),
      readdir(builtInCharacterImageDirectory, { withFileTypes: true })
    ]);
    const storyImages = storyEntries
      .filter((entry) => entry.isFile())
      .filter((entry) => /\.(avif|gif|jpe?g|png|svg|webp)$/i.test(entry.name))
      .map((entry) => `/uploads/stories/${entry.name}`);
    const characterImages = characterEntries
      .filter((entry) => entry.isFile())
      .filter((entry) => /_(neutral|angry|shocked|happy|sad|confused|dead)\.png$/i.test(entry.name))
      .map((entry) => `/media/characters/portraits/${entry.name}`);
    const builtInStoryImages = [
      '/media/story/404s-gang.png',
      '/media/story/acpu-command.png',
      '/media/story/benny-los-logia-pack.png',
      '/media/story/benny-riot-old-photo.png',
      '/media/story/benny-shoots-milton.png',
      '/media/story/nova-avona-benny.png',
      '/media/story/raid-evac-p1-nova-pov.png',
      '/media/story/raid-evac-p2-avona-pov.png',
      '/media/story/raid_driver_buckle_up.png',
      '/media/story/raid_lab.png',
      '/media/story/raid_lab_kat.png',
      '/media/story/raid_guard_hallway.png',
      '/media/story/rammers-gang.png',
      '/media/story/spoofs-404s-deal.png',
      '/media/story/spoofs-base-map.png',
      '/media/story/spoofs-base-normal.png',
      '/media/story/spoofs-gang.png',
      '/media/story/three-brothers-link-zee-switch.png',
      '/media/story/trinity-emp-rage-v3.png',
      '/media/story/trinity-mind-gaze.png',
      '/media/story/vespas-city-map.png',
      '/media/story/vespas-drive-new-new-haven.png',
      '/media/story/vespas-drive-shades-nova.png',
      '/media/story/vespas-drive-veto-venus-bridge.png',
      '/media/story/zara-traitor-execution.png'
    ];
    const images = [...builtInStoryImages, ...storyImages, ...characterImages]
      .sort((left, right) => left.localeCompare(right));

    response.json({
      images
    });
  } catch (error) {
    console.error('Could not list story images.', error);
    response.status(500).json({
      error: 'The story image library could not be loaded.'
    });
  }
});

app.delete('/api/story-assets/images/:fileName', async (request, response) => {
  const fileName = String(request.params.fileName ?? '');

  if (basename(fileName) !== fileName
    || !/\.(avif|gif|jpe?g|png|svg|webp)$/i.test(fileName)) {
    response.status(400).json({
      error: 'Choose a valid image from the story asset library.'
    });
    return;
  }

  const assetPath = `/uploads/stories/${fileName}`;
  const references = storyRepository.listStories()
    .filter((story) => {
      const document = storyRepository.getStory(story.id);
      return document && JSON.stringify(document).includes(assetPath);
    })
    .map((story) => ({
      id: story.id,
      title: story.title
    }));

  if (references.length > 0 && request.query.confirm !== 'true') {
    response.status(409).json({
      error: 'This image is still referenced by one or more stories.',
      requiresConfirmation: true,
      references
    });
    return;
  }

  try {
    await unlink(join(storyImageDirectory, fileName));
    response.json({
      ok: true,
      path: assetPath,
      references
    });
  } catch (error) {
    if (error?.code === 'ENOENT') {
      response.status(404).json({ error: 'That image no longer exists.' });
      return;
    }

    console.error('Could not delete a story image.', error);
    response.status(500).json({
      error: 'The image could not be deleted from the host.'
    });
  }
});

app.get('/api/story-assets/audio', async (_request, response) => {
  try {
    const audioGroups = [
      {
        directory: musicDirectory,
        kind: 'music',
        publicDirectory: '/audio/music'
      },
      {
        directory: soundDirectory,
        kind: 'sound',
        publicDirectory: '/audio/sounds'
      }
    ];
    const assets = [];

    for (const group of audioGroups) {
      await mkdir(group.directory, { recursive: true });
      const entries = await readdir(group.directory, { withFileTypes: true });

      for (const entry of entries) {
        if (!entry.isFile() || !/\.(aac|flac|m4a|mp3|ogg|opus|wav|webm)$/i.test(entry.name)) {
          continue;
        }

        assets.push({
          name: entry.name,
          path: `${group.publicDirectory}/${entry.name}`,
          kind: group.kind
        });
      }
    }

    response.json({
      assets: assets.sort((left, right) => left.name.localeCompare(right.name))
    });
  } catch (error) {
    console.error('Could not list story audio.', error);
    response.status(500).json({
      error: 'The story audio library could not be loaded.'
    });
  }
});

app.post(
  '/api/character-assets/images',
  express.raw({
    type: [...storyImageExtensions.keys()],
    limit: '8mb'
  }),
  async (request, response) => {
    const extension = storyImageExtensions.get(request.headers['content-type']);

    if (!extension || !Buffer.isBuffer(request.body) || request.body.length === 0) {
      response.status(415).json({
        error: 'Choose a PNG, JPEG, WebP, GIF, AVIF, or SVG image.'
      });
      return;
    }

    try {
      await mkdir(characterImageDirectory, { recursive: true });
      const fileName = `${randomUUID()}.${extension}`;
      await writeFile(join(characterImageDirectory, fileName), request.body);
      response.status(201).json({
        path: `/uploads/characters/${fileName}`
      });
    } catch (error) {
      console.error('Could not store a character image.', error);
      response.status(500).json({
        error: 'The character image could not be stored on the host.'
      });
    }
  }
);

// Keep old saved stories and character records working after the media cleanup.
app.get('/character_imgs/:fileName', (request, response, next) => {
  const requestedName = basename(request.params.fileName);
  const replacementName = requestedName
    .replace(/^female_player_/i, 'avona_')
    .replace(/^male_player_/i, 'nova_')
    .replace(/^judik_turned_/i, 'judik_');
  const currentName = replacementName.replace(/_normal\.png$/i, '_neutral.png');

  response.sendFile(
    join(builtInCharacterImageDirectory, currentName),
    (error) => {
      if (error) {
        next();
      }
    }
  );
});
app.use('/images', express.static(builtInStoryImageDirectory));
app.use(express.static(join(__dirname, 'public')));

app.get('/', (_request, response) => {
  response.sendFile('index.html', {
    root: join(__dirname, 'public')
  });
});

io.on('connection', (socket) => {
  const requestedToken = normalizeSessionToken(socket.handshake.auth?.sessionToken);
  const sessionToken = ensureAvailableSessionToken(requestedToken);
  const playerId = assignPlayerSlot(sessionToken, socket.id);

  if (!playerId) {
    socket.emit('session:status', {
      status: 'full'
    });
    return;
  }

  socket.data.playerId = playerId;
  socket.data.sessionToken = sessionToken;

  socket.emit('session:status', createSessionStatus(playerId));
  socket.emit('campaign:state', getCampaignSnapshot(campaignState));
  socket.emit('characters:state', createCharacterLibraryState());
  socket.emit('library:state', createLibraryState());
  socket.emit('netrunners:state', getNetRunnersSnapshot(netRunnersState));
  socket.emit('pigz:state', getPigzSnapshot(pigzState));
  socket.emit('trace-race:state', getTraceRaceSnapshot(traceRaceState, playerId));
  socket.emit('packet-war:state', getPacketWarSnapshot(packetWarState, playerId));
  emitAllArcadeStates(socket);
  if (hasInstalledMod('neuro-link-chat')) {
    socket.emit('chat:history', chatMessages);
  }
  broadcastSessionStatus();

  socket.on('characters:create', (input, acknowledge = () => {}) => {
    try {
      const character = characterRepository.createCharacter(input ?? {});
      acknowledge({
        ok: true,
        character
      });
      broadcastCharacterLibraryState();
    } catch (error) {
      acknowledge({
        ok: false,
        error: error instanceof Error ? error.message : 'Could not create the character.'
      });
    }
  });

  socket.on('characters:update', (request, acknowledge = () => {}) => {
    try {
      const character = characterRepository.updateCharacter(
        String(request?.characterId ?? ''),
        request?.character ?? {}
      );
      acknowledge({
        ok: true,
        character
      });
      broadcastCharacterLibraryState();
    } catch (error) {
      acknowledge({
        ok: false,
        error: error instanceof Error ? error.message : 'Could not update the character.'
      });
    }
  });

  socket.on('characters:delete', (characterId, acknowledge = () => {}) => {
    const normalizedCharacterId = String(characterId ?? '');
    const referencedStories = storyRepository.listStories().filter((story) => {
      const document = storyRepository.getStory(story.id);
      return document?.characterIds?.includes(normalizedCharacterId);
    });

    if (referencedStories.length > 0) {
      acknowledge({
        ok: false,
        error: `This character is used by ${referencedStories.map((story) => story.title).join(', ')}.`
      });
      return;
    }

    try {
      characterRepository.deleteCharacter(normalizedCharacterId);

      for (const participantId of ['p1', 'p2']) {
        if (characterSelections[participantId] === normalizedCharacterId) {
          characterSelections[participantId] = null;
        }
      }

      acknowledge({ ok: true });
      broadcastCharacterLibraryState();
    } catch (error) {
      acknowledge({
        ok: false,
        error: error instanceof Error ? error.message : 'Could not delete the character.'
      });
    }
  });

  socket.on('characters:select', (characterId, acknowledge = () => {}) => {
    const character = characterRepository.getCharacter(String(characterId ?? ''));

    if (!character) {
      acknowledge({
        ok: false,
        error: 'Character not found.'
      });
      return;
    }

    if (character.type !== 'account') {
      acknowledge({
        ok: false,
        error: 'Only account characters can be selected as an app identity.'
      });
      return;
    }

    const accountOwner = ['p1', 'p2'].find(
      (participantId) => participantId !== playerId
        && characterSelections[participantId] === character.id
    );

    if (accountOwner) {
      acknowledge({
        ok: false,
        error: 'That account is already active on the other connected device.'
      });
      return;
    }

    characterSelections[playerId] = character.id;
    acknowledge({
      ok: true,
      character
    });
    broadcastCharacterLibraryState();
  });

  socket.on('characters:adjust-wallet', (amount, acknowledge = () => {}) => {
    const characterId = characterSelections[playerId];

    if (!characterId) {
      acknowledge({
        ok: false,
        error: 'Select a character before placing a wager.'
      });
      return;
    }

    try {
      const character = characterRepository.adjustWallet(characterId, amount);
      acknowledge({
        ok: true,
        character
      });
      broadcastCharacterLibraryState();
    } catch (error) {
      acknowledge({
        ok: false,
        error: error instanceof Error ? error.message : 'Could not update the wallet.'
      });
    }
  });

  socket.on('library:get-story', (storyId, acknowledge = () => {}) => {
    const normalizedStoryId = String(storyId ?? '');
    const story = storyRepository.getStory(normalizedStoryId);
    const lock = storyEditLocks.get(normalizedStoryId);

    if (story && lock && lock.socketId !== socket.id) {
      acknowledge({
        ok: false,
        error: `${lock.accountName} is already editing this story.`
      });
      return;
    }

    if (story) {
      releaseEditorLocks(socket.id);
      storyEditLocks.set(normalizedStoryId, {
        socketId: socket.id,
        accountName: editorAccountName(playerId)
      });
    }

    acknowledge(story
      ? {
          ok: true,
          story
        }
      : {
          ok: false,
          error: 'Story not found.'
        });
  });

  socket.on('library:get-story-versions', (storyId, acknowledge = () => {}) => {
    try {
      const normalizedStoryId = String(storyId ?? '');
      const story = storyRepository.getStory(normalizedStoryId);

      if (!story) {
        throw new Error('Story not found.');
      }

      acknowledge({
        ok: true,
        versions: storyRepository.listStoryVersions(normalizedStoryId)
      });
    } catch (error) {
      acknowledge({
        ok: false,
        error: error instanceof Error
          ? error.message
          : 'Could not load story version history.'
      });
    }
  });

  socket.on('library:create-story', (input, acknowledge = () => {}) => {
    try {
      validateStoryCharacterReferences(input ?? {});
      const story = storyRepository.createStory(input ?? {});
      releaseEditorLocks(socket.id);
      storyEditLocks.set(story.id, {
        socketId: socket.id,
        accountName: editorAccountName(playerId)
      });
      acknowledge({
        ok: true,
        story
      });
      broadcastLibraryState();
    } catch (error) {
      acknowledge({
        ok: false,
        error: error instanceof Error ? error.message : 'Could not create the story.'
      });
    }
  });

  socket.on('library:update-story', (request, acknowledge = () => {}) => {
    try {
      const storyId = String(request?.storyId ?? '');
      const lock = storyEditLocks.get(storyId);

      if (!lock || lock.socketId !== socket.id) {
        throw new Error('This editor lock expired. Reopen the story before saving.');
      }

      validateStoryCharacterReferences(request?.story ?? {});
      const story = storyRepository.updateStory(
        storyId,
        request?.story
      );

      synchronizeEditedStoryWithCampaign(story);

      acknowledge({
        ok: true,
        story
      });
      broadcastLibraryState();
    } catch (error) {
      acknowledge({
        ok: false,
        error: error instanceof Error ? error.message : 'Could not update the story.'
      });
    }
  });

  socket.on('library:restore-story-version', (request, acknowledge = () => {}) => {
    try {
      const storyId = String(request?.storyId ?? '');
      const version = Number(request?.version);
      const lock = storyEditLocks.get(storyId);

      if (!lock || lock.socketId !== socket.id) {
        throw new Error('This editor lock expired. Reopen the story before restoring a version.');
      }

      if (!Number.isSafeInteger(version) || version < 1) {
        throw new Error('Choose a valid story version.');
      }

      const story = storyRepository.restoreStoryVersion(storyId, version);
      synchronizeEditedStoryWithCampaign(story);
      acknowledge({
        ok: true,
        story,
        versions: storyRepository.listStoryVersions(storyId)
      });
      broadcastLibraryState();
    } catch (error) {
      acknowledge({
        ok: false,
        error: error instanceof Error
          ? error.message
          : 'Could not restore the story version.'
      });
    }
  });

  socket.on('library:duplicate-story', (storyId, acknowledge = () => {}) => {
    try {
      const story = storyRepository.duplicateStory(String(storyId ?? ''));
      acknowledge({
        ok: true,
        story
      });
      broadcastLibraryState();
    } catch (error) {
      acknowledge({
        ok: false,
        error: error instanceof Error ? error.message : 'Could not duplicate the story.'
      });
    }
  });

  socket.on('library:delete-story', (storyId, acknowledge = () => {}) => {
    try {
      const normalizedStoryId = String(storyId ?? '');
      const lock = storyEditLocks.get(normalizedStoryId);

      if (lock && lock.socketId !== socket.id) {
        throw new Error(`${lock.accountName} is editing this story, so it cannot be deleted.`);
      }

      storyRepository.deleteStory(normalizedStoryId);
      storyEditLocks.delete(normalizedStoryId);

      for (const participantId of ['p1', 'p2']) {
        if (storySelections[participantId] === normalizedStoryId) {
          storySelections[participantId] = null;
          storySelectionModes[participantId] = null;
          releaseStorySeatClaims(participantId);
        }
      }

      synchronizeActiveStory();
      acknowledge({
        ok: true
      });
      broadcastLibraryState();
      io.emit('campaign:state', getCampaignSnapshot(campaignState));
    } catch (error) {
      acknowledge({
        ok: false,
        error: error instanceof Error ? error.message : 'Could not delete the story.'
      });
    }
  });

  socket.on('library:select-story', (selection, acknowledge = () => {}) => {
    const requestedStoryId = typeof selection === 'object'
      ? selection?.storyId
      : selection;
    const normalizedStoryId = requestedStoryId === null
      ? null
      : String(requestedStoryId ?? '');

    const story = normalizedStoryId
      ? storyRepository.getStory(normalizedStoryId)
      : null;

    if (normalizedStoryId && !story) {
      acknowledge({
        ok: false,
        error: 'Story not found.'
      });
      return;
    }

    if (story && story.status !== 'playable') {
      acknowledge({
        ok: false,
        error: story.unavailableReason
          || 'This cartridge is unavailable until its start points are configured.'
      });
      return;
    }

    const supportedModes = story?.playModes ?? {
      singleplayer: false,
      multiplayer: true
    };
    const requestedMode = typeof selection === 'object'
      ? selection?.mode
      : null;
    const requestedSeat = typeof selection === 'object'
      ? selection?.seat
      : null;
    const normalizedMode = requestedMode === 'singleplayer' || requestedMode === 'multiplayer'
      ? requestedMode
      : supportedModes.singleplayer
        ? 'singleplayer'
        : 'multiplayer';

    if (story && !supportedModes[normalizedMode]) {
      acknowledge({
        ok: false,
        error: `This cartridge does not include a ${normalizedMode} map.`
      });
      return;
    }

    if (story && normalizedMode === 'multiplayer') {
      if (!['p1', 'p2'].includes(requestedSeat)) {
        acknowledge({
          ok: false,
          error: 'Choose Player 1 or Player 2 before inserting a multiplayer cartridge.'
        });
        return;
      }

      const existingOwner = storySeatClaims[requestedSeat];

      if (existingOwner && existingOwner !== playerId) {
        acknowledge({
          ok: false,
          error: `${requestedSeat === 'p1' ? 'Player 1' : 'Player 2'} is already claimed.`
        });
        return;
      }

      releaseStorySeatClaims(playerId);
      storySeatClaims[requestedSeat] = playerId;
    } else {
      releaseStorySeatClaims(playerId);
    }

    storySelections[playerId] = normalizedStoryId;
    storySelectionModes[playerId] = normalizedStoryId ? normalizedMode : null;
    synchronizeActiveStory(playerId, true);
    acknowledge({
      ok: true
    });
    broadcastLibraryState();
    io.emit('campaign:state', getCampaignSnapshot(campaignState));
  });

  socket.on('library:release-story', () => {
    releaseEditorLocks(socket.id);
  });

  socket.on('chat:send', (value, acknowledge = () => {}) => {
    if (!hasInstalledMod('neuro-link-chat')) {
      acknowledge({
        ok: false,
        error: 'The Neuro-Link Chat mod is not installed.'
      });
      return;
    }

    const text = String(value ?? '').trim().slice(0, 500);

    if (!text) {
      acknowledge({
        ok: false,
        error: 'Enter a message before sending.'
      });
      return;
    }

    const message = {
      id: randomUUID(),
      playerId,
      playerName: campaignState.players[playerId].name,
      text,
      createdAt: new Date().toISOString()
    };

    chatMessages.push(message);

    if (chatMessages.length > 200) {
      chatMessages.shift();
    }

    io.emit('chat:message', message);
    acknowledge({
      ok: true
    });
  });

  socket.on('campaign:dev-start', (request, acknowledge = () => {}) => {
    try {
      const storyId = String(request?.storyId ?? '');
      const requestedMode = request?.mode === 'singleplayer'
        ? 'singleplayer'
        : request?.mode === 'multiplayer'
          ? 'multiplayer'
          : storySelectionModes[playerId];
      const selectedStoryId = storySelections[playerId];
      const selectedMode = storySelectionModes[playerId];

      if (!selectedStoryId || storyId !== selectedStoryId) {
        throw new Error('Insert the cartridge you want to test before starting developer mode.');
      }

      if (!requestedMode || requestedMode !== selectedMode) {
        throw new Error('Developer mode must use the currently inserted cartridge mode.');
      }

      const story = storyRepository.getStory(storyId);

      if (!story) {
        throw new Error('Insert a story cartridge before starting developer mode.');
      }

      if (!story.playModes?.[requestedMode]) {
        throw new Error(`This cartridge does not include a ${requestedMode} map.`);
      }

      const state = createCampaignState(story, {
        mode: requestedMode,
        soloPlayerId: requestedMode === 'singleplayer' ? 'p1' : null,
        characters: getStoryCharacters(story),
        developerMode: true
      });
      const session = {
        state,
        events: [createDeveloperEvent(
          'session',
          `${requestedMode === 'singleplayer' ? 'Single-player' : 'Multiplayer'} developer session started.`,
          state
        )]
      };

      resolveDeveloperAutomaticScenes(state);
      developerSessions.set(socket.id, session);
      emitDeveloperSession(socket, session);
      acknowledge({ ok: true });
    } catch (error) {
      acknowledge({
        ok: false,
        error: error instanceof Error ? error.message : 'Could not start developer mode.'
      });
    }
  });

  socket.on('campaign:dev-action', (request, acknowledge = () => {}) => {
    const session = developerSessions.get(socket.id);

    if (!session) {
      acknowledge({ ok: false, error: 'Start developer mode first.' });
      return;
    }

    const developerPlayerId = request?.playerId;
    const previousSceneId = session.state.currentScene[developerPlayerId];
    const result = handleCampaignAction(
      session.state,
      developerPlayerId,
      request?.action ?? {}
    );

    if (result.ok) {
      resolveDeveloperAutomaticScenes(session.state);
      const nextSceneId = session.state.currentScene[developerPlayerId];
      session.events.push(createDeveloperEvent(
        'action',
        describeDeveloperAction(
          session.state,
          developerPlayerId,
          previousSceneId,
          request?.action ?? {}
        ),
        session.state,
        {
          playerId: developerPlayerId,
          previousSceneId,
          nextSceneId,
          action: request?.action
        }
      ));
      trimDeveloperEvents(session.events);
      emitDeveloperSession(socket, session);
    }

    acknowledge(result);
  });

  socket.on('campaign:dev-minigame-result', (request, acknowledge = () => {}) => {
    const session = developerSessions.get(socket.id);

    if (!session) {
      acknowledge({ ok: false, error: 'Start developer mode first.' });
      return;
    }

    const activeMinigame = session.state.activeMinigame;

    if (!activeMinigame) {
      acknowledge({ ok: false, error: 'Launch the story minigame before resolving it.' });
      return;
    }

    const scene = session.state.story?.nodes.find(
      (node) => node.id === activeMinigame.sceneId
    );
    const resultId = String(request?.resultId ?? 'cancelled');
    const availableResults = new Set([
      ...Object.keys(scene?.resultNext ?? {}),
      'cancelled'
    ]);

    if (!availableResults.has(resultId)) {
      acknowledge({ ok: false, error: 'Choose a result supported by this minigame node.' });
      return;
    }

    const result = completeActiveMinigame(session.state, resultId);

    if (result.ok) {
      resolveDeveloperAutomaticScenes(session.state);
      session.events.push(createDeveloperEvent(
        'minigame',
        `Resolved ${activeMinigame.id} as ${resultId}.`,
        session.state,
        {
          minigameId: activeMinigame.id,
          resultId
        }
      ));
      trimDeveloperEvents(session.events);
      emitDeveloperSession(socket, session);
    }

    acknowledge(result);
  });

  socket.on('campaign:dev-jump-preview', (targets, acknowledge = () => {}) => {
    const session = developerSessions.get(socket.id);

    if (!session) {
      acknowledge({ ok: false, error: 'Start developer mode first.' });
      return;
    }

    acknowledge({
      ok: true,
      plan: createDeveloperJumpPlan(session.state, targets ?? {})
    });
  });

  socket.on('campaign:dev-jump', (request, acknowledge = () => {}) => {
    const session = developerSessions.get(socket.id);

    if (!session) {
      acknowledge({ ok: false, error: 'Start developer mode first.' });
      return;
    }

    const result = jumpDeveloperPlayers(
      session.state,
      request?.targets ?? {},
      request?.applyRequirements === true
    );

    if (result.ok) {
      resolveDeveloperAutomaticScenes(session.state);
      session.events.push(createDeveloperEvent(
        'jump',
        session.state.sessionMode === 'singleplayer'
          ? `Jumped to P1: ${session.state.currentScene.p1}.`
          : `Jumped to P1: ${session.state.currentScene.p1} · P2: ${session.state.currentScene.p2}.`,
        session.state,
        { targets: request?.targets, requirements: result.plan?.requirements }
      ));
      trimDeveloperEvents(session.events);
      emitDeveloperSession(socket, session);
    }

    acknowledge(result);
  });

  socket.on('campaign:dev-update-state', (update, acknowledge = () => {}) => {
    const session = developerSessions.get(socket.id);

    if (!session) {
      acknowledge({ ok: false, error: 'Start developer mode first.' });
      return;
    }

    const result = updateDeveloperState(session.state, update);

    if (result.ok) {
      session.events.push(createDeveloperEvent(
        'state',
        `Changed ${update?.scope ?? 'test state'}${update?.playerId ? ` for ${String(update.playerId).toUpperCase()}` : ''}.`,
        session.state,
        { update }
      ));
      trimDeveloperEvents(session.events);
      emitDeveloperSession(socket, session);
    }

    acknowledge(result);
  });

  socket.on('campaign:dev-stop', (acknowledge = () => {}) => {
    developerSessions.delete(socket.id);
    socket.emit('campaign:dev-state', null);
    acknowledge({ ok: true });
  });

  socket.on('campaign:action', (action, acknowledge = () => {}) => {
    try {
      if (!activeStoryId || campaignState.story?.id !== activeStoryId) {
        acknowledge({
          ok: false,
          error: 'Both players must insert the same story cartridge first.'
        });
        return;
      }

      if (campaignState.sessionMode === 'singleplayer'
        && campaignState.soloPlayerId
        && campaignState.soloPlayerId !== playerId) {
        acknowledge({
          ok: false,
          error: 'The other player owns this single-player cartridge session.'
        });
        return;
      }

      const campaignPlayerId = resolveCampaignPlayerId(playerId);
      const result = handleCampaignAction(campaignState, campaignPlayerId, action);
      acknowledge(result);

      if (result.ok) {
        if (result.sessionMode) {
          activeStoryMode = result.sessionMode;
          activeSoloPlayerId = result.sessionMode === 'singleplayer' ? playerId : null;

          if (result.sessionMode === 'multiplayer') {
            storySelections.p1 = activeStoryId;
            storySelections.p2 = activeStoryId;
            storySelectionModes.p1 = 'multiplayer';
            storySelectionModes.p2 = 'multiplayer';
          } else {
            storySelections[playerId] = activeStoryId;
            storySelectionModes[playerId] = 'singleplayer';
          }

          broadcastLibraryState();
        }

        io.emit('campaign:state', getCampaignSnapshot(campaignState));
      }
    } catch (error) {
      acknowledge({
        ok: false,
        error: error instanceof Error ? error.message : 'Campaign action failed.'
      });
    }
  });

  socket.on('campaign:reset', (acknowledge = () => {}) => {
    if (!activeStoryId) {
      acknowledge({
        ok: false,
        error: 'Select a story cartridge before resetting the cartridge.'
      });
      return;
    }

    const story = storyRepository.getStory(activeStoryId);

    if (!story) {
      acknowledge({
        ok: false,
        error: 'The active story cartridge could not be found.'
      });
      return;
    }

    resetKaptainVoyage();
    campaignState = createCampaignState(story, {
      mode: activeStoryMode,
      soloPlayerId: activeSoloPlayerId,
      characters: getStoryCharacters(story)
    });
    initializeDeadlines(campaignState);
    resetBillywigCompletion();
    resetPigzCompletion();

    for (const minigameId of Object.keys(storyMinigameFinishedPlayers)) {
      storyMinigameFinishedPlayers[minigameId].clear();
      storyMinigameCompletionScenes[minigameId] = null;
    }

    io.emit('campaign:state', getCampaignSnapshot(campaignState));
    acknowledge({
      ok: true
    });
  });

  socket.on('campaign:save', async (saveName, acknowledge = () => {}) => {
    try {
      if (!activeStoryId || campaignState.story?.id !== activeStoryId) {
        throw new Error('Both players must stage the same story before saving.');
      }

      const fileName = createSaveFileName(saveName);
      const cartridgeDirectory = getCartridgeSaveDirectory(campaignState.story.id);
      const temporaryFileName = `${fileName}.tmp`;
      const savedAt = new Date().toISOString();
      const saveDocument = {
        saveFormatVersion: 2,
        metadata: {
          name: fileName.replace(/\.json$/i, ''),
          storyId: campaignState.story.id,
          storyTitle: campaignState.story.title,
          mode: campaignState.sessionMode,
          savedAt
        },
        campaign: campaignState
      };
      await mkdir(cartridgeDirectory, {
        recursive: true
      });
      await writeFile(
        join(cartridgeDirectory, temporaryFileName),
        JSON.stringify(saveDocument, null, 2),
        'utf8'
      );
      await rename(
        join(cartridgeDirectory, temporaryFileName),
        join(cartridgeDirectory, fileName)
      );
      acknowledge({
        ok: true,
        fileName,
        savedAt
      });
    } catch (error) {
      acknowledge({
        ok: false,
        error: error instanceof Error ? error.message : 'Could not save the campaign.'
      });
    }
  });

  socket.on('campaign:list-saves', async (request = {}, callback = () => {}) => {
    const acknowledge = typeof request === 'function' ? request : callback;

    try {
      const requestedStoryId = typeof request === 'object'
        ? String(request?.storyId ?? activeStoryId ?? '')
        : String(activeStoryId ?? '');

      if (!requestedStoryId || requestedStoryId !== activeStoryId) {
        throw new Error('Insert the matching cartridge before viewing its saves.');
      }

      const cartridgeDirectory = getCartridgeSaveDirectory(requestedStoryId);

      await mkdir(cartridgeDirectory, {
        recursive: true
      });
      const fileNames = (await readdir(cartridgeDirectory))
        .filter((fileName) => fileName.endsWith('.json'))
        .sort();
      const saves = await Promise.all(fileNames.map(async (fileName) => {
        try {
          const contents = await readFile(join(cartridgeDirectory, fileName), 'utf8');
          const document = JSON.parse(contents);
          const campaign = document.campaign ?? document;

          return {
            fileName,
            storyTitle: document.metadata?.storyTitle ?? campaign.story?.title ?? 'Unknown story',
            mode: document.metadata?.mode ?? campaign.sessionMode ?? 'multiplayer',
            savedAt: document.metadata?.savedAt ?? campaign.updatedAt ?? null
          };
        } catch {
          return {
            fileName,
            storyTitle: 'Unreadable save',
            mode: 'unknown',
            savedAt: null
          };
        }
      }));

      const legacySaves = await listLegacyCartridgeSaves(requestedStoryId);
      const savesByFileName = new Map();

      for (const save of [...legacySaves, ...saves]) {
        savesByFileName.set(save.fileName, save);
      }

      acknowledge({
        ok: true,
        saves: [...savesByFileName.values()]
      });
    } catch (error) {
      acknowledge({
        ok: false,
        error: error instanceof Error ? error.message : 'Could not list campaign saves.'
      });
    }
  });

  socket.on('campaign:load', async (request, callback = () => {}) => {
    const acknowledge = callback;

    try {
      if (!activeStoryId) {
        throw new Error('Insert a cartridge before loading one of its saves.');
      }

      const fileName = typeof request === 'string' ? request : request?.fileName;
      const requestedStoryId = typeof request === 'object'
        ? String(request?.storyId ?? activeStoryId)
        : activeStoryId;

      if (requestedStoryId !== activeStoryId) {
        throw new Error('That save belongs to a different cartridge.');
      }

      const safeFileName = createSaveFileName(fileName);
      const contents = await readScopedOrLegacySave(activeStoryId, safeFileName);
      const saveDocument = JSON.parse(contents);
      const restoredCampaign = restoreCampaignState(saveDocument.campaign ?? saveDocument);

      if (restoredCampaign.story?.id !== activeStoryId) {
        throw new Error('That save belongs to a different cartridge.');
      }

      resetKaptainVoyage();
      campaignState = restoredCampaign;
      activeStoryMode = campaignState.sessionMode ?? 'multiplayer';
      activeSoloPlayerId = campaignState.soloPlayerId ?? null;

      if (activeStoryMode === 'singleplayer') {
        if (activeSoloPlayerId) {
          storySelections[activeSoloPlayerId] = activeStoryId;
          storySelectionModes[activeSoloPlayerId] = 'singleplayer';
        } else {
          storySelections.p1 = activeStoryId;
          storySelections.p2 = activeStoryId;
          storySelectionModes.p1 = 'singleplayer';
          storySelectionModes.p2 = 'singleplayer';
        }
      } else {
        storySelections.p1 = activeStoryId;
        storySelections.p2 = activeStoryId;
        storySelectionModes.p1 = 'multiplayer';
        storySelectionModes.p2 = 'multiplayer';
      }
      initializeDeadlines(campaignState);
      io.emit('campaign:state', getCampaignSnapshot(campaignState));
      broadcastLibraryState();
      acknowledge({
        ok: true
      });
    } catch (error) {
      acknowledge({
        ok: false,
        error: error instanceof Error ? error.message : 'Could not load the campaign.'
      });
    }
  });

  socket.on('netrunners:join', () => {
    const character = selectedCharacter(playerId);

    joinNetRunners(
      netRunnersState,
      playerId,
      character?.name ?? campaignState.players[playerId].name,
      character?.wallet ?? 0
    );
    io.emit('netrunners:state', getNetRunnersSnapshot(netRunnersState));
  });

  socket.on('netrunners:leave', () => {
    leaveNetRunners(netRunnersState, playerId);
    io.emit('netrunners:state', getNetRunnersSnapshot(netRunnersState));

    if (campaignState.activeMinigame?.id === 'netrunners') {
      const campaignResult = completeActiveMinigame(campaignState, 'cancelled');

      if (campaignResult.ok) {
        resetCompletedStoryMinigame('netrunners');
        io.emit('campaign:state', getCampaignSnapshot(campaignState));
      }
    }
  });

  socket.on('netrunners:bet', (bet, acknowledge = () => {}) => {
    const result = submitNetRunnersBet(netRunnersState, playerId, bet);
    acknowledge(result);

    if (result.ok) {
      io.emit('netrunners:state', getNetRunnersSnapshot(netRunnersState));
    }
  });

  socket.on('netrunners:shuffle', (acknowledge = () => {}) => {
    const result = voteNetRunnersShuffle(netRunnersState, playerId);
    acknowledge(result);

    if (result.ok) {
      io.emit('netrunners:state', getNetRunnersSnapshot(netRunnersState));
    }
  });

  socket.on('netrunners:rematch', (wantsRematch, acknowledge = () => {}) => {
    const result = voteNetRunnersRematch(netRunnersState, playerId, wantsRematch);
    acknowledge(result);

    if (result.ok) {
      io.emit('netrunners:state', getNetRunnersSnapshot(netRunnersState));

      if (!wantsRematch && campaignState.activeMinigame?.id === 'netrunners') {
        const campaignResult = completeActiveMinigame(
          campaignState,
          resolveStoryMinigameOutcome('netrunners')
        );

        if (campaignResult.ok) {
          resetCompletedStoryMinigame('netrunners');
          io.emit('campaign:state', getCampaignSnapshot(campaignState));
        }
      }
    }
  });

  socket.on('billywig:complete', (outcome, callback = () => {}) => {
    const acknowledge = typeof outcome === 'function' ? outcome : callback;
    const reportedOutcome = typeof outcome === 'string' ? outcome : '';

    if (campaignState.activeMinigame?.id !== 'billywig') {
      acknowledge({
        ok: false,
        error: 'No story-launched Billywig round is active.'
      });
      return;
    }

    synchronizeBillywigCompletionScene();
    billywigFinishedPlayers.add(playerId);
    billywigReportedOutcomes[playerId] = reportedOutcome;

    const requiredPlayers = campaignState.sessionMode === 'singleplayer' ? 1 : 2;

    if (billywigFinishedPlayers.size < requiredPlayers) {
      acknowledge({
        ok: true,
        waitingForPartner: true
      });
      return;
    }

    const result = completeActiveMinigame(
      campaignState,
      normalizeStoryOutcome(
        billywigReportedOutcomes[
          campaignState.activeMinigame?.perspectivePlayerId ?? 'p1'
        ] ?? reportedOutcome
      )
    );
    acknowledge(result);

    if (result.ok) {
      resetBillywigCompletion();
      io.emit('campaign:state', getCampaignSnapshot(campaignState));
    }
  });

  socket.on('billywig:cancel', (acknowledge = () => {}) => {
    if (campaignState.activeMinigame?.id !== 'billywig') {
      acknowledge({
        ok: false,
        error: 'No story-launched Billywig round is active.'
      });
      return;
    }

    const result = completeActiveMinigame(campaignState, 'cancelled');
    acknowledge(result);

    if (result.ok) {
      resetBillywigCompletion();
      io.emit('campaign:state', getCampaignSnapshot(campaignState));
    }
  });

  socket.on('pigz:join', () => {
    const character = selectedCharacter(playerId);

    joinPigz(
      pigzState,
      playerId,
      character?.name ?? campaignState.players[playerId].name,
      character?.wallet ?? 0
    );
    io.emit('pigz:state', getPigzSnapshot(pigzState));
  });

  socket.on('pigz:leave', () => {
    leavePigz(pigzState, playerId);
    io.emit('pigz:state', getPigzSnapshot(pigzState));
  });

  socket.on('pigz:bet', (amount, acknowledge = () => {}) => {
    const result = submitPigzBet(pigzState, playerId, amount);
    acknowledge(result);

    if (result.ok) {
      io.emit('pigz:state', getPigzSnapshot(pigzState));
    }
  });

  socket.on('pigz:roll', (acknowledge = () => {}) => {
    const result = rollPigz(pigzState, playerId);
    acknowledge(result);

    if (result.ok) {
      io.emit('pigz:state', getPigzSnapshot(pigzState));
    }
  });

  socket.on('pigz:hold', (acknowledge = () => {}) => {
    const result = holdPigz(pigzState, playerId);
    acknowledge(result);

    if (result.ok) {
      synchronizeCharacterWallet(playerId, pigzState.players[playerId].money);
      io.emit('pigz:state', getPigzSnapshot(pigzState));
    }
  });

  socket.on('pigz:restart', () => {
    restartPigz(pigzState);
    io.emit('pigz:state', getPigzSnapshot(pigzState));
  });

  socket.on('pigz:rematch', (wantsRematch, acknowledge = () => {}) => {
    const result = votePigzRematch(pigzState, playerId, wantsRematch);
    acknowledge(result);

    if (result.ok) {
      io.emit('pigz:state', getPigzSnapshot(pigzState));
    }
  });

  socket.on('pigz:story-complete', (acknowledge = () => {}) => {
    if (campaignState.activeMinigame?.id !== 'pigz') {
      acknowledge({
        ok: false,
        error: 'No story-launched Pigz round is active.'
      });
      return;
    }

    synchronizePigzCompletionScene();
    pigzFinishedPlayers.add(playerId);

    const requiredPlayers = campaignState.sessionMode === 'singleplayer' ? 1 : 2;

    if (pigzFinishedPlayers.size < requiredPlayers) {
      acknowledge({
        ok: true,
        waitingForPartner: true
      });
      return;
    }

    const result = completeActiveMinigame(
      campaignState,
      resolveStoryMinigameOutcome('pigz')
    );
    acknowledge(result);

    if (result.ok) {
      resetPigzCompletion();
      resetCompletedStoryMinigame('pigz');
      io.emit('campaign:state', getCampaignSnapshot(campaignState));
    }
  });

  socket.on('pigz:story-cancel', (acknowledge = () => {}) => {
    if (campaignState.activeMinigame?.id !== 'pigz') {
      acknowledge({
        ok: false,
        error: 'No story-launched Pigz round is active.'
      });
      return;
    }

    const result = completeActiveMinigame(campaignState, 'cancelled');
    acknowledge(result);

    if (result.ok) {
      resetPigzCompletion();
      resetCompletedStoryMinigame('pigz');
      io.emit('campaign:state', getCampaignSnapshot(campaignState));
    }
  });

  socket.on('trace-race:join', () => {
    joinTraceRace(traceRaceState, playerId, campaignState.players[playerId].name);
    broadcastTraceRaceState();
  });

  socket.on('trace-race:leave', () => {
    leaveTraceRace(traceRaceState, playerId);
    broadcastTraceRaceState();
  });

  socket.on('trace-race:action', (action, acknowledge = () => {}) => {
    const result = performTraceRaceAction(traceRaceState, playerId, action);
    acknowledge(result);

    if (result.ok) {
      broadcastTraceRaceState();
    }
  });

  socket.on('trace-race:rematch', (wantsRematch, acknowledge = () => {}) => {
    const result = voteTraceRaceRematch(traceRaceState, playerId, wantsRematch);
    acknowledge(result);

    if (result.ok) {
      broadcastTraceRaceState();
    }
  });

  socket.on('trace-race:story-complete', (acknowledge = () => {}) => {
    completeStoryMinigame('trace-race', playerId, acknowledge);
  });

  socket.on('trace-race:story-cancel', (acknowledge = () => {}) => {
    cancelStoryMinigame('trace-race', playerId, acknowledge);
  });

  socket.on('packet-war:join', (mode, acknowledge = () => {}) => {
    const result = joinPacketWar(
      packetWarState,
      playerId,
      campaignState.players[playerId].name,
      mode
    );
    acknowledge(result);

    if (result.ok) {
      broadcastPacketWarState();
    }
  });

  socket.on('packet-war:leave', () => {
    leavePacketWar(packetWarState, playerId);
    broadcastPacketWarState();
  });

  socket.on('packet-war:play', (handIndex, acknowledge = () => {}) => {
    const result = playPacketWarCard(packetWarState, playerId, handIndex);
    acknowledge(result);

    if (result.ok) {
      broadcastPacketWarState();
    }
  });

  socket.on('packet-war:pass', (acknowledge = () => {}) => {
    const result = passPacketWarTurn(packetWarState, playerId);
    acknowledge(result);

    if (result.ok) {
      broadcastPacketWarState();
    }
  });

  socket.on('packet-war:save-card', (card, acknowledge = () => {}) => {
    const result = savePacketWarCard(packetWarState, card);
    acknowledge(result);

    if (result.ok) {
      broadcastPacketWarState();
    }
  });

  socket.on('packet-war:delete-card', (request, acknowledge = () => {}) => {
    const result = deletePacketWarCard(packetWarState, request);
    acknowledge(result);

    if (result.ok) {
      broadcastPacketWarState();
    }
  });

  socket.on('packet-war:rematch', (wantsRematch, acknowledge = () => {}) => {
    const result = votePacketWarRematch(packetWarState, playerId, wantsRematch);
    acknowledge(result);

    if (result.ok) {
      broadcastPacketWarState();
    }
  });

  socket.on('packet-war:story-complete', (acknowledge = () => {}) => {
    completeStoryMinigame('packet-war', playerId, acknowledge);
  });

  socket.on('packet-war:story-cancel', (acknowledge = () => {}) => {
    cancelStoryMinigame('packet-war', playerId, acknowledge);
  });

  socket.on('arcade:join', (gameId, mode, scope = 'main', callback = () => {}) => {
    const acknowledge = typeof scope === 'function' ? scope : callback;
    const sessionScope = scope === 'story' ? 'story' : 'main';

    if (gameId === 'kaptain' && sessionScope === 'story') {
      if (campaignState.activeMinigame?.id !== gameId) {
        acknowledge({ ok: false, error: 'No active Kaptain encounter.' });
        return;
      }

      mode = campaignState.sessionMode === 'singleplayer' ? 'solo' : 'versus';
    }

    const arcadePlayerId = sessionScope === 'story'
      ? resolveCampaignPlayerId(playerId)
      : playerId;

    if (sessionScope === 'story' && !playerCanUseActiveStoryMinigame(arcadePlayerId)) {
      acknowledge({
        ok: false,
        error: 'This story minigame belongs to the other player.'
      });
      return;
    }

    const sessions = sessionScope === 'story' ? storyArcadeSessions : arcadeSessions;
    const result = joinArcadeGame(
      sessions,
      gameId,
      arcadePlayerId,
      sessionScope === 'main' && gameId === 'kaptain'
        ? selectedCharacter(playerId)?.name ?? playerId
        : campaignState.players[arcadePlayerId].name,
      mode
    );
    acknowledge(result);

    if (result.ok) {
      broadcastArcadeState(gameId, sessionScope);
    }
  });

  socket.on('arcade:leave', (gameId, scope = 'main') => {
    const sessionScope = scope === 'story' ? 'story' : 'main';
    const sessions = sessionScope === 'story' ? storyArcadeSessions : arcadeSessions;
    const arcadePlayerId = sessionScope === 'story'
      ? resolveCampaignPlayerId(playerId)
      : playerId;

    leaveArcadeGame(sessions, gameId, arcadePlayerId);
    broadcastArcadeState(gameId, sessionScope);
  });

  socket.on('arcade:action', (request, acknowledge = () => {}) => {
    const sessionScope = request?.scope === 'story' ? 'story' : 'main';
    const arcadePlayerId = sessionScope === 'story'
      ? resolveCampaignPlayerId(playerId)
      : playerId;

    if (sessionScope === 'story' && !playerCanUseActiveStoryMinigame(arcadePlayerId)) {
      acknowledge({
        ok: false,
        error: 'This story minigame belongs to the other player.'
      });
      return;
    }

    const sessions = sessionScope === 'story' ? storyArcadeSessions : arcadeSessions;
    const result = performArcadeAction(
      sessions,
      request?.game,
      arcadePlayerId,
      request?.action ?? {}
    );
    acknowledge(result);

    if (result.ok) {
      broadcastArcadeState(request.game, sessionScope);
    }
  });

  socket.on('arcade:restart', (gameId, scope = 'main') => {
    if (gameId === 'kaptain') {
      return;
    }

    const sessionScope = scope === 'story' ? 'story' : 'main';
    const sessions = sessionScope === 'story' ? storyArcadeSessions : arcadeSessions;
    restartArcadeGame(sessions, gameId);
    broadcastArcadeState(gameId, sessionScope);
  });

  socket.on('arcade:rematch', (gameId, wantsRematch, scope = 'main', callback = () => {}) => {
    const acknowledge = typeof scope === 'function' ? scope : callback;
    const sessionScope = scope === 'story' ? 'story' : 'main';
    const sessions = sessionScope === 'story' ? storyArcadeSessions : arcadeSessions;
    const arcadePlayerId = sessionScope === 'story'
      ? resolveCampaignPlayerId(playerId)
      : playerId;
    const result = voteArcadeRematch(
      sessions,
      gameId,
      arcadePlayerId,
      wantsRematch
    );
    acknowledge(result);

    if (result.ok) {
      broadcastArcadeState(gameId, sessionScope);
    }
  });

  socket.on('arcade:story-complete', (gameId, outcome, callback = () => {}) => {
    const acknowledge = typeof outcome === 'function' ? outcome : callback;
    const reportedOutcome = typeof outcome === 'string' ? outcome : '';
    completeStoryMinigame(gameId, playerId, acknowledge, reportedOutcome);
  });

  socket.on('arcade:story-cancel', (gameId, acknowledge = () => {}) => {
    cancelStoryMinigame(gameId, playerId, acknowledge);
  });

  socket.on('disconnect', () => {
    releaseEditorLocks(socket.id);
    developerSessions.delete(socket.id);
    const slot = playerSlots[playerId];

    if (slot.socketId === socket.id) {
      slot.socketId = null;
      slot.connected = false;
      scheduleSlotRelease(playerId, slot.sessionToken);
    }

    leaveNetRunners(netRunnersState, playerId);
    leavePigz(pigzState, playerId);
    leaveTraceRace(traceRaceState, playerId);
    leavePacketWar(packetWarState, playerId);

    for (const gameId of Object.keys(arcadeSessions)) {
      leaveArcadeGame(arcadeSessions, gameId, playerId);
      leaveArcadeGame(storyArcadeSessions, gameId, resolveCampaignPlayerId(playerId));
      broadcastArcadeState(gameId, 'main');
      broadcastArcadeState(gameId, 'story');
    }

    if (campaignState.activeMinigame?.id === 'netrunners') {
      const campaignResult = completeActiveMinigame(campaignState, 'cancelled');

      if (campaignResult.ok) {
        io.emit('campaign:state', getCampaignSnapshot(campaignState));
      }
    }
    broadcastSessionStatus();
    io.emit('netrunners:state', getNetRunnersSnapshot(netRunnersState));
    io.emit('pigz:state', getPigzSnapshot(pigzState));
    broadcastTraceRaceState();
    broadcastPacketWarState();
  });
});

function emitDeveloperSession(socket, session) {
  socket.emit('campaign:dev-state', {
    campaign: getCampaignSnapshot(session.state),
    events: structuredClone(session.events)
  });
}

function createDeveloperEvent(type, message, state, details = {}) {
  return {
    id: randomUUID(),
    type,
    message,
    details: structuredClone(details),
    scenes: {
      p1: state.currentScene.p1,
      p2: state.currentScene.p2
    },
    createdAt: new Date().toISOString()
  };
}

function describeDeveloperAction(state, playerId, sceneId, action) {
  const playerLabel = String(playerId).toUpperCase();
  const scene = state.story?.nodes.find((node) => node.id === sceneId);

  if (action.type === 'roll-dice') {
    const result = state.pendingDice[playerId];

    return result
      ? `${playerLabel} rolled ${result.roll} for ${result.total} total and ${result.successful ? 'passed' : 'failed'} ${sceneId}.`
      : `${playerLabel} rolled at ${sceneId}.`;
  }

  if (action.type === 'choose' || action.type === 'vote') {
    const choice = scene?.choices?.find((candidate) => candidate.id === action.choiceId);
    const verb = action.type === 'vote' ? 'voted for' : 'selected';

    return `${playerLabel} ${verb} “${choice?.label ?? action.choiceId}” at ${sceneId}.`;
  }

  if (action.type === 'arrive-checkpoint') {
    const checkpointId = scene?.checkpointId ?? sceneId;
    const arrivals = state.checkpoints[checkpointId] ?? [];
    const requiredPlayers = state.sessionMode === 'singleplayer' ? 1 : 2;

    return arrivals.length >= requiredPlayers
      ? requiredPlayers === 1
        ? `${playerLabel} cleared ${checkpointId}.`
        : `${playerLabel} arrived at ${checkpointId}; both players are now synchronized.`
      : `${playerLabel} arrived at ${checkpointId} and is waiting for the other player.`;
  }

  if (action.type === 'submit-input' || action.type === 'send-message') {
    return `${playerLabel} submitted test text at ${sceneId}.`;
  }

  if (action.type === 'close-dice') {
    return `${playerLabel} resolved the dice result at ${sceneId}.`;
  }

  return `${playerLabel} used ${action.type ?? 'an action'} at ${sceneId}.`;
}

function trimDeveloperEvents(events) {
  if (events.length > 250) {
    events.splice(0, events.length - 250);
  }
}

setInterval(() => {
  const timedChoiceChanged = resolveExpiredTimedChoices(campaignState);
  const voteResolutionChanged = resolveExpiredVoteResolutions(campaignState);
  const campaignChanged = timedChoiceChanged || voteResolutionChanged;
  const netRunnersChanged = updateNetRunners(netRunnersState);

  if (campaignChanged) {
    io.emit('campaign:state', getCampaignSnapshot(campaignState));
  }

  for (const [socketId, developerSession] of developerSessions) {
    const developerTimedChoiceChanged = resolveExpiredTimedChoices(developerSession.state);
    const developerVoteChanged = resolveExpiredVoteResolutions(developerSession.state);

    if (developerTimedChoiceChanged || developerVoteChanged) {
      const developerSocket = io.sockets.sockets.get(socketId);

      if (developerSocket) {
        developerSession.events.push(createDeveloperEvent(
          'synchronization',
          developerVoteChanged
            ? 'A vote synchronization resolved.'
            : 'A timed scene advanced.',
          developerSession.state
        ));
        trimDeveloperEvents(developerSession.events);
        emitDeveloperSession(developerSocket, developerSession);
      }
    }
  }

  if (netRunnersChanged) {
    if (netRunnersState.status === 'finished') {
      for (const playerId of ['p1', 'p2']) {
        synchronizeCharacterWallet(
          playerId,
          netRunnersState.players[playerId].money
        );
      }
    }

    io.emit('netrunners:state', getNetRunnersSnapshot(netRunnersState));
  }
}, 250);

server.listen(port, host, () => {
  console.log(`Déjà Vu server listening on http://${host}:${port}`);
});

function createEmptySlot() {
  return {
    sessionToken: null,
    socketId: null,
    connected: false,
    releaseTimer: null
  };
}

function normalizeSessionToken(value) {
  const token = String(value ?? '').trim();
  return token || randomUUID();
}

function ensureAvailableSessionToken(sessionToken) {
  const activeSlot = Object.values(playerSlots).find(
    (slot) => slot.sessionToken === sessionToken && slot.connected
  );
  const hasUnassignedSlot = Object.values(playerSlots).some(
    (slot) => slot.sessionToken === null
  );

  return activeSlot && hasUnassignedSlot ? randomUUID() : sessionToken;
}

function assignPlayerSlot(sessionToken, socketId) {
  const returningPlayer = Object.entries(playerSlots).find(
    ([, slot]) => slot.sessionToken === sessionToken
  );

  if (returningPlayer) {
    const [playerId, slot] = returningPlayer;
    const previousSocketId = slot.socketId;
    clearTimeout(slot.releaseTimer);
    slot.releaseTimer = null;
    slot.socketId = socketId;
    slot.connected = true;

    if (previousSocketId && previousSocketId !== socketId) {
      io.sockets.sockets.get(previousSocketId)?.disconnect(true);
    }

    return playerId;
  }

  const availablePlayer = Object.entries(playerSlots).find(
    ([, slot]) => slot.sessionToken === null || !slot.connected
  );

  if (!availablePlayer) {
    return null;
  }

  const [playerId, slot] = availablePlayer;
  clearTimeout(slot.releaseTimer);
  slot.sessionToken = sessionToken;
  slot.socketId = socketId;
  slot.connected = true;
  slot.releaseTimer = null;
  return playerId;
}

function createSessionStatus(playerId) {
  return {
    status: 'joined',
    playerId,
    playerCount: countConnectedPlayers(),
    bothPlayersConnected: countConnectedPlayers() === 2,
    sessionToken: playerSlots[playerId].sessionToken,
    players: {
      p1: {
        connected: playerSlots.p1.connected
      },
      p2: {
        connected: playerSlots.p2.connected
      }
    }
  };
}

function broadcastSessionStatus() {
  for (const playerId of ['p1', 'p2']) {
    const slot = playerSlots[playerId];

    if (!slot.socketId) {
      continue;
    }

    io.to(slot.socketId).emit('session:status', createSessionStatus(playerId));
  }
}

function broadcastTraceRaceState() {
  for (const playerId of ['p1', 'p2']) {
    const socketId = playerSlots[playerId].socketId;

    if (socketId) {
      io.to(socketId).emit(
        'trace-race:state',
        getTraceRaceSnapshot(traceRaceState, playerId)
      );
    }
  }
}

function broadcastPacketWarState() {
  for (const playerId of ['p1', 'p2']) {
    const socketId = playerSlots[playerId].socketId;

    if (socketId) {
      io.to(socketId).emit(
        'packet-war:state',
        getPacketWarSnapshot(packetWarState, playerId)
      );
    }
  }
}

function emitAllArcadeStates(socket) {
  const playerId = socket.data.playerId;

  for (const gameId of Object.keys(arcadeSessions)) {
    socket.emit('arcade:state', {
      game: gameId,
      state: getArcadeSnapshot(arcadeSessions, gameId, playerId),
      scope: 'main'
    });
    socket.emit('arcade:state', {
      game: gameId,
      state: getArcadeSnapshot(storyArcadeSessions, gameId, resolveCampaignPlayerId(playerId)),
      scope: 'story'
    });
  }
}

function broadcastArcadeState(gameId, scope = 'main') {
  const sessions = scope === 'story' ? storyArcadeSessions : arcadeSessions;

  for (const playerId of ['p1', 'p2']) {
    const socketId = playerSlots[playerId].socketId;
    const seat = scope === 'story' ? resolveCampaignPlayerId(playerId) : playerId;
    const state = getArcadeSnapshot(sessions, gameId, seat);

    if (socketId && state) {
      io.to(socketId).emit('arcade:state', { game: gameId, state, scope });
    }
  }
}

function countConnectedPlayers() {
  return Object.values(playerSlots).filter((slot) => slot.connected).length;
}

function hasInstalledMod(modId) {
  return campaignState.installedMods.includes(modId);
}

function scheduleSlotRelease(playerId, expectedToken) {
  const slot = playerSlots[playerId];

  clearTimeout(slot.releaseTimer);
  slot.releaseTimer = setTimeout(() => {
    if (slot.connected || slot.sessionToken !== expectedToken) {
      return;
    }

    playerSlots[playerId] = createEmptySlot();
    storySelections[playerId] = null;
    storySelectionModes[playerId] = null;
    characterSelections[playerId] = null;
    releaseStorySeatClaims(playerId);
    synchronizeActiveStory();
    broadcastSessionStatus();
    broadcastLibraryState();
    broadcastCharacterLibraryState();
  }, reconnectGraceMs);
}

function createLibraryState() {
  return {
    stories: storyRepository.listStories(),
    selections: {
      ...storySelections
    },
    selectionModes: {
      ...storySelectionModes
    },
    seatClaims: {
      ...storySeatClaims
    },
    activeStoryId,
    activeStoryMode,
    activeSoloPlayerId
  };
}

function createCharacterLibraryState() {
  return {
    characters: characterRepository.listCharacters(),
    selections: {
      ...characterSelections
    }
  };
}

function broadcastCharacterLibraryState() {
  io.emit('characters:state', createCharacterLibraryState());
}

function selectedCharacter(playerId) {
  const characterId = characterSelections[playerId];
  return characterId ? characterRepository.getCharacter(characterId) : null;
}

function editorAccountName(playerId) {
  return selectedCharacter(playerId)?.name
    ?? `Player ${playerId === 'p2' ? '2' : '1'}`;
}

function releaseStorySeatClaims(connectionPlayerId) {
  for (const storyPlayerId of ['p1', 'p2']) {
    if (storySeatClaims[storyPlayerId] === connectionPlayerId) {
      storySeatClaims[storyPlayerId] = null;
    }
  }
}

function resolveCampaignPlayerId(connectionPlayerId) {
  if (activeStoryMode !== 'multiplayer') {
    return connectionPlayerId;
  }

  return ['p1', 'p2'].find(
    (storyPlayerId) => storySeatClaims[storyPlayerId] === connectionPlayerId
  ) ?? connectionPlayerId;
}

function synchronizeCharacterWallet(playerId, wallet) {
  const character = selectedCharacter(playerId);

  if (!character || character.wallet === wallet) {
    return;
  }

  characterRepository.setWallet(character.id, wallet);
  broadcastCharacterLibraryState();
}

function validateStoryCharacterReferences(story) {
  const playModes = story.playModes ?? {
    singleplayer: false,
    multiplayer: true
  };
  const mainCharacterIds = story.mainCharacterIds ?? {};
  const requiredIds = [];

  if (playModes.singleplayer) {
    requiredIds.push(mainCharacterIds.singleplayer);
  }

  if (playModes.multiplayer) {
    requiredIds.push(
      mainCharacterIds.multiplayer?.p1,
      mainCharacterIds.multiplayer?.p2
    );
  }

  for (const characterId of requiredIds) {
    const character = characterRepository.getCharacter(characterId);

    if (!characterId || character?.type !== 'playable') {
      throw new Error('Every playable role must reference an existing character.');
    }
  }

  for (const node of story.nodes ?? []) {
    if (!node.characterId) {
      continue;
    }

    const character = characterRepository.getCharacter(node.characterId);

    if (!character || character.type === 'account') {
      throw new Error('Story nodes can only reference playable characters or NPCs.');
    }

    if (node.type === 'change-character' && character.type !== 'playable') {
      throw new Error('Change Character nodes can only use story-playable characters.');
    }
  }
}

function getStoryCharacters(story) {
  return (story.characterIds ?? [])
    .map((characterId) => characterRepository.getCharacter(characterId))
    .filter(Boolean);
}

function broadcastLibraryState() {
  io.emit('library:state', createLibraryState());
}

function releaseEditorLocks(socketId) {
  for (const [storyId, lock] of storyEditLocks.entries()) {
    if (lock.socketId === socketId) {
      storyEditLocks.delete(storyId);
    }
  }
}

function synchronizeEditedStoryWithCampaign(story) {
  if (campaignState.story?.id !== story.id) {
    return;
  }

  campaignState.story = structuredClone(story);
  campaignState.updatedAt = new Date().toISOString();

  for (const participantId of ['p1', 'p2']) {
    const currentSceneId = campaignState.currentScene[participantId];

    if (currentSceneId
      && !story.nodes.some((node) => node.id === currentSceneId)) {
      campaignState.currentScene[participantId] = campaignState.sessionMode === 'singleplayer'
        ? story.singleplayerInitialSceneId
        : story.initialSceneIds[participantId];
    }
  }

  io.emit('campaign:state', getCampaignSnapshot(campaignState));
}

function synchronizeActiveStory(preferredPlayerId = null, forceReload = false) {
  const matchingSoloStoryId = storySelections.p1
    && storySelections.p1 === storySelections.p2
    && storySelectionModes.p1 === 'singleplayer'
    && storySelectionModes.p2 === 'singleplayer'
    ? storySelections.p1
    : null;
  const soloPlayerId = !matchingSoloStoryId && preferredPlayerId
    && storySelections[preferredPlayerId]
    && storySelectionModes[preferredPlayerId] === 'singleplayer'
    ? preferredPlayerId
    : !matchingSoloStoryId
      ? ['p1', 'p2'].find(
        (playerId) => storySelections[playerId]
          && storySelectionModes[playerId] === 'singleplayer'
      )
      : null;
  const soloStoryId = soloPlayerId ? storySelections[soloPlayerId] : null;
  const matchingStoryId = storySelections.p1
    && storySelections.p1 === storySelections.p2
    && storySelectionModes.p1 === 'multiplayer'
    && storySelectionModes.p2 === 'multiplayer'
    ? storySelections.p1
    : null;
  const nextStoryId = matchingSoloStoryId ?? soloStoryId ?? matchingStoryId;
  const nextMode = matchingSoloStoryId || soloStoryId
    ? 'singleplayer'
    : matchingStoryId
      ? 'multiplayer'
      : null;

  activeStoryId = nextStoryId;
  activeStoryMode = nextMode;
  activeSoloPlayerId = nextMode === 'singleplayer' ? soloPlayerId : null;

  if (!nextStoryId
    || (!forceReload
      && campaignState.story?.id === nextStoryId
      && campaignState.sessionMode === nextMode
      && campaignState.soloPlayerId === activeSoloPlayerId)) {
    return;
  }

  const story = storyRepository.getStory(nextStoryId);

  if (story) {
    resetKaptainVoyage();
    campaignState = createCampaignState(story, {
      mode: nextMode,
      soloPlayerId: activeSoloPlayerId,
      characters: getStoryCharacters(story)
    });
    initializeDeadlines(campaignState);
  }
}

function createSaveFileName(value) {
  const normalized = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\.json$/i, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  if (!normalized) {
    throw new Error('Enter a save name.');
  }

  return `${normalized}.json`;
}

function getCartridgeSaveDirectory(storyId) {
  const safeStoryId = String(storyId ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

  if (!safeStoryId) {
    throw new Error('A cartridge is required before accessing saves.');
  }

  return join(savesDirectory, safeStoryId);
}

async function listLegacyCartridgeSaves(storyId) {
  await mkdir(savesDirectory, {
    recursive: true
  });

  const fileNames = (await readdir(savesDirectory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort();
  const saves = [];

  for (const fileName of fileNames) {
    try {
      const contents = await readFile(join(savesDirectory, fileName), 'utf8');
      const document = JSON.parse(contents);
      const campaign = document.campaign ?? document;
      const savedStoryId = document.metadata?.storyId ?? campaign.story?.id;

      if (savedStoryId !== storyId) {
        continue;
      }

      saves.push({
        fileName,
        storyTitle: document.metadata?.storyTitle ?? campaign.story?.title ?? 'Unknown story',
        mode: document.metadata?.mode ?? campaign.sessionMode ?? 'multiplayer',
        savedAt: document.metadata?.savedAt ?? campaign.updatedAt ?? null
      });
    } catch {
      // Unreadable legacy files do not belong in a cartridge's save list.
    }
  }

  return saves;
}

async function readScopedOrLegacySave(storyId, fileName) {
  try {
    return await readFile(
      join(getCartridgeSaveDirectory(storyId), fileName),
      'utf8'
    );
  } catch {
    return readFile(join(savesDirectory, fileName), 'utf8');
  }
}

function synchronizeBillywigCompletionScene() {
  const activeSceneId = campaignState.activeMinigame?.sceneId ?? null;

  if (billywigCompletionSceneId !== activeSceneId) {
    billywigCompletionSceneId = activeSceneId;
    billywigFinishedPlayers.clear();
    delete billywigReportedOutcomes.p1;
    delete billywigReportedOutcomes.p2;
  }
}

function resetBillywigCompletion() {
  billywigCompletionSceneId = null;
  billywigFinishedPlayers.clear();
  delete billywigReportedOutcomes.p1;
  delete billywigReportedOutcomes.p2;
}

function synchronizePigzCompletionScene() {
  const activeSceneId = campaignState.activeMinigame?.sceneId ?? null;

  if (pigzCompletionSceneId !== activeSceneId) {
    pigzCompletionSceneId = activeSceneId;
    pigzFinishedPlayers.clear();
  }
}

function resetPigzCompletion() {
  pigzCompletionSceneId = null;
  pigzFinishedPlayers.clear();
}

function completeStoryMinigame(minigameId, playerId, acknowledge, reportedOutcome = '') {
  const storyPlayerId = resolveCampaignPlayerId(playerId);

  if (minigameId === 'kaptain') {
    if (storyArcadeSessions.kaptain.status !== 'finished') {
      acknowledge({ ok: false, error: 'Finish the voyage first.' });
      return;
    }

    // Shared story branches use the result from the first story seat.
    const perspective = campaignState.sessionMode === 'multiplayer' ? 'p1' : storyPlayerId;
    const winner = storyArcadeSessions.kaptain.winner;

    reportedOutcome = winner === 'tie' ? 'draw' : winner === perspective ? 'won' : 'lost';
  }

  if (campaignState.activeMinigame?.id !== minigameId) {
    acknowledge({
      ok: false,
      error: `No story-launched ${minigameId} round is active.`
    });
    return;
  }

  if (!playerCanUseActiveStoryMinigame(storyPlayerId)) {
    acknowledge({
      ok: false,
      error: 'This story minigame belongs to the other player.'
    });
    return;
  }

  const activeSceneId = campaignState.activeMinigame.sceneId;

  if (storyMinigameCompletionScenes[minigameId] !== activeSceneId) {
    storyMinigameCompletionScenes[minigameId] = activeSceneId;
    storyMinigameFinishedPlayers[minigameId].clear();
  }

  const finishedPlayers = storyMinigameFinishedPlayers[minigameId];
  finishedPlayers.add(storyPlayerId);

  const requiredPlayers = campaignState.sessionMode === 'singleplayer' ? 1 : 2;

  if (finishedPlayers.size < requiredPlayers) {
    acknowledge({
      ok: true,
      waitingForPartner: true
    });
    return;
  }

  const result = completeActiveMinigame(
    campaignState,
    reportedOutcome
      ? normalizeStoryOutcome(reportedOutcome)
      : resolveStoryMinigameOutcome(minigameId)
  );
  acknowledge(result);

  if (result.ok) {
    finishedPlayers.clear();
    storyMinigameCompletionScenes[minigameId] = null;
    resetCompletedStoryMinigame(minigameId);
    io.emit('campaign:state', getCampaignSnapshot(campaignState));
  }
}

function cancelStoryMinigame(minigameId, playerId, acknowledge) {
  const storyPlayerId = resolveCampaignPlayerId(playerId);

  if (campaignState.activeMinigame?.id !== minigameId) {
    acknowledge({
      ok: false,
      error: `No story-launched ${minigameId} round is active.`
    });
    return;
  }


  if (!playerCanUseActiveStoryMinigame(storyPlayerId)) {
    acknowledge({
      ok: false,
      error: 'This story minigame belongs to the other player.'
    });
    return;
  }

  const result = completeActiveMinigame(campaignState, 'cancelled');
  acknowledge(result);

  if (result.ok) {
    storyMinigameFinishedPlayers[minigameId].clear();
    storyMinigameCompletionScenes[minigameId] = null;
    resetCompletedStoryMinigame(minigameId);
    io.emit('campaign:state', getCampaignSnapshot(campaignState));
  }
}

function playerCanUseActiveStoryMinigame(playerId) {
  if (campaignState.sessionMode === 'multiplayer') {
    return true;
  }

  return campaignState.activeMinigame?.ownerPlayerId === playerId
    || campaignState.activeMinigame?.perspectivePlayerId === playerId;
}

function normalizeStoryOutcome(outcome) {
  if (['tie', 'draw'].includes(outcome)) {
    return 'draw';
  }

  if (['win', 'won', 'perfect', 'six-card'].includes(outcome)) {
    return 'won';
  }

  return 'lost';
}

function resolveStoryMinigameOutcome(minigameId) {
  const perspectivePlayerId = campaignState.activeMinigame?.perspectivePlayerId ?? 'p1';
  let winner = null;

  if (minigameId === 'netrunners') {
    return netRunnersState.players[perspectivePlayerId].colorBet === netRunnersState.winner
      ? 'won'
      : 'lost';
  }

  if (minigameId === 'pigz') {
    winner = pigzState.winner;
  } else if (minigameId === 'trace-race') {
    winner = traceRaceState.winner;
  } else if (minigameId === 'packet-war') {
    winner = packetWarState.winner;
  } else {
    winner = storyArcadeSessions[minigameId]?.winner ?? null;
  }

  if (winner === 'tie') {
    return 'draw';
  }

  if (winner === perspectivePlayerId || winner === 'players') {
    return 'won';
  }

  return 'lost';
}

// A cartridge reload starts a fresh voyage even at the same minigame node.
function resetKaptainVoyage() {
  if (campaignState.activeMinigame?.id === 'kaptain') {
    storyMinigameFinishedPlayers.kaptain.clear();
    storyMinigameCompletionScenes.kaptain = null;
    resetCompletedStoryMinigame('kaptain');
  }
}

function resetCompletedStoryMinigame(minigameId) {
  for (const participantId of ['p1', 'p2']) {
    if (minigameId === 'netrunners') {
      leaveNetRunners(netRunnersState, participantId);
    } else if (minigameId === 'pigz') {
      leavePigz(pigzState, participantId);
    } else if (minigameId === 'trace-race') {
      leaveTraceRace(traceRaceState, participantId);
    } else if (minigameId === 'packet-war') {
      leavePacketWar(packetWarState, participantId);
    } else if (storyArcadeSessions[minigameId]) {
      leaveArcadeGame(storyArcadeSessions, minigameId, participantId);
    }
  }

  if (minigameId === 'netrunners') {
    io.emit('netrunners:state', getNetRunnersSnapshot(netRunnersState));
  } else if (minigameId === 'pigz') {
    io.emit('pigz:state', getPigzSnapshot(pigzState));
  } else if (minigameId === 'trace-race') {
    broadcastTraceRaceState();
  } else if (minigameId === 'packet-war') {
    broadcastPacketWarState();
  } else if (storyArcadeSessions[minigameId]) {
    broadcastArcadeState(minigameId, 'story');
  }
}
