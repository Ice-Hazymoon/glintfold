import { BookOpen, ChevronDown } from "lucide-react";
import { lang, rememberLanguage } from "./i18n";
import site from "./site.json";
import css from "./Guide.module.css";

export function Guide() {
  const copy = site[lang];
  return (
    <details className={css.guide}>
      <summary>
        <BookOpen size={14} />
        {copy.guide}
        <ChevronDown size={14} />
      </summary>
      <h2>{copy.heading}</h2>
      <ol>
        {copy.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      {copy.faq.map(([question, answer]) => (
        <details key={question}>
          <summary>
            {question}
            <ChevronDown size={14} />
          </summary>
          <p>{answer}</p>
        </details>
      ))}
      <nav>
        {Object.entries(site).map(([code, entry]) => (
          <a
            key={code}
            lang={entry.language}
            hrefLang={entry.language}
            onClick={() => rememberLanguage(code)}
            href={"/" + code + "/"}
            aria-current={code === lang ? "page" : undefined}
          >
            {entry.label}
          </a>
        ))}
        <a href="https://github.com/Ice-Hazymoon/glintfold" target="_blank" rel="noopener noreferrer">
          {copy.source} ↗
        </a>
      </nav>
    </details>
  );
}
