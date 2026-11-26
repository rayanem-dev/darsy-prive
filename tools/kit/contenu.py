# -*- coding: utf-8 -*-
"""Textes du kit commercial Darsy+ (manuel et présentation) en français, anglais et arabe.
Vocabulaire : session = paquet de N cours ; séance = cours isolé ; « dépenses » ; tarif libre ; la semaine commence le dimanche."""

LIEN = 'https://darsy.jawladev.com/'
LIEN_DEMO = 'https://darsy.jawladev.com/?demo=1'
MAIL = 'darsy@jawladev.com'

# (clé de la capture, titre, paragraphes, puces)
MANUEL = {
 'fr': {
  'titre': 'Darsy+', 'sous': "Manuel d'utilisation — le suivi des cours particuliers de vos enfants",
  'version': 'Version', 'sommaire': 'Sommaire',
  'sections': [
   ('00-connexion', 'Commencer', [
     "Darsy+ réunit au même endroit les cours particuliers de vos enfants : séances, paiements aux professeurs et rappels. Il fonctionne dans le navigateur du téléphone ou de l'ordinateur, sans rien installer, et peut s'ajouter à l'écran d'accueil.",
     "Ouvrez " + LIEN + " puis choisissez : « Créer un compte » pour votre famille, ou « Essayer la démo » pour tout découvrir tout de suite avec des données fictives (remises à zéro chaque nuit).",
   ], [
     "Se connecter : e-mail et mot de passe. Cochez « Rester connecté sur cet appareil » pour 30 jours.",
     "Mot de passe oublié : un lien de réinitialisation vous est envoyé par e-mail.",
     "Démo : le lien " + LIEN_DEMO + " ouvre directement la démonstration ; l'identifiant « demo » avec le mot de passe « demo » fonctionne aussi.",
   ]),
   ('01-accueil', "L'accueil", [
     "L'accueil résume la semaine (elle commence le dimanche) : les séances à venir, ce qui reste à payer, les paiements à prévoir et vos dépenses du mois.",
   ], [
     "Une pastille rouge signale un paiement en attente, orange un paiement proche.",
     "Le bandeau Chauffeur apparaît si un cours utilise un chauffeur.",
     "Touchez une carte pour ouvrir le détail.",
   ]),
   ('02-seances', 'Les séances', [
     "Chaque cours a ses séances, créées automatiquement selon les jours et l'horaire choisis. Un geste suffit pour dire ce qui s'est passé.",
   ], [
     "Faite : cochez la séance en un geste.",
     "Non faite : la séance est décalée à plus tard. Ratée : elle est comptée comme perdue.",
     "Changez l'heure d'une séance ; une séance supprimée reste dans la corbeille avec « Restaurer ».",
   ]),
   ('03-sessions', 'Les sessions', [
     "Une session est un paquet de plusieurs cours payé d'un coup (par exemple 8 séances). La vue Sessions montre, pour chaque cours, la session 1, 2, 3… : séances faites, à venir, payée ou non.",
   ], [
     "Une jauge montre l'avancement des séances et celui du paiement.",
     "Session offerte : enregistrez un paiement de 0 DA.",
     "Rattrapage d'une première session partielle, frais d'inscription demandés une seule fois, session unique : tout est prévu dans la fiche du cours.",
   ]),
   ('04-paiements', 'Les paiements (vos dépenses)', [
     "Les paiements sont ce que votre famille dépense pour ses professeurs. Enregistrez un paiement en un geste ; l'application calcule le reste à payer.",
   ], [
     "Tableau mois par mois et enfant par enfant, avec le détail par cours.",
     "Tarif libre : pour un cours sans prix fixe (gestes de remerciement), il n'y a jamais d'impayé ni d'alerte ; un geste compte dans les dépenses. « Pas cette fois » enregistre 0 DA.",
     "Chaque paiement peut être modifié ou supprimé.",
   ]),
   ('05-calendrier', 'Calendrier et rappels', [
     "Le calendrier montre les séances du mois. Les rappels vous évitent d'oublier un cours.",
   ], [
     "Rappels par e-mail : la veille à l'heure de votre choix, et le matin même.",
     "Agenda du téléphone : un lien d'abonnement vous permet d'afficher les séances dans l'agenda de votre appareil, avec des alertes la veille, le matin et une heure avant.",
     "Réglez-les dans Réglages (engrenage en haut).",
   ]),
   ('06-chauffeur', 'Le chauffeur', [
     "Si un enfant est conduit à ses cours, invitez le chauffeur : il a son propre espace, limité à ses trajets, sans voir le reste de vos données.",
   ], [
     "Le chauffeur voit les trajets de la semaine, ce qui lui est dû et ce qu'il a déjà reçu.",
     "Vous confirmez les trajets réellement faits, fixez le tarif par trajet et enregistrez le paiement du chauffeur.",
     "Le chauffeur reçoit un rappel par e-mail la veille de ses trajets.",
   ]),
   ('07-reglages', 'Réglages et famille', [
     "L'engrenage en haut ouvre les réglages : adresses pour les rappels, heure de la veille, tarif du chauffeur, sauvegarde de vos données.",
   ], [
     "Inviter la famille : jusqu'à 5 personnes reçoivent un lien par e-mail, choisissent leur mot de passe et partagent vos données.",
     "Sauvegarde : exportez vos données à tout moment, et rechargez-les au besoin.",
     "Langue : français, arabe (de droite à gauche) ou anglais ; thème clair ou sombre et choix de couleurs.",
   ]),
  ],
  'faq': 'Questions fréquentes',
  'faqs': [
   ("Mes données sont-elles privées ?", "Oui. Chaque famille a son propre espace, invisible des autres. Seules les personnes que vous invitez y accèdent."),
   ("Puis-je utiliser Darsy+ sur plusieurs appareils ?", "Oui : connectez-vous avec le même compte sur le téléphone et l'ordinateur."),
   ("Que se passe-t-il si une séance n'a pas lieu ?", "Marquez-la « Non faite » : elle est décalée. « Ratée » la compte comme perdue."),
   ("Comment sauvegarder mes données ?", "Réglages → Sauvegarde : un fichier est téléchargé, et vous pouvez le recharger plus tard."),
  ],
  'aide': "Besoin d'aide ? Écrivez-nous : " + MAIL,
 },
 'en': {
  'titre': 'Darsy+', 'sous': "User manual — keep track of your children's private lessons",
  'version': 'Version', 'sommaire': 'Contents',
  'sections': [
   ('00-connexion', 'Getting started', [
     "Darsy+ brings your children's private lessons together in one place: lessons, payments to teachers and reminders. It works in the browser of your phone or computer, with nothing to install, and can be added to the home screen.",
     "Open " + LIEN + " then choose “Create an account” for your family, or “Try the demo” to explore right away with fictitious data (reset every night).",
   ], [
     "Sign in with your e-mail and password. Tick “Stay logged in on this device” for 30 days.",
     "Forgot your password: a reset link is sent to your e-mail.",
     "Demo: the link " + LIEN_DEMO + " opens the demonstration directly; the username “demo” with the password “demo” also works.",
   ]),
   ('01-accueil', 'Home', [
     "Home sums up the week (it starts on Sunday): upcoming lessons, what is left to pay, upcoming payments and this month's spending.",
   ], [
     "A red badge means a payment is pending, orange means it is coming soon.",
     "The Driver banner appears when a course uses a driver.",
     "Tap a card to open its details.",
   ]),
   ('02-seances', 'Lessons', [
     "Each course has its lessons, created automatically from the days and time you choose. One tap tells the app what happened.",
   ], [
     "Done: tick the lesson in one tap.",
     "Not done: the lesson is postponed. Missed: it counts as lost.",
     "Change a lesson's time; a deleted lesson stays in the bin with “Restore”.",
   ]),
   ('03-sessions', 'Sessions', [
     "A session is a pack of several lessons paid at once (for example 8 lessons). The Sessions view shows, for each course, session 1, 2, 3…: lessons done, upcoming, paid or not.",
   ], [
     "A gauge shows the progress of the lessons and of the payment.",
     "Free session: record a payment of 0 DA.",
     "Catch-up for a partial first session, registration fee asked only once, single session: all set in the course form.",
   ]),
   ('04-paiements', 'Payments (your spending)', [
     "Payments are what your family spends on its teachers. Record a payment in one tap; the app works out what is left to pay.",
   ], [
     "Table month by month and child by child, with details per course.",
     "Free rate: for a course with no fixed price (thank-you gestures) there is never an unpaid alert; a gesture counts in the spending. “Not this time” records 0 DA.",
     "Every payment can be edited or deleted.",
   ]),
   ('05-calendrier', 'Calendar and reminders', [
     "The calendar shows the month's lessons. Reminders make sure you never forget a class.",
   ], [
     "E-mail reminders: the evening before at the time you choose, and the same morning.",
     "Phone calendar: a subscription link shows the lessons in your device's calendar, with alerts the evening before, in the morning and one hour before.",
     "Set them in Settings (gear icon at the top).",
   ]),
   ('06-chauffeur', 'The driver', [
     "If a child is driven to lessons, invite the driver: they get their own space, limited to their trips, without seeing the rest of your data.",
   ], [
     "The driver sees the week's trips, what they are owed and what they have already received.",
     "You confirm the trips actually made, set the rate per trip and record the driver's payment.",
     "The driver gets an e-mail reminder the evening before their trips.",
   ]),
   ('07-reglages', 'Settings and family', [
     "The gear icon at the top opens the settings: reminder addresses, evening reminder time, driver's rate, backup of your data.",
   ], [
     "Invite your family: up to 5 people receive a link by e-mail, choose their password and share your data.",
     "Backup: export your data at any time, and reload it if needed.",
     "Language: French, Arabic (right to left) or English; light or dark theme and colour choice.",
   ]),
  ],
  'faq': 'Frequently asked questions',
  'faqs': [
   ("Is my data private?", "Yes. Each family has its own space, invisible to others. Only the people you invite can access it."),
   ("Can I use Darsy+ on several devices?", "Yes: sign in with the same account on your phone and computer."),
   ("What if a lesson does not take place?", "Mark it “Not done”: it is postponed. “Missed” counts it as lost."),
   ("How do I back up my data?", "Settings → Backup: a file is downloaded, and you can reload it later."),
  ],
  'aide': 'Need help? Write to us: ' + MAIL,
 },
 'ar': {
  'titre': 'درسي+', 'sous': 'دليل الاستخدام — تابع الدروس الخصوصية لأطفالك',
  'version': 'الإصدار', 'sommaire': 'المحتويات',
  'sections': [
   ('00-connexion', 'البداية', [
     'يجمع «درسي+» الدروس الخصوصية لأطفالك في مكان واحد: الحصص ومدفوعات الأساتذة والتذكيرات. يعمل في متصفح الهاتف أو الحاسوب دون تثبيت أي شيء، ويمكن إضافته إلى الشاشة الرئيسية.',
     'افتح ' + LIEN + ' ثم اختر «إنشاء حساب» لعائلتك، أو «جرّب العرض التجريبي» لاستكشاف كل شيء فوراً ببيانات وهمية (تُمسح كل ليلة).',
   ], [
     'تسجيل الدخول بالبريد الإلكتروني وكلمة المرور. فعّل «البقاء متصلاً على هذا الجهاز» لمدة 30 يوماً.',
     'نسيت كلمة المرور: يصلك رابط لإعادة التعيين بالبريد الإلكتروني.',
     'العرض التجريبي: الرابط ' + LIEN_DEMO + ' يفتحه مباشرة؛ ويعمل أيضاً الاسم «demo» مع كلمة المرور «demo».',
   ]),
   ('01-accueil', 'الرئيسية', [
     'تلخّص الرئيسية الأسبوع (يبدأ يوم الأحد): الحصص القادمة والمتبقي للدفع والمدفوعات المنتظرة ومصاريف الشهر.',
   ], [
     'شارة حمراء تعني دفعة في الانتظار، وبرتقالية تعني أنها قريبة.',
     'يظهر شريط السائق إذا كان أحد الدروس يستعين بسائق.',
     'المس بطاقة لفتح تفاصيلها.',
   ]),
   ('02-seances', 'الحصص', [
     'لكل درس حصصه، وتُنشأ تلقائياً حسب الأيام والتوقيت الذي تختاره. نقرة واحدة تكفي لتخبر التطبيق بما حدث.',
   ], [
     'تمت: أشّر على الحصة بنقرة.',
     'لم تتم: تُؤجَّل الحصة إلى وقت لاحق. فائتة: تُحسب ضائعة.',
     'غيّر توقيت حصة؛ والحصة المحذوفة تبقى في السلة مع «استعادة».',
   ]),
   ('03-sessions', 'الدورات', [
     'الدورة هي حزمة من عدة حصص تُدفع دفعة واحدة (مثلاً 8 حصص). يعرض قسم الدورات لكل درس الدورة 1 و2 و3…: الحصص المنجزة والقادمة، ومدفوعة أم لا.',
   ], [
     'مؤشر يُظهر تقدّم الحصص وتقدّم الدفع.',
     'دورة مجانية: سجّل دفعة بقيمة 0 د.ج.',
     'تدارك دورة أولى جزئية، ورسوم التسجيل التي تُطلب مرة واحدة، ودورة واحدة: كل ذلك في بطاقة الدرس.',
   ]),
   ('04-paiements', 'المدفوعات (مصاريفكم)', [
     'المدفوعات هي ما تنفقه عائلتك على أساتذتها. سجّل دفعة بنقرة واحدة، ويحسب التطبيق المتبقي للدفع.',
   ], [
     'جدول شهراً بشهر وطفلاً بطفل، مع التفاصيل حسب الدرس.',
     'التعريفة الحرة: للدرس بلا سعر ثابت (هدايا شكر) لا توجد متأخرات ولا تنبيه؛ والهدية تُحسب في المصاريف. «ليس هذه المرة» يسجّل 0 د.ج.',
     'يمكن تعديل أي دفعة أو حذفها.',
   ]),
   ('05-calendrier', 'التقويم والتذكيرات', [
     'يعرض التقويم حصص الشهر. وتجنّبك التذكيرات نسيان أي درس.',
   ], [
     'تذكيرات بالبريد الإلكتروني: في اليوم السابق في الساعة التي تختارها، وصباح اليوم نفسه.',
     'تقويم الهاتف: رابط اشتراك يعرض الحصص في تقويم جهازك، مع تنبيهات في اليوم السابق وفي الصباح وقبل ساعة.',
     'اضبطها من الإعدادات (أيقونة الترس في الأعلى).',
   ]),
   ('06-chauffeur', 'السائق', [
     'إذا كان الطفل يُوصَل إلى دروسه، فادعُ السائق: له فضاؤه الخاص، مقتصر على رحلاته، دون أن يرى بقية بياناتك.',
   ], [
     'يرى السائق رحلات الأسبوع وما يستحقه وما تلقّاه.',
     'تؤكد أنت الرحلات المنجزة فعلاً، وتحدد سعر الرحلة، وتسجل دفعة السائق.',
     'يتلقى السائق تذكيراً بالبريد الإلكتروني في اليوم السابق لرحلاته.',
   ]),
   ('07-reglages', 'الإعدادات والعائلة', [
     'تفتح أيقونة الترس في الأعلى الإعدادات: عناوين التذكير، وساعة تذكير اليوم السابق، وسعر السائق، ونسخة احتياطية لبياناتك.',
   ], [
     'ادعُ عائلتك: حتى 5 أشخاص يتلقون رابطاً بالبريد، ويختارون كلمة مرورهم ويشاركون بياناتك.',
     'النسخ الاحتياطي: صدّر بياناتك في أي وقت، وأعد تحميلها عند الحاجة.',
     'اللغة: الفرنسية أو العربية (من اليمين إلى اليسار) أو الإنجليزية؛ والمظهر فاتح أو داكن واختيار الألوان.',
   ]),
  ],
  'faq': 'أسئلة شائعة',
  'faqs': [
   ('هل بياناتي خاصة؟', 'نعم. لكل عائلة فضاؤها الخاص غير المرئي للآخرين، ولا يصل إليه إلا من تدعوهم.'),
   ('هل يمكنني استخدام «درسي+» على عدة أجهزة؟', 'نعم: سجّل الدخول بالحساب نفسه على الهاتف والحاسوب.'),
   ('ماذا لو لم تُقَم حصة؟', 'علّمها «لم تتم»: تُؤجَّل. و«فائتة» تحسبها ضائعة.'),
   ('كيف أحفظ بياناتي؟', 'الإعدادات ← النسخ الاحتياطي: يُنزَّل ملف ويمكنك إعادة تحميله لاحقاً.'),
  ],
  'aide': 'تحتاج إلى مساعدة؟ راسلنا: ' + MAIL,
 },
}

# Présentation commerciale : (titre, puces) par diapositive ; la capture est choisie dans CAPTURES
PRESENTATION = {
 'fr': {
  'accroche': "Le suivi des cours particuliers de vos enfants : séances, paiements et rappels, au même endroit.",
  'problemes': ("Aujourd'hui", ["Un agenda éclaté entre plusieurs professeurs", "Des paiements suivis de mémoire", "Des rappels qu'on oublie", "Qui doit combien à qui ?"]),
  'solution': ('Avec Darsy+', ["Tout au même endroit, pour toute la famille", "Les séances se créent toutes seules", "Le reste à payer est toujours à jour", "Des rappels automatiques"]),
  'fonctions': [
   ('01-accueil', "Une semaine d'un coup d'œil", ["Séances de la semaine, reste à payer, paiements à prévoir", "Pastilles rouge et orange pour ne rien oublier"]),
   ('02-seances', "Cocher une séance en un geste", ["Faite, non faite (décalée) ou ratée", "Changer l'heure, restaurer une séance supprimée"]),
   ('03-sessions', 'Des sessions claires', ["Un paquet de cours payé d'un coup : session 1, 2, 3…", "Jauge d'avancement et de paiement", "Tarif libre, session offerte, rattrapage"]),
   ('04-paiements', 'Vos dépenses sous contrôle', ["Mois par mois, enfant par enfant", "Reste à payer calculé pour vous"]),
   ('05-calendrier', 'Des rappels qui évitent les oublis', ["Rappels par e-mail la veille et le matin", "Abonnement à l'agenda du téléphone"]),
   ('06-chauffeur', 'Un espace pour le chauffeur', ["Il voit seulement ses trajets et ce qui lui est dû", "Vous confirmez les trajets et le payez en un geste"]),
  ],
  'famille': ('Toute la famille, trois langues', ["Jusqu'à 5 proches invités par e-mail", "Français, arabe (de droite à gauche) et anglais", "Sur téléphone et ordinateur, sans rien installer", "Vos données sont privées et sauvegardables"]),
  'essai': 'Essayez maintenant', 'essai_txt': "Gratuit — démo en un clic, sans inscription", 'scan': 'Scannez ou ouvrez',
  'contact': 'Une question ?', 'merci': 'Merci',
 },
 'en': {
  'accroche': "Keep track of your children's private lessons: lessons, payments and reminders, all in one place.",
  'problemes': ('Today', ["A scattered schedule across several teachers", "Payments tracked from memory", "Reminders that get forgotten", "Who owes how much to whom?"]),
  'solution': ('With Darsy+', ["Everything in one place, for the whole family", "Lessons create themselves", "What is left to pay is always up to date", "Automatic reminders"]),
  'fonctions': [
   ('01-accueil', 'Your week at a glance', ["This week's lessons, what is left to pay, upcoming payments", "Red and orange badges so nothing is forgotten"]),
   ('02-seances', 'Tick a lesson in one tap', ["Done, not done (postponed) or missed", "Change the time, restore a deleted lesson"]),
   ('03-sessions', 'Clear sessions', ["A pack of lessons paid at once: session 1, 2, 3…", "Progress and payment gauge", "Free rate, free session, catch-up"]),
   ('04-paiements', 'Your spending under control', ["Month by month, child by child", "What is left to pay, worked out for you"]),
   ('05-calendrier', 'Reminders that prevent oversights', ["E-mail reminders the evening before and in the morning", "Subscription to your phone's calendar"]),
   ('06-chauffeur', 'A space for the driver', ["They only see their trips and what they are owed", "You confirm the trips and pay them in one tap"]),
  ],
  'famille': ('The whole family, three languages', ["Up to 5 relatives invited by e-mail", "French, Arabic (right to left) and English", "On phone and computer, nothing to install", "Your data is private and can be backed up"]),
  'essai': 'Try it now', 'essai_txt': 'Free — one-click demo, no sign-up', 'scan': 'Scan or open',
  'contact': 'A question?', 'merci': 'Thank you',
 },
 'ar': {
  'accroche': 'تابع الدروس الخصوصية لأطفالك: الحصص والمدفوعات والتذكيرات في مكان واحد.',
  'problemes': ('اليوم', ['جدول مبعثر بين عدة أساتذة', 'مدفوعات تُتابَع بالذاكرة', 'تذكيرات تُنسى', 'من يدين بكم ولمن؟']),
  'solution': ('مع «درسي+»', ['كل شيء في مكان واحد لجميع أفراد العائلة', 'تُنشأ الحصص تلقائياً', 'المتبقي للدفع محدّث دائماً', 'تذكيرات تلقائية']),
  'fonctions': [
   ('01-accueil', 'أسبوعك بنظرة واحدة', ['حصص الأسبوع والمتبقي للدفع والمدفوعات المنتظرة', 'شارات حمراء وبرتقالية كي لا يفوتك شيء']),
   ('02-seances', 'أشّر على الحصة بنقرة', ['تمت أو لم تتم (تُؤجَّل) أو فائتة', 'غيّر التوقيت واستعد حصة محذوفة']),
   ('03-sessions', 'دورات واضحة', ['حزمة دروس تُدفع دفعة واحدة: الدورة 1 و2 و3…', 'مؤشر التقدّم والدفع', 'تعريفة حرة ودورة مجانية وتدارك']),
   ('04-paiements', 'مصاريفك تحت السيطرة', ['شهراً بشهر وطفلاً بطفل', 'المتبقي للدفع محسوب لك']),
   ('05-calendrier', 'تذكيرات تجنّبك النسيان', ['تذكيرات بالبريد في اليوم السابق وفي الصباح', 'اشتراك في تقويم الهاتف']),
   ('06-chauffeur', 'فضاء للسائق', ['لا يرى إلا رحلاته وما يستحقه', 'تؤكد الرحلات وتدفع له بنقرة']),
  ],
  'famille': ('كل العائلة بثلاث لغات', ['حتى 5 من الأقارب بدعوة عبر البريد', 'الفرنسية والعربية (من اليمين إلى اليسار) والإنجليزية', 'على الهاتف والحاسوب دون تثبيت', 'بياناتك خاصة ويمكن حفظها']),
  'essai': 'جرّبه الآن', 'essai_txt': 'مجاني — عرض تجريبي بنقرة، دون تسجيل', 'scan': 'امسح الرمز أو افتح',
  'contact': 'لديك سؤال؟', 'merci': 'شكراً',
 },
}
