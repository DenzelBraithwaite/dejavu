<script lang="ts">
  import { Pencil } from 'lucide-svelte';
  import type { StoryNode } from '../../stores/library';

  export let node: StoryNode;
</script>

{#if ['dialogue', 'image'].includes(node.type)}
  <label>
    Button text
    <span>
      <input bind:value={node.continueLabel} maxlength="60" placeholder="Continue">
      <Pencil size={15} />
    </span>
  </label>
  {#if node.timed}
    <small>Automatic advance after {node.durationMs ?? 0} ms</small>
  {/if}
{:else if node.choices}
  {#each node.choices as choice, index}
    <label>
      Option {index + 1}{choice.disabled ? ' · Disabled' : ''}
      <span>
        <input bind:value={choice.label} placeholder="Option {index + 1}">
        <Pencil size={15} />
      </span>
    </label>
  {/each}
{/if}

<style lang="scss">
  label {
    display: grid;
    gap: 7px;
    color: #b0c3db;
    font-size: 0.8rem;
  }

  span {
    display: grid;
    align-items: center;
    grid-template-columns: minmax(0, 1fr) 18px;
    padding: 0 12px;
    background: #12333b;
    border: 1px solid #398d93;
    border-radius: 6px;
    color: #86efe5;

    &:focus-within {
      border-color: #86efe5;
    }
  }

  input {
    min-width: 0;
    padding: 12px 0;
    color: inherit;
    font: inherit;
    font-size: 0.93rem;
    background: transparent;
    border: 0;

    &::placeholder {
      color: #a7d5d7;
    }
  }
</style>
