/**
 * Default induction content (used by the seed and by "Reset to default"), written from the source notes in /Data.
 * Company, founders, culture and business-unit facts come from levelshift.com (read 26 Nov 2026).
 *
 * Company content only - no real employee data. Wording and the business-unit
 * grouping are drafts that HR / Marketing must confirm before go-live.
 */
import type { AvatarAppearance } from '@induction/shared';
import type { Emotion, Gesture } from '@prisma/client';

/** [text, emotion, gesture] */
export type Seg = readonly [text: string, emotion?: Emotion, gesture?: Gesture];

export type AvatarKey =
  | 'company'
  | 'founderRaj'
  | 'founderRamki'
  | 'culture'
  | 'policies'
  | 'compliance'
  | 'business'
  | 'closing'
  | 'repCloud'
  | 'repData'
  | 'repMba'
  | 'repAi'
  | 'repBps';

export interface AvatarDef {
  key: AvatarKey;
  name: string;
  title: string;
  /** Fields left out (figure, build, bottom, colours) take the schema defaults. */
  appearance: Pick<
    AvatarAppearance,
    'skin' | 'hair' | 'hairStyle' | 'outfit' | 'shirt' | 'glasses' | 'beard' | 'earrings'
  > &
    Partial<AvatarAppearance>;
  voiceGender: 'female' | 'male';
  voiceLang: string;
  voicePitch: number;
  voiceRate: number;
  themeColor: string;
  personalityNotes: string;
  defaultEmotion: Emotion;
  entryGesture: Gesture;
  exitGesture: Gesture;
  energy: number;
}

export type StepDef =
  | {
      type: 'VIDEO';
      title: string;
      topic: string;
      emotion: Emotion;
      segs: Seg[];
      avatar?: AvatarKey;
    }
  | { type: 'QUESTION'; pool: string }
  | { type: 'ACKNOWLEDGMENT'; title: string; topic: string; ackText: string }
  | { type: 'TRANSITION'; segs: Seg[]; avatar?: AvatarKey };

export interface QuestionDef {
  topic: string;
  text: string;
  /** First option is the correct one; the seed shuffles display order. */
  options: readonly [string, string, string, string];
  hint: string;
  explanation: string;
}

export interface ModuleDef {
  slug: string;
  title: string;
  description: string;
  avatar: AvatarKey;
  requiresAcknowledgment: boolean;
  steps: StepDef[];
  questions: QuestionDef[];
}

export const AVATARS: AvatarDef[] = [
  {
    key: 'company',
    name: 'Maya',
    title: 'Company Guide',
    appearance: {
      character: '01-maya',
      realistic: 'female',
      skin: '#C68B5E',
      hair: '#2B1B12',
      hairStyle: 'long',
      top: 'jacket',
      bottom: 'skirt',
      pants: '#1F2A44',
      outfit: '#2563EB',
      shirt: '#FFFFFF',
      glasses: false,
      beard: false,
      earrings: true,
    },
    voiceGender: 'female',
    voiceLang: 'en-IN',
    voicePitch: 1.05,
    voiceRate: 1,
    themeColor: '#2563EB',
    personalityNotes:
      'Warm, welcoming host. Smiles often, speaks at an easy pace, sets a relaxed tone.',
    defaultEmotion: 'CHEERFUL',
    entryGesture: 'WAVE',
    exitGesture: 'OPEN_ARMS',
    energy: 1.1,
  },
  {
    key: 'founderRaj',
    name: 'Rajamannar Abboy',
    title: 'Founder and Director',
    appearance: {
      character: '02-arjun',
      skin: '#B9794C',
      hair: '#8A8F98',
      hairStyle: 'sidePart',
      top: 'shirt',
      outfit: '#1F2937',
      shirt: '#E5E7EB',
      glasses: true,
      beard: false,
      earrings: false,
    },
    voiceGender: 'male',
    voiceLang: 'en-IN',
    voicePitch: 0.9,
    voiceRate: 0.95,
    themeColor: '#0F766E',
    personalityNotes:
      'Calm, thoughtful and precise. An engineer at heart; measured gestures, steady voice.',
    defaultEmotion: 'PROUD',
    entryGesture: 'NOD',
    exitGesture: 'OPEN_ARMS',
    energy: 0.8,
  },
  {
    key: 'founderRamki',
    name: 'Ramki Ramakrishnen',
    title: 'Founder Director',
    appearance: {
      character: '14-omar',
      skin: '#A86B43',
      hair: '#3A3A3A',
      hairStyle: 'short',
      top: 'sweater',
      build: 'broad',
      outfit: '#7C2D12',
      shirt: '#FDF6E3',
      glasses: false,
      beard: true,
      earrings: false,
    },
    voiceGender: 'male',
    voiceLang: 'en-IN',
    voicePitch: 1,
    voiceRate: 1,
    themeColor: '#B45309',
    personalityNotes:
      'Energetic storyteller and serial entrepreneur. Expressive hands, optimistic tone.',
    defaultEmotion: 'HOPEFUL',
    entryGesture: 'WAVE',
    exitGesture: 'HAND_ON_HEART',
    energy: 1.1,
  },
  {
    key: 'culture',
    name: 'Zara',
    title: 'Culture Guide',
    appearance: {
      character: '07-amara',
      realistic: 'female',
      skin: '#E8B48C',
      hair: '#5B2C83',
      hairStyle: 'curly',
      top: 'tee',
      build: 'slim',
      outfit: '#DB2777',
      shirt: '#FFF1F7',
      glasses: false,
      beard: false,
      earrings: true,
    },
    voiceGender: 'female',
    voiceLang: 'en-US',
    voicePitch: 1.15,
    voiceRate: 1.05,
    themeColor: '#DB2777',
    personalityNotes:
      'Upbeat and playful. The most animated presenter; lots of open, inviting gestures.',
    defaultEmotion: 'CHEERFUL',
    entryGesture: 'WAVE',
    exitGesture: 'THUMBS_UP',
    energy: 1.3,
  },
  {
    key: 'policies',
    name: 'Arjun',
    title: 'Policies Guide',
    appearance: {
      character: '12-noah',
      realistic: 'male',
      skin: '#8D5A3B',
      hair: '#16110D',
      hairStyle: 'short',
      top: 'polo',
      outfit: '#4F46E5',
      shirt: '#FFFFFF',
      glasses: true,
      beard: true,
      earrings: false,
    },
    voiceGender: 'male',
    voiceLang: 'en-US',
    voicePitch: 0.95,
    voiceRate: 1,
    themeColor: '#4F46E5',
    personalityNotes:
      'Practical and friendly. Explains rules plainly, counts points off on his fingers.',
    defaultEmotion: 'FRIENDLY',
    entryGesture: 'WAVE',
    exitGesture: 'NOD',
    energy: 0.9,
  },
  {
    key: 'compliance',
    name: 'Priya',
    title: 'Compliance Guide',
    appearance: {
      character: '11-priya',
      realistic: 'female',
      skin: '#D9A066',
      hair: '#1C1410',
      hairStyle: 'bun',
      top: 'jacket',
      pants: '#2F3440',
      outfit: '#7F1D1D',
      shirt: '#F8FAFC',
      glasses: true,
      beard: false,
      earrings: false,
    },
    voiceGender: 'female',
    voiceLang: 'en-GB',
    voicePitch: 0.95,
    voiceRate: 0.93,
    themeColor: '#B91C1C',
    personalityNotes:
      'Serious but kind. Slower pace, minimal movement, empathetic on sensitive topics.',
    defaultEmotion: 'SERIOUS',
    entryGesture: 'NOD',
    exitGesture: 'HAND_ON_HEART',
    energy: 0.7,
  },
  {
    key: 'business',
    name: 'Kabir',
    title: 'Business Units Guide',
    appearance: {
      character: '06-mateo',
      realistic: 'male',
      skin: '#C98B5E',
      hair: '#1A1412',
      hairStyle: 'sidePart',
      top: 'vest',
      pants: '#6F8C9C',
      outfit: '#6F8C9C',
      shirt: '#EEDCA5',
      shoes: '#4A1F1F',
      glasses: false,
      beard: false,
      earrings: false,
    },
    voiceGender: 'male',
    voiceLang: 'en-US',
    voicePitch: 1.1,
    voiceRate: 1.08,
    themeColor: '#7C3AED',
    personalityNotes:
      'Enthusiastic tour guide. Points left and right as he moves between business units.',
    defaultEmotion: 'EXCITED',
    entryGesture: 'WAVE',
    exitGesture: 'POINT_RIGHT',
    energy: 1.3,
  },
  {
    key: 'closing',
    name: 'Anika',
    title: 'Closing Host',
    appearance: {
      character: '13-yuki',
      realistic: 'female',
      skin: '#7A4A2E',
      hair: '#0F0A07',
      hairStyle: 'bob',
      top: 'sweater',
      bottom: 'skirt',
      outfit: '#059669',
      shirt: '#ECFDF5',
      glasses: false,
      beard: false,
      earrings: true,
    },
    voiceGender: 'female',
    voiceLang: 'en-GB',
    voicePitch: 1.05,
    voiceRate: 1,
    themeColor: '#059669',
    personalityNotes: 'Proud and celebratory. Applauds the learner and ends on a warm wave.',
    defaultEmotion: 'PROUD',
    entryGesture: 'APPLAUD',
    exitGesture: 'WAVE',
    energy: 1.1,
  },

  /* Business-unit representatives: each presents their own unit in Module 6 (BUSINESS_UNITS.rep).
     Unit leaders are generic cartoon characters, never likenesses (no `realistic`). */
  {
    key: 'repCloud',
    name: 'Selva Pandian',
    title: 'Cloud Practice',
    appearance: {
      character: '08-liam',
      skin: '#A8714A',
      hair: '#1E1814',
      hairStyle: 'short',
      top: 'shirt',
      outfit: '#0E7490',
      shirt: '#ECFEFF',
      glasses: true,
      beard: false,
      earrings: false,
    },
    voiceGender: 'male',
    voiceLang: 'en-IN',
    voicePitch: 0.95,
    voiceRate: 1,
    themeColor: '#0E7490',
    personalityNotes:
      'Thoughtful practice leader. Talks about people first, technology second; calm, open gestures.',
    defaultEmotion: 'FRIENDLY',
    entryGesture: 'WAVE',
    exitGesture: 'THUMBS_UP',
    energy: 0.95,
  },
  {
    key: 'repData',
    name: 'Kumar Vellore',
    title: 'Data, Analytics & Enterprise Intelligence',
    appearance: {
      character: '04-kofi',
      skin: '#8D5A3B',
      hair: '#2A2A2A',
      hairStyle: 'sidePart',
      top: 'sweater',
      outfit: '#1E3A8A',
      shirt: '#F1F5F9',
      glasses: false,
      beard: true,
      earrings: false,
    },
    voiceGender: 'male',
    voiceLang: 'en-IN',
    voicePitch: 0.9,
    voiceRate: 0.98,
    themeColor: '#1D4ED8',
    personalityNotes:
      'Data-minded and precise. Counts ideas off on the fingers, steady and confident tone.',
    defaultEmotion: 'PROUD',
    entryGesture: 'NOD',
    exitGesture: 'OPEN_ARMS',
    energy: 0.9,
  },
  {
    key: 'repMba',
    name: 'Neha',
    title: 'Microsoft Business Applications',
    appearance: {
      character: '09-sofia',
      skin: '#C99169',
      hair: '#2B1B12',
      hairStyle: 'long',
      top: 'jacket',
      bottom: 'trousers',
      outfit: '#0F766E',
      shirt: '#F0FDFA',
      glasses: false,
      beard: false,
      earrings: true,
    },
    voiceGender: 'female',
    voiceLang: 'en-IN',
    voicePitch: 1.05,
    voiceRate: 1,
    themeColor: '#0F766E',
    personalityNotes: 'Practical consultant. Clear, upbeat and to the point.',
    defaultEmotion: 'FRIENDLY',
    entryGesture: 'WAVE',
    exitGesture: 'THUMBS_UP',
    energy: 1,
  },
  {
    key: 'repAi',
    name: 'Gana',
    title: 'AI COE',
    appearance: {
      character: '10-ethan',
      skin: '#B57A50',
      hair: '#16110D',
      hairStyle: 'short',
      top: 'polo',
      outfit: '#6D28D9',
      shirt: '#F5F3FF',
      glasses: true,
      beard: false,
      earrings: false,
    },
    voiceGender: 'male',
    voiceLang: 'en-IN',
    voicePitch: 1.02,
    voiceRate: 1.05,
    themeColor: '#7C3AED',
    personalityNotes:
      'Energetic AI enthusiast. Animated, curious, loves showing what AI can do in practice.',
    defaultEmotion: 'EXCITED',
    entryGesture: 'WAVE',
    exitGesture: 'OPEN_ARMS',
    energy: 1.2,
  },
  {
    key: 'repBps',
    name: 'Madhavi Parimelazhagan',
    title: 'Business Process Services',
    appearance: {
      character: '19-chloe',
      skin: '#A86B43',
      hair: '#120D0A',
      hairStyle: 'bun',
      top: 'sweater',
      bottom: 'trousers',
      outfit: '#9D174D',
      shirt: '#FDF2F8',
      glasses: false,
      beard: false,
      earrings: true,
    },
    voiceGender: 'female',
    voiceLang: 'en-IN',
    voicePitch: 1,
    voiceRate: 0.97,
    themeColor: '#BE185D',
    personalityNotes: 'Warm and organised operations leader. Measured pace, reassuring tone.',
    defaultEmotion: 'FRIENDLY',
    entryGesture: 'NOD',
    exitGesture: 'HAND_ON_HEART',
    energy: 0.9,
  },
];

/** Reusable praise lines; each avatar gets three, rotated. */
export const PRAISE_LINES: readonly Seg[] = [
  ["That's right, well done!", 'EXCITED', 'THUMBS_UP'],
  ["Spot on! You've clearly been paying attention.", 'CHEERFUL', 'APPLAUD'],
  ['Exactly right. Great work!', 'PROUD', 'NOD'],
  ['Correct! Nicely done.', 'CHEERFUL', 'THUMBS_UP'],
];

/** Lead-in an avatar speaks before any question pops up. */
export const QUESTION_LEAD_IN: Seg = ['Quick check before we move on.', 'ENCOURAGING', 'THINK'];

/**
 * Delivery teams, taken from the practices and services on levelshift.com. Confirm with HR.
 * `rep` is the unit's representative: they present the unit's `bu-<slug>` step in Module 6.
 */
export const BUSINESS_UNITS: readonly {
  slug: string;
  name: string;
  description: string;
  rep: AvatarKey;
}[] = [
  {
    slug: 'cloud-practice',
    name: 'Cloud Practice',
    description:
      'Led by Selva Pandian. Cloud, data, AI and analytics, including enterprise-scale Salesforce implementations (Agentforce, Data Cloud, Field Service).',
    rep: 'repCloud',
  },
  {
    slug: 'data-analytics-ei',
    name: 'Data, Analytics & Enterprise Intelligence',
    description:
      'Led by Kumar Vellore. Data modernization, enterprise integration (Boomi, MuleSoft, Workato, Azure) and DevOps and test data management.',
    rep: 'repData',
  },
  {
    slug: 'microsoft-business-applications',
    name: 'Microsoft Business Applications',
    description:
      'Dynamics 365 ERP and CRM: advisory, migration, custom development and support. Grew out of DemandDynamics.',
    rep: 'repMba',
  },
  {
    slug: 'ai-transformation',
    name: 'AI COE',
    description:
      'Moves AI from pilot to production: AI strategy, architecture, governance, development and adoption, backed by 150+ pre-built agents.',
    rep: 'repAi',
  },
  {
    slug: 'business-process-services',
    name: 'Business Process Services',
    description:
      'Led by Madhavi Parimelazhagan. AI and ML workflows with human review: medical records, leases, financial data, data management and contracts.',
    rep: 'repBps',
  },
];

export const MODULES: ModuleDef[] = [
  /* ---------------------------------------------------------------- */
  /* 1. Company Introduction (assets/content/company.md, from levelshift.com) */
  /* ---------------------------------------------------------------- */
  {
    slug: 'company-introduction',
    title: 'Company Introduction',
    description:
      'Who we are, what we deliver, our big idea (the Living Enterprise) and the four dates that shaped LevelShift.',
    avatar: 'company',
    requiresAcknowledgment: false,
    steps: [
      {
        type: 'VIDEO',
        title: 'Welcome',
        topic: 'welcome',
        emotion: 'CHEERFUL',
        segs: [
          [
            "Hello, and welcome to LevelShift! I'm Maya, your first guide today.",
            'CHEERFUL',
            'WAVE',
          ],
          [
            'Over seven short modules, my colleagues and I will show you who we are, how we work, and what we stand for.',
            'FRIENDLY',
            'OPEN_ARMS',
          ],
          [
            "You'll hear from our founders, get a feel for our culture, cover the policies and compliance essentials, and meet the teams you'll work with.",
            'NEUTRAL',
            'SHOW_FRONT',
          ],
          [
            "Relax, this isn't an exam. We'll ask a few quick questions along the way. Miss one, and you get a hint. Miss it again, and we explain the answer.",
            'ENCOURAGING',
            'NOD',
          ],
          [
            "It all takes about forty minutes, and you can pause and pick up where you left off at any time. Let's begin!",
            'FRIENDLY',
            'THUMBS_UP',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Who We Are',
        topic: 'who-we-are',
        emotion: 'PROUD',
        segs: [
          [
            'LevelShift is an AI transformation partner: a global technology company whose story began in 1998.',
            'NEUTRAL',
            'SHOW_FRONT',
          ],
          [
            'In 2025, three companies, PreludeSys, DemandBlue and DemandDynamics, became one brand, bringing Salesforce, Microsoft, Data and AI together.',
            'PROUD',
            'COUNT_THREE',
          ],
          [
            'Our headquarters is in Irvine, California. We deliver through a global model, and we hire in both the United States and India.',
            'FRIENDLY',
            'POINT_RIGHT',
          ],
          [
            'The numbers tell the story: more than twenty-seven years of experience, over three hundred customers, and more than five hundred certified experts.',
            'PROUD',
            'THUMBS_UP',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Our Vision and Mission',
        topic: 'who-we-are',
        emotion: 'HOPEFUL',
        segs: [
          [
            'Where are we heading? Our vision is to be the trusted strategic partner for organizations on their transformation journey, delivering tailored, future-ready technology solutions.',
            'HOPEFUL',
            'OPEN_ARMS',
          ],
          [
            'And how do we get there? Our mission is to enable customers to become AI-native enterprises, by embedding AI across their core business functions.',
            'PROUD',
            'SHOW_FRONT',
          ],
          [
            'Every customer starts from a different place. Some build on the digital foundations they already have. Some reinvent themselves as AI-native. And some blend the two.',
            'NEUTRAL',
            'COUNT_THREE',
          ],
          [
            "An easy way to remember it: the vision is where we're going, and the mission is how we help our customers get there.",
            'ENCOURAGING',
            'NOD',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'who-we-are' },
      {
        type: 'VIDEO',
        title: 'What We Deliver',
        topic: 'what-we-do',
        emotion: 'FRIENDLY',
        segs: [
          [
            'So what do we actually do? In one line: AI-native enterprise solutions across data, integration and applications.',
            'FRIENDLY',
            'OPEN_ARMS',
          ],
          [
            'Enterprise AI. We take AI from pilot to production, with more than one hundred and fifty pre-built AI agents to get customers moving quickly.',
            'EXCITED',
            'COUNT_ONE',
          ],
          [
            'Data Modernization. We use our own LevelShift Data Modernization Framework, built in three layers: Foundation, Transformation and Activation.',
            'NEUTRAL',
            'COUNT_TWO',
          ],
          [
            'Enterprise Integration. We connect apps, unify data and orchestrate workflows, on platforms such as Boomi, MuleSoft and Azure.',
            'NEUTRAL',
            'COUNT_THREE',
          ],
          [
            'And Enterprise Applications: Salesforce, Microsoft Dynamics 365 and SAP, covering the front, middle and back office.',
            'FRIENDLY',
            'POINT_RIGHT',
          ],
          [
            'Two specialist services complete the picture: DevOps and Test Data Management with our partner Perforce, and Business Process Services, where AI workflows and human review work side by side.',
            'NEUTRAL',
            'COUNT_TWO',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'The Living Enterprise and ShiftEVA',
        topic: 'shifteva',
        emotion: 'EXCITED',
        segs: [
          ['Now for our big idea: the Living Enterprise.', 'EXCITED', 'SHOW_FRONT'],
          [
            'A Living Enterprise senses, learns and evolves, a little like a living thing. ShiftEVA is our platform for building one.',
            'HOPEFUL',
            'OPEN_ARMS',
          ],
          [
            'It works in three steps. Reimagine the business for autonomy. Observe it through unified telemetry. And learn from a continuous feedback loop.',
            'NEUTRAL',
            'COUNT_THREE',
          ],
          [
            'The payoff: quicker decisions, less friction, and an organization that keeps learning. And one thing never changes: humans stay in control.',
            'SERIOUS',
            'HAND_ON_HEART',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'shifteva' },
      {
        type: 'VIDEO',
        title: 'How Others See Us',
        topic: 'what-we-do',
        emotion: 'PROUD',
        segs: [
          ["Don't just take my word for it.", 'FRIENDLY', 'THINK'],
          [
            'The analyst firms Forrester and ISG have both featured our Salesforce work in their reports.',
            'PROUD',
            'SHOW_FRONT',
          ],
          [
            "Perforce named us Partner of the Year. We're a Salesforce Summit Partner, a Microsoft Solutions Partner and a Microsoft Fabric Featured Partner, and we hold SOC 2 certification.",
            'PROUD',
            'COUNT_THREE',
          ],
          [
            "And the one we're proudest of: we've been certified as a Great Place to Work six years in a row.",
            'CHEERFUL',
            'APPLAUD',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'what-we-do' },
      {
        type: 'VIDEO',
        title: 'Our Journey',
        topic: 'milestones',
        emotion: 'HOPEFUL',
        segs: [
          [
            "Every company has an origin story. Here's ours, in four dates.",
            'FRIENDLY',
            'OPEN_ARMS',
          ],
          [
            '1998. PreludeSys is founded, focused on enterprise systems, managed IT and digital operations. This is where it all began.',
            'HOPEFUL',
            'COUNT_ONE',
          ],
          [
            '2012. DemandBlue takes us into Salesforce, and grows into a Summit-tier partner.',
            'PROUD',
            'COUNT_TWO',
          ],
          [
            '2020. DemandDynamics brings us into Microsoft, with Dynamics 365 services.',
            'NEUTRAL',
            'COUNT_THREE',
          ],
          [
            'And 2025. The three become one brand: LevelShift. One partner for our customers, across Salesforce, Microsoft, Data and AI.',
            'EXCITED',
            'OPEN_ARMS',
          ],
          [
            "Today, more than three hundred organizations trust us to help them become AI-native. And from today, you're part of that story.",
            'HOPEFUL',
            'HAND_ON_HEART',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'milestones' },
      {
        type: 'TRANSITION',
        segs: [
          [
            "That's who we are and where we came from. Next up: our founders, in their own words!",
            'EXCITED',
            'OPEN_ARMS',
          ],
        ],
      },
    ],
    questions: [
      {
        topic: 'who-we-are',
        text: 'Which three companies came together to form LevelShift?',
        options: [
          'PreludeSys, DemandBlue and DemandDynamics',
          'PreludeSys, ShiftEVA and Boomi',
          'DemandBlue, Agentforce and Data Cloud',
          'DemandDynamics, PowerShift and BlueSys',
        ],
        hint: "Two of the three names begin with the word 'Demand'.",
        explanation:
          'LevelShift unites PreludeSys, DemandBlue and DemandDynamics: enterprise systems, Salesforce and Microsoft, now one brand.',
      },
      {
        topic: 'who-we-are',
        text: 'Where is LevelShift headquartered?',
        options: [
          'Irvine, California',
          'Austin, Texas',
          'Seattle, Washington',
          'Boston, Massachusetts',
        ],
        hint: 'It is a city in Southern California.',
        explanation:
          'Our headquarters is in Irvine, California. From there we serve more than three hundred customers through a global delivery model.',
      },
      {
        topic: 'who-we-are',
        text: "What is LevelShift's mission?",
        options: [
          'To enable customers to become AI-native enterprises',
          'To be the lowest-cost IT supplier in every market',
          'To build and sell our own hardware',
          'To replace people with fully automated systems',
        ],
        hint: 'The mission is how we help customers; it is about embedding AI across their core business functions.',
        explanation:
          'Our mission is to enable customers to become AI-native enterprises by embedding AI across their core business functions.',
      },
      {
        topic: 'what-we-do',
        text: 'Which of these is one of the services LevelShift delivers?',
        options: [
          'Data Modernization',
          'Hardware manufacturing',
          'Retail banking',
          'Logistics and shipping',
        ],
        hint: 'Our one-line summary: AI-native enterprise solutions across data, integration and applications.',
        explanation:
          'We deliver Enterprise AI, Data Modernization, Enterprise Integration and Enterprise Applications, plus DevOps and Test Data Management and Business Process Services.',
      },
      {
        topic: 'what-we-do',
        text: 'Which company named LevelShift its Partner of the Year?',
        options: ['Perforce', 'Forrester', 'ISG', 'Gartner'],
        hint: 'It is our technology partner for DevOps and Test Data Management.',
        explanation:
          'Perforce named us Partner of the Year. Forrester and ISG are analyst firms that featured us in their reports.',
      },
      {
        topic: 'what-we-do',
        text: 'Roughly how many pre-built AI agents does LevelShift offer to get customers started?',
        options: [
          'More than 150',
          'About 5',
          'About 20',
          'None; every agent is built from scratch',
        ],
        hint: 'It is part of Enterprise AI, and the number is in the hundreds.',
        explanation:
          'We offer more than one hundred and fifty pre-built AI agents, which help customers move AI from pilot to production quickly.',
      },
      {
        topic: 'shifteva',
        text: 'In a Living Enterprise built with ShiftEVA, who stays in control?',
        options: [
          'Humans',
          'The AI model itself',
          'An external vendor',
          'Nobody: it is fully automatic',
        ],
        hint: 'AI assists, but who decides?',
        explanation:
          'Humans stay in control. The Living Enterprise speeds up decisions and keeps learning, but people stay in charge.',
      },
      {
        topic: 'shifteva',
        text: 'How does LevelShift describe a Living Enterprise?',
        options: [
          'One that senses, learns and evolves',
          'One that never changes its processes',
          'One that is fully outsourced',
          'One that runs without any feedback',
        ],
        hint: 'Think of something alive.',
        explanation:
          'A Living Enterprise senses, learns and evolves. ShiftEVA gets there by reimagining for autonomy, observing through unified telemetry and learning from a feedback loop.',
      },
      {
        topic: 'shifteva',
        text: 'Which of these is one of the three ShiftEVA steps?',
        options: [
          'Observe through unified telemetry',
          'Remove people from every decision',
          'Freeze all processes',
          'Outsource the feedback loop',
        ],
        hint: 'The three steps are reimagine, observe and learn.',
        explanation:
          'ShiftEVA works in three steps: reimagine for autonomy, observe through unified telemetry, and learn from a feedback loop.',
      },
      {
        topic: 'milestones',
        text: 'In which year did the three companies become one brand, LevelShift?',
        options: ['2025', '1998', '2012', '2020'],
        hint: 'It is the last of the four dates in our story.',
        explanation:
          'The story runs 1998, 2012, 2020, and then 2025, when PreludeSys, DemandBlue and DemandDynamics became one brand: LevelShift.',
      },
      {
        topic: 'milestones',
        text: 'What did DemandBlue, launched in 2012, focus on?',
        options: [
          'Salesforce',
          'Microsoft Dynamics 365',
          'Managed IT services',
          'Hardware manufacturing',
        ],
        hint: 'Think CRM, and a partner tier called Summit.',
        explanation:
          'DemandBlue took us into Salesforce and grew into a Summit-tier Salesforce partner. Blue, like the Salesforce cloud, is an easy way to remember it.',
      },
      {
        topic: 'milestones',
        text: 'Which company was founded first, in 1998?',
        options: ['PreludeSys', 'DemandBlue', 'DemandDynamics', 'LevelShift'],
        hint: 'Its name suggests the opening of a story.',
        explanation:
          'PreludeSys came first, in 1998. A prelude is the opening of a piece of music, and this was where it all began.',
      },
    ],
  },

  /* ---------------------------------------------------------------- */
  /* 2. Founders' Introduction (assets/content/founders.md, from levelshift.com) */
  /* ---------------------------------------------------------------- */
  {
    slug: 'founders-introduction',
    title: "Founders' Introduction",
    description:
      'Meet our founders and the leadership team: what they believe, how they grew with the company, and where we are going.',
    avatar: 'founderRaj',
    requiresAcknowledgment: false,
    steps: [
      {
        type: 'VIDEO',
        title: 'Meet Rajamannar Abboy',
        topic: 'founders-introduction',
        emotion: 'FRIENDLY',
        avatar: 'founderRaj',
        segs: [
          [
            "Welcome to the team. I'm Rajamannar Abboy, one of the founders of LevelShift, and a Director of the company.",
            'FRIENDLY',
            'NOD',
          ],
          [
            'Our story began in 1998 as PreludeSys, working on enterprise systems, managed IT and digital operations. Today, that same story continues as LevelShift, an AI transformation partner.',
            'PROUD',
            'SHOW_FRONT',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Meet Ramki Ramakrishnen',
        topic: 'founders-introduction',
        emotion: 'HOPEFUL',
        avatar: 'founderRamki',
        segs: [
          [
            "And I'm Ramki Ramakrishnen, one of our founders. Welcome! I'm so glad you're here.",
            'CHEERFUL',
            'WAVE',
          ],
          [
            "In the next few minutes, we'll share what we believe, introduce the people who lead LevelShift, and tell you where we're going next.",
            'FRIENDLY',
            'COUNT_THREE',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'What Drives Us',
        topic: 'vision',
        emotion: 'HOPEFUL',
        avatar: 'founderRaj',
        segs: [
          [
            'Our mission is to enable customers to become AI-native enterprises, with AI embedded across their core business functions.',
            'SERIOUS',
            'SHOW_FRONT',
          ],
          [
            'Our vision is to be the trusted strategic partner they turn to on that journey.',
            'HOPEFUL',
            'OPEN_ARMS',
          ],
          [
            'And we build all of it on one principle: people first, with humans always in control of AI.',
            'EMPATHETIC',
            'HAND_ON_HEART',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'What Our Leaders Believe',
        topic: 'vision',
        emotion: 'FRIENDLY',
        avatar: 'founderRamki',
        segs: [
          [
            "Here are five beliefs you'll hear from our leaders again and again.",
            'FRIENDLY',
            'OPEN_ARMS',
          ],
          [
            'One: people define the value. As our CEO, Kiran Babu Chandra, puts it: technology defines the era, but people define the value.',
            'PROUD',
            'COUNT_ONE',
          ],
          [
            'Two: scale is earned. Our COO, Chandramohan Parlapalli, calls it repeatable excellence: disciplined processes, data-driven decisions and accountable ownership.',
            'SERIOUS',
            'COUNT_TWO',
          ],
          [
            'Three: AI is an enabler, not a replacement. Our CTO, Manoj Chandra, reminds us that the real advantage lies in understanding AI deeply, and keeping control.',
            'HOPEFUL',
            'COUNT_THREE',
          ],
          [
            'Four: discipline and trust. Our CFO, Rangesh Rajaram, asks us to secure data and use it with discipline and trust.',
            'SERIOUS',
            'HAND_ON_HEART',
          ],
          [
            'And five: data comes first. As Kumar Vellore says, the integrity of your data decides the quality of your AI outcomes.',
            'NEUTRAL',
            'NOD',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'founders' },
      {
        type: 'VIDEO',
        title: 'Growing with Our People',
        topic: 'growth-story',
        emotion: 'PROUD',
        avatar: 'founderRaj',
        segs: [
          [
            "Here is something I'm proud of. Many of our leaders have grown with this company for more than two decades.",
            'PROUD',
            'NOD',
          ],
          [
            'Manoj Chandra, Rangesh Rajaram and Selva Pandian have been with us since 2000, and Chandramohan Parlapalli and Muthukumar Ramalingam since 2001.',
            'NEUTRAL',
            'COUNT_TWO',
          ],
          [
            'Muthu, our Chief Marketing Officer, has worked across software development, delivery, operations, quality and marketing. That is what developing talent from within looks like.',
            'HOPEFUL',
            'HAND_ON_HEART',
          ],
          [
            'And Selva was a founding member of our On Demand Services model, which gives customers flexible access to expert help.',
            'NEUTRAL',
            'POINT_RIGHT',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Our Leadership Team',
        topic: 'leadership',
        emotion: 'PROUD',
        avatar: 'founderRamki',
        segs: [
          [
            'Now, the team that guides LevelShift today. Many bring more than twenty-five years of experience, from organizations such as Microsoft, Intel and Capgemini.',
            'PROUD',
            'SHOW_FRONT',
          ],
          [
            'Kiran Babu Chandra, our Chief Executive Officer, guides our strategic direction and growth. Chandramohan Parlapalli, our Chief Operating Officer, turns strategy into execution at scale.',
            'NEUTRAL',
            'COUNT_TWO',
          ],
          [
            'Manoj Chandra, our Chief Technology Officer, leads technology innovation and delivery strategy. Rangesh Rajaram, our Chief Financial Officer, oversees finance, compliance, vendor management and administration.',
            'NEUTRAL',
            'COUNT_TWO',
          ],
          [
            'Muthukumar Ramalingam leads marketing. Selva Pandian heads our Cloud Practice, Kumar Vellore heads Data, Analytics and Enterprise Intelligence, and Thiyagarajan Velayutham leads Strategic Accounts.',
            'FRIENDLY',
            'POINT_RIGHT',
          ],
          [
            "Don't worry about remembering every name today. You'll meet many of them soon.",
            'CHEERFUL',
            'NOD',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'growth' },
      {
        type: 'VIDEO',
        title: "Where We're Going",
        topic: 'future-goals',
        emotion: 'ENCOURAGING',
        avatar: 'founderRaj',
        segs: [
          [
            'Looking ahead, we are building the Living Enterprise: helping customers become AI-native, with humans always in control.',
            'HOPEFUL',
            'POINT_RIGHT',
          ],
          [
            'What does that mean for you? You have joined a company that puts people first and grows its leaders from within.',
            'FRIENDLY',
            'OPEN_ARMS',
          ],
          [
            'So our ask is simple. Keep learning. Own your work. And use AI as an enabler, never as a replacement for good judgment.',
            'ENCOURAGING',
            'COUNT_THREE',
          ],
        ],
      },
      {
        type: 'TRANSITION',
        avatar: 'founderRamki',
        segs: [
          [
            'Now, what does it actually feel like to work here? Zara will tell you about our culture.',
            'CHEERFUL',
            'HAND_ON_HEART',
          ],
        ],
      },
    ],
    questions: [
      {
        topic: 'founders',
        text: 'Our CEO says "technology defines the era, but..." what defines the value?',
        options: ['People', 'Technology on its own', 'Budgets', 'Market share'],
        hint: 'It is the same thing our culture puts first.',
        explanation:
          'People define the value. Kiran Babu Chandra believes people drive transformation, which is why we invest in developing future leaders.',
      },
      {
        topic: 'founders',
        text: 'How does our CTO, Manoj Chandra, say AI should be used?',
        options: [
          'As an enabler, not a replacement',
          'As a full replacement for people',
          'Only for marketing',
          'Not at all',
        ],
        hint: 'He talks about understanding AI deeply and keeping control.',
        explanation:
          'AI is an enabler, not a replacement. The real advantage lies in understanding it deeply and keeping control.',
      },
      {
        topic: 'founders',
        text: 'According to our COO, what is scale earned through?',
        options: [
          'Repeatable excellence',
          'Working longer hours',
          'Hiring as fast as possible',
          'Luck',
        ],
        hint: 'Disciplined processes, data-driven decisions and accountable ownership.',
        explanation:
          'Scale is earned through repeatable excellence: disciplined processes, data-driven decisions and accountable ownership.',
      },
      {
        topic: 'growth',
        text: 'Selva Pandian was a founding member of which LevelShift service model?',
        options: [
          'On Demand Services',
          'Pay Per Ticket',
          'Fixed Bench Staffing',
          'Offshore-Only Delivery',
        ],
        hint: 'The name says customers get help exactly when they ask for it.',
        explanation:
          'On Demand Services gives customers flexible access to expert help, a bit like streaming a film instead of buying the whole cinema.',
      },
      {
        topic: 'growth',
        text: 'Many of our leaders joined in 2000 or 2001 and grew with the company. What does that show?',
        options: [
          'We develop talent from within',
          'We only hire senior leaders from outside',
          'People must stay in one role for their whole career',
          'Marketing is the only path to leadership',
        ],
        hint: 'Muthu worked across development, delivery, operations, quality and marketing before becoming CMO.',
        explanation:
          'We develop talent from within. Many of our leaders have grown with LevelShift for more than two decades, often across several roles.',
      },
      {
        topic: 'growth',
        text: "Who is LevelShift's Chief Executive Officer?",
        options: ['Kiran Babu Chandra', 'Manoj Chandra', 'Rangesh Rajaram', 'Kumar Vellore'],
        hint: 'He believes technology defines the era, but people define the value.',
        explanation:
          'Kiran Babu Chandra is our CEO. Manoj Chandra is CTO, Rangesh Rajaram is CFO, and Kumar Vellore leads Data, Analytics and Enterprise Intelligence.',
      },
    ],
  },

  /* ---------------------------------------------------------------- */
  /* 3. Company Culture (assets/content/culture.md, from levelshift.com) */
  /* ---------------------------------------------------------------- */
  {
    slug: 'company-culture',
    title: 'Company Culture',
    description:
      'What it means to be a Shifter: our values, the Living Enterprise mindset, and how we learn and grow.',
    avatar: 'culture',
    requiresAcknowledgment: false,
    steps: [
      {
        type: 'VIDEO',
        title: 'We Are Shifters',
        topic: 'culture-overview',
        emotion: 'CHEERFUL',
        segs: [
          ["Hi! I'm Zara, and I get the fun part: our culture.", 'CHEERFUL', 'WAVE'],
          [
            "Around here, we call ourselves Shifters: people who find opportunity where others don't.",
            'EXCITED',
            'OPEN_ARMS',
          ],
          [
            'We value people for their talent, their personality and competence, and their ability to learn and grow. It all rests on one belief: the belief in people and performance.',
            'PROUD',
            'SHOW_FRONT',
          ],
          [
            "And it shows. We've been certified as a Great Place to Work six years in a row, from 2021 to 2027.",
            'PROUD',
            'APPLAUD',
          ],
          [
            'Our HR leadership calls respect for people a core operating principle. It shapes how we treat customers, colleagues and everyone in between.',
            'EMPATHETIC',
            'HAND_ON_HEART',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Our Values',
        topic: 'values',
        emotion: 'FRIENDLY',
        segs: [
          [
            "Our values come straight from our leaders' own words. There are seven, and I think of them in three groups.",
            'FRIENDLY',
            'COUNT_THREE',
          ],
          [
            'First, people. People first: technology defines the era, but people define the value. And customer intent: understand what customers need, with the right context at the right time.',
            'PROUD',
            'COUNT_ONE',
          ],
          [
            'Second, how we work. Repeatable excellence: disciplined processes, data-driven decisions and accountable ownership. Discipline and trust: protect data and use it responsibly. And data integrity: good AI starts with trustworthy data.',
            'SERIOUS',
            'COUNT_TWO',
          ],
          [
            "Third, AI. Humans in control of AI: understand it deeply, and use it as an enabler, never a replacement. And an AI-first mindset: AI isn't just a shift in technology, it's a shift in mindset.",
            'HOPEFUL',
            'COUNT_THREE',
          ],
          [
            'Seven values, one idea: good people, doing disciplined work, with AI on their side.',
            'CHEERFUL',
            'THUMBS_UP',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'values' },
      {
        type: 'VIDEO',
        title: 'The Living Enterprise Mindset',
        topic: 'living-enterprise',
        emotion: 'HOPEFUL',
        segs: [
          [
            'We help customers build a Living Enterprise, one that senses, learns and evolves. And we try to work the same way ourselves.',
            'HOPEFUL',
            'OPEN_ARMS',
          ],
          [
            'In practice: decide and act quickly, clear away the friction that slows your team down, and own your work.',
            'ENCOURAGING',
            'COUNT_THREE',
          ],
          [
            "Learn from every round of feedback. And remember who is in charge: AI supports your judgment, it doesn't replace it.",
            'SERIOUS',
            'HAND_ON_HEART',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'living-enterprise' },
      {
        type: 'VIDEO',
        title: 'Learning and Growth',
        topic: 'growth',
        emotion: 'HOPEFUL',
        segs: [
          [
            "Shifters never stop learning, and you'll be in good company: more than five hundred certified experts across Salesforce, Microsoft, Boomi and AI.",
            'PROUD',
            'SHOW_FRONT',
          ],
          [
            'Certifications matter here, so go after them. And make use of our Centres of Excellence in AI, Integration and Test Data Management.',
            'HOPEFUL',
            'POINT_RIGHT',
          ],
          [
            'Growth here is real. Many of our leaders joined more than twenty years ago and grew with the company, often across several roles.',
            'ENCOURAGING',
            'NOD',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'A Quick Safety Tip',
        topic: 'growth',
        emotion: 'SERIOUS',
        segs: [
          [
            'One practical tip before I go. Scammers sometimes send fake job offers in our name, so warn any friends who want to join us.',
            'SERIOUS',
            'CAUTION',
          ],
          [
            'Our recruiters only use levelshift.com email addresses, and LevelShift never asks for fees during hiring. If something looks off, check with joinus at levelshift dot com.',
            'SERIOUS',
            'COUNT_TWO',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'growth' },
      {
        type: 'VIDEO',
        title: 'Our Culture in One Line',
        topic: 'motto',
        emotion: 'PROUD',
        segs: [
          [
            'If you remember just one line about our culture, make it this one.',
            'FRIENDLY',
            'COUNT_ONE',
          ],
          [
            'People first, humans in control, and an enterprise built to evolve.',
            'PROUD',
            'HAND_ON_HEART',
          ],
          ["And now it's yours too!", 'CHEERFUL', 'THUMBS_UP'],
        ],
      },
      {
        type: 'TRANSITION',
        segs: [
          [
            'A great culture also needs clear ground rules. Arjun is up next with the policies that matter most.',
            'FRIENDLY',
            'THUMBS_UP',
          ],
        ],
      },
    ],
    questions: [
      {
        topic: 'values',
        text: 'What do LevelShift people call themselves?',
        options: ['Shifters', 'Levelers', 'Movers', 'Builders'],
        hint: 'It comes from the second half of our company name.',
        explanation: "We're Shifters: people who find opportunity where others don't.",
      },
      {
        topic: 'values',
        text: 'What belief does our culture rest on?',
        options: [
          'The belief in people and performance',
          'Seniority above everything',
          'Technology before people',
          'Speed at any cost',
        ],
        hint: 'It pairs who we are with what we deliver.',
        explanation:
          'Our culture rests on the belief in people and performance. We value talent, personality, competence and the ability to learn and grow.',
      },
      {
        topic: 'values',
        text: 'Which value says AI should be an enabler, never a replacement?',
        options: [
          'Humans in control of AI',
          'Repeatable excellence',
          'Customer intent',
          'Data integrity',
        ],
        hint: 'It is about who makes the final call.',
        explanation:
          'Humans in control of AI: understand AI deeply and use it as an enabler, never a replacement.',
      },
      {
        topic: 'values',
        text: 'How many years in a row has LevelShift been certified as a Great Place to Work?',
        options: ['Six (2021 to 2027)', 'One', 'Two', 'Ten'],
        hint: 'The run of certificates starts in 2021.',
        explanation:
          'Six years in a row, from 2021 to 2027. Our HR leadership calls respect for people a core operating principle.',
      },
      {
        topic: 'living-enterprise',
        text: 'What does working with a Living Enterprise mindset ask of you?',
        options: [
          'Decide and act quickly, remove friction, and own your work',
          'Wait for instructions before every step',
          'Avoid feedback so work is not interrupted',
          'Let AI make the final decisions',
        ],
        hint: 'There are three parts, and the last one is about ownership.',
        explanation:
          'Decide and act quickly, clear away the friction that slows the team down, own your work, and learn from every round of feedback.',
      },
      {
        topic: 'living-enterprise',
        text: 'In the Living Enterprise mindset, what is the role of AI?',
        options: [
          "It supports people; it doesn't replace their judgment",
          'It replaces people entirely',
          'It is never used',
          'It makes every decision without review',
        ],
        hint: 'Humans stay in control.',
        explanation:
          "AI supports people; it doesn't replace their judgment. Humans stay in control.",
      },
      {
        topic: 'growth',
        text: 'A "recruiter" emails a friend from a personal email address and asks for a fee to process a LevelShift offer. What should they do?',
        options: [
          'Treat it as fraud and check with joinus@levelshift.com',
          'Pay the fee quickly so the offer is not lost',
          'Reply with their bank details',
          'Forward the fee to HR later',
        ],
        hint: 'Our recruiters only use one email domain, and they never ask for fees.',
        explanation:
          'It is fraud. LevelShift recruiters only use @levelshift.com addresses and never ask for fees. Check with joinus@levelshift.com.',
      },
      {
        topic: 'growth',
        text: 'In which areas does LevelShift have Centres of Excellence you can learn from?',
        options: [
          'AI, Integration and Test Data Management',
          'Hardware, Logistics and Retail',
          'Payroll, Travel and Facilities',
          'Gaming, Media and Sports',
        ],
        hint: 'One of them is the technology at the heart of our mission.',
        explanation:
          'Our Centres of Excellence cover AI, Integration and Test Data Management. Together with certifications, they are a big part of how Shifters learn and grow.',
      },
    ],
  },

  /* ---------------------------------------------------------------- */
  /* 4. Company Policies (assets/content/policies.md) */
  /* ---------------------------------------------------------------- */
  {
    slug: 'company-policies',
    title: 'Company Policies',
    description:
      'Leave, attendance, the code of conduct and what we expect from every employee, in plain language.',
    avatar: 'policies',
    requiresAcknowledgment: true,
    steps: [
      {
        type: 'VIDEO',
        title: 'Policies Overview',
        topic: 'overview',
        emotion: 'FRIENDLY',
        segs: [
          [
            "Hello, I'm Arjun. Policies don't have to be dull, so I'll keep this short and practical.",
            'FRIENDLY',
            'WAVE',
          ],
          [
            'Four things: leave, attendance, our code of conduct, and what we expect from every employee.',
            'NEUTRAL',
            'SHOW_FRONT',
          ],
          [
            'One note first. This is a summary. For complete details, your entitlements and the latest updates, always refer to the official HR policy documents, or simply ask HR.',
            'SERIOUS',
            'NOD',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Types of Leave',
        topic: 'leave',
        emotion: 'FRIENDLY',
        segs: [
          [
            "Let's start with the good part: time off. We want you to keep a healthy work-life balance and come back refreshed.",
            'FRIENDLY',
            'OPEN_ARMS',
          ],
          [
            "Three types you'll use most. Privileged or earned leave, for planned vacations and personal time. Casual leave, for short, unplanned personal needs. And sick leave, for illness or medical needs.",
            'NEUTRAL',
            'COUNT_THREE',
          ],
          [
            "Life's bigger moments are covered too: maternity leave, as per company policy and applicable law, paternity leave, and bereavement leave if you lose a family member.",
            'EMPATHETIC',
            'HAND_ON_HEART',
          ],
          [
            'Where applicable, approved extra work earns compensatory off. And public and company holidays follow the published holiday calendar.',
            'FRIENDLY',
            'SHOW_FRONT',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Applying for Leave',
        topic: 'leave',
        emotion: 'NEUTRAL',
        segs: [
          [
            "Applying is simple. Use the approved HRMS system, and get your manager's approval before you take planned leave.",
            'NEUTRAL',
            'COUNT_ONE',
          ],
          [
            'Unwell, or facing an emergency? Inform your reporting manager immediately.',
            'EMPATHETIC',
            'NOD',
          ],
          [
            'Going on an extended leave? Complete a proper knowledge transfer first. And always stay within your leave balance.',
            'SERIOUS',
            'COUNT_TWO',
          ],
          [
            'Three habits your team will thank you for: plan vacations in advance, avoid critical project milestones where you can, and keep everyone informed about your availability and handovers.',
            'FRIENDLY',
            'COUNT_THREE',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'leave' },
      {
        type: 'VIDEO',
        title: 'Attendance',
        topic: 'attendance',
        emotion: 'NEUTRAL',
        segs: [
          [
            'Showing up reliably is one of the simplest ways to earn trust. Follow your assigned schedule, join meetings on time, and stay available during working hours.',
            'NEUTRAL',
            'COUNT_THREE',
          ],
          [
            "Keep your calendar updated with leave, holidays and planned absences, and follow your team's hybrid, remote or in-office guidelines.",
            'NEUTRAL',
            'NOD',
          ],
          [
            'Running late for a meeting, with a customer or a colleague? Let the people involved know as early as you can.',
            'SERIOUS',
            'COUNT_ONE',
          ],
          [
            'If you are absent, notify your manager promptly, update the attendance system accurately, and provide supporting documents if they are required.',
            'SERIOUS',
            'COUNT_TWO',
          ],
          [
            'And when you work remotely: a stable internet connection, steady productivity, and reachable during agreed business hours.',
            'FRIENDLY',
            'COUNT_THREE',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'attendance' },
      {
        type: 'VIDEO',
        title: 'Code of Conduct',
        topic: 'conduct',
        emotion: 'SERIOUS',
        segs: [
          [
            'Now, how we behave. We expect everyone to keep the highest standards of professional and ethical behaviour.',
            'SERIOUS',
            'SHOW_FRONT',
          ],
          [
            'Respect comes first: treat everyone with dignity, communicate professionally, work as a team, and help build an inclusive workplace.',
            'FRIENDLY',
            'OPEN_ARMS',
          ],
          [
            'Then integrity: act honestly and transparently, protect confidential information, avoid conflicts of interest, and comply with company policies and the law.',
            'SERIOUS',
            'HAND_ON_HEART',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Zero Tolerance and Security',
        topic: 'conduct',
        emotion: 'SERIOUS',
        segs: [
          [
            'Some things are never acceptable. We have zero tolerance for harassment, discrimination, bullying, retaliation and unethical conduct.',
            'SERIOUS',
            'CAUTION',
          ],
          [
            'If you experience or witness any of these, report it to your manager or HR. Speaking up is always the right thing to do.',
            'EMPATHETIC',
            'HAND_ON_HEART',
          ],
          [
            'The code of conduct also covers information security: safeguard customer and company data, use company resources responsibly, follow our cybersecurity policies, and report security incidents immediately.',
            'SERIOUS',
            'NOD',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'conduct' },
      {
        type: 'VIDEO',
        title: 'What We Expect from You',
        topic: 'expectations',
        emotion: 'ENCOURAGING',
        segs: [
          ['Finally, six things we expect from every Shifter.', 'FRIENDLY', 'OPEN_ARMS'],
          [
            'Ownership: take responsibility for your tasks, deliverables, commitments and the quality of your work.',
            'NEUTRAL',
            'COUNT_ONE',
          ],
          [
            'Collaboration: work well with your team, your manager, other teams and our customers.',
            'FRIENDLY',
            'COUNT_TWO',
          ],
          [
            'Continuous learning: upgrade your skills, pursue certifications and explore emerging technologies.',
            'HOPEFUL',
            'COUNT_THREE',
          ],
          [
            'Customer focus: understand what customers need, act with urgency and professionalism, and keep service standards high.',
            'NEUTRAL',
            'SHOW_FRONT',
          ],
          [
            'An innovation mindset: suggest improvements, embrace AI and automation, and drive efficiency.',
            'EXCITED',
            'POINT_RIGHT',
          ],
          [
            'And accountability: be reliable, be transparent, communicate on time, and stay committed to results.',
            'ENCOURAGING',
            'THUMBS_UP',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'expectations' },
      {
        type: 'ACKNOWLEDGMENT',
        title: 'Company Policies',
        topic: 'company-policies',
        ackText:
          "I confirm that I have gone through the summary of LevelShift's Leave, Attendance and Code of Conduct policies and the expectations of every employee. I understand that the official HR policy documents contain the full details that apply to me, and that I can contact HR with any questions.",
      },
      {
        type: 'TRANSITION',
        segs: [
          [
            'Thank you. Next, Priya will cover compliance: how we keep each other, and our data, safe.',
            'FRIENDLY',
            'NOD',
          ],
        ],
      },
    ],
    questions: [
      {
        topic: 'leave',
        text: 'How should you apply for planned leave?',
        options: [
          'Through the HRMS system, with manager approval beforehand',
          'By messaging a teammate',
          'By blocking your calendar only',
          'By informing HR after you return',
        ],
        hint: 'There is an approved system, and one person whose approval you need first.',
        explanation:
          'Planned leave goes through the HRMS system with your manager approving it in advance. That way your team can plan around you, and your leave balance stays accurate.',
      },
      {
        topic: 'leave',
        text: "You wake up unwell and can't work today. What should you do first?",
        options: [
          'Inform your reporting manager immediately',
          'Mention it when you are back',
          'Ask a colleague to quietly cover for you',
          'Post about it in a social chat group',
        ],
        hint: 'Think about who needs to know so your work can be covered.',
        explanation:
          'Tell your reporting manager straight away. Nobody minds that you are unwell; what causes trouble is a team finding out at the stand-up that you are missing.',
      },
      {
        topic: 'leave',
        text: 'Which type of leave is meant for short, unplanned personal needs?',
        options: [
          'Casual leave',
          'Privileged or earned leave',
          'Bereavement leave',
          'Compensatory off',
        ],
        hint: 'It is the most informal-sounding of the leave types.',
        explanation:
          'Casual leave covers short, unplanned personal needs. Earned leave is for planned vacations, and sick leave is for illness.',
      },
      {
        topic: 'leave',
        text: 'What should you do before going on an extended leave?',
        options: [
          'Complete a proper knowledge transfer',
          'Turn off all notifications without telling anyone',
          'Leave your work for the team to figure out',
          'Nothing; it is not needed',
        ],
        hint: 'Your team needs to keep things moving while you are away.',
        explanation:
          'Hand over properly before a long break, so your team can carry on smoothly and you can switch off with a clear mind.',
      },
      {
        topic: 'attendance',
        text: 'You are working remotely today. Which of these is expected?',
        options: [
          'Stay reachable during agreed business hours',
          'Reply only to messages from your manager',
          'Switch off your laptop whenever you like',
          'Work only when the internet happens to be fast',
        ],
        hint: 'Remote work still needs you to be available to your team.',
        explanation:
          'When you work remotely, keep a stable connection, maintain your productivity, and stay reachable during agreed business hours.',
      },
      {
        topic: 'attendance',
        text: 'You will be late for a customer meeting. What should you do?',
        options: [
          'Inform the people involved as early as possible',
          'Join late without saying anything',
          'Skip the meeting altogether',
          'Explain the next day',
        ],
        hint: 'Punctuality includes letting people know about delays.',
        explanation:
          "Let the people involved know as early as you can. A quick heads-up respects everyone's time.",
      },
      {
        topic: 'conduct',
        text: 'Which of these does LevelShift have zero tolerance for?',
        options: [
          'Retaliation',
          'Asking questions',
          'Disagreeing respectfully',
          'Taking approved leave',
        ],
        hint: 'It means punishing someone for speaking up.',
        explanation:
          'Retaliation is on the zero-tolerance list along with harassment, discrimination, bullying and unethical conduct. People must feel safe to raise concerns.',
      },
      {
        topic: 'conduct',
        text: 'What should you do with confidential information?',
        options: [
          'Protect it and share it only with authorized people',
          'Share it with friends at other companies if it seems harmless',
          'Keep a copy in your personal cloud storage',
          'Post it online once names are removed',
        ],
        hint: 'Integrity includes one word for this: "protect".',
        explanation:
          'Confidential information is protected and shared only with people authorized to see it. Our customers trust us with their business, and we keep that trust.',
      },
      {
        topic: 'conduct',
        text: 'You witness a colleague being bullied. What should you do?',
        options: [
          'Report it to your manager or HR',
          'Ignore it; it is not your business',
          'Wait until it happens again',
          'Discuss it on social media',
        ],
        hint: 'You do not have to be the person affected to report it.',
        explanation:
          'If you experience or witness harassment, discrimination or bullying, report it to your manager or HR. Speaking up protects everyone.',
      },
      {
        topic: 'expectations',
        text: 'Which employee expectation is about taking responsibility for your tasks and the quality of your work?',
        options: ['Ownership', 'Innovation mindset', 'Customer focus', 'Continuous learning'],
        hint: 'If it is yours, you own it.',
        explanation:
          'Ownership means taking responsibility for your assigned tasks, deliverables, commitments and the quality of your work.',
      },
      {
        topic: 'expectations',
        text: 'What does the Accountability expectation involve?',
        options: [
          'Reliability, transparency, timely communication and commitment to results',
          'Working long hours no matter what',
          'Never asking for help',
          'Keeping problems private until they are solved',
        ],
        hint: 'It is about others being able to count on you.',
        explanation:
          'Accountability means being reliable and transparent, communicating on time, and staying committed to results.',
      },
    ],
  },

  /* ---------------------------------------------------------------- */
  /* 5. Compliance and Workplace Safety (assets/content/compliance.md) */
  /* ---------------------------------------------------------------- */
  {
    slug: 'compliance-and-workplace-safety',
    title: 'Compliance and Workplace Safety',
    description:
      'POSH, information security and data protection: what each one means, and what you need to do.',
    avatar: 'compliance',
    requiresAcknowledgment: true,
    steps: [
      {
        type: 'VIDEO',
        title: 'Why Compliance Matters',
        topic: 'overview',
        emotion: 'SERIOUS',
        segs: [
          [
            "I'm Priya. This section protects you, your colleagues and our customers, so I'll ask for your full attention.",
            'SERIOUS',
            'NOD',
          ],
          [
            'Every employee is expected to follow legal, ethical and organizational standards. That is how our workplace stays safe, secure and professional.',
            'SERIOUS',
            'SHOW_FRONT',
          ],
          [
            "We'll cover three areas: POSH, which is the prevention of sexual harassment; information security; and data protection. After each one, you'll confirm that you've understood.",
            'NEUTRAL',
            'COUNT_THREE',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'What Is POSH?',
        topic: 'posh',
        emotion: 'SERIOUS',
        segs: [
          [
            'POSH stands for Prevention of Sexual Harassment at the Workplace. In India, it is governed by the Sexual Harassment of Women at Workplace Prevention, Prohibition and Redressal Act of 2013.',
            'SERIOUS',
            'SHOW_FRONT',
          ],
          [
            'Its objective is to give every employee a workplace that is safe, respectful, inclusive, and free from harassment and discrimination.',
            'EMPATHETIC',
            'HAND_ON_HEART',
          ],
          [
            'Every one of us has a part to play. Treat colleagues with dignity and respect, maintain professional boundaries, and avoid inappropriate verbal, physical or digital behaviour.',
            'SERIOUS',
            'COUNT_THREE',
          ],
          [
            'Report incidents without fear of retaliation, and cooperate fully if there is an investigation.',
            'SERIOUS',
            'NOD',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Recognizing and Reporting Harassment',
        topic: 'posh',
        emotion: 'EMPATHETIC',
        segs: [
          [
            'Unacceptable conduct takes three forms. Verbal: sexually suggestive comments, inappropriate jokes or offensive remarks.',
            'SERIOUS',
            'COUNT_ONE',
          ],
          [
            "Physical: unwanted touching, physical intimidation, or invading someone's personal space.",
            'SERIOUS',
            'COUNT_TWO',
          ],
          [
            'And digital: inappropriate messages, sharing offensive content, or unwanted communication through email, Teams, WhatsApp or social media.',
            'SERIOUS',
            'COUNT_THREE',
          ],
          [
            'If you experience or witness harassment, report it immediately. Contact HR or the Internal Committee, known as the IC. Provide the relevant details and any evidence, and cooperate with the investigation.',
            'SERIOUS',
            'CAUTION',
          ],
          [
            'Our commitment to you: zero tolerance toward harassment, fair and confidential investigations, protection against retaliation, and respect for every employee.',
            'EMPATHETIC',
            'HAND_ON_HEART',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'posh' },
      {
        type: 'ACKNOWLEDGMENT',
        title: 'POSH',
        topic: 'posh',
        ackText:
          "I confirm that I have understood LevelShift's POSH (Prevention of Sexual Harassment) guidelines, including my responsibilities, what counts as unacceptable verbal, physical or digital conduct, and how to report an incident to HR or the Internal Committee. I understand that LevelShift has zero tolerance for harassment and protects those who report it against retaliation.",
      },
      {
        type: 'VIDEO',
        title: 'Why Security Matters',
        topic: 'information-security',
        emotion: 'SERIOUS',
        segs: [
          [
            "Information security is everyone's responsibility here, including yours, from day one.",
            'SERIOUS',
            'POINT_LEFT',
          ],
          [
            'We handle customer data, business information, intellectual property, employee information and project documentation. A single breach can affect our customers, our employees and our business.',
            'SERIOUS',
            'CAUTION',
          ],
          [
            'Security rests on three principles, often called the CIA triad. Confidentiality: only authorized people can access information.',
            'NEUTRAL',
            'COUNT_ONE',
          ],
          ['Integrity: information stays accurate and unaltered.', 'NEUTRAL', 'COUNT_TWO'],
          [
            'And availability: systems and data are there when they are needed.',
            'NEUTRAL',
            'COUNT_THREE',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Your Security Responsibilities',
        topic: 'information-security',
        emotion: 'SERIOUS',
        segs: [
          [
            'Start with your accounts. Use strong passwords, enable multi-factor authentication, never share your credentials, and lock your system when you step away.',
            'SERIOUS',
            'COUNT_ONE',
          ],
          [
            'Next, email. Verify that the sender is genuine, avoid clicking suspicious links, open attachments only from trusted sources, and report phishing attempts.',
            'NEUTRAL',
            'COUNT_TWO',
          ],
          [
            'Then, devices. Use approved devices only, keep them updated, install authorized software only, and report a lost or stolen device immediately.',
            'NEUTRAL',
            'COUNT_THREE',
          ],
          [
            'And when you work remotely, use secure networks, connect through the VPN where required, and keep confidential information away from anyone around you.',
            'SERIOUS',
            'NOD',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Common Security Threats',
        topic: 'information-security',
        emotion: 'SERIOUS',
        segs: [
          ['Four threats to watch out for.', 'SERIOUS', 'CAUTION'],
          [
            'Phishing: fraudulent emails that try to steal your credentials or information. Malware: malicious software designed to damage systems or gain unauthorized access.',
            'SERIOUS',
            'COUNT_TWO',
          ],
          [
            'Social engineering: manipulating people into revealing confidential information, often by pretending to be someone you trust. And data leakage: sensitive information being exposed, accidentally or on purpose.',
            'SERIOUS',
            'COUNT_TWO',
          ],
          [
            "If something looks suspicious, don't click and don't reply. Report it. Nobody will ever be upset with you for reporting something that turns out to be harmless.",
            'EMPATHETIC',
            'HAND_ON_HEART',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'information-security' },
      {
        type: 'ACKNOWLEDGMENT',
        title: 'Information Security',
        topic: 'information-security',
        ackText:
          'I confirm that I have understood my information security responsibilities at LevelShift, including protecting my accounts, credentials and devices, recognizing phishing and other threats, working securely when remote, and reporting security incidents or lost devices immediately.',
      },
      {
        type: 'VIDEO',
        title: 'Data Protection',
        topic: 'data-protection',
        emotion: 'SERIOUS',
        segs: [
          [
            'Data protection means customer, employee and company information is collected, processed, stored and shared responsibly.',
            'NEUTRAL',
            'SHOW_FRONT',
          ],
          [
            'Customer data includes business information, project data, contact information and transaction records. Employee data includes personal information, payroll and performance records, and identification documents.',
            'NEUTRAL',
            'COUNT_TWO',
          ],
          [
            'And company data includes financial information, strategic plans, intellectual property and internal communications. All of it must be protected.',
            'SERIOUS',
            'COUNT_THREE',
          ],
          [
            'Five principles guide us. Collect only what is needed. Use data responsibly, for authorized work only. Protect sensitive information. Share carefully, only with authorized people and platforms. And dispose of data securely, following company retention policies.',
            'SERIOUS',
            'POINT_RIGHT',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Handling Data Day to Day',
        topic: 'data-protection',
        emotion: 'SERIOUS',
        segs: [
          [
            'Follow your confidentiality agreements, access data only when you are authorized to, and comply with company and regulatory requirements at all times.',
            'SERIOUS',
            'NOD',
          ],
          [
            'Do: use company-approved applications, classify information appropriately, verify recipients before you send an email, and keep your software updated.',
            'FRIENDLY',
            'THUMBS_UP',
          ],
          [
            "Don't: share passwords, forward confidential information without authorization, use unauthorized cloud storage, or download sensitive data you don't need.",
            'SERIOUS',
            'CAUTION',
          ],
          [
            'Never store company data on personal devices, and never leave a device unattended and unlocked. If a data incident happens, report it immediately.',
            'SERIOUS',
            'HAND_ON_HEART',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'data-protection' },
      {
        type: 'ACKNOWLEDGMENT',
        title: 'Data Protection',
        topic: 'data-protection',
        ackText:
          'I confirm that I have understood how to handle customer, employee and company data at LevelShift: accessing it only when authorized and on a need-to-know basis, never storing it on personal devices or unapproved cloud storage, and reporting data incidents immediately.',
      },
      {
        type: 'VIDEO',
        title: 'The Simple Rule',
        topic: 'summary',
        emotion: 'ENCOURAGING',
        segs: [
          [
            "Let's bring it together. POSH: keep the workplace respectful, report harassment immediately, and support an inclusive culture.",
            'SERIOUS',
            'COUNT_ONE',
          ],
          [
            'Security: protect your systems, devices and credentials, and report anything suspicious promptly.',
            'SERIOUS',
            'COUNT_TWO',
          ],
          [
            'Data protection: safeguard customer and company information, access data only on a need-to-know basis, and respect privacy and confidentiality.',
            'SERIOUS',
            'COUNT_THREE',
          ],
          [
            'And one simple rule covers all three: respect people, protect information, follow policies, and report concerns promptly.',
            'ENCOURAGING',
            'THUMBS_UP',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'summary' },
      {
        type: 'TRANSITION',
        segs: [
          [
            'Well done, and thank you for your attention. Now for something lighter: Kabir will introduce our business units.',
            'FRIENDLY',
            'HAND_ON_HEART',
          ],
        ],
      },
    ],
    questions: [
      {
        topic: 'posh',
        text: 'Who should you contact to report sexual harassment?',
        options: [
          'HR or the Internal Committee (IC)',
          'Only your closest colleague',
          'The IT helpdesk',
          'Nobody, unless it happens more than once',
        ],
        hint: 'One is a department; the other is a committee set up for exactly this purpose.',
        explanation:
          'Report to HR or the Internal Committee, straight away. You do not need to wait for it to happen again, and you are protected against retaliation.',
      },
      {
        topic: 'posh',
        text: 'Which of these is an example of digital harassment?',
        options: [
          'Sending unwanted, inappropriate messages on Teams or WhatsApp',
          'Sending a meeting invite',
          'Emailing a project status update',
          'Giving written feedback on a piece of work',
        ],
        hint: 'Look for the option that is both unwanted and inappropriate.',
        explanation:
          'Unwanted, inappropriate messages count as harassment on any channel. The rules of respect are the same on a chat app as they are in a meeting room.',
      },
      {
        topic: 'posh',
        text: 'What happens to someone who reports harassment in good faith?',
        options: [
          'They are protected against retaliation',
          'They must prove it before anyone listens',
          'Their name is shared with the whole company',
          'They are moved to another team',
        ],
        hint: 'Our commitment includes fair and confidential investigations.',
        explanation:
          'People who report are protected against retaliation, and investigations are fair and confidential. That is what makes it safe to speak up.',
      },
      {
        topic: 'information-security',
        text: 'An unexpected email asks you to confirm your password through a link. What should you do?',
        options: [
          "Don't click, and report it as phishing",
          'Click the link to check whether it is real',
          'Forward it to your teammates to ask their opinion',
          'Reply with your password if it looks official',
        ],
        hint: 'Phishing emails are designed to make you click.',
        explanation:
          "Don't click; report it. Phishing works like a fishing lure: it only catches you if you bite. Reporting it also protects the next person who receives it.",
      },
      {
        topic: 'information-security',
        text: 'Which three principles make up information security?',
        options: [
          'Confidentiality, Integrity and Availability',
          'Speed, Cost and Quality',
          'Privacy, Profit and Performance',
          'Access, Audit and Archive',
        ],
        hint: 'Their initials spell C-I-A.',
        explanation:
          'Confidentiality, Integrity and Availability: only the right people see the data, the data stays accurate, and it is there when needed.',
      },
      {
        topic: 'information-security',
        text: 'Your company laptop is stolen. What should you do?',
        options: [
          'Report it immediately',
          'Wait a week in case it turns up',
          'Buy a replacement and say nothing',
          'Report it at your next performance review',
        ],
        hint: 'Every hour a lost device goes unreported is a risk.',
        explanation:
          'Report lost or stolen devices immediately, so access can be blocked before anyone can misuse the data on them.',
      },
      {
        topic: 'information-security',
        text: 'Someone calls pretending to be from IT and asks for your login details. What is this called?',
        options: ['Social engineering', 'Malware', 'Data backup', 'Multi-factor authentication'],
        hint: 'It manipulates people rather than computers.',
        explanation:
          'That is social engineering: manipulating people into revealing confidential information. Never share your credentials, whoever asks.',
      },
      {
        topic: 'data-protection',
        text: 'Where should company data NOT be stored?',
        options: [
          'On personal devices or unauthorized cloud storage',
          'In company-approved applications',
          'In approved project repositories',
          'On company-managed devices',
        ],
        hint: 'Three of the options include the words "company" or "approved".',
        explanation:
          'Company data stays out of personal devices and unapproved cloud storage. Once data leaves our approved systems, we can no longer protect it.',
      },
      {
        topic: 'data-protection',
        text: "What does 'collect only what is needed' mean?",
        options: [
          'Access and use only the information necessary for business purposes',
          'Collect everything, in case it is useful later',
          'Collect data only when a customer forgets to send it',
          'Never collect any data at all',
        ],
        hint: 'The key word is "necessary".',
        explanation:
          'Use only the information the job requires. Data you never collected cannot be leaked, which makes this the simplest protection of all.',
      },
      {
        topic: 'data-protection',
        text: 'Before sending an email with project data, what should you do?',
        options: [
          'Verify the recipients',
          'Add as many people as possible to be safe',
          'Copy it to your personal email first',
          'Remove the subject line',
        ],
        hint: 'One wrong address can expose sensitive information.',
        explanation:
          'Always verify recipients before sending. A mistyped address is an easy way for sensitive information to reach the wrong person.',
      },
      {
        topic: 'summary',
        text: 'What is the simple rule for compliance at LevelShift?',
        options: [
          'Respect people, protect information, follow policies, report concerns promptly',
          'Work fast, ship early, fix later',
          'Ask no questions and follow the crowd',
          'Report concerns only once you are completely sure',
        ],
        hint: 'It has four parts, and the last one is about speaking up quickly.',
        explanation:
          'Respect people, protect information, follow policies, and report concerns promptly. If you remember nothing else from this module, remember that.',
      },
    ],
  },

  /* ---------------------------------------------------------------- */
  /* 6. Business Units (practices and services on levelshift.com)      */
  /* ---------------------------------------------------------------- */
  {
    slug: 'business-units',
    title: 'Business Units',
    description:
      'Meet the five delivery teams, hear from the people who represent them, and see how they work together.',
    avatar: 'business',
    requiresAcknowledgment: false,
    steps: [
      {
        type: 'VIDEO',
        title: 'How We Are Organized',
        topic: 'overview',
        emotion: 'EXCITED',
        segs: [
          [
            "Hey, I'm Kabir! Time for a tour of our delivery teams, and a look at where you fit in.",
            'EXCITED',
            'WAVE',
          ],
          [
            'There are five: the Cloud Practice; Data, Analytics and Enterprise Intelligence; Microsoft Business Applications; the AI COE; and Business Process Services.',
            'FRIENDLY',
            'SHOW_FRONT',
          ],
          [
            "I won't do the talking, though. Each unit's own representative will tell you about their work. And your own unit goes first!",
            'CHEERFUL',
            'POINT_RIGHT',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Cloud Practice',
        topic: 'bu-cloud-practice',
        emotion: 'FRIENDLY',
        avatar: 'repCloud',
        segs: [
          ["Hello! I'm Selva Pandian, and I lead our Cloud Practice.", 'FRIENDLY', 'WAVE'],
          [
            'We help organizations use cloud, data, AI and analytics to solve complex business problems.',
            'FRIENDLY',
            'OPEN_ARMS',
          ],
          [
            'A big part of that is enterprise-scale Salesforce work, with Agentforce, Data Cloud and Field Service, building on our DemandBlue heritage as a Salesforce Summit Partner.',
            'NEUTRAL',
            'SHOW_FRONT',
          ],
          [
            'I was a founding member of our On Demand Services model, and I believe technology works best when it is designed with people in mind.',
            'PROUD',
            'HAND_ON_HEART',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Data, Analytics & Enterprise Intelligence',
        topic: 'bu-data-analytics-ei',
        emotion: 'FRIENDLY',
        avatar: 'repData',
        segs: [
          [
            "Hi, I'm Kumar Vellore, and I lead Data, Analytics and Enterprise Intelligence.",
            'FRIENDLY',
            'NOD',
          ],
          [
            'I believe the future belongs to organizations that combine data, AI and human judgment.',
            'HOPEFUL',
            'OPEN_ARMS',
          ],
          [
            'My team does three things. We modernize data platforms with our LevelShift Data Modernization Framework. We connect systems through enterprise integration. And we look after DevOps and Test Data Management.',
            'NEUTRAL',
            'COUNT_THREE',
          ],
          [
            'We are a Microsoft Fabric Featured Partner and a strategic Databricks partner.',
            'PROUD',
            'SHOW_FRONT',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Microsoft Business Applications',
        topic: 'bu-microsoft-business-applications',
        emotion: 'FRIENDLY',
        avatar: 'repMba',
        segs: [
          ["Hi, I'm Neha, from our Microsoft Business Applications team.", 'FRIENDLY', 'WAVE'],
          [
            'Our team grew out of DemandDynamics, which took us into Microsoft in 2020.',
            'FRIENDLY',
            'POINT_LEFT',
          ],
          [
            'We work with Dynamics 365 for ERP and CRM, from advisory and migration to custom development and support. And we are a Microsoft Solutions Partner.',
            'PROUD',
            'SHOW_FRONT',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'AI COE',
        topic: 'bu-ai-transformation',
        emotion: 'EXCITED',
        avatar: 'repAi',
        segs: [
          ["Hey there, I'm Gana from the AI COE, our AI Center of Excellence!", 'EXCITED', 'WAVE'],
          ['AI runs through everything we do at LevelShift.', 'EXCITED', 'OPEN_ARMS'],
          [
            'Our job is to move AI from pilot to production. That takes strategy, architecture and data governance, then engineering and development, and finally helping people adopt it.',
            'NEUTRAL',
            'COUNT_THREE',
          ],
          [
            'And with more than one hundred and fifty pre-built agents, customers see value quickly.',
            'PROUD',
            'THUMBS_UP',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Business Process Services',
        topic: 'bu-business-process-services',
        emotion: 'FRIENDLY',
        avatar: 'repBps',
        segs: [
          [
            "Hello, I'm Madhavi Parimelazhagan, our Director of KPO Operations, and I lead Business Process Services.",
            'FRIENDLY',
            'NOD',
          ],
          [
            'My team combines AI and machine learning workflows with human review, for medical record review, lease management, financial data processing, data management and contract management.',
            'NEUTRAL',
            'SHOW_FRONT',
          ],
          [
            'The technology does the heavy lifting, and our people make sure every result is right.',
            'PROUD',
            'THUMBS_UP',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'business-units' },
      {
        type: 'VIDEO',
        title: 'How Teams Work Together',
        topic: 'how-teams-work-together',
        emotion: 'FRIENDLY',
        segs: [
          [
            'Thank you, everyone! As you heard, no unit works alone. A typical customer project brings consultants, architects, engineers and delivery teams together around one customer goal.',
            'FRIENDLY',
            'OPEN_ARMS',
          ],
          [
            'Behind them are Strategic Accounts and our company-wide functions: operations, technology, finance and compliance, and marketing.',
            'NEUTRAL',
            'SHOW_FRONT',
          ],
          [
            "So whichever unit you join, you'll work across teams, share what you know, and solve problems together. That's how every customer gets one LevelShift.",
            'CHEERFUL',
            'THUMBS_UP',
          ],
        ],
      },
      {
        type: 'TRANSITION',
        segs: [
          [
            "That's the big picture. One last stop: Anika will wrap things up for you.",
            'CHEERFUL',
            'POINT_RIGHT',
          ],
        ],
      },
    ],
    questions: [
      {
        topic: 'business-units',
        text: 'Which team delivers enterprise-scale Salesforce implementations?',
        options: [
          'Cloud Practice',
          'Data, Analytics & Enterprise Intelligence',
          'Microsoft Business Applications',
          'Business Process Services',
        ],
        hint: 'It is led by Selva Pandian.',
        explanation:
          'The Cloud Practice, led by Selva Pandian, delivers enterprise-scale Salesforce work with Agentforce, Data Cloud and Field Service.',
      },
      {
        topic: 'business-units',
        text: 'Which team works with Dynamics 365?',
        options: [
          'Microsoft Business Applications',
          'Cloud Practice',
          'Data, Analytics & Enterprise Intelligence',
          'AI COE',
        ],
        hint: 'The product is made by the company the team is named after.',
        explanation:
          'Dynamics 365 is a Microsoft product, so it sits with our Microsoft Business Applications team, which grew out of DemandDynamics.',
      },
      {
        topic: 'business-units',
        text: 'Which team covers data modernization and enterprise integration?',
        options: [
          'Data, Analytics & Enterprise Intelligence',
          'Cloud Practice',
          'Microsoft Business Applications',
          'Strategic Accounts',
        ],
        hint: 'It is led by Kumar Vellore.',
        explanation:
          'Data, Analytics and Enterprise Intelligence, led by Kumar Vellore, covers data modernization, enterprise integration, and DevOps and Test Data Management.',
      },
      {
        topic: 'business-units',
        text: 'Which team handles medical record review and lease management?',
        options: [
          'Business Process Services',
          'AI COE',
          'Cloud Practice',
          'Microsoft Business Applications',
        ],
        hint: 'It combines AI workflows with human review, and is led by our Director of KPO Operations.',
        explanation:
          'Business Process Services, led by Madhavi Parimelazhagan, uses AI workflows with human review for medical records, leases, financial data, data management and contracts.',
      },
    ],
  },

  /* ---------------------------------------------------------------- */
  /* 7. Induction Conclusion                                           */
  /* ---------------------------------------------------------------- */
  {
    slug: 'induction-conclusion',
    title: 'Induction Conclusion',
    description: 'A quick look back, three things to remember, and what happens next.',
    avatar: 'closing',
    requiresAcknowledgment: false,
    steps: [
      {
        type: 'VIDEO',
        title: 'You Made It',
        topic: 'recap',
        emotion: 'EXCITED',
        segs: [
          ["Congratulations! You've made it through the whole journey.", 'EXCITED', 'APPLAUD'],
          [
            "I'm Anika, and it's my job to wrap things up. Here's a quick look back.",
            'PROUD',
            'OPEN_ARMS',
          ],
          [
            'You learned who we are: an AI transformation partner, formed from PreludeSys, DemandBlue and DemandDynamics, helping enterprises become AI-native.',
            'NEUTRAL',
            'COUNT_ONE',
          ],
          [
            'You met our founders and leaders, and discovered our culture: Shifters, people first, and humans in control of AI.',
            'FRIENDLY',
            'COUNT_TWO',
          ],
          [
            'And you covered our policies, the compliance essentials, and the teams that deliver for our customers.',
            'NEUTRAL',
            'COUNT_THREE',
          ],
        ],
      },
      {
        type: 'VIDEO',
        title: 'Key Takeaways',
        topic: 'takeaways',
        emotion: 'ENCOURAGING',
        segs: [
          ['If you remember just three things, make them these.', 'FRIENDLY', 'COUNT_THREE'],
          [
            'One: people first. Technology defines the era, but people define the value.',
            'ENCOURAGING',
            'COUNT_ONE',
          ],
          [
            'Two: keep humans in control. Use AI as an enabler, never a replacement, and keep learning.',
            'HOPEFUL',
            'COUNT_TWO',
          ],
          [
            "Three: speak up early. Whether it's a project risk, a security threat or a colleague being treated badly, report it promptly.",
            'SERIOUS',
            'COUNT_THREE',
          ],
        ],
      },
      { type: 'QUESTION', pool: 'takeaways' },
      {
        type: 'VIDEO',
        title: 'Next Steps',
        topic: 'next-steps',
        emotion: 'CHEERFUL',
        segs: [
          [
            'So what happens next? Your manager and HR will help you with team introductions and system access.',
            'FRIENDLY',
            'POINT_RIGHT',
          ],
          [
            'Take some time to read the official HR policy documents. And if you have questions about anything you saw today, just ask your manager or HR.',
            'FRIENDLY',
            'NOD',
          ],
          [
            'One last favour: please share your feedback on the next screen. It helps us make this induction better for everyone who joins after you.',
            'HOPEFUL',
            'HAND_ON_HEART',
          ],
          ["Once again, welcome to LevelShift. We're glad you're here.", 'CHEERFUL', 'WAVE'],
        ],
      },
    ],
    questions: [
      {
        topic: 'takeaways',
        text: 'You notice something that is not right: a project risk, a suspicious email, or a colleague being mistreated. What is the LevelShift way?',
        options: [
          'Speak up early and report it promptly',
          'Wait to see if someone else notices',
          'Deal with it only if it affects you',
          'Mention it at your next annual review',
        ],
        hint: 'It is the third key takeaway.',
        explanation:
          'Speak up early. Whether it is a risk, a threat or a person, raising it promptly is always the right call, and you are protected when you do.',
      },
      {
        topic: 'takeaways',
        text: 'Which line sums up our culture?',
        options: [
          'People first, humans in control, and an enterprise built to evolve',
          'Move fast and break things',
          'Work hard, keep quiet',
          'Technology first, people later',
        ],
        hint: 'It starts with people.',
        explanation:
          'People first, humans in control, and an enterprise built to evolve. That is our culture in one line.',
      },
    ],
  },
];
