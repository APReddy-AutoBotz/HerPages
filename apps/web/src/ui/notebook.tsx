import { CHAPTERS } from "./chapters";

/** A notebook with one tab for each chapter of life. Plain radio buttons, so it needs no script. */
export function Notebook() {
  return (
    <fieldset className="notebook">
      <legend>Turn to a chapter</legend>
      <div className="tabs">
        {CHAPTERS.map((chapter) => (
          <label key={chapter.id} data-chapter={chapter.id}>
            <input type="radio" name="chapter" value={chapter.id} defaultChecked={chapter.id === "momentum"} />
            <span>{chapter.label}</span>
          </label>
        ))}
      </div>
      <div className="leaves">
        {CHAPTERS.map((chapter) => (
          <article key={chapter.id} data-chapter={chapter.id} className="leaf">
            <p className="date">{chapter.date}</p>
            <h2>{chapter.title}</h2>
            <p className="entry">{chapter.body}</p>
            <p className="next"><strong>Next step</strong> {chapter.next}</p>
            <p className="ages">{chapter.label}, {chapter.ages.toLowerCase()}. An invented Page.</p>
          </article>
        ))}
      </div>
    </fieldset>
  );
}
