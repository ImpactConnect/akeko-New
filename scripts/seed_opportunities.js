// Seed 10 scholarship opportunities into Firestore (admin bypasses rules)
// Usage:
// 1) Place a Google service account JSON for project 'akeko-b7b96' and set:
//    setx GOOGLE_APPLICATION_CREDENTIALS "C:\\path\\to\\serviceAccount.json" (Windows)
// 2) Or put the file at ./serviceAccount.json
// 3) Run: node scripts/seed_opportunities.js

const admin = require('firebase-admin');

function initAdmin() {
  try {
    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      admin.initializeApp({
        credential: admin.credential.cert(require(process.env.GOOGLE_APPLICATION_CREDENTIALS)),
        projectId: 'akeko-b7b96',
      });
      console.log('Initialized with GOOGLE_APPLICATION_CREDENTIALS');
      return;
    }
  } catch (e) {
    console.warn('Failed to init with GOOGLE_APPLICATION_CREDENTIALS:', e.message);
  }
  try {
    const sa = require('../serviceAccount.json');
    admin.initializeApp({
      credential: admin.credential.cert(sa),
      projectId: 'akeko-b7b96',
    });
    console.log('Initialized with local serviceAccount.json');
    return;
  } catch (e) {
    console.warn('No local serviceAccount.json found, trying applicationDefault...');
  }
  admin.initializeApp({
    credential: admin.credential.applicationDefault(),
    projectId: 'akeko-b7b96',
  });
  console.log('Initialized with applicationDefault credentials');
}

initAdmin();

const db = admin.firestore();

function makeOpportunity(i) {
  const titles = [
    'Akeko Global Scholars Program',
    'Tech Innovators Scholarship',
    'Women in STEM Excellence Award',
    'Healthcare Leaders Fellowship',
    'Sustainable Development Scholars',
    'Data Science Advancement Grant',
    'AI Research Fellowship',
    'Entrepreneurship Growth Scholarship',
    'Public Policy Fellowship',
    'Creative Arts Talent Scholarship',
  ];
  const organizations = [
    'Akeko Foundation',
    'TechForward Institute',
    'STEMHer Alliance',
    'Global Health Trust',
    'GreenPlanet Initiative',
    'DataLab Consortium',
    'AI Frontier Labs',
    'StartupBoost Network',
    'PolicyImpact Center',
    'ArtsConnect Collective',
  ];
  const countries = ['Nigeria', 'Kenya', 'Ghana', 'South Africa', 'USA', 'UK', 'Canada', 'Germany', 'India', 'Rwanda'];
  const levels = ['Undergraduate', 'Postgraduate', 'Masters', 'PhD', 'Graduate'];
  const fundTypes = ['Fully Funded', 'Partially Funded', 'Tuition Only', 'Stipend'];
  const locations = ['Local', 'Abroad'];
  const fields = [
    ['Computer Science', 'Software Engineering'],
    ['Information Technology', 'Cybersecurity'],
    ['Mechanical Engineering', 'Electrical Engineering'],
    ['Nursing', 'Public Health'],
    ['Agriculture', 'Environmental Science'],
    ['Data Science', 'Statistics'],
    ['Artificial Intelligence', 'Machine Learning'],
    ['Business Administration', 'Entrepreneurship'],
    ['Political Science', 'Economics'],
    ['Fine Arts', 'Design'],
  ];

  const deadline = new Date();
  deadline.setMonth(deadline.getMonth() + ((i % 6) + 1));

  return {
    type: 'Scholarship',
    title: titles[i % titles.length],
    organization: organizations[i % organizations.length],
    description:
      'Scholarship Details: This program supports outstanding students with mentorship, funding, and career guidance. Recipients gain access to industry networks, workshops, and exclusive resources to accelerate their growth.',
    eligibility:
      'Eligibility Criteria: Applicants must be enrolled or admitted to an accredited program, demonstrate academic excellence, leadership potential, and commitment to community impact. Specific GPA and coursework requirements may apply.',
    requirements:
      'Required Documents: Academic transcript, personal statement (max 1,000 words), two letters of recommendation, proof of enrollment/admission, CV/resume, and portfolio (if applicable).',
    benefits:
      'Benefits: Tuition coverage, living stipend, travel grants for conferences, mentorship from industry leaders, and access to exclusive learning materials.',
    howToApply:
      'How to Apply: Visit the application portal, complete the form, upload required documents, and submit before the deadline. Shortlisted candidates will be contacted for interviews.',
    applicationLink: 'https://example.org/apply/' + (i + 1),
    thumbnailUrl: 'https://picsum.photos/seed/opportunity' + (i + 1) + '/200/200',
    country: countries[i % countries.length],
    level: levels[i % levels.length],
    fundType: fundTypes[i % fundTypes.length],
    location: locations[i % locations.length],
    field: fields[i % fields.length],
    deadline: deadline.toISOString().slice(0, 10), // YYYY-MM-DD
    status: 'active',
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    adminCreatedBy: 'seed_script',
  };
}

async function run() {
  const batch = db.batch();
  const col = db.collection('opportunities');
  for (let i = 0; i < 10; i++) {
    const docRef = col.doc();
    batch.set(docRef, makeOpportunity(i));
  }
  await batch.commit();
  console.log('Seeded 10 scholarship opportunities to opportunities/');
  process.exit(0);
}

run().catch((e) => {
  console.error('Seeding failed:', e);
  process.exit(1);
});