"use client";

import type { WebResumeDocument } from "@/services/resume-web-service";

export function ResumeA4Preview({ resume }: { resume: WebResumeDocument }) {
  const accentColor =
    resume.template === "modern"
      ? "#0891b2"
      : resume.template === "minimal"
        ? "#0f172a"
        : "#0077b5";

  return (
    <div
      id="akeko-resume-print-sheet"
      className="mx-auto min-h-[780px] max-w-[640px] rounded-xl bg-white p-8 text-slate-900 shadow-xl ring-1 ring-slate-200"
    >
      {/* Header */}
      <header
        className={`pb-4 ${
          resume.template === "modern"
            ? "rounded-xl bg-slate-900 p-5 text-white"
            : "border-b-2"
        }`}
        style={resume.template !== "modern" ? { borderColor: accentColor } : undefined}
      >
        <h2
          className={`font-heading text-2xl font-extrabold tracking-tight ${
            resume.template === "modern" ? "text-white" : "text-slate-900"
          }`}
        >
          {resume.fullName || "Your Full Name"}
        </h2>
        {resume.headline && (
          <p
            className="mt-0.5 text-xs font-semibold"
            style={{ color: resume.template === "modern" ? "#22d3ee" : accentColor }}
          >
            {resume.headline}
          </p>
        )}
        <div
          className={`mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] ${
            resume.template === "modern" ? "text-slate-300" : "text-slate-600"
          }`}
        >
          {resume.email && <span>{resume.email}</span>}
          {resume.phone && <span>· {resume.phone}</span>}
          {resume.location && <span>· {resume.location}</span>}
          {resume.linkedin && <span>· {resume.linkedin}</span>}
          {resume.portfolioUrl && <span>· {resume.portfolioUrl}</span>}
        </div>
      </header>

      {/* Summary */}
      {resume.summary && (
        <section className="mt-5">
          <h3
            className="border-b pb-1 text-[11px] font-extrabold uppercase tracking-wider"
            style={{ color: accentColor, borderColor: "#e2e8f0" }}
          >
            Professional Summary
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-slate-700">{resume.summary}</p>
        </section>
      )}

      {/* Experience */}
      {resume.experience.length > 0 && (
        <section className="mt-5">
          <h3
            className="border-b pb-1 text-[11px] font-extrabold uppercase tracking-wider"
            style={{ color: accentColor, borderColor: "#e2e8f0" }}
          >
            Experience
          </h3>
          <div className="mt-2.5 space-y-3.5">
            {resume.experience.map((exp) => (
              <div key={exp.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900">
                    {exp.title}
                    {exp.company ? (
                      <span className="font-semibold text-slate-600"> — {exp.company}</span>
                    ) : null}
                  </p>
                  <span className="text-[11px] font-medium text-slate-500">{exp.period}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                  {exp.bullets}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Education */}
      {resume.education.length > 0 && (
        <section className="mt-5">
          <h3
            className="border-b pb-1 text-[11px] font-extrabold uppercase tracking-wider"
            style={{ color: accentColor, borderColor: "#e2e8f0" }}
          >
            Education
          </h3>
          <div className="mt-2 space-y-2">
            {resume.education.map((edu) => (
              <div key={edu.id} className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-900">{edu.degree}</p>
                  <p className="text-[11px] text-slate-600">
                    {edu.institution}
                    {edu.gpa ? ` · ${edu.gpa}` : ""}
                  </p>
                </div>
                <span className="text-[11px] font-medium text-slate-500">{edu.year}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Skills */}
      {resume.skills.length > 0 && (
        <section className="mt-5">
          <h3
            className="border-b pb-1 text-[11px] font-extrabold uppercase tracking-wider"
            style={{ color: accentColor, borderColor: "#e2e8f0" }}
          >
            Core Skills &amp; Tools
          </h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {resume.skills.map((skill) => (
              <span
                key={skill}
                className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-800"
              >
                {skill}
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Achievements */}
      {resume.achievements.filter((a) => a.trim()).length > 0 && (
        <section className="mt-5">
          <h3
            className="border-b pb-1 text-[11px] font-extrabold uppercase tracking-wider"
            style={{ color: accentColor, borderColor: "#e2e8f0" }}
          >
            Achievements &amp; Leadership
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-700">
            {resume.achievements
              .filter((a) => a.trim())
              .map((ach, idx) => (
                <li key={idx}>{ach}</li>
              ))}
          </ul>
        </section>
      )}
    </div>
  );
}
