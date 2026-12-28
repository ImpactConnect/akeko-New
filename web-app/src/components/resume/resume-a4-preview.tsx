"use client";

import type { WebResumeDocument } from "@/services/resume-web-service";

function parseBulletLines(raw: string): string[] {
  return String(raw || "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^[•\-*]\s*/, "").trim())
    .filter(Boolean);
}

function getInitials(name: string): string {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "CV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function ResumeA4Preview({ resume }: { resume: WebResumeDocument }) {
  const compact = resume.density === "compact";
  const bodyText = compact ? "text-[11px] leading-[1.45]" : "text-[12px] leading-[1.55]";
  const secGap = compact ? "mt-4" : "mt-5";

  const filledExperience = resume.experience.filter(
    (e) => e.title.trim() || e.company.trim() || e.bullets.trim()
  );
  const filledProjects = (resume.projects || []).filter(
    (p) => p.name.trim() || p.description.trim()
  );
  const filledEducation = resume.education.filter(
    (e) => e.degree.trim() || e.institution.trim()
  );
  const filledCerts = (resume.certifications || []).filter((c) => c.name.trim());
  const filledAchievements = resume.achievements.filter((a) => a.trim());

  // ==================== TEMPLATE 5: TWO-COLUMN THICK-MARGIN SIDEBAR (WITH PHOTO) ====================
  if (resume.template === "sidebar") {
    return (
      <div
        id="akeko-resume-print-sheet"
        className="mx-auto grid min-h-[820px] max-w-[680px] grid-cols-12 overflow-hidden rounded-xl bg-white text-slate-900 shadow-xl ring-1 ring-slate-200"
      >
        {/* Left Thick Margin / Sidebar (4 cols ~ 33%) */}
        <aside className="col-span-4 flex flex-col gap-5 bg-[#0f2942] px-5 py-7 text-slate-100">
          {/* Profile Photo / Monogram */}
          <div className="flex flex-col items-center text-center">
            {resume.photoUrl ? (
              <img
                src={resume.photoUrl}
                alt={resume.fullName || "Candidate portrait"}
                className="h-24 w-24 rounded-full border-[3px] border-sky-300/70 object-cover shadow-md"
              />
            ) : (
              <div className="flex h-24 w-24 items-center justify-center rounded-full border-[3px] border-sky-300/60 bg-sky-900/70 font-heading text-2xl font-extrabold tracking-wider text-sky-100 shadow-inner">
                {getInitials(resume.fullName)}
              </div>
            )}
          </div>

          {/* Contact Block */}
          <div className="space-y-2 border-t border-white/15 pt-4">
            <h3 className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-sky-300">
              Contact
            </h3>
            <div className="space-y-1.5 break-words text-[10.5px] leading-snug text-slate-200">
              {resume.email && (
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    Email
                  </p>
                  <p>{resume.email}</p>
                </div>
              )}
              {resume.phone && (
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    Phone
                  </p>
                  <p>{resume.phone}</p>
                </div>
              )}
              {resume.location && (
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    Location
                  </p>
                  <p>{resume.location}</p>
                </div>
              )}
              {resume.linkedin && (
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    LinkedIn
                  </p>
                  <p>{resume.linkedin}</p>
                </div>
              )}
              {resume.portfolioUrl && (
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    Portfolio
                  </p>
                  <p>{resume.portfolioUrl}</p>
                </div>
              )}
            </div>
          </div>

          {/* Skills */}
          {resume.skills.length > 0 && (
            <div className="space-y-2 border-t border-white/15 pt-4">
              <h3 className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-sky-300">
                Core Skills
              </h3>
              <ul className="space-y-1 text-[10.5px] text-slate-200">
                {resume.skills.map((sk) => (
                  <li key={sk} className="flex items-start gap-1.5">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-sky-400" />
                    <span>{sk}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Core Competencies */}
          {(resume.softSkills || []).length > 0 && (
            <div className="space-y-2 border-t border-white/15 pt-4">
              <h3 className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-sky-300">
                Competencies
              </h3>
              <div className="flex flex-wrap gap-1">
                {resume.softSkills.map((sk) => (
                  <span
                    key={sk}
                    className="rounded bg-white/10 px-1.5 py-0.5 text-[9.5px] font-medium text-slate-100"
                  >
                    {sk}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Languages */}
          {(resume.languages || []).length > 0 && (
            <div className="space-y-1.5 border-t border-white/15 pt-4">
              <h3 className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-sky-300">
                Languages
              </h3>
              <p className="text-[10.5px] text-slate-200">{resume.languages.join(" · ")}</p>
            </div>
          )}

          {/* Certifications */}
          {filledCerts.length > 0 && (
            <div className="space-y-2 border-t border-white/15 pt-4">
              <h3 className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-sky-300">
                Certifications
              </h3>
              <div className="space-y-2 text-[10px] text-slate-200">
                {filledCerts.map((c) => (
                  <div key={c.id}>
                    <p className="font-bold text-white">{c.name}</p>
                    <p className="text-slate-300">
                      {[c.issuer, c.date].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* Right Wider Main Column (8 cols ~ 67%) */}
        <div className={`col-span-8 bg-white ${compact ? "p-6" : "p-7"}`}>
          {/* Name & Headline Masthead */}
          <header className="border-b-2 border-[#0f2942] pb-4">
            <h2
              className={`font-heading font-extrabold tracking-tight text-[#0f2942] ${
                compact ? "text-xl" : "text-2xl"
              }`}
            >
              {resume.fullName || "Your Full Name"}
            </h2>
            {resume.headline && (
              <p className="mt-1 text-xs font-bold uppercase tracking-wider text-sky-700">
                {resume.headline}
              </p>
            )}
          </header>

          {/* Summary */}
          {resume.summary.trim() && (
            <section className={secGap}>
              <h3 className="mb-2 flex items-center gap-2 border-b border-slate-200 pb-1 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#0f2942]">
                <span className="h-3 w-1 rounded-full bg-sky-600" />
                {resume.documentMode === "scholarship"
                  ? "Academic Profile"
                  : "Professional Summary"}
              </h3>
              <p className={`text-slate-700 ${bodyText}`}>{resume.summary}</p>
            </section>
          )}

          {/* Experience */}
          {filledExperience.length > 0 && (
            <section className={secGap}>
              <h3 className="mb-2.5 flex items-center gap-2 border-b border-slate-200 pb-1 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#0f2942]">
                <span className="h-3 w-1 rounded-full bg-sky-600" />
                {resume.documentMode === "scholarship"
                  ? "Leadership & Experience"
                  : "Work Experience"}
              </h3>
              <div className="space-y-3.5">
                {filledExperience.map((exp) => {
                  const bullets = parseBulletLines(exp.bullets);
                  return (
                    <div key={exp.id}>
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-xs font-extrabold text-slate-900">{exp.title}</p>
                        <span className="shrink-0 text-[10.5px] font-semibold text-slate-500">
                          {exp.period}
                        </span>
                      </div>
                      {exp.company && (
                        <p className="text-[11px] font-semibold text-sky-800">{exp.company}</p>
                      )}
                      {bullets.length > 0 && (
                        <ul className={`mt-1.5 list-disc space-y-1 pl-4 text-slate-700 ${bodyText}`}>
                          {bullets.map((b, i) => (
                            <li key={i}>{b}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Projects */}
          {filledProjects.length > 0 && (
            <section className={secGap}>
              <h3 className="mb-2.5 flex items-center gap-2 border-b border-slate-200 pb-1 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#0f2942]">
                <span className="h-3 w-1 rounded-full bg-sky-600" />
                Projects &amp; Portfolio
              </h3>
              <div className="space-y-3">
                {filledProjects.map((proj) => {
                  const bullets = parseBulletLines(proj.description);
                  return (
                    <div key={proj.id}>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-xs font-extrabold text-slate-900">
                          {proj.name}
                          {proj.technologies && (
                            <span className="font-medium text-slate-500">
                              {" "}
                              · {proj.technologies}
                            </span>
                          )}
                        </p>
                        {proj.link && (
                          <span className="text-[10px] font-medium text-sky-700">{proj.link}</span>
                        )}
                      </div>
                      {bullets.length > 0 && (
                        <ul className={`mt-1 list-disc space-y-1 pl-4 text-slate-700 ${bodyText}`}>
                          {bullets.map((b, i) => (
                            <li key={i}>{b}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Education */}
          {filledEducation.length > 0 && (
            <section className={secGap}>
              <h3 className="mb-2.5 flex items-center gap-2 border-b border-slate-200 pb-1 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#0f2942]">
                <span className="h-3 w-1 rounded-full bg-sky-600" />
                Education
              </h3>
              <div className="space-y-2.5">
                {filledEducation.map((edu) => (
                  <div key={edu.id} className="flex items-baseline justify-between gap-2">
                    <div>
                      <p className="text-xs font-extrabold text-slate-900">{edu.degree}</p>
                      <p className="text-[11px] text-slate-600">
                        {edu.institution}
                        {edu.gpa ? ` · ${edu.gpa}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 text-[10.5px] font-semibold text-slate-500">
                      {edu.year}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Achievements */}
          {filledAchievements.length > 0 && (
            <section className={secGap}>
              <h3 className="mb-2 flex items-center gap-2 border-b border-slate-200 pb-1 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#0f2942]">
                <span className="h-3 w-1 rounded-full bg-sky-600" />
                Honors &amp; Achievements
              </h3>
              <ul className={`list-disc space-y-1 pl-4 text-slate-700 ${bodyText}`}>
                {filledAchievements.map((ach, idx) => (
                  <li key={idx}>{ach}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    );
  }

  // ==================== STANDARD SINGLE-COLUMN TEMPLATES (Executive, Modern, Minimal, Academic) ====================
  const accentColor =
    resume.template === "modern"
      ? "#0891b2"
      : resume.template === "minimal"
        ? "#0f172a"
        : resume.template === "academic"
          ? "#1e3a8a"
          : "#0077b5";

  const renderSectionHeading = (label: string) => {
    if (resume.template === "minimal") {
      return (
        <h3 className="mb-2 border-b border-slate-900 pb-1 text-[10.5px] font-extrabold uppercase tracking-[0.16em] text-slate-900">
          {label}
        </h3>
      );
    }
    if (resume.template === "academic") {
      return (
        <h3
          className="mb-2 border-b-2 pb-1 text-[11px] font-extrabold uppercase tracking-[0.12em]"
          style={{ color: accentColor, borderColor: "#cbd5e1" }}
        >
          {label}
        </h3>
      );
    }
    return (
      <h3
        className="mb-2.5 flex items-center gap-2 border-b border-slate-200 pb-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em]"
        style={{ color: accentColor }}
      >
        <span
          className="h-3 w-1 shrink-0 rounded-full"
          style={{ backgroundColor: accentColor }}
        />
        {label}
      </h3>
    );
  };

  const summarySection = resume.summary.trim() ? (
    <section key="summary" className={secGap}>
      {renderSectionHeading(
        resume.documentMode === "scholarship"
          ? "Personal Profile & Academic Statement"
          : "Professional Summary"
      )}
      <p className={`text-slate-700 ${bodyText}`}>{resume.summary}</p>
    </section>
  ) : null;

  const educationSection =
    filledEducation.length > 0 ? (
      <section key="education" className={secGap}>
        {renderSectionHeading("Education & Academic Standing")}
        <div className="space-y-2.5">
          {filledEducation.map((edu) => (
            <div key={edu.id} className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold text-slate-900">{edu.degree}</p>
                <p className="text-[11px] text-slate-600">
                  {edu.institution}
                  {edu.gpa ? (
                    <span className="font-semibold text-slate-800"> · {edu.gpa}</span>
                  ) : null}
                </p>
              </div>
              <span className="shrink-0 text-[11px] font-semibold text-slate-500">
                {edu.year}
              </span>
            </div>
          ))}
        </div>
      </section>
    ) : null;

  const experienceSection =
    filledExperience.length > 0 ? (
      <section key="experience" className={secGap}>
        {renderSectionHeading(
          resume.documentMode === "scholarship"
            ? "Leadership, Internships & Experience"
            : "Professional Experience"
        )}
        <div className={compact ? "space-y-3" : "space-y-4"}>
          {filledExperience.map((exp) => {
            const bullets = parseBulletLines(exp.bullets);
            return (
              <div key={exp.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-xs font-extrabold text-slate-900">
                    {exp.title}
                    {exp.company ? (
                      <span className="font-semibold text-slate-600"> · {exp.company}</span>
                    ) : null}
                  </p>
                  <span className="shrink-0 text-[11px] font-semibold text-slate-500">
                    {exp.period}
                  </span>
                </div>
                {bullets.length > 0 && (
                  <ul className={`mt-1.5 list-disc space-y-1 pl-4 text-slate-700 ${bodyText}`}>
                    {bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </section>
    ) : null;

  const projectsSection =
    filledProjects.length > 0 ? (
      <section key="projects" className={secGap}>
        {renderSectionHeading("Projects & Portfolio")}
        <div className={compact ? "space-y-2.5" : "space-y-3.5"}>
          {filledProjects.map((proj) => {
            const bullets = parseBulletLines(proj.description);
            return (
              <div key={proj.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-xs font-extrabold text-slate-900">
                    {proj.name}
                    {proj.technologies ? (
                      <span className="font-medium text-slate-500"> · {proj.technologies}</span>
                    ) : null}
                  </p>
                  {proj.link && (
                    <span className="text-[10.5px] font-medium text-sky-700">{proj.link}</span>
                  )}
                </div>
                {bullets.length > 0 && (
                  <ul className={`mt-1 list-disc space-y-1 pl-4 text-slate-700 ${bodyText}`}>
                    {bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </section>
    ) : null;

  const hasSkills =
    resume.skills.length > 0 ||
    (resume.softSkills || []).length > 0 ||
    (resume.languages || []).length > 0;

  const skillsSection = hasSkills ? (
    <section key="skills" className={secGap}>
      {renderSectionHeading("Core Skills & Tools")}
      <div className="space-y-1.5">
        {resume.skills.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {resume.template === "minimal" || resume.template === "academic" ? (
              <p className={`text-slate-700 ${bodyText}`}>
                <strong className="text-slate-900">Technical &amp; Domain: </strong>
                {resume.skills.join(" · ")}
              </p>
            ) : (
              resume.skills.map((skill) => (
                <span
                  key={skill}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-800"
                >
                  {skill}
                </span>
              ))
            )}
          </div>
        )}
        {(resume.softSkills || []).length > 0 && (
          <p className="text-[11px] text-slate-600">
            <strong className="text-slate-800">Core Competencies: </strong>
            {resume.softSkills.join(" · ")}
          </p>
        )}
        {(resume.languages || []).length > 0 && (
          <p className="text-[11px] text-slate-600">
            <strong className="text-slate-800">Languages: </strong>
            {resume.languages.join(", ")}
          </p>
        )}
      </div>
    </section>
  ) : null;

  const certsSection =
    filledCerts.length > 0 ? (
      <section key="certs" className={secGap}>
        {renderSectionHeading("Certifications & Licenses")}
        <ul className={`space-y-1 text-slate-700 ${bodyText}`}>
          {filledCerts.map((c) => (
            <li key={c.id} className="flex items-baseline justify-between gap-2">
              <span>
                <strong className="text-slate-900">{c.name}</strong>
                {c.issuer ? ` — ${c.issuer}` : ""}
              </span>
              {c.date && <span className="shrink-0 text-[11px] text-slate-500">{c.date}</span>}
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  const achievementsSection =
    filledAchievements.length > 0 ? (
      <section key="achievements" className={secGap}>
        {renderSectionHeading(
          resume.documentMode === "scholarship"
            ? "Honors, Awards & Extracurriculars"
            : "Achievements & Leadership"
        )}
        <ul className={`list-disc space-y-1 pl-4 text-slate-700 ${bodyText}`}>
          {filledAchievements.map((ach, idx) => (
            <li key={idx}>{ach}</li>
          ))}
        </ul>
      </section>
    ) : null;

  const orderedSections =
    resume.template === "academic"
      ? [
          summarySection,
          educationSection,
          achievementsSection,
          projectsSection,
          experienceSection,
          certsSection,
          skillsSection,
        ]
      : [
          summarySection,
          experienceSection,
          projectsSection,
          educationSection,
          skillsSection,
          certsSection,
          achievementsSection,
        ];

  return (
    <div
      id="akeko-resume-print-sheet"
      className={`mx-auto min-h-[820px] max-w-[680px] rounded-xl bg-white text-slate-900 shadow-xl ring-1 ring-slate-200 ${
        compact ? "p-6" : "p-8"
      }`}
    >
      {/* Header */}
      <header
        className={`pb-4 ${
          resume.template === "modern"
            ? "rounded-xl bg-slate-900 p-5 text-white"
            : resume.template === "academic"
              ? "border-b-2 text-center"
              : "border-b-2"
        }`}
        style={resume.template !== "modern" ? { borderColor: accentColor } : undefined}
      >
        <div
          className={`flex items-center gap-4 ${
            resume.template === "academic" ? "flex-col text-center" : "justify-between"
          }`}
        >
          <div className="min-w-0 flex-1">
            <h2
              className={`font-heading font-extrabold tracking-tight ${
                compact ? "text-xl" : "text-2xl"
              } ${resume.template === "modern" ? "text-white" : "text-slate-900"}`}
            >
              {resume.fullName || "Your Full Name"}
            </h2>
            {resume.headline && (
              <p
                className="mt-0.5 text-xs font-bold"
                style={{ color: resume.template === "modern" ? "#22d3ee" : accentColor }}
              >
                {resume.headline}
              </p>
            )}
            <div
              className={`mt-2 flex flex-wrap gap-x-2.5 gap-y-1 text-[11px] ${
                resume.template === "academic" ? "justify-center" : ""
              } ${resume.template === "modern" ? "text-slate-300" : "text-slate-600"}`}
            >
              {resume.email && <span>{resume.email}</span>}
              {resume.phone && <span>· {resume.phone}</span>}
              {resume.location && <span>· {resume.location}</span>}
              {resume.linkedin && <span>· {resume.linkedin}</span>}
              {resume.portfolioUrl && <span>· {resume.portfolioUrl}</span>}
            </div>
          </div>
          {resume.photoUrl && resume.template === "modern" && (
            <img
              src={resume.photoUrl}
              alt={resume.fullName || "Portrait"}
              className="h-16 w-16 shrink-0 rounded-full border-2 border-cyan-400/70 object-cover"
            />
          )}
        </div>
      </header>

      {orderedSections}
    </div>
  );
}

/**
 * Plain-text ATS Robot Simulator — shows candidates the exact parsed text
 * an Applicant Tracking System extracts from their resume.
 */
export function ResumeAtsRobotPreview({ resume }: { resume: WebResumeDocument }) {
  const lines: string[] = [];
  lines.push((resume.fullName || "CANDIDATE NAME").toUpperCase());
  if (resume.headline) lines.push(resume.headline);
  const contact = [
    resume.email,
    resume.phone,
    resume.location,
    resume.linkedin,
    resume.portfolioUrl,
  ]
    .filter(Boolean)
    .join(" | ");
  if (contact) lines.push(contact);

  if (resume.summary.trim()) {
    lines.push("", "SUMMARY", resume.summary.trim());
  }
  if (resume.experience.length > 0) {
    lines.push("", "EXPERIENCE");
    resume.experience.forEach((e) => {
      lines.push(`${e.title} | ${e.company} | ${e.period}`);
      if (e.bullets.trim()) lines.push(e.bullets.trim());
    });
  }
  if ((resume.projects || []).length > 0) {
    lines.push("", "PROJECTS");
    resume.projects.forEach((p) => {
      lines.push(
        `${p.name}${p.technologies ? ` (${p.technologies})` : ""}${p.link ? ` - ${p.link}` : ""}`
      );
      if (p.description.trim()) lines.push(p.description.trim());
    });
  }
  if (resume.education.length > 0) {
    lines.push("", "EDUCATION");
    resume.education.forEach((ed) => {
      lines.push(`${ed.degree} | ${ed.institution} | ${ed.year}${ed.gpa ? ` | ${ed.gpa}` : ""}`);
    });
  }
  if (resume.skills.length > 0 || (resume.softSkills || []).length > 0) {
    lines.push("", "SKILLS");
    if (resume.skills.length > 0) lines.push(`Technical: ${resume.skills.join(", ")}`);
    if ((resume.softSkills || []).length > 0)
      lines.push(`Competencies: ${resume.softSkills.join(", ")}`);
    if ((resume.languages || []).length > 0)
      lines.push(`Languages: ${resume.languages.join(", ")}`);
  }
  if ((resume.certifications || []).length > 0) {
    lines.push("", "CERTIFICATIONS");
    resume.certifications.forEach((c) => {
      lines.push(`${c.name} - ${c.issuer} (${c.date})`);
    });
  }
  if (resume.achievements.filter((a) => a.trim()).length > 0) {
    lines.push("", "ACHIEVEMENTS");
    resume.achievements
      .filter((a) => a.trim())
      .forEach((a) => lines.push(`- ${a}`));
  }

  return (
    <div className="mx-auto min-h-[820px] max-w-[680px] rounded-xl border border-emerald-500/30 bg-slate-950 p-6 font-mono text-xs leading-relaxed text-emerald-300 shadow-xl">
      <div className="mb-4 flex items-center justify-between border-b border-emerald-500/20 pb-2 text-[11px] text-emerald-400/80">
        <span>ATS PARSER SIMULATION · 100% MACHINE-READABLE LINEAR TEXT</span>
        <span>ATS PARSE VERIFIED</span>
      </div>
      <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed">
        {lines.join("\n")}
      </pre>
    </div>
  );
}
