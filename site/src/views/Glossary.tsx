import { useEffect, useMemo, useState } from "react";
import { GROUPS, TERMS, byId, searchTerms } from "../glossary/terms";
import "./glossary.css";

/** #/about/words, optionally #/about/words/<id> to open on one term */
export function Glossary({ focus }: { focus?: string }) {
  const [q, setQ] = useState("");
  const hits = useMemo(() => searchTerms(q), [q]);
  useEffect(() => {
    if (focus && byId[focus]) document.getElementById(`w-${focus}`)?.scrollIntoView?.({ block: "center" });
    else window.scrollTo?.(0, 0);
  }, [focus]);
  const groups = q.trim() ? [null] : GROUPS;
  return (
    <section className="gloss">
      <h1 className="ev">F1 in plain words <span>{TERMS.length} words you'll hear on TV and see on this site, without the jargon</span></h1>
      <div className="gl-bar">
        <input type="search" className="gl-q" placeholder="Search, e.g. undercut" aria-label="Search the words" value={q} onChange={(e) => setQ(e.target.value)} />
        {!q.trim() && <nav aria-label="Groups" className="gl-jump">{GROUPS.map((g) => <a key={g} href={`#/about/words/${TERMS.find((t) => t.group === g)!.id}`}>{g}</a>)}</nav>}
      </div>
      {hits.length === 0 && <p className="gl-none">Nothing matches "{q}". Try a shorter word.</p>}
      {groups.map((g) => {
        const list = g ? hits.filter((t) => t.group === g) : hits;
        if (!list.length) return null;
        return (
          <div key={g ?? "hits"} className="gl-group">
            {g && <h2>{g}</h2>}
            <dl className="gl-list">
              {list.map((t) => (
                <div key={t.id} id={`w-${t.id}`} className={`panel gl-item${focus === t.id ? " on" : ""}`}>
                  <dt>{t.term}{t.also && <small>{t.also.join(" · ")}</small>}</dt>
                  <dd>
                    <p>{t.short}</p>
                    {t.long && <p className="gl-long">{t.long}</p>}
                    {t.see && <p className="gl-see">See also {t.see.map((s, i) => <span key={s}>{i ? ", " : ""}<a href={`#/about/words/${s}`}>{byId[s]?.term ?? s}</a></span>)}</p>}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        );
      })}
      <p className="gl-back"><a href="#/about">How we check our numbers</a></p>
    </section>
  );
}

/** the way in from the About page */
export function GlossaryLink() {
  return (
    <a className="panel gl-in" href="#/about/words">
      <span><b>New to F1?</b> {TERMS.length} words in plain English: undercut, safety car, tyre wear and more.</span>
      <span aria-hidden="true">→</span>
    </a>
  );
}
