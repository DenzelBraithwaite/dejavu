<script lang="ts">
  import type { StoryNode } from '../../stores/library';
  import { createRichTextSegments, richTextSegmentStyle } from '../../story/richText';

  export let node: StoryNode;
  export let speaker: string;
  export let portrait: string;
  export let position: { x: number; y: number };

  $: segments = node.type === 'input'
    ? createRichTextSegments(node.prompt ?? '', node.promptFormats)
    : createRichTextSegments(node.text ?? '', node.textFormats);
  $: actionLabels = {
    dialogue: node.continueLabel?.trim() || 'Continue',
    image: node.continueLabel?.trim() || 'Continue',
    input: 'Submit',
    conversation: 'Send',
    'dice-check': `Prepare D${node.die} roll`,
    minigame: `Launch ${node.minigameId}`
  } as Record<string, string>;
  $: buttons = node.choices?.map((choice) => ({
    label: node.type === 'vote' ? `Vote: ${choice.label}` : choice.label,
    hover: choice.hoverText,
    disabled: choice.disabled
  })) ?? (actionLabels[node.type] ? [{
    label: actionLabels[node.type],
    hover: node.hoverText,
    disabled: node.timed
  }] : []);
</script>

<section aria-label="Live terminal preview">
  <header>Terminal preview</header>
  {#if speaker || portrait}
    <div class="identity">
      {#if portrait}
        <img src={portrait} alt="" style:object-position="{position.x}% {position.y}%">
      {/if}
      {speaker}
    </div>
  {/if}
  {#if node.type === 'image' && node.src}
    <img class="art" src={node.src} alt={node.logText ?? ''}
      style:border-color={node.imageBorderColor}
      style:object-position="{node.imagePositionX ?? 50}% {node.imagePositionY ?? 50}%">
  {/if}
  <div class="message">
    {#each segments as segment}<span style={richTextSegmentStyle(segment)}>{segment.text}</span>{/each}
  </div>
  {#if node.type === 'input' || node.type === 'conversation'}
    <small>{node.placeholder || 'Type your response…'}</small>
  {/if}
  {#each buttons as button}
    <div class="sample" class:inactive={button.disabled} class:interactive={node.hoverEffectsEnabled && !button.disabled}
      style:--hover-bg={node.hoverBackgroundColor ?? '#02fbfb'}
      style:--hover-ink={node.hoverTextColor ?? '#07111d'}>
      <span>{button.label}</span>
      <span>{button.hover?.trim() || button.label}</span>
    </div>
  {/each}
  {#if node.timed && node.showCountdown !== false}
    <small>Automatic selection in {Math.ceil((node.durationMs ?? 0) / 1000)}s</small>
  {/if}
</section>

<style lang="scss">
  section {
    display: grid;
    gap: 14px;
    padding: 16px;
    background: #060e19;
    border: 1px solid #30517b;
    border-top: 2px solid #498bd3;
    border-radius: 6px;
    color: #95efff;
    font: 0.9rem/1.65 "Space Mono", monospace;
    overflow-wrap: anywhere;
  }

  header {
    color: #a8bbd5;
    text-transform: uppercase;
    font-size: 0.7rem;
    letter-spacing: 1px;
  }

  .identity {
    display: flex;
    gap: 12px;
    align-items: center;
    color: #80bdff;
  }

  img {
    width: 54px;
    height: 54px;
    object-fit: cover;
  }

  .art {
    width: 100%;
    height: auto;
    aspect-ratio: 16 / 9;
    border: 1px solid #1472bf;
  }

  .message {
    white-space: pre-wrap;
  }

  small {
    color: #facc65;
  }

  .sample {
    background: #132f47;
    border: 1px solid #3985bd;
    padding: 9px;
    text-align: center;
    border-radius: 4px;

    &.inactive {
      opacity: 0.55;
    }

    span:last-child {
      display: none;
    }

    &.interactive:hover {
      background: var(--hover-bg);
      color: var(--hover-ink);

      span:first-child {
        display: none;
      }

      span:last-child {
        display: inline;
      }
    }
  }
</style>
