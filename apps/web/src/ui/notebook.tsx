import { CHAPTERS } from "./chapters";
import { LEAVES_BY_CHAPTER, Plant } from "./plant";

/**
 * Choose a time of life: the room takes its colour, the plant grows and an invented Page is shown. Plain radio
 * buttons on a pane of glass, so it needs no script. They come first for whoever reads the page in order, and lie on
 * the table under the plant for whoever looks at it.
 */
export function Notebook() {
  return (
    <>
      <fieldset className="notebook">
        <legend>Choose a time of life</legend>
        <div className="times">
          {CHAPTERS.map((chapter) => (
            <label key={chapter.id} data-dot={chapter.id}>
              <input type="radio" name="chapter" value={chapter.id} defaultChecked={chapter.id === "rise"} />
              <span>{chapter.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Plant />
      <div className="leaves">
        {CHAPTERS.map((chapter, i) => (
          <article key={chapter.id} data-chapter={chapter.id} className="leaf">
            <p className="date">{`Leaf ${LEAVES_BY_CHAPTER[i]}. ${chapter.date}`}</p>
            <h2>{chapter.title}</h2>
            <p className="entry">{chapter.body}</p>
            <p className="next"><strong>Next step</strong> {chapter.next}</p>
            <p className="ages">{chapter.label}, {chapter.ages.toLowerCase()}. An invented Page. Each Page she writes adds a leaf.</p>
          </article>
        ))}
      </div>
    </>
  );
}
