import type { StudentWeaknessItem } from "@/services/exam-web-service";

export interface PrerequisiteEdge {
  subject: string;
  topicKeywords: string[];
  prerequisites: string[];
}

/**
 * Curated lightweight Prerequisite Knowledge Graph covering core WAEC / JAMB / 100L–200L
 * STEM and Commercial topics so repeated failures on advanced topics automatically diagnose
 * foundational bottlenecks first.
 */
export const PREREQUISITE_GRAPH: PrerequisiteEdge[] = [
  {
    subject: "Mathematics",
    topicKeywords: ["integration", "integral", "area under curve"],
    prerequisites: ["Differentiation", "Indices and Logarithms", "Algebraic Fractions"],
  },
  {
    subject: "Mathematics",
    topicKeywords: ["differentiation", "calculus", "gradient", "maxima", "minima"],
    prerequisites: ["Indices and Logarithms", "Coordinate Geometry", "Functions"],
  },
  {
    subject: "Mathematics",
    topicKeywords: ["quadratic", "simultaneous"],
    prerequisites: ["Linear Equations", "Factorization", "Algebraic Expressions"],
  },
  {
    subject: "Mathematics",
    topicKeywords: ["trigonometry", "sine rule", "cosine rule", "bearing"],
    prerequisites: ["Pythagoras Theorem", "Geometry and Angles", "Triangles"],
  },
  {
    subject: "Mathematics",
    topicKeywords: ["probability", "permutation", "combination"],
    prerequisites: ["Fractions and Ratios", "Set Theory"],
  },
  {
    subject: "Physics",
    topicKeywords: ["electromagnetism", "faraday", "induction", "transformer"],
    prerequisites: ["Current Electricity", "Ohm's Law", "Magnetic Fields"],
  },
  {
    subject: "Physics",
    topicKeywords: ["current electricity", "kirchhoff", "resistors", "circuit"],
    prerequisites: ["Electrostatics", "Electric Charge and Potential"],
  },
  {
    subject: "Physics",
    topicKeywords: ["projectile", "newton", "momentum", "dynamics"],
    prerequisites: ["Vectors and Scalars", "Kinematics and Equations of Motion"],
  },
  {
    subject: "Physics",
    topicKeywords: ["waves", "optics", "refraction", "diffraction", "sound"],
    prerequisites: ["Simple Harmonic Motion", "Trigonometry"],
  },
  {
    subject: "Chemistry",
    topicKeywords: ["electrolysis", "faraday", "redox", "electrochemical"],
    prerequisites: ["Oxidation Numbers", "Mole Concept", "Chemical Bonding"],
  },
  {
    subject: "Chemistry",
    topicKeywords: ["stoichiometry", "titration", "volumetric", "molarity"],
    prerequisites: ["Mole Concept", "Balancing Chemical Equations"],
  },
  {
    subject: "Chemistry",
    topicKeywords: ["chemical equilibrium", "le chatelier", "rate of reaction"],
    prerequisites: ["Stoichiometry", "Energy Changes and Enthalpy"],
  },
  {
    subject: "Chemistry",
    topicKeywords: ["organic chemistry", "hydrocarbon", "alkane", "alkene", "esterification"],
    prerequisites: ["Chemical Bonding", "Carbon Hybridization", "IUPAC Nomenclature"],
  },
  {
    subject: "Biology",
    topicKeywords: ["genetics", "heredity", "mendel", "dna"],
    prerequisites: ["Cell Division (Mitosis and Meiosis)", "Cell Structure"],
  },
  {
    subject: "Biology",
    topicKeywords: ["photosynthesis", "respiration", "metabolism"],
    prerequisites: ["Enzymes", "Cell Structure", "Diffusion and Osmosis"],
  },
  {
    subject: "Economics",
    topicKeywords: ["elasticity", "market equilibrium", "utility"],
    prerequisites: ["Demand and Supply", "Basic Economic Concepts"],
  },
  {
    subject: "Economics",
    topicKeywords: ["national income", "gdp", "inflation", "monetary policy"],
    prerequisites: ["Money and Banking", "Demand and Supply"],
  },
  {
    subject: "Accounting",
    topicKeywords: ["final accounts", "balance sheet", "income statement", "trading profit"],
    prerequisites: ["Double Entry Principle", "Trial Balance"],
  },
  {
    subject: "Computer Science",
    topicKeywords: ["dynamic programming", "recursion", "backtracking", "trees", "graphs"],
    prerequisites: ["Arrays and Loops", "Functions", "Time Complexity"],
  },
  {
    subject: "Computer Science",
    topicKeywords: ["normalization", "sql joins", "transactions"],
    prerequisites: ["Relational Tables and Keys", "ER Modeling"],
  },
];

export interface PrerequisiteBottleneck {
  targetTopic: string;
  targetSubject: string;
  missingPrerequisite: string;
  prerequisiteScorePercent: number | null;
  reason: string;
}

/**
 * Inspects a weak topic against the Prerequisite Knowledge Graph and the student's
 * live `weakness_progress` items (both weak and strong) to find if a foundational
 * prerequisite is weak (< 65%) or unverified when the student struggles downstream.
 */
export function detectPrerequisiteBottleneck(params: {
  targetSubject: string;
  targetTopic: string;
  targetScorePercent: number;
  allItems: StudentWeaknessItem[];
}): PrerequisiteBottleneck | null {
  const { targetSubject, targetTopic, targetScorePercent, allItems } = params;
  if (targetScorePercent >= 65) return null;

  const subjLower = targetSubject.toLowerCase();
  const topicLower = targetTopic.toLowerCase();

  const matchingEdge = PREREQUISITE_GRAPH.find(
    (edge) =>
      (subjLower.includes(edge.subject.toLowerCase()) ||
        edge.subject.toLowerCase().includes(subjLower)) &&
      edge.topicKeywords.some((kw) => topicLower.includes(kw))
  );

  if (!matchingEdge) return null;

  for (const prereq of matchingEdge.prerequisites) {
    const prereqLower = prereq.toLowerCase();
    const matched = allItems.find((item) => {
      const iSub = item.subject.toLowerCase();
      const iTop = item.topic.toLowerCase();
      const sameSub = iSub.includes(subjLower) || subjLower.includes(iSub);
      return sameSub && (iTop.includes(prereqLower) || prereqLower.includes(iTop));
    });

    if (matched && typeof matched.scorePercent === "number" && matched.scorePercent < 65) {
      return {
        targetTopic,
        targetSubject,
        missingPrerequisite: prereq,
        prerequisiteScorePercent: Math.round(matched.scorePercent),
        reason: `Your foundation in "${prereq}" is at ${Math.round(matched.scorePercent)}% — mastering it first makes "${targetTopic}" click much faster.`,
      };
    }

    if (!matched && targetScorePercent < 50) {
      return {
        targetTopic,
        targetSubject,
        missingPrerequisite: prereq,
        prerequisiteScorePercent: null,
        reason: `"${targetTopic}" builds directly on "${prereq}". Repairing this prerequisite first clears the root bottleneck.`,
      };
    }
  }

  return null;
}
