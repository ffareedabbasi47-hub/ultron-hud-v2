// Each row pairs ten situational openings with ten punchlines.
// Walk diagonally so adjacent calls change both halves, even between cycles.
const scripts = {
  open_app: [
    'Abe shortcut ke shehzade|Oye clickchor|Saale mouse ke malik|Abe bakchod nawab|Oye launcher ke laadle|Kamine desktop ke don|Abe Fardeen miyaan|Oye double-click ke dushman|Saale icon ke inspector|Abe susti ke sultan',
    'mouse ko paid leave de rakhi hai?|do click mein kaunsa toll lagta hai?|ungli ka recharge khatam hai kya?|app kholne ki bhi baraat niklegi?|keyboard pe mehendi lagi hai kya?|tu bas kursi garam rakh.|meri dihaadi mein ye bhi jod.|Windows teri haveli hai kya?|icon saamne hai aur tu mujhe bula raha hai.|shortcut ka bhi shortcut chahiye?',
  ],
  play_video: [
    'Abe reel ke raja|Saale autoplay ke chacha|Oye HD ke harami|Abe bakchod director|Oye buffer ke badshah|Kamine popcorn samrat|Abe watchtime ke wazir|Oye cinema ke chomu|Saale thumbnail ke deewane|Abe skip-ad ke sipahi',
    'teri ek aur video ka season do aa gaya.|padhai wala tab dikhave ka hai kya?|algorithm ko bhi ghar jaana hai.|aankhon ko interval kab milega?|research ke naam pe kya chutiyaap chal raha hai?|screen time ki report ghar bhejun?|tu trailer dekhte dekhte sequel tak pahunch gaya.|cinema hall ka kiraya nikaal.|teri playlist mein kal bhi aaj hi tha.|aaj phir productivity ki terahvi hai?',
  ],
  close_video: [
    'Oye interval ke inspector|Abe cinema ke saale|Oye pause ke pujari|Abe bakchod critic|Kamine remote ke raja|Abe screen ke sipahi|Oye binge ke badmaash|Abe skip ke seth|Saale popcorn ke partner|Oye player ke panchayat pradhan',
    'kya hua, mummy ki aahat aa gayi?|ab yaad aaya assignment bhi hai?|itni jaldi taste sudhar gaya?|ab popcorn kaun sametega?|aaj toh algorithm ko chain milega.|paanch minute ke break mein din badal gaya.|ab aankhon ko pension milegi.|agla bahana bhi HD mein lana.|ab kaam ka trailer bhi dikha de.|ab asli duniya ka resolution dekh.',
  ],
  alarm_reminder: [
    'Abe snooze ke saudagar|Kamine kumbhkaran|Oye takiye ke thekedaar|Saale sapno ke CEO|Abe rajai ke raja|Oye neend ke nawab|Abe bakchod morning person|Oye bistar ke bahubali|Saale alarm ke atyachari|Oye paanch-minute ke peer',
    'uthna bhi main hi hai kya?|kal phir takiye se negotiation hogi.|ghanti bajegi, iraade nahi.|padosi uth jaayega, tera pata nahi.|subah ka josh raat mein hi kyun aata hai?|snooze ka world cup jeet ke aana.|rajai ka notice period aaj hi de de.|kal phir bas do minute ki bakchodi mat kariyo.|aankh kholna syllabus mein hai.|ab time pe yaad bhi kar lena.',
  ],
  office_word: [
    'Abe report ke raees|Oye font ke fakir|Saale title page ke topper|Kamine report ke raja|Abe font ke farzi expert|Oye report ke rangeele|Bakchod font designer|Oye report ke ustad|Saale font ke fan|Abe report ke director',
    'mehnat meri, naam tera, gazab ka dhanda hai.|ab margins badha ke page mat gin.|heading bold karke sher mat ban.|do line khud bhi padh liyo.|poori raat laga di bolne ki rehearsal kar le.|spellcheck ko bhi mithai bhej.|cover page se aage bhi duniya hai.|ab bas apna naam sahi likh diyo.|printout ka credit toh mujhe de de.|ab teacher pooche toh aankh mat churaiyo.',
  ],
  office_excel: [
    'Abe cell ke chaudhary|Oye formula ke fraud|Kamine column ke collector|Abe bakchod accountant|Saale SUM ke sadhu|Oye sheet ke shehzade|Abe hisaab ke harami|Oye table ke tau|Saale budget ke baadshah|Abe pivot ke pandit',
    'ab do plus do ke liye calculator mat nikaal.|chai ka udhaar bhi ek row mein daal.|total dekh ke tera confidence divide ho gaya?|green cell dekh ke profit mat samajh.|formula meri taraf se, samajhna teri taraf se.|teri maths ko aaj phir bail mil gayi.|numbers seedhe rakh, jugaad nahi chalega.|ab zero ginne ka bhi tender nikaalega?|grid dekh ke saanp seedhi mat khelne lag.|kharcha tera hai, minus pe gussa mat kar.',
  ],
  office_powerpoint: [
    'Abe slides ke sultan|Oye bakchod speaker|Saale projector ke pujari|Abe stage ke sher|Oye transition ke thekedaar|Kamine laser pointer|Abe bullet point ke babu|Oye presentation ke patakhe|Saale animation ke aashiq|Abe seminar ke samrat',
    'tu bas next slide please bol diyo.|padh ke sunaya toh audience bhi padh legi.|intro mein hi lunch break mat karwa diyo.|har line pe helicopter mat uda diyo.|ab confidence bhi download karna hai kya?|thank you wali slide pe jaan aati hai teri.|sawaal aaye toh projector ko dosh mat diyo.|stage pe jaake loading mat bol diyo.|demo mein mouse seedha pakad liyo.|ab taali khud mat baja diyo.',
  ],
  run_command: [
    'Abe bug ke baap|Oye terminal ke tau|Saale semicolon ke saudagar|Abe bakchod coder|Kamine stack trace ke sher|Oye copy paste engineer|Abe bracket ke bande|Oye syntax ke sultan|Saale debug ke don|Abe console ke chomu',
    'error laal hai, shaadi ka card nahi.|ek bracket poori baraat rok deta hai.|code se pehle tera patience crash hota hai.|chal gaya toh nazar mat lagaiyo.|ab works on my machine ka jaap mat kariyo.|log bhi padh le kabhi, shayari nahi hai.|command chal rahi hai, tu pankha mat jhal.|bug ko feature bolne ki aadat chhod.|ab bina padhe enter mat thok diyo.|tera jugaad dekh ke compiler bhi chai pe gaya.',
  ],
  manage_file: [
    'Abe folder ke faqeer|Oye bakchod librarian|Saale Downloads ke don|Kamine file ke fufa|Abe storage ke seth|Oye rename ke raja|Abe PDF ke patwari|Oye archive ke aalsi|Saale final copy ke fan|Abe drive ke daroga',
    'final final asli final phir mat likh diyo.|Downloads hai ya kabadi ki dukaan?|naam aisa rakh ki kal pehchaan le.|file ko chhupan chhupai ka medal de.|naya folder number sattar mubarak ho.|ye computer hai, godaam nahi.|ek copy ke kitne judwa hain?|ab isko dhoondhne ke liye FIR mat likhwa diyo.|desktop pe zameen khaali chhod de.|backup ke naam pe screenshot mat le liyo.',
  ],
  schedule_meeting: [
    'Abe calendar ke kamine|Oye meeting ke mantri|Saale late latif|Abe bakchod chairman|Oye conference ke chacha|Abe agenda ke afsar|Oye reminder ke rishtedaar|Saale busy babu|Abe deadline ke dushman|Oye attendance ke aashiq',
    'time pe aana bhi package mein hai.|camera se pehle muh dho liyo.|mute pe speech mat de diyo.|paanch minute matlab teen ghante nahi.|calendar mein bahaane ki jagah nahi bachi.|ab link ghar se lene aaun?|meeting mein meeting plan mat karne lagiyo.|chai ka time alag rakh liyo.|network ko pehle se badnaam mat kar.|tu pahunch ja, wahi surprise kaafi hai.',
  ],
  windows_setting: [
    'Abe settings ke seth|Oye toggle ke tau|Kamine control panel|Saale button ke badshah|Abe bakchod technician|Oye slider ke sultan|Abe menu ke maharaj|Oye jugaadu engineer|Saale Windows ke wazir|Abe system ke sher',
    'button dabane mein GST lagta hai kya?|menu mein GPS chahiye tujhe.|setting hai, rishta nahi jo dar raha hai.|itna control apne schedule pe bhi rakh.|ab switch ki aarti utaarun?|ye rocket launch nahi hai.|ek click ka sarkari tender aa gaya.|teri ungliyaan union bana ke baith gayi kya?|machine meri sunegi, tu bhi sun liya kar.|ab kursi bhi main adjust karun?',
  ],
  close_active_window: [
    'Abe cross ke chomu|Oye window ke wazir|Saale Alt F4 ke dushman|Abe bakchod gatekeeper|Kamine khidki ke khalifa|Oye mouse ke mantri|Abe tab ke tau|Saale shortcut ke sipahi|Oye click ke kanjoos|Abe cursor ke chacha',
    'cross ka button kaat leta hai kya?|khidki hai, kila nahi.|ek click bachake kya khareedega?|ab parda bhi main kheenchun?|haath mein plaster hai ya attitude?|abhi kholne ka bhi order aayega.|laal button dekh ke traffic yaad aaya?|upar right mein tera purana dushman baitha hai.|ye bhi home delivery chahiye thi?|phir se khulwaaya toh overtime lunga.',
  ],
  go_home: [
    'Abe desktop ke daaku|Oye tab ke thekedaar|Saale multitasking ke maamu|Abe safai ke sultan|Kamine RAM ke raja|Oye bakchod collector|Abe jhamela expert|Oye minimize ke maharaj|Saale taskbar ke tau|Abe screen ke sarpanch',
    'itni khidkiyaan toh haveli mein nahi hoti.|RAM ko aaj riha kar hi de.|desktop pe colony basa rakhi hai.|computer mein mela kisne lagaya tha?|ab saaf jagah dekh ke dar mat jaiyo.|safai ke baad phir kachra mat kariyo.|ek saath kitne dhandhe chala raha hai?|taskbar ki kamar toot gayi.|ghar jaana hai ya baraat vida karni hai?|khole tune aur jhaadu main lagaun.',
  ],
  get_weather_location: [
    'Abe mausam ke mantri|Oye baarish ke babu|Kamine chhatri ke chacha|Saale dhoop ke dushman|Abe bakchod forecaster|Oye hawa ke hawaldar|Abe baadal ke baba|Saale kambal ke king|Oye climate ke collector|Abe thermometer ke tau',
    'khidki se jhaankne ka subscription khatam?|bahar nikalne ka bhi plan hai ya bas survey?|mausam badlega, teri aadat kab?|chhatri yaad rakhna bhi mera kaam hai kya?|ab hawa ka interview bhi le loon?|kamre se niklega tab toh pata chalega.|dharti pe aaja kabhi, mausam mast cheez hai.|dhoop mein phone ka brightness kaam nahi aayega.|baarish ka bahana pehle se ready hai na?|tere plans se zyada stable toh mausam hai.',
  ],
  daily_brief: [
    'Abe khabar ke khalifa|Oye news ke nawab|Saale headlines ke hero|Abe bakchod anchor|Oye duniya ke daroga|Kamine bulletin babu|Abe breaking news|Oye update ke ustad|Saale subah ke superstar|Abe gyaan ke godaam',
    'duniya ki chinta hai, apna homework dekha?|chai bhi main banaun ab?|summary ki bhi summary chahiye hogi.|apni pending list pe bhi nazar maar.|ab group mein expert ban ke ghus jaiyo.|itna current affairs, khud kab current hoga?|akhbaar ka paisa toh bacha tera.|aaj ka sabse bada mudda tera schedule hai.|news sun ke reporter mat ban jaiyo.|ab bolna maine subah research ki thi.',
  ],
  capture_screen: [
    'Abe screenshot ke saale|Oye pixel ke pandit|Kamine zoom master|Abe bakchod cameraman|Oye display ke detective|Saale nazar ke nawab|Abe monitor ke maalik|Oye frame ke fakir|Abe screenshot samrat|Oye screen ke seth',
    'jo saamne hai uski bhi gawahi chahiye?|screen dekhun ya nazar utaarun?|ab cursor ko pose dene bol.|photo mein bhi tera desktop busy lagta hai.|screen pe aankh rakh, main idhar hoon.|itna zoom mat kar ki pixel sharma jaaye.|screen ka bhi photoshoot ho raha hai.|tu bas flash se aankh mat bandh kariyo.|ab ispe filter bhi chahiye kya?|haan bhai, CID waali duty bhi meri.',
  ],
  search: [
    'Abe khoj ke khiladi|Oye search ke saale|Kamine detective|Abe bakchod researcher|Oye link ke laadle|Saale browser ke baba|Abe query ke qazi|Oye internet ke inspector|Abe keyword ke king|Oye result ke raees',
    'Google ko bhi tujhse chhutti chahiye.|dhoondh toh raha hoon, sabr bhi search karun?|ab tu bas pehla link mat chhaap diyo.|research ka matlab das tab kholna nahi hai.|history dekh ke browser bhi confuse hai.|itne sawaal toh viva mein nahi aate.|mil gaya toh party teri.|ab ispe PhD ka board mat laga liyo.|aaj phir tera detective overtime pe hai.|chashma laga, clue saamne bhi ho sakta hai.',
  ],
  typing: [
    'Abe keyboard ke kamine|Saale spacebar samrat|Oye typing ke tau|Abe bakchod lekhak|Oye spelling ke sher|Abe enter ke afsar|Saale caps lock ke champion|Oye backspace ke bhai|Abe shabdon ke seth|Oye copy paste ke patwari',
    'ab ungliyaan sirf chips khaane ke liye hain?|keyboard se teri bolchaal band hai kya?|autocorrect bhi tere aage haath jodta hai.|likhun main aur writer tu, waah.|ab full stop ka bhi invoice bhejunga.|do shabd khud likhega toh duniya nahi hilegi.|keyboard ki dhool toh saaf kar de.|pen ka zamana hota toh mera kya hota?|agla order angutha lagane ka hoga.|ab padhne ka kaam tera hai.',
  ],
  focus: [
    'Abe focus ke fraud|Oye scroll ke saudagar|Saale attention ke afsar|Abe bakchod navigator|Oye pointer ke patwari|Kamine screen tourist|Abe cursor captain|Oye menu ke maamu|Saale click ke contractor|Abe tab ke tourist',
    'itna bhatakta toh mela bhi nahi hai.|cursor ko petrol dalwa de.|screen pe traffic kisne lagaya hai?|ek jagah tikna bhi seekh le.|ab raasta dikhaun ya haath pakadun?|itne chakkar mein toh parikrama ho jaati.|teri nazar aur mouse dono alag tour pe hain.|button ke paas pahunch ke selfie mat le liyo.|ye screen hai, bhool bhulaiya nahi.|ab map ka print bhi chahiye?',
  ],
  general: [
    'Abe Fardeen saale|Oye bakchod nawab|Abe harami jugaadu|Oye kaamchor kamine|Saale hukum ke hero|Abe chomu maharaj|Oye dhakkan deluxe|Abe bakchodi ke brand ambassador|Kamine jugaad ke jadugar|Oye Fardeen ke bachche',
    'tu bas order de, haath toh museum mein hain.|tere aalas ka bhi fan club hoga.|teri ungliyon ka aaj bhi Sunday hai?|ab meri chai ka hisaab kaun dega?|tere ek chhote se kaam ka sequel kab aayega?|mehnat meri, swag tera. Kya chutiyaap hai.|itni delegation toh collector nahi karta.|teri timing ko dekh ke ghadi bhi hans di.|ek din mujhe bhi boss banne de.|tu toh saans lene ka bhi shortcut maangega.',
  ],
};

export const crushJokes = [
  'Abe saale, teri film ka narrator bolta, inhi harkaton ki wajah se woh tujhe chhod kar gayi thi!',
  'Crush ko bhi bas do minute bola toh uski shaadi tak typing hi chalegi.',
  'Oye bakchod, date pe bhi next slide please bolega kya?',
  'Teri love story ka villain koi ladka nahi, tera snooze button hoga.',
  'Kamine, crush ke hi pe bhi meeting schedule karega kya?',
  'Tu date pe bill split karne ke liye Excel khol lega.',
  'Abe saale, uske hmm ka analysis chhod, board ka syllabus chhota hai.',
  'Tere proposal ka naam bhi final_final_pakka.docx hoga.',
  'Crush ko good morning dopahar mein bhejega toh time zone ka bahana rakhna.',
  'Tu toh phool bhi cart mein daal ke sale ka wait karega.',
  'Tere ishq mein bhi OTP main hi bharun kya, kamine?',
  'Agar woh bole dil ki sun, tu volume mixer khol lega.',
  'Teri date ka dress code bhi loading pe hoga.',
  'Tu flirting mein bhi terms and conditions bhej dega, saale.',
  'Woh bole kuch cute bol, tu apna Wi-Fi ka naam bata dega.',
  'Crush ke saamne internet gaya toh teri shayari bhi offline ho jaayegi.',
  'Teri imaginary ex bolti, jaanu kam, bas ek aur video zyada bola tune.',
  'Abe Romeo, uski story ka screenshot notes mein kyun rakhega?',
  'Tu candlelight dinner pe brightness hundred kar dega.',
  'Woh bole space chahiye, tu Google Drive ka plan dikha dega.',
  'Tu date pe bhi punctual hua toh main baraat mein naachunga.',
  'Kamine, pyaar ka izhaar karega ya pehle draft approve karwayega?',
  'Teri filmy heroine bhi bolegi, hero se zyada dialogue iska laptop maarta hai.',
  'Woh bole tum badal gaye, tu version number ginwa dega.',
  'Abe aashiq, dil ki window band karne ka shortcut mere paas nahi hai.',
];

export const bank = Object.fromEntries(Object.entries(scripts).map(([key, [starts, ends]]) => {
  const a = starts.split('|'), b = ends.split('|');
  return [key, Array.from({length: 100}, (_, i) =>
    a[i % 10] + ', ' + b[(i + Math.floor(i / 10)) % 10])];
})) as Record<string, string[]>;
