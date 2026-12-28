const assert = require('assert');
const {
  splitIntoSyllabusSections,
  batchSectionsIntoChunks,
  extractSourceSignals,
  auditSyllabusCoverage,
  parseSyllabusWithMapReduce,
} = require('../utils/curriculumParserEngine');

const JAMB_CHEM_SECTION_1 = `
1. Separation of mixtures and purification of chemical substances

Topics:
(a) Pure and impure substances
(b) Boiling and melting points.
(c) Elements, compounds and mixtures
(d) Chemical and physical changes.
(e) Separation processes: evaporation, simple and fractional distillation, sublimation, filtration, crystallization, paper and column chromatography, simple and fractional crystallization, magnetization, decantation.

Objectives:
Candidates should be able to:
(i) distinguish between pure and impure substances;
(ii) use boiling and melting points as criteria for purity of chemical substances;
(iii) distinguish between elements, compounds and mixture;
(iv) differentiate between chemical and physical changes;
(v) identify the properties of the components of a mixture;
(vi) specify the principle involved in each separation method.
(vii) apply the basic principle of separation processes in everyday life.
`;

const MULTI_SECTION_SYLLABUS = `${JAMB_CHEM_SECTION_1}

2. Chemical combination

Topics:
(a) Stoichiometry, laws of definite and multiple proportions
(b) Law of conservation of matter
(c) Gay Lussac's law of combining volumes, Avogadro's law
(d) Chemical symbols, formulae, equations and their uses, relative atomic mass based on 12C=12, the mole concept and Avogadro's number.

Objectives:
Candidates should be able to:
(i) perform simple calculations involving formulae, equations/chemical composition and the mole concept;
(ii) deduce the chemical laws from given expressions/statements/data;
(iii) interpret graphical representations related to these laws.

3. Kinetic theory of matter and Gas Laws

Topics:
(a) An outline of the kinetic theory of matter: melting, vaporization, boiling, freezing, condensation
(b) The laws of Boyle, Charles, Graham and Dalton (law of partial pressure); combined gas law, molar volume and atomicity of gases.
(c) The ideal gas equation (PV = nRT).

Objectives:
Candidates should be able to:
(i) apply the theory to distinguish between solids, liquids and gases;
(ii) deduce reasons for change of state;
(iii) draw inferences based on molecular motion;
(iv) deduce gas laws from given expressions/statements.

4. Atomic structure and bonding

Topics:
(a) The concept of atoms, molecules and ions, the works of Dalton, Millikan, Rutherford, Moseley, Thompson and Bohr.
(b) Atomic structure, electron configuration, atomic number, mass number and isotopes.
(c) Shapes of s and p orbitals.

Objectives:
Candidates should be able to:
(i) distinguish between atoms, molecules and ions;
(ii) identify the contributions of these scientists to the development of the atomic structure;
(iii) deduce the number of protons, neutrons and electrons from atomic and mass numbers.

5. Air

Topics:
(a) The natural gaseous constituents and their proportion in the air: nitrogen, oxygen, water vapour, carbon (IV) oxide and the noble gases (argon and neon).
(b) Air as a mixture and some uses of the noble gas.

Objectives:
Candidates should be able to:
(i) deduce reason(s) for the existence of air as a mixture;
(ii) identify the principle involved in the separation of air components;
(iii) deduce reasons for the variation in the composition of air in the environment.
`;

async function runTests() {
  console.log('Running Curriculum Parser Engine Unit Tests...');

  // Test 1: Signal extraction on exact JAMB Chemistry Section 1
  const signals = extractSourceSignals(JAMB_CHEM_SECTION_1);
  const kinds = signals.reduce((acc, s) => {
    acc[s.kind] = (acc[s.kind] || 0) + 1;
    return acc;
  }, {});
  assert.strictEqual(kinds.section, 1, 'Should detect 1 top-level section');
  assert.strictEqual(kinds.topic, 5, 'Should detect all 5 lettered topics (a)-(e)');
  assert.ok(kinds.concept >= 9, `Should detect all enumerated separation methods, got ${kinds.concept}`);
  assert.strictEqual(kinds.objective, 7, 'Should detect all 7 roman-numeral objectives (i)-(vii)');
  console.log('  ✓ Test 1 passed: Extracted section, 5 topics, enumerated methods, and 7 verbatim objectives');

  // Test 2: Audit detects the OLD lossy 2-topic output as severely incomplete
  const oldLossyModules = [
    {
      id: 'mod_1',
      title: 'Module 1: Separation of Mixtures and Purification of Chemical Substances',
      topics: [
        {
          id: 'top_1_1',
          title: 'Pure and Impure Substances',
          objectives: ['Distinguish between pure and impure substances'],
          subtopics: [],
        },
        {
          id: 'top_1_2',
          title: 'Separation Processes',
          objectives: ['Understand separation processes'],
          subtopics: [],
        },
      ],
    },
  ];
  const lossyAudit = auditSyllabusCoverage(JAMB_CHEM_SECTION_1, oldLossyModules);
  assert.ok(
    lossyAudit.coveragePercent < 55,
    `Old lossy output should fail audit (<55%), got ${lossyAudit.coveragePercent}%`
  );
  assert.ok(
    lossyAudit.missingSignals.some((s) => s.text.toLowerCase().includes('boiling and melting')),
    'Should flag missing "Boiling and melting points"'
  );
  assert.ok(
    lossyAudit.missingSignals.some((s) => s.text.toLowerCase().includes('chromatography')),
    'Should flag missing chromatography'
  );
  console.log(`  ✓ Test 2 passed: Audit caught lossy draft (${lossyAudit.coveragePercent}% coverage, ${lossyAudit.missingSignals.length} missing signals)`);

  // Test 3: Complete lossless 6-topic output achieves 100% coverage
  const completeModules = [
    {
      id: 'mod_1',
      title: '1. Separation of mixtures and purification of chemical substances',
      topics: [
        {
          title: 'Pure and Impure Substances',
          subtopics: ['Pure substances', 'Impure substances'],
          objectives: ['Distinguish between pure and impure substances'],
        },
        {
          title: 'Boiling and Melting Points as Criteria for Purity',
          subtopics: ['Sharp melting points', 'Boiling point elevation by impurities'],
          objectives: ['Use boiling and melting points as criteria for purity of chemical substances'],
        },
        {
          title: 'Elements, Compounds and Mixtures',
          subtopics: ['Elements', 'Compounds', 'Mixtures'],
          objectives: ['Distinguish between elements, compounds and mixture'],
        },
        {
          title: 'Chemical and Physical Changes',
          subtopics: ['Physical changes', 'Chemical changes'],
          objectives: ['Differentiate between chemical and physical changes'],
        },
        {
          title: 'Separation Processes: Thermal & Phase-Change Methods',
          subtopics: [
            'Evaporation',
            'Simple and fractional distillation',
            'Sublimation',
            'Crystallization',
            'Simple and fractional crystallization',
          ],
          objectives: [
            'Identify the properties of the components of a mixture',
            'Specify the principle involved in each separation method',
          ],
        },
        {
          title: 'Separation Processes: Mechanical, Magnetic & Chromatographic Methods',
          subtopics: [
            'Filtration',
            'Paper and column chromatography',
            'Magnetization',
            'Decantation',
          ],
          objectives: [
            'Apply the basic principle of separation processes in everyday life',
          ],
        },
      ],
    },
  ];
  const fullAudit = auditSyllabusCoverage(JAMB_CHEM_SECTION_1, completeModules);
  assert.strictEqual(fullAudit.coveragePercent, 100, `Complete lossless draft should hit 100%, got ${fullAudit.coveragePercent}%`);
  assert.strictEqual(fullAudit.missingSignals.length, 0, 'Complete draft should have 0 missing signals');
  console.log('  ✓ Test 3 passed: Lossless 6-topic module achieved 100% source coverage');

  // Test 4: Multi-section syllabus splits into 5 sections and batches into dense 2-section chunks
  const sections = splitIntoSyllabusSections(MULTI_SECTION_SYLLABUS);
  assert.strictEqual(sections.length, 5, `Expected 5 top-level sections, got ${sections.length}`);
  const { chunks } = batchSectionsIntoChunks(MULTI_SECTION_SYLLABUS, { maxChunkChars: 2200 });
  assert.ok(chunks.length >= 3, `Expected >= 3 chunks for 5 dense sections, got ${chunks.length}`);
  for (const sec of sections) {
    assert.ok(sec.text.includes('Topics:') && sec.text.includes('Objectives:'), `Section "${sec.heading}" must keep Topics & Objectives together`);
  }
  console.log(`  ✓ Test 4 passed: Split 5 dense sections into ${chunks.length} intact chunks without separating Topics & Objectives`);

  // Test 5: Map-Reduce automatically triggers Gap-Recovery when initial pass drops concepts
  let llmCalls = 0;
  const mockLLM = async (_cfg, messages) => {
    llmCalls += 1;
    const sys = messages[0].content || '';
    if (sys.includes('gap-recovery')) {
      return JSON.stringify({
        addedTopics: [
          {
            targetModuleIndex: 0,
            topic: {
              title: 'Boiling and Melting Points',
              subtopics: ['Boiling point criteria', 'Melting point criteria'],
              objectives: ['Use boiling and melting points as criteria for purity of chemical substances'],
              learningSteps: ['Understand purity tests'],
            },
          },
          {
            targetModuleIndex: 0,
            topic: {
              title: 'Elements, Compounds and Mixtures',
              subtopics: ['Elements', 'Compounds', 'Mixtures'],
              objectives: ['Distinguish between elements, compounds and mixture'],
              learningSteps: ['Compare elements, compounds and mixtures'],
            },
          },
          {
            targetModuleIndex: 0,
            topic: {
              title: 'Chemical and Physical Changes',
              subtopics: ['Chemical changes', 'Physical changes'],
              objectives: ['Differentiate between chemical and physical changes'],
              learningSteps: ['Classify chemical vs physical changes'],
            },
          },
        ],
        topicPatches: [
          {
            moduleIndex: 0,
            topicTitleMatch: 'Separation Processes',
            addSubtopics: [
              'Evaporation',
              'Simple and fractional distillation',
              'Sublimation',
              'Filtration',
              'Crystallization',
              'Paper and column chromatography',
              'Simple and fractional crystallization',
              'Magnetization',
              'Decantation',
            ],
            addObjectives: [
              'Identify the properties of the components of a mixture',
              'Specify the principle involved in each separation method',
              'Apply the basic principle of separation processes in everyday life',
            ],
          },
        ],
      });
    }
    // Initial intentionally lossy response
    return JSON.stringify({
      subject: 'Chemistry',
      overview: 'JAMB Chemistry separation techniques.',
      modules: oldLossyModules,
    });
  };

  const result = await parseSyllabusWithMapReduce({
    providerCfg: { providerId: 'google', model: 'gemini-2.5-flash' },
    callLLM: mockLLM,
    cleanAndParseJson: (raw) => JSON.parse(raw),
    schemeText: JAMB_CHEM_SECTION_1,
    subject: 'Chemistry',
    examType: 'JAMB UTME',
    level: 'SS3',
    term: 'JAMB UTME',
    educationLevel: 'Secondary',
    weeklyHours: 5,
  });

  assert.strictEqual(llmCalls, 2, 'Should run 1 chunk call + 1 automatic gap-recovery call');
  assert.strictEqual(result.coverageReport.coveragePercent, 100, 'Post-recovery coverage should reach 100%');
  assert.ok(result.coverageReport.recoveredItemsCount >= 12, `Should recover missing topics, methods & objectives, got ${result.coverageReport.recoveredItemsCount}`);
  assert.strictEqual(result.parsed.modules[0].topics.length, 5, 'Should have all 5 atomic topics after recovery');
  console.log(`  ✓ Test 5 passed: Auto Gap-Recovery lifted coverage to ${result.coverageReport.coveragePercent}% (+${result.coverageReport.recoveredItemsCount} recovered items)`);

  console.log('\nALL 5 CURRICULUM PARSER TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
