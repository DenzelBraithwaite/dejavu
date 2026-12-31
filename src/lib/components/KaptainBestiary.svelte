<script lang="ts">
  type Entry = {
    name: string;
    sighting: string;
    fieldNotes: string;
  };

  export let sections: { title: string; entries: Entry[] }[];

  let chapter = 0;

  function selectChapter(index: number): void {
    chapter = index;
  }
</script>

<section aria-label="Captain’s Bestiary">
  <nav aria-label="Bestiary chapters">
    {#each sections as section, index}
      <button title={section.title} aria-pressed={chapter === index} on:click={() => selectChapter(index)}>
        {index === 3 ? 'Bosses' : 'Ch. ' + (index + 1)}
      </button>
    {/each}
  </nav>
  <h3>{sections[chapter].title}</h3>
  {#each sections[chapter].entries as entry}
    <article>
      <strong>{entry.name}</strong>
      <p>{entry.sighting}</p>
      <div>{entry.fieldNotes}</div>
    </article>
  {/each}
</section>

<style>
  section {
    margin-block: 12px;
    padding: 16px;
    background: #0a1226;
    border: 1px solid #41496c;
    border-radius: 8px;
  }

  nav {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  button {
    padding: 8px 12px;
    color: #d4e4f7;
    background: #1b1c38;
    border: 1px solid #67588f;
    border-radius: 5px;
    font: inherit;
    cursor: pointer;
  }

  button:hover, button[aria-pressed='true'] {
    color: #9effec;
    background: #144045;
    border-color: #50c8c0;
  }

  h3 {
    margin: 18px 0 8px;
    color: #dbbfff;
  }

  article {
    padding-block: 12px;
    border-top: 1px solid #333556;
  }

  strong {
    color: #ffda98;
  }

  p {
    margin: 4px 0;
    font-style: italic;
    color: #a7b7d1;
  }
</style>
