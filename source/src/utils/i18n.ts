import { LanguageMode } from '../../shared/types';

export interface LanguageOption {
  name: string;
  nativeName: string;
  code: string;
  rtl?: boolean;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { name: 'English', nativeName: 'English', code: 'en' },
  { name: 'Español', nativeName: 'Español', code: 'es' },
  { name: 'Français', nativeName: 'Français', code: 'fr' },
  { name: 'Deutsch', nativeName: 'Deutsch', code: 'de' },
  { name: '日本語', nativeName: '日本語', code: 'ja' },
  { name: 'हिन्दी', nativeName: 'हिन्दी', code: 'hi' },
  { name: '中文', nativeName: '中文', code: 'zh' },
  { name: 'Português', nativeName: 'Português', code: 'pt' },
  { name: '한국어', nativeName: '한국어', code: 'ko' },
  { name: 'العربية', nativeName: 'العربية', code: 'ar', rtl: true },
];

export const LANGUAGE_MODE_OPTIONS: Array<{
  id: LanguageMode;
  label: string;
  desc: string;
}> = [
  {
    id: 'ui_and_ai',
    label: 'UI + AI (Full)',
    desc: 'Translate Vesper UI and reply in the selected language',
  },
  {
    id: 'auto',
    label: 'Auto-match prompt',
    desc: 'Translate UI, while AI replies in whatever language you write',
  },
  {
    id: 'ai_only',
    label: 'AI reply only',
    desc: 'Keep Vesper UI in English; AI always replies in selected language',
  },
  {
    id: 'bilingual',
    label: 'Bilingual mode',
    desc: 'Translate UI and show side-by-side target language + English',
  },
];

export interface UiStrings {
  newBtn: string;
  search: string;
  projects: string;
  library: string;
  explore: string;
  plugins: string;
  chatsAndTasks: string;
  viewAll: string;
  showLess: string;
  morningThoughts: string;
  afternoonThoughts: string;
  eveningThoughts: string;
  howCanIHelp: string;
  replyPlaceholder: string;
  chat: string;
  cowork: string;
  write: string;
  learn: string;
  code: string;
  lifeStuff: string;
  choice: string;
  settings: string;
  language: string;
  help: string;
  effort: string;
  moreModels: string;
}

const EN: UiStrings = {
  newBtn: 'New',
  search: 'Search',
  projects: 'Projects',
  library: 'Your library',
  explore: 'Explore',
  plugins: 'Plugins',
  chatsAndTasks: 'Chats and tasks',
  viewAll: 'View all',
  showLess: 'Show less',
  morningThoughts: 'Morning thoughts',
  afternoonThoughts: 'Afternoon thoughts',
  eveningThoughts: 'Evening thoughts',
  howCanIHelp: 'How can I help you today?',
  replyPlaceholder: 'Write a message...',
  chat: 'Chat',
  cowork: 'Cowork',
  write: 'Write',
  learn: 'Learn',
  code: 'Code',
  lifeStuff: 'Life stuff',
  choice: "Vesper's choice",
  settings: 'Settings',
  language: 'Language',
  help: 'Help',
  effort: 'Effort',
  moreModels: 'More models',
};

const TRANSLATIONS: Record<string, UiStrings> = {
  English: EN,
  Español: {
    newBtn: 'Nuevo',
    search: 'Buscar',
    projects: 'Proyectos',
    library: 'Tu biblioteca',
    explore: 'Explorar',
    plugins: 'Complementos',
    chatsAndTasks: 'Chats y tareas',
    viewAll: 'Ver todo',
    showLess: 'Ver menos',
    morningThoughts: 'Ideas de la mañana',
    afternoonThoughts: 'Ideas de la tarde',
    eveningThoughts: 'Ideas de la noche',
    howCanIHelp: '¿Cómo puedo ayudarte hoy?',
    replyPlaceholder: 'Responder a Vesper...',
    chat: 'Chat',
    cowork: 'Cowork',
    write: 'Escribir',
    learn: 'Aprender',
    code: 'Código',
    lifeStuff: 'Vida diaria',
    choice: 'Elección de Vesper',
    settings: 'Ajustes',
    language: 'Idioma',
    help: 'Ayuda',
    effort: 'Esfuerzo',
    moreModels: 'Más modelos',
  },
  Français: {
    newBtn: 'Nouveau',
    search: 'Rechercher',
    projects: 'Projets',
    library: 'Votre bibliothèque',
    explore: 'Explorer',
    plugins: 'Extensions',
    chatsAndTasks: 'Discussions et tâches',
    viewAll: 'Tout afficher',
    showLess: 'Réduire',
    morningThoughts: 'Pensées du matin',
    afternoonThoughts: "Pensées de l'après-midi",
    eveningThoughts: 'Pensées du soir',
    howCanIHelp: "Comment puis-je vous aider aujourd'hui ?",
    replyPlaceholder: 'Répondre à Vesper...',
    chat: 'Chat',
    cowork: 'Cowork',
    write: 'Écrire',
    learn: 'Apprendre',
    code: 'Code',
    lifeStuff: 'Quotidien',
    choice: 'Choix de Vesper',
    settings: 'Paramètres',
    language: 'Langue',
    help: 'Aide',
    effort: 'Effort',
    moreModels: 'Plus de modèles',
  },
  Deutsch: {
    newBtn: 'Neu',
    search: 'Suchen',
    projects: 'Projekte',
    library: 'Deine Bibliothek',
    explore: 'Entdecken',
    plugins: 'Plugins',
    chatsAndTasks: 'Chats und Aufgaben',
    viewAll: 'Alle anzeigen',
    showLess: 'Weniger',
    morningThoughts: 'Morgengedanken',
    afternoonThoughts: 'Nachmittagsgedanken',
    eveningThoughts: 'Abendgedanken',
    howCanIHelp: 'Wie kann ich dir heute helfen?',
    replyPlaceholder: 'Vesper antworten...',
    chat: 'Chat',
    cowork: 'Cowork',
    write: 'Schreiben',
    learn: 'Lernen',
    code: 'Code',
    lifeStuff: 'Alltag',
    choice: 'Vespers Wahl',
    settings: 'Einstellungen',
    language: 'Sprache',
    help: 'Hilfe',
    effort: 'Aufwand',
    moreModels: 'Weitere Modelle',
  },
  日本語: {
    newBtn: '新規',
    search: '検索',
    projects: 'プロジェクト',
    library: 'ライブラリ',
    explore: '探索',
    plugins: 'プラグイン',
    chatsAndTasks: 'チャットとタスク',
    viewAll: 'すべて表示',
    showLess: '折りたたむ',
    morningThoughts: '朝の思考',
    afternoonThoughts: '午後の思考',
    eveningThoughts: '夜の思考',
    howCanIHelp: '今日はどのようにお手伝いしましょうか？',
    replyPlaceholder: 'Vesper に返信...',
    chat: 'チャット',
    cowork: 'コワーク',
    write: '書く',
    learn: '学ぶ',
    code: 'コード',
    lifeStuff: '日常',
    choice: 'Vesper の選択',
    settings: '設定',
    language: '言語',
    help: 'ヘルプ',
    effort: '推論深度',
    moreModels: 'その他のモデル',
  },
  हिन्दी: {
    newBtn: 'नया',
    search: 'खोजें',
    projects: 'प्रोजेक्ट्स',
    library: 'आपकी लाइब्रेरी',
    explore: 'एक्सप्लोर',
    plugins: 'प्लगइन्स',
    chatsAndTasks: 'चैट और कार्य',
    viewAll: 'सभी देखें',
    showLess: 'कम दिखाएं',
    morningThoughts: 'सुबह के विचार',
    afternoonThoughts: 'दोपहर के विचार',
    eveningThoughts: 'शाम के विचार',
    howCanIHelp: 'आज मैं आपकी क्या मदद कर सकता हूँ?',
    replyPlaceholder: 'Vesper को उत्तर दें...',
    chat: 'चैट',
    cowork: 'कोवर्क',
    write: 'लिखें',
    learn: 'सीखें',
    code: 'कोड',
    lifeStuff: 'दैनिक जीवन',
    choice: 'Vesper की पसंद',
    settings: 'सेटिंग्स',
    language: 'भाषा',
    help: 'सहायता',
    effort: 'प्रयास स्तर',
    moreModels: 'और मॉडल',
  },
  中文: {
    newBtn: '新建',
    search: '搜索',
    projects: '项目',
    library: '你的资料库',
    explore: '探索',
    plugins: '插件',
    chatsAndTasks: '对话与任务',
    viewAll: '查看全部',
    showLess: '收起',
    morningThoughts: '晨间思考',
    afternoonThoughts: '午后思考',
    eveningThoughts: '晚间思考',
    howCanIHelp: '今天我能帮你做些什么？',
    replyPlaceholder: '回复 Vesper...',
    chat: '对话',
    cowork: '协作',
    write: '写作',
    learn: '学习',
    code: '代码',
    lifeStuff: '日常',
    choice: 'Vesper 推荐',
    settings: '设置',
    language: '语言',
    help: '帮助',
    effort: '思考深度',
    moreModels: '更多模型',
  },
  Português: {
    newBtn: 'Novo',
    search: 'Buscar',
    projects: 'Projetos',
    library: 'Sua biblioteca',
    explore: 'Explorar',
    plugins: 'Plugins',
    chatsAndTasks: 'Chats e tarefas',
    viewAll: 'Ver tudo',
    showLess: 'Mostrar menos',
    morningThoughts: 'Ideias da manhã',
    afternoonThoughts: 'Ideias da tarde',
    eveningThoughts: 'Ideias da noite',
    howCanIHelp: 'Como posso ajudar você hoje?',
    replyPlaceholder: 'Responder ao Vesper...',
    chat: 'Chat',
    cowork: 'Cowork',
    write: 'Escrever',
    learn: 'Aprender',
    code: 'Código',
    lifeStuff: 'Dia a dia',
    choice: 'Escolha do Vesper',
    settings: 'Configurações',
    language: 'Idioma',
    help: 'Ajuda',
    effort: 'Esforço',
    moreModels: 'Mais modelos',
  },
  한국어: {
    newBtn: '새로 만들기',
    search: '검색',
    projects: '프로젝트',
    library: '내 라이브러리',
    explore: '탐색',
    plugins: '플러그인',
    chatsAndTasks: '채팅 및 작업',
    viewAll: '모두 보기',
    showLess: '접기',
    morningThoughts: '아침의 생각',
    afternoonThoughts: '오후의 생각',
    eveningThoughts: '저녁의 생각',
    howCanIHelp: '오늘 무엇을 도와드릴까요?',
    replyPlaceholder: 'Vesper에게 답장...',
    chat: '채팅',
    cowork: '코워크',
    write: '글쓰기',
    learn: '학습',
    code: '코드',
    lifeStuff: '일상',
    choice: 'Vesper의 선택',
    settings: '설정',
    language: '언어',
    help: '도움말',
    effort: '추론 강도',
    moreModels: '더 많은 모델',
  },
  العربية: {
    newBtn: 'جديد',
    search: 'بحث',
    projects: 'المشاريع',
    library: 'مكتبتك',
    explore: 'استكشاف',
    plugins: 'الإضافات',
    chatsAndTasks: 'المحادثات والمهام',
    viewAll: 'عرض الكل',
    showLess: 'عرض أقل',
    morningThoughts: 'أفكار الصباح',
    afternoonThoughts: 'أفكار الظهيرة',
    eveningThoughts: 'أفكار المساء',
    howCanIHelp: 'كيف يمكنني مساعدتك اليوم؟',
    replyPlaceholder: 'الرد على Vesper...',
    chat: 'محادثة',
    cowork: 'تعاون',
    write: 'كتابة',
    learn: 'تعلّم',
    code: 'برمجة',
    lifeStuff: 'الحياة اليومية',
    choice: 'اختيار Vesper',
    settings: 'الإعدادات',
    language: 'اللغة',
    help: 'مساعدة',
    effort: 'الجهد',
    moreModels: 'المزيد من النماذج',
  },
};

export function getUiStrings(language: string, mode: LanguageMode): UiStrings {
  if (mode === 'ai_only') return EN;
  return TRANSLATIONS[language] || EN;
}

export function buildLanguageSystemPrompt(language: string, mode: LanguageMode): string | null {
  if (mode === 'auto') {
    return 'Reply in the same language the user writes in.';
  }
  if (mode === 'bilingual') {
    if (!language || language === 'English') {
      return 'Respond clearly in English.';
    }
    return `Bilingual mode active: provide your response in ${language} followed by clear English translations/explanations.`;
  }
  // ui_and_ai or ai_only
  if (!language || language === 'English') return null;
  return `Always respond in ${language} (even if prompts are in English, unless the user explicitly asks to translate into another language).`;
}
