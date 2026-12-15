import { count, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  users,
  institutions,
  courses,
  subjects,
  studentProfiles,
  facultyProfiles,
  enrollments,
  attendance,
  academicRecords,
  assignments,
  notifications,
  universities,
} from '../db/schema.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      throw err;
    });
  }
  return seedPromise;
}

const VERIFIED_INSTITUTIONS_SEED = [
  // ---- INDIA: IITs & IISc (JEE Advanced / GATE / IIT JAM / CAT) ----
  {
    name: 'IIT Bombay (Indian Institute of Technology Bombay)',
    location: 'Mumbai, Maharashtra',
    country: 'India',
    institutionType: 'Institute of National Importance (Public)',
    tuitionAnnualUsd: 3190,
    acceptanceRate: 0.8,
    minCgpa: 8.5,
    requiredExams: ['JEE Advanced (B.Tech via JoSAA)', 'GATE (M.Tech/MS via COAP)', 'IIT JAM (M.Sc)', 'CAT (MBA)'],
    programs: [
      'B.Tech Computer Science & Engineering',
      'B.Tech Electrical Engineering',
      'B.Tech Mechanical & Aerospace Engineering',
      'M.Tech Computer Science / AI',
      'M.S. by Research',
      'M.Sc Mathematics / Physics / Data Science',
      'MBA (SJMSOM)',
    ],
    deadlines: [
      { cycle: 'B.Tech JoSAA Counselling', date: 'Typical Window: June – July', degree: 'B.Tech (JEE Advanced)' },
      { cycle: 'M.Tech / MS Portal + COAP', date: 'Typical Window: March – May', degree: 'M.Tech / MS (GATE)' },
    ],
    scholarships: [
      { name: 'SC/ST/PwD Tuition Fee Waiver', amount: '100% Tuition Exemption', eligibility: 'SC/ST/PwD category students' },
      { name: 'MoE GATE Teaching/Research Assistantship', amount: '₹12,400/month Stipend', eligibility: 'Full-time regular GATE M.Tech/MS admits' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹2,68,000/yr B.Tech (Gen/OBC) · ~₹36,000/yr M.Tech (regular GATE) · Portals: jeeadv.ac.in, josaa.nic.in, acad.iitb.ac.in',
    isVerified: true,
  },
  {
    name: 'IIT Delhi (Indian Institute of Technology Delhi)',
    location: 'New Delhi',
    country: 'India',
    institutionType: 'Institute of National Importance (Public)',
    tuitionAnnualUsd: 3050,
    acceptanceRate: 0.9,
    minCgpa: 8.5,
    requiredExams: ['JEE Advanced (B.Tech via JoSAA)', 'GATE (M.Tech/MS via COAP)', 'IIT JAM (M.Sc)', 'CAT (MBA)'],
    programs: [
      'B.Tech Computer Science & Engineering',
      'B.Tech Mathematics and Computing',
      'B.Tech Electrical / Mechanical Engineering',
      'M.Tech Machine Intelligence & Data Science (MINDS)',
      'M.S. (Research) Computer Science',
      'MBA (DMS IIT Delhi)',
    ],
    deadlines: [
      { cycle: 'B.Tech JoSAA Counselling', date: 'Typical Window: June – July', degree: 'B.Tech (JEE Advanced)' },
      { cycle: 'PG Admissions & COAP', date: 'Typical Window: March – May', degree: 'M.Tech / MS (GATE)' },
    ],
    scholarships: [
      { name: 'Merit-cum-Means (MCM) Scholarship', amount: 'Tuition Waiver + ₹1,000/month', eligibility: 'Parental income <= ₹4.5L/yr & CGPA criteria' },
      { name: 'MoE GATE Assistantship', amount: '₹12,400/month Stipend', eligibility: 'Regular GATE-qualified M.Tech/MS students' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹2,56,000/yr B.Tech (Gen/OBC) · ~₹35,000/yr M.Tech (regular GATE) · Portals: josaa.nic.in, ecampus.iitd.ac.in',
    isVerified: true,
  },
  {
    name: 'IIT Madras (Indian Institute of Technology Madras)',
    location: 'Chennai, Tamil Nadu',
    country: 'India',
    institutionType: 'Institute of National Importance (Public)',
    tuitionAnnualUsd: 2800,
    acceptanceRate: 0.9,
    minCgpa: 8.5,
    requiredExams: ['JEE Advanced (B.Tech via JoSAA)', 'GATE (M.Tech/MS via COAP)', 'IIT JAM (M.Sc)', 'Qualifier (BS Data Science Online)'],
    programs: [
      'B.Tech Computer Science & Engineering',
      'B.Tech Artificial Intelligence & Data Analytics',
      'B.S. in Data Science and Applications',
      'M.Tech Data Science & AI / CS',
      'M.S. by Research (CSE / EE)',
      'M.Sc Physics / Mathematics',
    ],
    deadlines: [
      { cycle: 'B.Tech JoSAA Counselling', date: 'Typical Window: June – July', degree: 'B.Tech (JEE Advanced)' },
      { cycle: 'M.Tech / MS + COAP', date: 'Typical Window: March – May', degree: 'M.Tech / MS (GATE)' },
    ],
    scholarships: [
      { name: 'Income-Based Tuition Remission', amount: '66% to 100% Tuition Waiver', eligibility: 'Family income < ₹5L/yr (2/3 waiver) or < ₹1L/yr (full waiver)' },
      { name: 'MoE GATE Fellowship', amount: '₹12,400/month Stipend', eligibility: 'Full-time regular M.Tech/MS GATE admits' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹2,35,000/yr B.Tech (Gen/OBC) · ~₹25,000–₹40,000/yr M.Tech (GATE) · Portals: josaa.nic.in, mtechadm.iitm.ac.in',
    isVerified: true,
  },
  {
    name: 'IIT Kanpur (Indian Institute of Technology Kanpur)',
    location: 'Kanpur, Uttar Pradesh',
    country: 'India',
    institutionType: 'Institute of National Importance (Public)',
    tuitionAnnualUsd: 2750,
    acceptanceRate: 1.1,
    minCgpa: 8.2,
    requiredExams: ['JEE Advanced (B.Tech/BS via JoSAA)', 'GATE (M.Tech/MS via COAP)', 'IIT JAM (M.Sc)', 'CAT (MBA)'],
    programs: [
      'B.Tech Computer Science & Engineering',
      'B.S. Mathematics & Scientific Computing',
      'B.Tech Electrical / Aerospace Engineering',
      'M.Tech Computer Science / AI',
      'M.S. by Research',
      'MBA',
    ],
    deadlines: [
      { cycle: 'B.Tech JoSAA Counselling', date: 'Typical Window: June – July', degree: 'B.Tech / B.S. (JEE Advanced)' },
      { cycle: 'PG Admissions & COAP', date: 'Typical Window: March – April', degree: 'M.Tech / MS (GATE)' },
    ],
    scholarships: [
      { name: 'IITK Merit-cum-Means & Donor Scholarships', amount: 'Up to 100% Tuition + Stipend', eligibility: 'Merit & parental income thresholds' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹2,30,000/yr B.Tech/BS · ~₹32,000/yr M.Tech (GATE) · Portals: josaa.nic.in, iitk.ac.in/doaa',
    isVerified: true,
  },
  {
    name: 'IIT Kharagpur (Indian Institute of Technology Kharagpur)',
    location: 'Kharagpur, West Bengal',
    country: 'India',
    institutionType: 'Institute of National Importance (Public)',
    tuitionAnnualUsd: 2700,
    acceptanceRate: 1.2,
    minCgpa: 8.2,
    requiredExams: ['JEE Advanced (B.Tech/B.Arch via JoSAA)', 'GATE (M.Tech/MS via COAP)', 'IIT JAM (M.Sc)', 'CAT (MBA VGSoM)'],
    programs: [
      'B.Tech Computer Science & Engineering',
      'B.Tech Electronics & Electrical Communication',
      'B.Tech / M.Tech Dual Degree',
      'M.Tech Artificial Intelligence / CS',
      'MBA (VGSoM)',
    ],
    deadlines: [
      { cycle: 'JoSAA UG Counselling', date: 'Typical Window: June – July', degree: 'B.Tech (JEE Advanced)' },
      { cycle: 'M.Tech / COAP Portal', date: 'Typical Window: March – May', degree: 'M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'MCM & Category Tuition Waivers', amount: '66% to 100% Tuition Waiver', eligibility: 'Income & SC/ST/PwD criteria' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹2,25,000/yr B.Tech · ~₹28,000/yr M.Tech (GATE) · Portals: josaa.nic.in, gateoffice.iitkgp.ac.in',
    isVerified: true,
  },
  {
    name: 'IIT Roorkee (Indian Institute of Technology Roorkee)',
    location: 'Roorkee, Uttarakhand',
    country: 'India',
    institutionType: 'Institute of National Importance (Public)',
    tuitionAnnualUsd: 2750,
    acceptanceRate: 1.3,
    minCgpa: 8.0,
    requiredExams: ['JEE Advanced (B.Tech via JoSAA)', 'GATE (M.Tech via COAP)', 'IIT JAM (M.Sc)', 'CAT (MBA)'],
    programs: [
      'B.Tech Computer Science & Engineering',
      'B.Tech Data Science & Artificial Intelligence',
      'B.Tech Civil / Electrical / Mechanical',
      'M.Tech Artificial Intelligence / Computer Science',
      'M.Sc Applied Mathematics',
    ],
    deadlines: [
      { cycle: 'JoSAA Counselling', date: 'Typical Window: June – July', degree: 'B.Tech (JEE Advanced)' },
      { cycle: 'PG Admission + COAP', date: 'Typical Window: March – May', degree: 'M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'James Thomason & MoE GATE Stipend', amount: 'Tuition Waiver / ₹12,400 mo', eligibility: 'Top JEE Adv ranks / regular GATE M.Tech' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹2,32,000/yr B.Tech · ~₹30,000/yr M.Tech (GATE) · Portals: josaa.nic.in, iitr.ac.in',
    isVerified: true,
  },
  {
    name: 'IISc Bangalore (Indian Institute of Science)',
    location: 'Bengaluru, Karnataka',
    country: 'India',
    institutionType: 'Public Research University (IoE)',
    tuitionAnnualUsd: 2380,
    acceptanceRate: 0.7,
    minCgpa: 8.5,
    requiredExams: ['JEE Advanced (B.Tech Math & Computing)', 'IAT / JEE Adv / NEET UG (B.S. Research)', 'GATE (M.Tech via COAP)', 'IIT JAM (M.Sc)'],
    programs: [
      'B.Tech in Mathematics and Computing',
      'B.S. (Research) in Physics / Chemistry / Biology / Math',
      'M.Tech Artificial Intelligence',
      'M.Tech Computational & Data Science',
      'M.Tech (Research)',
      'M.Sc Life Sciences / Chemical Sciences',
    ],
    deadlines: [
      { cycle: 'B.Tech & B.S. (Research)', date: 'Typical Window: April – June', degree: 'UG (JEE Adv / IAT / NEET)' },
      { cycle: 'M.Tech GATE + COAP', date: 'Typical Window: February – April', degree: 'PG (GATE / JAM)' },
    ],
    scholarships: [
      { name: 'MoE M.Tech Fellowship', amount: '₹12,400/month Stipend', eligibility: 'Regular GATE-qualified M.Tech students' },
      { name: 'SC/ST/PwD Tuition Exemption', amount: '100% Tuition Waiver', eligibility: 'SC/ST/PwD students' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹2,00,000/yr B.Tech · ~₹18,000–₹45,000 total M.Tech (GATE) · Portal: admissions.iisc.ac.in',
    isVerified: true,
  },

  // ---- INDIA: NITs, IIITs & Delhi Govt Technical Universities (JEE Main / GATE / NIMCET / UGEE) ----
  {
    name: 'NIT Tiruchirappalli (NIT Trichy)',
    location: 'Tiruchirappalli, Tamil Nadu',
    country: 'India',
    institutionType: 'Institute of National Importance (NIT)',
    tuitionAnnualUsd: 1980,
    acceptanceRate: 1.8,
    minCgpa: 7.8,
    requiredExams: ['JEE Main (B.Tech via JoSAA & CSAB)', 'GATE (M.Tech via CCMT)', 'NIMCET (MCA)', 'CAT (MBA)'],
    programs: [
      'B.Tech Computer Science & Engineering',
      'B.Tech Electronics & Communication',
      'B.Tech Mechanical / Instrumentation',
      'M.Tech Data Analytics / Computer Science',
      'MCA (Master of Computer Applications)',
    ],
    deadlines: [
      { cycle: 'JoSAA & CSAB Counselling', date: 'Typical Window: June – August', degree: 'B.Tech (JEE Main)' },
      { cycle: 'CCMT M.Tech Counselling', date: 'Typical Window: May – July', degree: 'M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'NIT Fee Remission (Income & Category)', amount: '66% to 100% Tuition Waiver', eligibility: 'Family income < ₹5L/yr or SC/ST/PwD' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹1,66,000/yr B.Tech (Gen/OBC) · ~₹85,000/yr M.Tech · Portals: josaa.nic.in, ccmt.admissions.nic.in, nitt.edu',
    isVerified: true,
  },
  {
    name: 'NITK Surathkal (NIT Karnataka)',
    location: 'Mangaluru, Karnataka',
    country: 'India',
    institutionType: 'Institute of National Importance (NIT)',
    tuitionAnnualUsd: 1950,
    acceptanceRate: 2.1,
    minCgpa: 7.5,
    requiredExams: ['JEE Main (B.Tech via JoSAA & CSAB)', 'GATE (M.Tech via CCMT)', 'NIMCET (MCA)'],
    programs: [
      'B.Tech Computer Science & Engineering',
      'B.Tech Artificial Intelligence / IT',
      'B.Tech Electronics & Communication',
      'M.Tech Computer Science & Information Security',
      'MCA',
    ],
    deadlines: [
      { cycle: 'JoSAA & CSAB Counselling', date: 'Typical Window: June – August', degree: 'B.Tech (JEE Main)' },
      { cycle: 'CCMT Counselling', date: 'Typical Window: May – July', degree: 'M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'Central NIT Income & Category Waiver', amount: 'Up to 100% Tuition Waiver', eligibility: 'SC/ST/PwD & EWS income thresholds' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹1,64,000/yr B.Tech · Portals: josaa.nic.in, ccmt.admissions.nic.in, nitk.ac.in',
    isVerified: true,
  },
  {
    name: 'NIT Warangal',
    location: 'Warangal, Telangana',
    country: 'India',
    institutionType: 'Institute of National Importance (NIT)',
    tuitionAnnualUsd: 1920,
    acceptanceRate: 2.2,
    minCgpa: 7.5,
    requiredExams: ['JEE Main (B.Tech via JoSAA & CSAB)', 'GATE (M.Tech via CCMT)', 'NIMCET (MCA)', 'JAM (M.Sc)'],
    programs: [
      'B.Tech Computer Science & Engineering',
      'B.Tech Mathematics & Computing',
      'B.Tech Electronics & Communication',
      'M.Tech Computer Science & Data Science',
      'MCA & M.Sc Applied Mathematics',
    ],
    deadlines: [
      { cycle: 'JoSAA & CSAB Counselling', date: 'Typical Window: June – August', degree: 'B.Tech (JEE Main)' },
      { cycle: 'CCMT M.Tech Counselling', date: 'Typical Window: May – July', degree: 'M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'NIT Tuition Fee Remission & GATE Stipend', amount: 'Up to 100% Waiver / ₹12,400 mo', eligibility: 'Income criteria / valid GATE M.Tech' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹1,62,000/yr B.Tech · Portals: josaa.nic.in, ccmt.admissions.nic.in, nitw.ac.in',
    isVerified: true,
  },
  {
    name: 'IIIT Hyderabad (International Institute of Information Technology)',
    location: 'Hyderabad, Telangana',
    country: 'India',
    institutionType: 'Autonomous Deemed-to-be University (Research)',
    tuitionAnnualUsd: 5950,
    acceptanceRate: 1.5,
    minCgpa: 8.0,
    requiredExams: ['JEE Main (B.Tech)', 'UGEE (B.Tech + MS Dual Degree)', 'PGEE / GATE (M.Tech & MS by Research)'],
    programs: [
      'B.Tech Computer Science & Engineering (CSE)',
      'B.Tech Electronics & Communication (ECE)',
      'B.Tech + M.S. by Research (Dual Degree)',
      'M.Tech CSE / CSIS / Product Design',
      'M.S. by Research in CSE / Machine Learning',
    ],
    deadlines: [
      { cycle: 'UGEE & JEE Main Mode', date: 'Typical Window: March – June', degree: 'B.Tech / Dual MS' },
      { cycle: 'PGEE & GATE PG Mode', date: 'Typical Window: February – April', degree: 'M.Tech / MS by Research' },
    ],
    scholarships: [
      { name: 'IIITH Teaching/Research Assistantship', amount: 'Tuition Support + Monthly Stipend', eligibility: 'MS by Research & PhD scholars' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹5,00,000/yr B.Tech & Dual Degree · Portal: ugadmissions.iiit.ac.in / pgadmissions.iiit.ac.in',
    isVerified: true,
  },
  {
    name: 'DTU (Delhi Technological University)',
    location: 'New Delhi',
    country: 'India',
    institutionType: 'State Public Technical University (Govt. of NCT Delhi)',
    tuitionAnnualUsd: 2950,
    acceptanceRate: 3.5,
    minCgpa: 7.5,
    requiredExams: ['JEE Main (B.Tech via JAC Delhi)', 'GATE (M.Tech)', 'CAT (MBA)'],
    programs: [
      'B.Tech Computer Science / Software Engineering / AI & ML',
      'B.Tech Electronics, Mechanical & Civil Engineering',
      'M.Tech Artificial Intelligence / Software Engineering',
      'MBA',
    ],
    deadlines: [
      { cycle: 'JAC Delhi Counselling', date: 'Typical Window: May – July', degree: 'B.Tech (JEE Main)' },
      { cycle: 'DTU PG Admission Portal', date: 'Typical Window: April – June', degree: 'M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'Delhi Govt Post-Matric & Merit Fee Concession', amount: 'Up to 100% Tuition Waiver', eligibility: 'Delhi EWS/SC/ST income-based fee waiver' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹2,47,000/yr B.Tech (incl. university charges) · Portals: jacdelhi.admissions.nic.in, dtu.ac.in',
    isVerified: true,
  },
  {
    name: 'NSUT (Netaji Subhas University of Technology)',
    location: 'New Delhi',
    country: 'India',
    institutionType: 'State Public Technical University (Govt. of NCT Delhi)',
    tuitionAnnualUsd: 2980,
    acceptanceRate: 3.2,
    minCgpa: 7.5,
    requiredExams: ['JEE Main (B.Tech via JAC Delhi)', 'GATE (M.Tech)'],
    programs: [
      'B.Tech CSE / CSAI / Data Science',
      'B.Tech Information Technology & ECE',
      'M.Tech Computer Science / Signal Processing',
    ],
    deadlines: [
      { cycle: 'JAC Delhi Counselling', date: 'Typical Window: May – July', degree: 'B.Tech (JEE Main)' },
      { cycle: 'NSUT M.Tech Counselling', date: 'Typical Window: May – July', degree: 'M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'CVSPK / Merit-cum-Means Tuition Waiver', amount: '25% to 100% Tuition Fee Waiver', eligibility: 'Delhi family income & academic standing' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹2,50,000/yr B.Tech · Portals: jacdelhi.admissions.nic.in, nsut.ac.in',
    isVerified: true,
  },

  // ---- INDIA: State CET, BITSAT & Private Premier Engineering ----
  {
    name: 'COEP Technological University, Pune',
    location: 'Pune, Maharashtra',
    country: 'India',
    institutionType: 'State Unitary Public Technological University',
    tuitionAnnualUsd: 1620,
    acceptanceRate: 2.8,
    minCgpa: 7.5,
    requiredExams: ['MHT-CET (80% Maharashtra Quota)', 'JEE Main (20% All-India Quota via CET Cell CAP)', 'GATE (M.Tech)'],
    programs: [
      'B.Tech Computer Science & Engineering',
      'B.Tech Electronics & Telecommunication / Instrumentation',
      'B.Tech Mechanical / Metallurgy / Robotics & AI',
      'M.Tech Computer Science / Embedded Systems',
    ],
    deadlines: [
      { cycle: 'Maharashtra CET Cell CAP Rounds', date: 'Typical Window: June – August', degree: 'B.Tech (MHT-CET / JEE Main)' },
      { cycle: 'M.Tech CAP Counselling', date: 'Typical Window: June – August', degree: 'M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'TFWS & MahaDBT EBC/OBC/SC/ST Schemes', amount: '50% to 100% Tuition Waiver', eligibility: 'Maharashtra domicile TFWS / EBC / category norms' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹1,36,000/yr B.Tech (Open category) · Portals: cetcell.mahacet.org, coeptech.ac.in',
    isVerified: true,
  },
  {
    name: 'VJTI Mumbai (Veermata Jijabai Technological Institute)',
    location: 'Mumbai, Maharashtra',
    country: 'India',
    institutionType: 'Govt.-Aided Autonomous Engineering Institute',
    tuitionAnnualUsd: 1780,
    acceptanceRate: 2.5,
    minCgpa: 7.5,
    requiredExams: ['MHT-CET (via Maharashtra CET Cell CAP)', 'JEE Main (All-India Quota)', 'GATE (M.Tech)', 'MAH-MCA-CET (MCA)'],
    programs: [
      'B.Tech Computer Engineering & Information Technology',
      'B.Tech Electronics & Telecommunication / Electrical',
      'B.Tech Mechanical / Civil / Production',
      'M.Tech Computer Engineering / Software Engineering',
      'MCA',
    ],
    deadlines: [
      { cycle: 'Maharashtra CET Cell CAP', date: 'Typical Window: June – August', degree: 'B.Tech (MHT-CET)' },
      { cycle: 'PG Engineering CAP', date: 'Typical Window: June – August', degree: 'M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'Maharashtra TFWS & Rajarshi Chhatrapati Shahu Maharaj EBC', amount: '50% to 100% Tuition Waiver', eligibility: 'Maharashtra state merit & income limits' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹1,50,000/yr B.Tech (Open category) · Portals: cetcell.mahacet.org, vjti.ac.in',
    isVerified: true,
  },
  {
    name: 'Jadavpur University, Kolkata',
    location: 'Kolkata, West Bengal',
    country: 'India',
    institutionType: 'State Public University',
    tuitionAnnualUsd: 120,
    acceptanceRate: 1.9,
    minCgpa: 7.8,
    requiredExams: ['WBJEE (B.E. / B.Tech)', 'GATE (M.E. / M.Tech)', 'University Entrance / Merit (B.Sc / B.A / M.Sc)'],
    programs: [
      'B.E. Computer Science & Engineering',
      'B.E. Electronics & Telecommunication / IT',
      'B.E. Mechanical / Electrical / Chemical',
      'M.E. / M.Tech Computer Science',
      'B.Sc (Hons.) & M.Sc Mathematics / Physics',
    ],
    deadlines: [
      { cycle: 'WBJEE Counselling', date: 'Typical Window: June – August', degree: 'B.E. / B.Tech (WBJEE)' },
      { cycle: 'PG Engineering GATE Portal', date: 'Typical Window: May – July', degree: 'M.E. / M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'Highly Subsidized State Tuition + SVMCM', amount: '~₹2,500–₹10,000 total 4-yr B.E. fee', eligibility: 'WBJEE regular seat admits (IT slightly higher)' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹2,500–₹10,000 total 4-yr regular B.E. (IT ~₹1.2L total) · Portals: wbjeeb.nic.in, jadavpuruniversity.in',
    isVerified: true,
  },
  {
    name: 'Anna University (CEG & MIT Campuses), Chennai',
    location: 'Chennai, Tamil Nadu',
    country: 'India',
    institutionType: 'State Public Technical University',
    tuitionAnnualUsd: 600,
    acceptanceRate: 4.5,
    minCgpa: 7.5,
    requiredExams: ['TNEA (Class 12 PCM Merit Counselling)', 'GATE / TANCET (M.E. / M.Tech / MBA / MCA)'],
    programs: [
      'B.E. Computer Science & Engineering',
      'B.Tech Information Technology & AI',
      'B.E. Electronics & Communication / Mechanical',
      'M.E. Computer Science / Software Engineering',
      'MBA & MCA',
    ],
    deadlines: [
      { cycle: 'TNEA UG Counselling', date: 'Typical Window: May – August', degree: 'B.E. / B.Tech (TNEA)' },
      { cycle: 'TANCA / TANCET PG', date: 'Typical Window: March – July', degree: 'M.E. / MBA (GATE / TANCET)' },
    ],
    scholarships: [
      { name: 'Tamil Nadu First-Graduate & BC/MBC/SC Waivers', amount: 'Tuition Concession up to 100%', eligibility: 'TN state quota norms' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹40,000–₹55,000/yr B.E./B.Tech (regular) · Portals: tneaonline.org, annauniv.edu',
    isVerified: true,
  },
  {
    name: 'RV College of Engineering (RVCE), Bengaluru',
    location: 'Bengaluru, Karnataka',
    country: 'India',
    institutionType: 'Autonomous Private Aided Engineering College (VTU)',
    tuitionAnnualUsd: 3350,
    acceptanceRate: 4.0,
    minCgpa: 7.2,
    requiredExams: ['KCET (Karnataka Domicile via KEA)', 'COMEDK UGET (All-India)', 'GATE / Karnataka PGCET (M.Tech)'],
    programs: [
      'B.E. Computer Science & Engineering / AI & ML',
      'B.E. Information Science / Electronics',
      'M.Tech Computer Science / VLSI',
      'MCA',
    ],
    deadlines: [
      { cycle: 'KEA KCET & COMEDK Counselling', date: 'Typical Window: June – August', degree: 'B.E. (KCET / COMEDK)' },
      { cycle: 'PGCET / GATE Counselling', date: 'Typical Window: July – September', degree: 'M.Tech (GATE / PGCET)' },
    ],
    scholarships: [
      { name: 'SNQ Quota (Karnataka KCET)', amount: 'Subsidized State Tuition (~₹25k–₹1.08L/yr via KCET)', eligibility: 'KCET merit + income criteria; COMEDK ~₹2.81L/yr' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹1.08L/yr (KCET) · ~₹2.81L/yr (COMEDK) · Portals: cetonline.karnataka.gov.in, comedk.org, rvce.edu.in',
    isVerified: true,
  },
  {
    name: 'BITS Pilani (Pilani, K.K. Birla Goa & Hyderabad Campuses)',
    location: 'Pilani, Rajasthan / Goa / Hyderabad',
    country: 'India',
    institutionType: 'Institute of Eminence (Private Deemed University)',
    tuitionAnnualUsd: 7000,
    acceptanceRate: 2.3,
    minCgpa: 7.5,
    requiredExams: ['BITSAT (B.E. / Dual M.Sc. / B.Pharm)', 'GATE / BITS HD (M.E. / M.Pharm)'],
    programs: [
      'B.E. Computer Science',
      'B.E. Electronics & Communication / Electrical',
      'M.Sc. Dual Degree (Economics / Math + B.E.)',
      'M.E. Computer Science / Software Systems / Microelectronics',
    ],
    deadlines: [
      { cycle: 'BITSAT Session 1 & 2', date: 'Typical Window: January – June', degree: 'B.E. / Dual M.Sc. (BITSAT)' },
      { cycle: 'BITS HD / GATE PG Intake', date: 'Typical Window: March – May', degree: 'M.E. (GATE / BITS HD)' },
    ],
    scholarships: [
      { name: 'BITS Merit & Merit-cum-Need (MCN)', amount: '10% to 100% Tuition Fee Waiver', eligibility: 'Top CGPA / BITSAT score & parental income' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹5,83,000/yr B.E. (+ hostel/mess) · ~₹5.5L/yr M.E. · Portal: bitsadmission.com',
    isVerified: true,
  },
  {
    name: 'VIT Vellore (Vellore Institute of Technology)',
    location: 'Vellore, Tamil Nadu',
    country: 'India',
    institutionType: 'Private Deemed-to-be University (IoE)',
    tuitionAnnualUsd: 2400,
    acceptanceRate: 12.0,
    minCgpa: 6.5,
    requiredExams: ['VITEEE (B.Tech)', 'VITMEE / GATE (M.Tech / MCA)'],
    programs: [
      'B.Tech Computer Science & Engineering (Core / AI & ML / Data Science)',
      'B.Tech Electronics & Communication',
      'M.Tech Artificial Intelligence / Software Engineering',
      'MCA & M.Sc Data Science',
    ],
    deadlines: [
      { cycle: 'VITEEE Examination & Counselling', date: 'Typical Window: November – May', degree: 'B.Tech (VITEEE)' },
      { cycle: 'VITMEE PG Admission', date: 'Typical Window: March – May', degree: 'M.Tech / MCA (VITMEE / GATE)' },
    ],
    scholarships: [
      { name: 'GV School Development Programme (GVSDP)', amount: '25% to 100% Tuition Waiver', eligibility: 'Top VITEEE rank holders (Ranks 1–1000)' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹1,98,000/yr Category 1 B.Tech (higher slabs in Cat 2–5) · Portal: viteee.vit.ac.in',
    isVerified: true,
  },

  // ---- INDIA: MEDICAL (NEET UG / NEET PG / INI-CET via MCC) ----
  {
    name: 'AIIMS New Delhi (All India Institute of Medical Sciences)',
    location: 'New Delhi',
    country: 'India',
    institutionType: 'Institute of National Importance (Public Medical)',
    tuitionAnnualUsd: 25,
    acceptanceRate: 0.05,
    minCgpa: 9.0,
    requiredExams: ['NEET UG (MBBS via MCC Counselling)', 'INI-CET (MD / MS / MDS)', 'AIIMS B.Sc Nursing Entrance'],
    programs: [
      'MBBS (5.5 Years incl. Internship)',
      'MD General Medicine / Pediatrics / Radiology',
      'MS General Surgery / Orthopedics',
      'B.Sc. (Hons.) Nursing & Paramedical',
    ],
    deadlines: [
      { cycle: 'MCC All-India NEET UG Counselling', date: 'Typical Window: July – September', degree: 'MBBS (NEET UG)' },
      { cycle: 'INI-CET Jan & July Sessions', date: 'Typical Window: March–May & Sep–Nov', degree: 'MD / MS (INI-CET)' },
    ],
    scholarships: [
      { name: 'Central Government Subsidized Education', amount: '~₹1,628/yr Academic Fee (~₹6,000 total MBBS)', eligibility: 'All admitted Indian MBBS students; zero service bond' },
    ],
    verifiedSourceNote: 'Approx. Academic Fee: ~₹1,628/yr MBBS (excl. mess) · Portals: mcc.nic.in, aiimsexams.ac.in',
    isVerified: true,
  },
  {
    name: 'CMC Vellore (Christian Medical College Vellore)',
    location: 'Vellore, Tamil Nadu',
    country: 'India',
    institutionType: 'Private Minority Medical Institution (Non-Profit)',
    tuitionAnnualUsd: 750,
    acceptanceRate: 0.3,
    minCgpa: 8.5,
    requiredExams: ['NEET UG (MBBS via TN DME Counselling + CMC Application)', 'NEET PG (MD / MS)'],
    programs: [
      'MBBS (5.5 Years)',
      'MD General Medicine / Community Medicine',
      'MS General Surgery / Obstetrics & Gynecology',
      'B.Sc Nursing & Allied Health Sciences',
    ],
    deadlines: [
      { cycle: 'CMC Application + TN NEET UG Counselling', date: 'Typical Window: February – August', degree: 'MBBS (NEET UG)' },
      { cycle: 'NEET PG Counselling', date: 'Typical Window: July – October', degree: 'MD / MS (NEET PG)' },
    ],
    scholarships: [
      { name: 'CMC Subsidized Mission Fee & Bursaries', amount: '~₹57,000/yr tuition from Yr 2 (~₹3.2L total MBBS)', eligibility: 'Need-based scholarships available; service bond applies to select seats' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹84,330 Year 1 · ~₹57,000/yr Year 2–5 MBBS · Portal: admissions.cmcvellore.ac.in',
    isVerified: true,
  },
  {
    name: 'JIPMER Puducherry (Jawaharlal Institute of Postgraduate Medical Education & Research)',
    location: 'Puducherry',
    country: 'India',
    institutionType: 'Institute of National Importance (Public Medical)',
    tuitionAnnualUsd: 140,
    acceptanceRate: 0.2,
    minCgpa: 8.5,
    requiredExams: ['NEET UG (MBBS via MCC Central Counselling)', 'INI-CET (MD / MS)'],
    programs: [
      'MBBS (Puducherry & Karaikal Campuses)',
      'MD Internal Medicine / Anesthesiology',
      'MS General Surgery / Ophthalmology',
      'B.Sc Nursing & Allied Health',
    ],
    deadlines: [
      { cycle: 'MCC NEET UG Counselling', date: 'Typical Window: July – September', degree: 'MBBS (NEET UG)' },
      { cycle: 'INI-CET PG Intake', date: 'Typical Window: March–May & Sep–Nov', degree: 'MD / MS (INI-CET)' },
    ],
    scholarships: [
      { name: 'Central Institute Subsidized Fee', amount: '~₹12,000/yr Academic Fee', eligibility: 'All admitted MBBS students via MCC' },
    ],
    verifiedSourceNote: 'Approx. Academic Fee: ~₹12,000/yr MBBS · Portals: mcc.nic.in, jipmer.edu.in',
    isVerified: true,
  },

  // ---- INDIA: CENTRAL UNIVERSITIES (CUET UG / CUET PG), MANAGEMENT (CAT) & LAW (CLAT) ----
  {
    name: 'University of Delhi (DU)',
    location: 'New Delhi',
    country: 'India',
    institutionType: 'Central Public University (IoE)',
    tuitionAnnualUsd: 260,
    acceptanceRate: 6.5,
    minCgpa: 7.0,
    requiredExams: ['CUET UG (B.Sc / B.A / B.Com / BMS via CSAS UG)', 'CUET PG (M.Sc / M.A / MCA via CSAS PG)', 'JEE Main (B.Tech FoT)'],
    programs: [
      'B.Sc. (Hons.) Computer Science / Mathematics / Statistics',
      'B.A. (Hons.) Economics / Political Science / English',
      'B.Com. (Hons.) & BMS (SRCC, St. Stephens, Hindu, Hansraj)',
      'B.Tech CSE / ECE (Faculty of Technology via JEE Main)',
      'M.Sc. Computer Science / Data Science & MCA',
    ],
    deadlines: [
      { cycle: 'CSAS UG Portal (post-CUET UG)', date: 'Typical Window: May – July', degree: 'B.Sc / B.A / B.Com (CUET UG)' },
      { cycle: 'CSAS PG Portal (post-CUET PG)', date: 'Typical Window: April – June', degree: 'M.Sc / M.A / MCA (CUET PG)' },
    ],
    scholarships: [
      { name: 'DU Financial Support Scheme (FSS)', amount: '50% to 100% Fee Waiver', eligibility: 'Family income <= ₹8L/yr (50%) or <= ₹4L/yr (100%)' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹15,000–₹35,000/yr (UG/PG arts, science, commerce) · ~₹2.16L/yr B.Tech · Portals: admission.uod.ac.in, pgadmission.uod.ac.in',
    isVerified: true,
  },
  {
    name: 'Jawaharlal Nehru University (JNU)',
    location: 'New Delhi',
    country: 'India',
    institutionType: 'Central Public Research University',
    tuitionAnnualUsd: 60,
    acceptanceRate: 4.0,
    minCgpa: 7.2,
    requiredExams: ['CUET UG (B.A. Hons. Foreign Languages)', 'CUET PG (M.A. / M.Sc. / MCA)', 'JEE Main (B.Tech Engineering)', 'GATE (M.Tech)'],
    programs: [
      'B.A. (Hons.) Foreign Languages',
      'B.Tech in Computer Science / Electronics (via JoSAA)',
      'M.Sc. Life Sciences / Environmental Science',
      'MCA (Master of Computer Applications)',
      'M.A. International Relations / Economics',
      'M.Tech Data Science / Computer Science',
    ],
    deadlines: [
      { cycle: 'CUET UG & PG Counselling', date: 'Typical Window: May – July', degree: 'UG & PG (CUET)' },
      { cycle: 'JoSAA B.Tech / M.Tech GATE', date: 'Typical Window: June – July', degree: 'B.Tech / M.Tech' },
    ],
    scholarships: [
      { name: 'JNU Merit-cum-Means & Deprivation Points', amount: 'Nominal Tuition (~₹500–₹2,000/yr Arts/Sci) + MCM', eligibility: 'Need-based MCM for low-income scholars' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹500–₹2,500/yr (BA/MA/MSc/MCA) · ~₹1.4L/yr B.Tech · Portal: jnuee.jnu.ac.in',
    isVerified: true,
  },
  {
    name: 'Banaras Hindu University (BHU)',
    location: 'Varanasi, Uttar Pradesh',
    country: 'India',
    institutionType: 'Central Public University (IoE)',
    tuitionAnnualUsd: 180,
    acceptanceRate: 5.5,
    minCgpa: 7.0,
    requiredExams: ['CUET UG (B.Sc / B.A / B.Com / B.Tech Agriculture)', 'CUET PG (M.Sc / M.A / MCA)', 'JEE Advanced (IIT BHU)', 'NEET UG (IMS BHU MBBS)'],
    programs: [
      'B.Sc. (Hons.) Mathematics / Computer Science / Biology',
      'B.A. (Hons.) & B.Com. (Hons.)',
      'MBBS (IMS BHU via NEET UG & MCC)',
      'M.Sc. Computer Science / Physics / Chemistry',
      'MCA & MBA',
    ],
    deadlines: [
      { cycle: 'BHU CAP UG & PG (Samarth)', date: 'Typical Window: May – July', degree: 'UG & PG (CUET)' },
      { cycle: 'MCC NEET UG (IMS BHU)', date: 'Typical Window: July – September', degree: 'MBBS (NEET UG)' },
    ],
    scholarships: [
      { name: 'BHU Central Tuition & Student Aid', amount: '~₹3,000–₹15,000/yr regular UG/PG', eligibility: 'Central university subsidized rates' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹3,000–₹15,000/yr regular UG/PG · Portals: bhu.ac.in, bhucuet.samarth.edu.in',
    isVerified: true,
  },
  {
    name: 'IIM Ahmedabad (Indian Institute of Management Ahmedabad)',
    location: 'Ahmedabad, Gujarat',
    country: 'India',
    institutionType: 'Institute of National Importance (Management)',
    tuitionAnnualUsd: 16300,
    acceptanceRate: 0.2,
    minCgpa: 8.0,
    requiredExams: ['CAT (Domestic MBA / PGP)', 'GMAT (Overseas Candidates / PGPX Executive)'],
    programs: [
      'MBA (Post Graduate Programme in Management - PGP)',
      'MBA in Food & Agri-Business Management (PGP-FABM)',
      'One-Year Full-Time MBA (PGPX)',
      'Ph.D. in Management',
    ],
    deadlines: [
      { cycle: 'CAT Registration & Exam', date: 'Typical Window: Aug – Nov (Shortlist Jan–Mar)', degree: 'MBA / PGP (CAT)' },
    ],
    scholarships: [
      { name: 'IIMA Need-Based Financial Assistance', amount: 'Up to 100% Tuition Waiver', eligibility: 'Family gross income <= ₹15L/yr' },
    ],
    verifiedSourceNote: 'Approx. Program Fee: ~₹27,50,000 total for 2-year MBA/PGP (~₹13.75L/yr incl. stay) · Portals: iima.ac.in, iimcat.ac.in',
    isVerified: true,
  },
  {
    name: 'NLSIU Bengaluru (National Law School of India University)',
    location: 'Bengaluru, Karnataka',
    country: 'India',
    institutionType: 'Premier National Law University (Public Autonomous)',
    tuitionAnnualUsd: 5500,
    acceptanceRate: 1.1,
    minCgpa: 7.5,
    requiredExams: ['CLAT UG (5-Year B.A., LL.B. Hons.)', 'CLAT PG (LL.M.)', 'NLSAT (3-Year LL.B. Hons. / MPP)'],
    programs: [
      'B.A., LL.B. (Hons.) — 5-Year Integrated UG',
      'LL.B. (Hons.) — 3-Year Post-Graduate Law',
      'LL.M. (Master of Laws)',
      'Master of Public Policy (MPP)',
    ],
    deadlines: [
      { cycle: 'CLAT Registration & Counselling', date: 'Typical Window: July – Dec (Exam in Dec)', degree: 'B.A. LL.B. / LL.M. (CLAT)' },
      { cycle: 'NLSAT Admissions', date: 'Typical Window: January – March', degree: '3-Year LL.B. (NLSAT)' },
    ],
    scholarships: [
      { name: 'NLSIU Financial Aid Policy', amount: 'Partial to 100% Fee Waiver / Interest-Free Loans', eligibility: 'Need-based assessment for admitted scholars' },
    ],
    verifiedSourceNote: 'Approx. Annual Cost: ~₹4,60,000/yr incl. tuition & residential charges · Portals: consortiumofnlus.ac.in, nls.ac.in',
    isVerified: true,
  },
  {
    name: 'IIT Guwahati (Indian Institute of Technology Guwahati)',
    location: 'Guwahati, Assam',
    country: 'India',
    institutionType: 'Institute of National Importance (Public)',
    tuitionAnnualUsd: 2800,
    acceptanceRate: 1.4,
    minCgpa: 8.0,
    requiredExams: ['JEE Advanced (B.Tech via JoSAA)', 'GATE (M.Tech via COAP)', 'IIT JAM (M.Sc)', 'UCEED (B.Des)'],
    programs: ['B.Tech Computer Science & Engineering', 'B.Tech Data Science & AI', 'B.Des', 'M.Tech CSE / Data Science', 'M.Sc Mathematics & Computing'],
    deadlines: [
      { cycle: 'B.Tech JoSAA Counselling', date: 'Typical Window: June – July', degree: 'B.Tech (JEE Advanced)' },
      { cycle: 'M.Tech / MS + COAP', date: 'Typical Window: March – May', degree: 'M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'Income-Based Tuition Waiver & MoE GATE Stipend', amount: '66%–100% Tuition Waiver / ₹12,400 mo', eligibility: 'Income criteria / GATE regular admits' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹2,35,000/yr B.Tech · ~₹32,000/yr M.Tech (GATE) · Portals: josaa.nic.in, iitg.ac.in',
    isVerified: true,
  },
  {
    name: 'IIT Hyderabad (Indian Institute of Technology Hyderabad)',
    location: 'Sangareddy, Telangana',
    country: 'India',
    institutionType: 'Institute of National Importance (Public)',
    tuitionAnnualUsd: 2800,
    acceptanceRate: 1.5,
    minCgpa: 8.0,
    requiredExams: ['JEE Advanced (B.Tech via JoSAA)', 'GATE (M.Tech via COAP)', 'IIT JAM (M.Sc)', 'UCEED (B.Des)'],
    programs: ['B.Tech Computer Science & Engineering', 'B.Tech Artificial Intelligence', 'B.Tech Mathematics & Computing', 'M.Tech AI / CSE'],
    deadlines: [
      { cycle: 'B.Tech JoSAA Counselling', date: 'Typical Window: June – July', degree: 'B.Tech (JEE Advanced)' },
      { cycle: 'M.Tech GATE + COAP', date: 'Typical Window: March – May', degree: 'M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'MCM & GATE Teaching Assistantship', amount: 'Tuition Waiver / ₹12,400 mo', eligibility: 'Income norms / regular GATE M.Tech' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹2,34,000/yr B.Tech · ~₹35,000/yr M.Tech (GATE) · Portals: josaa.nic.in, iith.ac.in',
    isVerified: true,
  },
  {
    name: 'IIT (BHU) Varanasi',
    location: 'Varanasi, Uttar Pradesh',
    country: 'India',
    institutionType: 'Institute of National Importance (Public)',
    tuitionAnnualUsd: 2700,
    acceptanceRate: 1.6,
    minCgpa: 7.8,
    requiredExams: ['JEE Advanced (B.Tech via JoSAA)', 'GATE (M.Tech via COAP)', 'GPAT (M.Pharm)'],
    programs: ['B.Tech Computer Science & Engineering', 'B.Tech Electronics / Electrical', 'B.Tech / M.Tech IDD', 'M.Tech CSE / Biochemical Engineering'],
    deadlines: [
      { cycle: 'JoSAA B.Tech Counselling', date: 'Typical Window: June – July', degree: 'B.Tech (JEE Advanced)' },
      { cycle: 'PG Admissions + COAP', date: 'Typical Window: March – May', degree: 'M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'IIT (BHU) Tuition Remission & GATE Fellowship', amount: 'Up to 100% Tuition Waiver / ₹12,400 mo', eligibility: 'Income & category criteria' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹2,28,000/yr B.Tech · Portals: josaa.nic.in, iitbhu.ac.in',
    isVerified: true,
  },
  {
    name: 'NIT Rourkela (National Institute of Technology Rourkela)',
    location: 'Rourkela, Odisha',
    country: 'India',
    institutionType: 'Institute of National Importance (NIT)',
    tuitionAnnualUsd: 1980,
    acceptanceRate: 2.3,
    minCgpa: 7.5,
    requiredExams: ['JEE Main (B.Tech via JoSAA & CSAB)', 'GATE (M.Tech via CCMT)', 'IIT JAM (M.Sc)'],
    programs: ['B.Tech Computer Science & Engineering', 'B.Tech Artificial Intelligence / ECE', 'Integrated M.Sc.', 'M.Tech Computer Science / Software Engg'],
    deadlines: [
      { cycle: 'JoSAA & CSAB Counselling', date: 'Typical Window: June – August', degree: 'B.Tech (JEE Main)' },
      { cycle: 'CCMT M.Tech Counselling', date: 'Typical Window: May – July', degree: 'M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'Central NIT Tuition Remission', amount: '66% to 100% Tuition Waiver', eligibility: 'Income < ₹5L/yr or SC/ST/PwD' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹1,66,000/yr B.Tech · Portals: josaa.nic.in, ccmt.admissions.nic.in, nitrkl.ac.in',
    isVerified: true,
  },
  {
    name: 'NIT Calicut (National Institute of Technology Calicut)',
    location: 'Kozhikode, Kerala',
    country: 'India',
    institutionType: 'Institute of National Importance (NIT)',
    tuitionAnnualUsd: 1920,
    acceptanceRate: 2.4,
    minCgpa: 7.5,
    requiredExams: ['JEE Main (B.Tech / B.Arch via JoSAA & CSAB)', 'GATE (M.Tech via CCMT)', 'NIMCET (MCA)'],
    programs: ['B.Tech Computer Science & Engineering', 'B.Tech Electronics / Mechanical', 'M.Tech Computer Science / AI & Data Analytics', 'MCA'],
    deadlines: [
      { cycle: 'JoSAA & CSAB Counselling', date: 'Typical Window: June – August', degree: 'B.Tech (JEE Main)' },
      { cycle: 'CCMT Counselling', date: 'Typical Window: May – July', degree: 'M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'NIT Fee Remission', amount: 'Up to 100% Tuition Waiver', eligibility: 'Income < ₹5L/yr or SC/ST/PwD' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹1,62,000/yr B.Tech · Portals: josaa.nic.in, nitc.ac.in',
    isVerified: true,
  },
  {
    name: 'MNIT Jaipur (Malaviya National Institute of Technology)',
    location: 'Jaipur, Rajasthan',
    country: 'India',
    institutionType: 'Institute of National Importance (NIT)',
    tuitionAnnualUsd: 1950,
    acceptanceRate: 2.5,
    minCgpa: 7.4,
    requiredExams: ['JEE Main (B.Tech / B.Arch via JoSAA & CSAB)', 'GATE (M.Tech via CCMT)'],
    programs: ['B.Tech Computer Science & Engineering', 'B.Tech AI & Data Engineering', 'B.Tech ECE / Mechanical', 'M.Tech Computer Engineering'],
    deadlines: [
      { cycle: 'JoSAA & CSAB Counselling', date: 'Typical Window: June – August', degree: 'B.Tech (JEE Main)' },
      { cycle: 'CCMT Counselling', date: 'Typical Window: May – July', degree: 'M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'NIT Tuition Remission', amount: '66% to 100% Tuition Waiver', eligibility: 'Income & category criteria' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹1,64,000/yr B.Tech · Portals: josaa.nic.in, mnit.ac.in',
    isVerified: true,
  },
  {
    name: 'IIIT Allahabad (Indian Institute of Information Technology Allahabad)',
    location: 'Prayagraj, Uttar Pradesh',
    country: 'India',
    institutionType: 'Institute of National Importance (IIIT)',
    tuitionAnnualUsd: 2150,
    acceptanceRate: 2.2,
    minCgpa: 7.6,
    requiredExams: ['JEE Main (B.Tech via JoSAA & CSAB)', 'GATE (M.Tech via CCMT)', 'CAT (MBA)'],
    programs: ['B.Tech Information Technology (IT)', 'B.Tech Business Informatics', 'B.Tech Electronics & Communication', 'M.Tech IT (Machine Learning / Robotics)'],
    deadlines: [
      { cycle: 'JoSAA & CSAB Counselling', date: 'Typical Window: June – August', degree: 'B.Tech (JEE Main)' },
      { cycle: 'CCMT Counselling', date: 'Typical Window: May – July', degree: 'M.Tech (GATE)' },
    ],
    scholarships: [
      { name: 'Merit-cum-Means & UP Post-Matric Aid', amount: 'Up to 100% Tuition Support', eligibility: 'Category & parental income norms' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹1,80,000/yr B.Tech · Portals: josaa.nic.in, iiita.ac.in',
    isVerified: true,
  },
  {
    name: 'Savitribai Phule Pune University (SPPU) & Affiliated Pune Colleges',
    location: 'Pune, Maharashtra',
    country: 'India',
    institutionType: 'State Public University',
    tuitionAnnualUsd: 1300,
    acceptanceRate: 12.0,
    minCgpa: 6.5,
    requiredExams: ['MHT-CET / JEE Main (Affiliated B.E./B.Tech via CET Cell CAP)', 'GATE (M.E./M.Tech)', 'OEE / CUET PG (M.Sc / M.A)', 'MAH-MBA-CET / CAT (PUMBA MBA)'],
    programs: ['B.E. Computer / IT / E&TC (PICT, VIT Pune, PCCOE, Cummins)', 'B.Sc. / B.A. / B.Com (Fergusson, SP College)', 'M.Sc. Computer Science / Bioinformatics (Campus)', 'MBA (PUMBA)'],
    deadlines: [
      { cycle: 'Maharashtra CET Cell CAP', date: 'Typical Window: June – August', degree: 'B.E. / MBA / MCA (MHT-CET)' },
      { cycle: 'SPPU Campus OEE PG Entrance', date: 'Typical Window: March – June', degree: 'M.Sc / M.A (Campus)' },
    ],
    scholarships: [
      { name: 'MahaDBT EBC / OBC / SC / ST / TFWS', amount: '50% to 100% Tuition Concession', eligibility: 'Maharashtra state CAP domicile norms' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹1,10,000–₹1,65,000/yr Affiliated B.E. · ~₹15,000–₹45,000/yr Campus M.Sc · Portals: cetcell.mahacet.org, unipune.ac.in',
    isVerified: true,
  },
  {
    name: 'University of Mumbai & Affiliated Colleges (SPIT, DJ Sanghvi, St. Xavier’s)',
    location: 'Mumbai, Maharashtra',
    country: 'India',
    institutionType: 'State Public University',
    tuitionAnnualUsd: 1550,
    acceptanceRate: 14.0,
    minCgpa: 6.5,
    requiredExams: ['MHT-CET / JEE Main (B.Tech/B.E. via CET Cell CAP)', 'Class 12 Merit / Entrance (B.Sc / B.A / B.Com)', 'MAH-MBA-CET / CAT (JBIMS / MMS)', 'GATE (M.E.)'],
    programs: ['B.Tech Computer / IT / EXTC (SPIT, DJ Sanghvi, TSEC)', 'B.Sc. IT / Data Science / B.A. / B.Com (St. Xavier’s, NM, Mithibai)', 'MMS / MBA (JBIMS, SIMSREE)', 'M.Sc. Computer Science'],
    deadlines: [
      { cycle: 'MU Pre-Admission & MHT-CET CAP', date: 'Typical Window: May – August', degree: 'UG & B.E. / MMS' },
    ],
    scholarships: [
      { name: 'MahaDBT & Rajarshi Shahu EBC Schemes', amount: '50% to 100% Fee Waiver', eligibility: 'Maharashtra CAP seat holders within income limit' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹1,30,000–₹2,10,000/yr B.E. · ~₹12,000–₹45,000/yr UG B.Sc/B.A/B.Com · Portals: cetcell.mahacet.org, mu.ac.in',
    isVerified: true,
  },
  {
    name: 'ICT Mumbai (Institute of Chemical Technology)',
    location: 'Mumbai, Maharashtra',
    country: 'India',
    institutionType: 'Deemed-to-be University (Elite State-Funded)',
    tuitionAnnualUsd: 1080,
    acceptanceRate: 3.5,
    minCgpa: 7.5,
    requiredExams: ['MHT-CET (Maharashtra Seats)', 'JEE Main (All-India Seats)', 'GATE / GPAT (M.Tech / M.Pharm)'],
    programs: ['B.Chem.Engg (Chemical Engineering)', 'B.Tech Food / Pharma / Polymer / Biotechnology', 'B.Pharm', 'M.Tech Chemical Engineering / Bioprocess'],
    deadlines: [
      { cycle: 'Maharashtra CET Cell & ICT Portal', date: 'Typical Window: June – August', degree: 'B.Chem.Engg / B.Tech (MHT-CET / JEE)' },
      { cycle: 'ICT PG Admissions (GATE)', date: 'Typical Window: April – June', degree: 'M.Tech / M.Chem.Engg' },
    ],
    scholarships: [
      { name: 'ICT Endowment & MahaDBT Waivers', amount: '50% to 100% Tuition Waiver', eligibility: 'Merit & Maharashtra category norms' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹91,000/yr B.Chem.Engg / B.Tech · Portals: cetcell.mahacet.org, ictmumbai.edu.in',
    isVerified: true,
  },
  {
    name: 'Jamia Millia Islamia (JMI), New Delhi',
    location: 'New Delhi',
    country: 'India',
    institutionType: 'Central Public University',
    tuitionAnnualUsd: 210,
    acceptanceRate: 5.5,
    minCgpa: 7.0,
    requiredExams: ['JEE Main (B.Tech via JMI Portal)', 'CUET UG / JMI Entrance (B.Sc / B.A / B.Com)', 'CUET PG / JMI Entrance (M.Sc / M.A / MCA)', 'GATE (M.Tech)'],
    programs: ['B.Tech Computer Engineering / ECE / Mechanical', 'B.A. LL.B. (Hons.)', 'B.Sc. / B.A. / B.Com', 'M.Tech Computational Maths / CS', 'MCA & MBA'],
    deadlines: [
      { cycle: 'JMI Admission Portal (B.Tech / PG / UG)', date: 'Typical Window: February – May', degree: 'UG & PG' },
    ],
    scholarships: [
      { name: 'Central University Subsidized Fee', amount: '~₹16,150/yr B.Tech · ~₹8,000/yr UG/PG', eligibility: 'All admitted regular students' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹16,150/yr B.Tech · ~₹8,000–₹15,000/yr UG/PG · Portal: jmicoe.in',
    isVerified: true,
  },
  {
    name: 'Aligarh Muslim University (AMU)',
    location: 'Aligarh, Uttar Pradesh',
    country: 'India',
    institutionType: 'Central Public University',
    tuitionAnnualUsd: 220,
    acceptanceRate: 5.0,
    minCgpa: 7.0,
    requiredExams: ['AMUEEE (B.Tech)', 'NEET UG (JNMC MBBS via MCC)', 'CUET UG / AMU Test (UG)', 'GATE / AMU PG (M.Tech / M.Sc)'],
    programs: ['B.Tech Computer / Electronics / Mechanical', 'MBBS (JNMC Aligarh via NEET UG)', 'B.Sc. / B.A. / B.Com', 'B.A. LL.B.', 'M.Tech / M.Sc / MBA'],
    deadlines: [
      { cycle: 'AMU Admission Test Forms', date: 'Typical Window: February – April', degree: 'B.Tech / UG / PG' },
      { cycle: 'MCC NEET UG (JNMC MBBS)', date: 'Typical Window: July – September', degree: 'MBBS (NEET UG)' },
    ],
    scholarships: [
      { name: 'Central Subsidized Residential Education', amount: '~₹15,000–₹25,000/yr B.Tech & UG/PG', eligibility: 'Admitted students' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹18,000/yr B.Tech · Portals: amucontrollerexams.com, mcc.nic.in',
    isVerified: true,
  },
  {
    name: 'Manipal Academy of Higher Education (MAHE / MIT Manipal)',
    location: 'Manipal, Karnataka',
    country: 'India',
    institutionType: 'Private Deemed-to-be University (IoE)',
    tuitionAnnualUsd: 5300,
    acceptanceRate: 14.0,
    minCgpa: 6.8,
    requiredExams: ['MET (Manipal Entrance Test — B.Tech / M.Tech)', 'NEET UG (KMC Manipal MBBS via MCC)', 'GATE (M.Tech optional)'],
    programs: ['B.Tech Computer Science & Engineering / AI & ML', 'MBBS (Kasturba Medical College via NEET UG)', 'M.Tech Computer Science / Data Science', 'BBA / B.Des / M.Sc'],
    deadlines: [
      { cycle: 'MET Phases 1 & 2', date: 'Typical Window: October – May', degree: 'B.Tech / M.Tech (MET)' },
      { cycle: 'MCC Deemed MBBS Counselling', date: 'Typical Window: July – September', degree: 'MBBS (NEET UG)' },
    ],
    scholarships: [
      { name: 'Freeship, Scholar & Achiever Scholarships', amount: '20% to 100% Tuition Waiver', eligibility: 'Top MET ranks (Ranks 1–5000)' },
    ],
    verifiedSourceNote: 'Approx. Tuition: ~₹4,45,000/yr B.Tech (MIT) · ~₹17.7L/yr MBBS (KMC) · Portals: manipal.edu, mcc.nic.in',
    isVerified: true,
  },
  {
    name: 'IIM Bangalore (Indian Institute of Management Bangalore)',
    location: 'Bengaluru, Karnataka',
    country: 'India',
    institutionType: 'Institute of National Importance (Management)',
    tuitionAnnualUsd: 15500,
    acceptanceRate: 0.25,
    minCgpa: 8.0,
    requiredExams: ['CAT (Domestic MBA / PGP & PGPBA)', 'GMAT / GRE (EPGP Executive MBA)'],
    programs: ['MBA (Post Graduate Programme - PGP)', 'MBA in Business Analytics (PGPBA)', 'One-Year Executive MBA (EPGP)', 'B.B.A. (Digital Business & Entrepreneurship)'],
    deadlines: [
      { cycle: 'CAT Exam + IIMB Interview Shortlist', date: 'Typical Window: Aug – Nov (PI Feb–Mar)', degree: 'MBA / PGPBA (CAT)' },
    ],
    scholarships: [
      { name: 'IIMB Need-Based Financial Aid', amount: '20% to 100% Tuition Waiver', eligibility: 'Household income assessment' },
    ],
    verifiedSourceNote: 'Approx. Program Fee: ~₹26,00,000 total for 2-year MBA (~₹13L/yr) · Portals: iimb.ac.in, iimcat.ac.in',
    isVerified: true,
  },
  {
    name: 'NALSAR University of Law, Hyderabad',
    location: 'Hyderabad, Telangana',
    country: 'India',
    institutionType: 'National Law University (Public Autonomous)',
    tuitionAnnualUsd: 4000,
    acceptanceRate: 1.4,
    minCgpa: 7.5,
    requiredExams: ['CLAT UG (5-Year B.A., LL.B. Hons.)', 'CLAT PG (LL.M.)', 'CAT / XAT / NALSAR Test (MBA)'],
    programs: ['B.A., LL.B. (Hons.) — 5-Year Integrated UG', 'LL.M. (Master of Laws)', 'MBA in Corporate Governance & Legal Systems'],
    deadlines: [
      { cycle: 'CLAT Exam & Consortium Counselling', date: 'Typical Window: July – December', degree: 'B.A. LL.B. / LL.M. (CLAT)' },
    ],
    scholarships: [
      { name: 'NALSAR Means-cum-Merit Fee Aid', amount: 'Partial to Full Tuition Waiver', eligibility: 'Financial need assessment' },
    ],
    verifiedSourceNote: 'Approx. Annual Cost: ~₹3,35,000/yr incl. hostel & academic fees · Portals: consortiumofnlus.ac.in, nalsar.ac.in',
    isVerified: true,
  },

  // ---- GLOBAL PARTNER UNIVERSITIES ----
  {
    name: 'National University of Singapore (NUS)',
    location: 'Singapore',
    country: 'Singapore',
    institutionType: 'Public Research University',
    tuitionAnnualUsd: 38500,
    acceptanceRate: 6.5,
    minCgpa: 8.5,
    requiredExams: ['GRE (Recommended)', 'TOEFL iBT >= 90 or IELTS >= 6.5'],
    programs: ['M.Comp in Artificial Intelligence', 'M.Comp in Computer Science', 'M.Sc in Data Science & Machine Learning'],
    deadlines: [
      { cycle: 'Fall Intake', date: 'Typical Window: Oct – Jan 15', degree: 'Graduate (M.Comp / M.Sc)' },
      { cycle: 'Spring Intake', date: 'Typical Window: Jul – Aug 31', degree: 'Graduate (M.Comp)' },
    ],
    scholarships: [
      { name: 'NUS Graduate Scholarship for ASEAN/International', amount: 'Full Tuition + Monthly Stipend', eligibility: 'CGPA >= 8.8 and research proposal' },
      { name: 'School of Computing Merit Award', amount: 'Up to 40% Tuition Waiver', eligibility: 'Strong academic & technical portfolio' },
    ],
    verifiedSourceNote: 'Scholaris Global Catalog · NUS School of Computing Graduate Admissions (nus.edu.sg)',
    isVerified: true,
  },
  {
    name: 'Georgia Institute of Technology',
    location: 'Atlanta, GA',
    country: 'United States',
    institutionType: 'Public Research University',
    tuitionAnnualUsd: 32900,
    acceptanceRate: 16.0,
    minCgpa: 8.0,
    requiredExams: ['TOEFL iBT >= 90 or IELTS >= 7.0', 'GRE Optional (Varies by track)'],
    programs: ['M.S. in Computer Science (ML Specialization)', 'M.S. in Analytics', 'M.S. in Cybersecurity'],
    deadlines: [
      { cycle: 'Fall On-Campus', date: 'Typical Deadline: Feb 1', degree: 'M.S. Computer Science' },
      { cycle: 'Fall OMSCS', date: 'Typical Deadline: Mar 1', degree: 'Online M.S. CS' },
    ],
    scholarships: [
      { name: 'Graduate Research Assistantship (GRA)', amount: 'Tuition Waiver + Stipend', eligibility: 'Faculty lab match & strong ML/Systems background' },
    ],
    verifiedSourceNote: 'Scholaris Global Catalog · College of Computing Graduate Guide (gatech.edu)',
    isVerified: true,
  },
  {
    name: 'Technical University of Munich (TUM)',
    location: 'Munich',
    country: 'Germany',
    institutionType: 'Public Technical University',
    tuitionAnnualUsd: 6500,
    acceptanceRate: 14.0,
    minCgpa: 7.8,
    requiredExams: ['IELTS >= 6.5 / TOEFL >= 88', 'GATE / GRE (Required for non-EU applicants in select programs)'],
    programs: ['M.Sc. in Informatics', 'M.Sc. in Data Engineering and Analytics', 'M.Sc. in Robotics, Cognition, Intelligence'],
    deadlines: [
      { cycle: 'Winter Semester', date: 'Typical Deadline: May 31', degree: 'M.Sc. Informatics' },
      { cycle: 'Summer Semester', date: 'Typical Deadline: Nov 30', degree: 'M.Sc. Informatics' },
    ],
    scholarships: [
      { name: 'DAAD Study Scholarships', amount: 'EUR 934/month + Travel Allowance', eligibility: 'Outstanding academic record & motivation letter' },
      { name: 'Deutschlandstipendium', amount: 'EUR 300/month', eligibility: 'Enrolled students with top 15% academic performance' },
    ],
    verifiedSourceNote: 'Scholaris Global Catalog · TUM School of Computation, Information and Technology (tum.de)',
    isVerified: true,
  },
  {
    name: 'University of Toronto',
    location: 'Toronto, ON',
    country: 'Canada',
    institutionType: 'Public Research University',
    tuitionAnnualUsd: 46000,
    acceptanceRate: 11.2,
    minCgpa: 8.3,
    requiredExams: ['TOEFL iBT >= 93 or IELTS >= 7.0', 'GRE Recommended for international applicants'],
    programs: ['M.Sc. in Applied Computing (MScAC)', 'M.Sc. in Computer Science', 'Master of Engineering in Analytics'],
    deadlines: [
      { cycle: 'Fall Intake', date: 'Typical Deadline: Dec 15', degree: 'MScAC / M.Sc. CS' },
    ],
    scholarships: [
      { name: 'Vector Institute AI Scholarship', amount: 'CAD 17,500', eligibility: 'Admitted to AI-recognized master program in Ontario' },
    ],
    verifiedSourceNote: 'Scholaris Global Catalog · Department of Computer Science (utoronto.ca)',
    isVerified: true,
  },
  {
    name: 'University of Edinburgh',
    location: 'Edinburgh',
    country: 'United Kingdom',
    institutionType: 'Public Research University',
    tuitionAnnualUsd: 44500,
    acceptanceRate: 18.5,
    minCgpa: 8.0,
    requiredExams: ['IELTS >= 7.0 (min 6.5 per component) or TOEFL >= 100'],
    programs: ['MSc Artificial Intelligence', 'MSc Data Science', 'MSc Computer Science'],
    deadlines: [
      { cycle: 'Round 2 Fall', date: 'Typical Window: Feb 14', degree: 'MSc Informatics' },
      { cycle: 'Round 3 Fall', date: 'Typical Window: Apr 10', degree: 'MSc Informatics' },
    ],
    scholarships: [
      { name: 'Edinburgh Global Taught Master Scholarship', amount: 'GBP 10,000 Tuition Reduction', eligibility: 'International offer holders with First-Class equivalent GPA' },
    ],
    verifiedSourceNote: 'Scholaris Global Catalog · School of Informatics (ed.ac.uk)',
    isVerified: true,
  },
  {
    name: 'Nanyang Technological University (NTU)',
    location: 'Singapore',
    country: 'Singapore',
    institutionType: 'Public Research University',
    tuitionAnnualUsd: 35000,
    acceptanceRate: 12.0,
    minCgpa: 8.1,
    requiredExams: ['TOEFL iBT >= 85 or IELTS >= 6.5'],
    programs: ['M.Sc. in Artificial Intelligence', 'M.Sc. in Data Science', 'M.Sc. in Cyber Security'],
    deadlines: [
      { cycle: 'August Intake', date: 'Typical Deadline: Jan 31', degree: 'M.Sc. AI / Data Science' },
    ],
    scholarships: [
      { name: 'NTU ASEAN & International Computing Bursary', amount: 'Up to 30% Tuition Support', eligibility: 'Merit review on admission' },
    ],
    verifiedSourceNote: 'Scholaris Global Catalog · College of Computing and Data Science (ntu.edu.sg)',
    isVerified: true,
  },
];

async function runSeed() {
  // 1. Ensure all curated Global + Indian Universities exist in PostgreSQL (idempotent by name)
  const existingInsts = await db.select({ id: institutions.id, name: institutions.name }).from(institutions);
  const existingNames = new Set(existingInsts.map((i) => i.name));

  // Refresh legacy NUS/TUM/etc. or insert any missing institutions (including all 27 Indian Universities)
  const missingInsts = VERIFIED_INSTITUTIONS_SEED.filter((inst) => !existingNames.has(inst.name));
  if (missingInsts.length > 0) {
    await db.insert(institutions).values(missingInsts);
  }

  // Keep NUS note consistent if needed without deleting rows
  const nusExisting = existingInsts.find((i) => i.name === 'National University of Singapore (NUS)');
  if (nusExisting && existingInsts.length <= 6) {
    // Update the 6 global placeholder notes on older DBs to clean non-year-locked wording
    for (const globalInst of VERIFIED_INSTITUTIONS_SEED.filter((v) => v.country !== 'India')) {
      await db
        .update(institutions)
        .set({
          deadlines: globalInst.deadlines,
          verifiedSourceNote: globalInst.verifiedSourceNote,
        })
        .where(eq(institutions.name, globalInst.name));
    }
  }

  // Keep the existing sample accounts in a dedicated demo tenant after schema upgrades.
  const [existingDemoUniversity] = await db.select().from(universities).where(eq(universities.isDemo, true)).limit(1);
  const [demoUniversity] = existingDemoUniversity
    ? [existingDemoUniversity]
    : await db
        .insert(universities)
        .values({ name: 'Scholaris Demo University', joinCode: 'DEMO-SCHOLARIS', isDemo: true })
        .returning();

  const demoEmails = [
    'admin@scholaris.edu',
    'dr.elena.vance@scholaris.edu',
    'alex.rivera@scholaris.edu',
    'priya.nair@scholaris.edu',
    'daniel.cho@scholaris.edu',
  ];
  await db
    .update(users)
    .set({ universityId: demoUniversity.id, isDemo: true })
    .where(inArray(users.email, demoEmails));

  const [demoFaculty] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, 'dr.elena.vance@scholaris.edu'))
    .limit(1);
  if (demoFaculty) {
    await db
      .update(courses)
      .set({ universityId: demoUniversity.id })
      .where(inArray(courses.facultyUserId, [demoFaculty.id]));
  }

  // 2. Seed Sandbox Users (1 Admin, 1 Faculty, 3 Students)
  const [{ value: userCount }] = await db.select({ value: count() }).from(users);
  if (userCount > 0) return;

  const [adminUser, facultyUser, student1, student2, student3] = await db
    .insert(users)
    .values([
      {
        uid: 'demo-admin-001',
        email: 'admin@scholaris.edu',
        fullName: 'Marcus Sterling',
        role: 'admin',
        department: 'Academic Affairs & Institutional Analytics',
        universityId: demoUniversity.id,
        isDemo: true,
        isActive: true,
      },
      {
        uid: 'demo-faculty-001',
        email: 'dr.elena.vance@scholaris.edu',
        fullName: 'Dr. Elena Vance',
        role: 'faculty',
        avatarUrl: '/src/assets/images/avatar_faculty_sample_1797093373857.jpg',
        department: 'Computer Science & Engineering',
        universityId: demoUniversity.id,
        isDemo: true,
        isActive: true,
      },
      {
        uid: 'demo-student-001',
        email: 'alex.rivera@scholaris.edu',
        fullName: 'Alex Rivera',
        role: 'student',
        avatarUrl: '/src/assets/images/avatar_student_sample_1797093371932.jpg',
        department: 'Computer Science & Engineering',
        universityId: demoUniversity.id,
        isDemo: true,
        isActive: true,
      },
      {
        uid: 'demo-student-002',
        email: 'priya.nair@scholaris.edu',
        fullName: 'Priya Nair',
        role: 'student',
        department: 'Computer Science & Engineering',
        universityId: demoUniversity.id,
        isDemo: true,
        isActive: true,
      },
      {
        uid: 'demo-student-003',
        email: 'daniel.cho@scholaris.edu',
        fullName: 'Daniel Cho',
        role: 'student',
        department: 'Data Science & AI',
        universityId: demoUniversity.id,
        isDemo: true,
        isActive: true,
      },
    ])
    .returning();

  await db.insert(facultyProfiles).values({
    userId: facultyUser.id,
    employeeCode: 'FAC-204',
    department: 'Computer Science & Engineering',
    designation: 'Associate Professor of Machine Learning',
    specialization: 'Deep Learning, NLP & Academic Analytics',
    officeHours: 'Tue / Thu 14:00 - 16:30',
  });

  await db.insert(studentProfiles).values([
    {
      userId: student1.id,
      studentCode: 'CS-2026-041',
      department: 'Computer Science & Engineering',
      semester: 6,
      cgpa: 8.65,
      targetCareer: 'Machine Learning Engineer',
      targetDegree: 'M.Comp in Artificial Intelligence',
      preferredLocation: 'Singapore / United States',
      budgetUsd: 42000,
      entranceScores: { GRE: 322, TOEFL: 108 },
      skills: ['Python', 'PyTorch', 'TypeScript', 'PostgreSQL', 'Scikit-Learn', 'FastAPI'],
      interests: ['Natural Language Processing', 'Distributed ML Systems', 'EdTech'],
      strengths: ['Quantitative Modeling', 'Backend API Architecture', 'Technical Writing'],
      workEnvironment: 'Research-Driven Engineering Team',
      bio: 'Junior CS undergraduate specializing in applied machine learning and scalable full-stack platforms.',
      assignedFacultyId: facultyUser.id,
    },
    {
      userId: student2.id,
      studentCode: 'CS-2026-058',
      department: 'Computer Science & Engineering',
      semester: 6,
      cgpa: 7.45,
      targetCareer: 'Cloud Backend Engineer',
      targetDegree: 'M.S. in Computer Science',
      preferredLocation: 'Germany / Canada',
      budgetUsd: 25000,
      entranceScores: { IELTS: 7.5 },
      skills: ['Java', 'Docker', 'SQL', 'Linux'],
      interests: ['Cloud Infrastructure', 'DevOps'],
      strengths: ['System Debugging', 'Team Collaboration'],
      workEnvironment: 'Product Engineering Team',
      bio: 'Focused on distributed backend systems and cloud-native infrastructure.',
      assignedFacultyId: facultyUser.id,
    },
    {
      userId: student3.id,
      studentCode: 'DS-2026-019',
      department: 'Data Science & AI',
      semester: 6,
      cgpa: 9.12,
      targetCareer: 'Data Scientist',
      targetDegree: 'M.Sc. in Data Science',
      preferredLocation: 'United Kingdom / Singapore',
      budgetUsd: 48000,
      entranceScores: { GRE: 328, IELTS: 8.0 },
      skills: ['Python', 'R', 'TensorFlow', 'Pandas', 'SQL', 'Tableau'],
      interests: ['Statistical Inference', 'Causal Modeling'],
      strengths: ['Statistical Rigor', 'Data Storytelling'],
      workEnvironment: 'Applied Research Lab',
      bio: 'Data science honors student working on predictive analytics and time-series forecasting.',
      assignedFacultyId: facultyUser.id,
    },
  ]);

  // 3. Seed Courses & Subjects
  const insertedCourses = await db
    .insert(courses)
    .values([
      { universityId: demoUniversity.id, code: 'CS301', title: 'Machine Learning & Pattern Recognition', department: 'Computer Science & Engineering', credits: 4, semester: 'Fall 2026', facultyUserId: facultyUser.id },
      { universityId: demoUniversity.id, code: 'CS304', title: 'Database Management Systems', department: 'Computer Science & Engineering', credits: 4, semester: 'Fall 2026', facultyUserId: facultyUser.id },
      { universityId: demoUniversity.id, code: 'CS308', title: 'Algorithms & Complexity Analysis', department: 'Computer Science & Engineering', credits: 4, semester: 'Fall 2026', facultyUserId: facultyUser.id },
      { universityId: demoUniversity.id, code: 'MA302', title: 'Linear Algebra & Statistical Inference', department: 'Mathematics & Data Science', credits: 3, semester: 'Fall 2026', facultyUserId: facultyUser.id },
    ])
    .returning();

  for (const c of insertedCourses) {
    await db.insert(subjects).values({
      courseId: c.id,
      name: c.title,
      code: c.code,
      maxMarks: 100,
    });
  }

  // Enroll all 3 students in courses
  const enrollmentRows: Array<{ studentUserId: number; courseId: number }> = [];
  for (const st of [student1, student2, student3]) {
    for (const c of insertedCourses) {
      enrollmentRows.push({ studentUserId: st.id, courseId: c.id });
    }
  }
  await db.insert(enrollments).values(enrollmentRows);

  // 4. Seed Attendance Records
  const attendanceDates = ['2026-11-02', '2026-11-05', '2026-11-09', '2026-11-12', '2026-11-16', '2026-11-19', '2026-11-23', '2026-11-26'];
  const attRows: Array<{ studentUserId: number; courseId: number; date: string; status: string; recordedBy: number }> = [];

  for (const c of insertedCourses) {
    attendanceDates.forEach((d, idx) => {
      // Student 1: high attendance (~90%), lower in MA302 (~75%)
      attRows.push({
        studentUserId: student1.id,
        courseId: c.id,
        date: d,
        status: c.code === 'MA302' && (idx === 2 || idx === 5) ? 'absent' : c.code === 'CS308' && idx === 4 ? 'absent' : 'present',
        recordedBy: facultyUser.id,
      });
      // Student 2: moderate/at-risk attendance (~68%)
      attRows.push({
        studentUserId: student2.id,
        courseId: c.id,
        date: d,
        status: idx % 3 === 1 ? 'absent' : 'present',
        recordedBy: facultyUser.id,
      });
      // Student 3: ~97% attendance
      attRows.push({
        studentUserId: student3.id,
        courseId: c.id,
        date: d,
        status: idx === 7 && c.code === 'CS304' ? 'late' : 'present',
        recordedBy: facultyUser.id,
      });
    });
  }
  await db.insert(attendance).values(attRows);

  // 5. Seed Academic Records (historical & current term)
  await db.insert(academicRecords).values([
    { studentUserId: student1.id, courseId: insertedCourses[0].id, term: 'Sem 5', assessmentType: 'final', title: 'Foundations of AI Final', score: 88, maxScore: 100, gradeLetter: 'A', facultyRemark: 'Strong implementation of gradient boosting models.', recordedBy: facultyUser.id },
    { studentUserId: student1.id, courseId: insertedCourses[0].id, term: 'Sem 6', assessmentType: 'midterm', title: 'ML Midterm Assessment', score: 89, maxScore: 100, gradeLetter: 'A', facultyRemark: 'Excellent mathematical intuition on regularization.', recordedBy: facultyUser.id },
    { studentUserId: student1.id, courseId: insertedCourses[1].id, term: 'Sem 6', assessmentType: 'midterm', title: 'DBMS Query Optimization Midterm', score: 84, maxScore: 100, gradeLetter: 'A-', facultyRemark: 'Well-structured relational indexing design.', recordedBy: facultyUser.id },
    { studentUserId: student1.id, courseId: insertedCourses[2].id, term: 'Sem 6', assessmentType: 'midterm', title: 'Graph & DP Midterm', score: 78, maxScore: 100, gradeLetter: 'B+', facultyRemark: 'Good approach; review space-time trade-offs in dynamic programming.', recordedBy: facultyUser.id },
    { studentUserId: student1.id, courseId: insertedCourses[3].id, term: 'Sem 6', assessmentType: 'midterm', title: 'Eigenvalues & Inference Quiz', score: 69, maxScore: 100, gradeLetter: 'B-', facultyRemark: 'Needs extra practice on Bayesian posterior derivations.', recordedBy: facultyUser.id },
    { studentUserId: student1.id, courseId: insertedCourses[0].id, term: 'Sem 6', assessmentType: 'lab', title: 'Neural Network Backprop Lab', score: 94, maxScore: 100, gradeLetter: 'A+', facultyRemark: 'Clean vectorized implementation.', recordedBy: facultyUser.id },

    { studentUserId: student2.id, courseId: insertedCourses[0].id, term: 'Sem 6', assessmentType: 'midterm', title: 'ML Midterm Assessment', score: 62, maxScore: 100, gradeLetter: 'C+', facultyRemark: 'Attend office hours for supervised learning review.', recordedBy: facultyUser.id },
    { studentUserId: student2.id, courseId: insertedCourses[1].id, term: 'Sem 6', assessmentType: 'midterm', title: 'DBMS Query Optimization Midterm', score: 74, maxScore: 100, gradeLetter: 'B', facultyRemark: 'Solid SQL normalization work.', recordedBy: facultyUser.id },
    { studentUserId: student2.id, courseId: insertedCourses[2].id, term: 'Sem 6', assessmentType: 'midterm', title: 'Graph & DP Midterm', score: 59, maxScore: 100, gradeLetter: 'C', facultyRemark: 'Requires additional algorithmic problem drills.', recordedBy: facultyUser.id },

    { studentUserId: student3.id, courseId: insertedCourses[0].id, term: 'Sem 6', assessmentType: 'midterm', title: 'ML Midterm Assessment', score: 95, maxScore: 100, gradeLetter: 'A+', facultyRemark: 'Top cohort performance.', recordedBy: facultyUser.id },
    { studentUserId: student3.id, courseId: insertedCourses[3].id, term: 'Sem 6', assessmentType: 'midterm', title: 'Eigenvalues & Inference Quiz', score: 92, maxScore: 100, gradeLetter: 'A+', facultyRemark: 'Exemplary statistical proofs.', recordedBy: facultyUser.id },
  ]);

  // 6. Seed Assignments
  await db.insert(assignments).values([
    { courseId: insertedCourses[0].id, studentUserId: student1.id, title: 'Implement Random Forest Classifier from Scratch', dueDate: '2026-12-05', status: 'graded', score: 92, maxScore: 100 },
    { courseId: insertedCourses[1].id, studentUserId: student1.id, title: 'B-Tree Index & Query Plan Benchmark', dueDate: '2026-12-10', status: 'graded', score: 87, maxScore: 100 },
    { courseId: insertedCourses[2].id, studentUserId: student1.id, title: 'Shortest Path & Max-Flow Network Lab', dueDate: '2026-12-18', status: 'submitted', score: null, maxScore: 100 },
    { courseId: insertedCourses[3].id, studentUserId: student1.id, title: 'Bayesian Estimation Problem Set 4', dueDate: '2026-12-22', status: 'pending', score: null, maxScore: 100 },

    { courseId: insertedCourses[0].id, studentUserId: student2.id, title: 'Implement Random Forest Classifier from Scratch', dueDate: '2026-12-05', status: 'graded', score: 66, maxScore: 100 },
    { courseId: insertedCourses[2].id, studentUserId: student2.id, title: 'Shortest Path & Max-Flow Network Lab', dueDate: '2026-12-18', status: 'pending', score: null, maxScore: 100 },
  ]);

  // 7. Seed Notifications
  await db.insert(notifications).values([
    { userId: student1.id, title: 'MA302 Problem Set Due Soon', body: 'Bayesian Estimation Problem Set 4 is due on Dec 22.', category: 'academic' },
    { userId: student1.id, title: 'NUS Graduate Intake Reminder', body: 'Fall 2027 graduate computing application deadline is Jan 15, 2027.', category: 'admission' },
    { userId: facultyUser.id, title: 'Performance Alert: Priya Nair', body: 'CS308 midterm score and attendance pattern flagged for advisor check-in.', category: 'advisory' },
    { userId: adminUser.id, title: 'Semester 6 Enrollment Active', body: 'All 4 core computing courses are active for Fall 2026.', category: 'system' },
  ]);
}
