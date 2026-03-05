// AI Assistant - Campus Buddy Logic
// Implements 14 specific features, 2 login types, and 6 languages

const STATE = {
    loginType: null, // "guest" | "account"
    username: "",
    lang: "en",
    activeFeature: "chat",
    guestMemory: {}, // { featureName: [ {role, content} ] }
    profilePic: null,
    speakerOn: false  // Text-to-Speech toggle
};

/* ═══════════════════════════════════════════════════════════════
   TEXT-TO-SPEECH (TTS) ENGINE — Web Speech API
═══════════════════════════════════════════════════════════════ */

// Language code → BCP-47 locale map for SpeechSynthesis
const TTS_LANG_MAP = {
    'en': 'en-US',
    'te': 'te-IN',
    'hi': 'hi-IN',
    'ta': 'ta-IN',
    'ml': 'ml-IN',
    'kn': 'kn-IN'
};

// Strip HTML tags and decode entities to get plain text for TTS
function stripHtml(html) {
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    return (tmp.textContent || tmp.innerText || '').replace(/\s+/g, ' ').trim();
}

// Core speak function
function speakText(html) {
    if (!STATE.speakerOn) return;
    if (!window.speechSynthesis) return;

    // Cancel any ongoing speech first
    window.speechSynthesis.cancel();

    const text = stripHtml(html);
    if (!text) return;

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = TTS_LANG_MAP[STATE.lang] || 'en-US';
    utterance.rate = 1.0;
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    // Try to find a voice matching the language
    const voices = window.speechSynthesis.getVoices();
    const match = voices.find(v => v.lang === utterance.lang)
        || voices.find(v => v.lang.startsWith(STATE.lang))
        || null;
    if (match) utterance.voice = match;

    window.speechSynthesis.speak(utterance);
}

// Toggle speaker ON/OFF with smooth UI feedback
function toggleSpeaker() {
    STATE.speakerOn = !STATE.speakerOn;

    const btn = document.getElementById('btn-speaker');
    const icon = document.getElementById('speaker-icon');
    const label = document.getElementById('speaker-label');

    if (STATE.speakerOn) {
        btn.classList.add('active');
        icon.className = 'fa-solid fa-volume-high';
        label.textContent = 'ON';
        // Speak a short confirmation
        const utter = new SpeechSynthesisUtterance('Speaker is now on.');
        utter.lang = TTS_LANG_MAP[STATE.lang] || 'en-US';
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utter);
    } else {
        btn.classList.remove('active');
        icon.className = 'fa-solid fa-volume-xmark';
        label.textContent = 'OFF';
        window.speechSynthesis.cancel();
    }
}

// Preload voices (some browsers load them async)
if (window.speechSynthesis) {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
}

/* ═══════════════════════════════════════════════════════════════
   SPEECH-TO-TEXT (STT) ENGINE — Web SpeechRecognition API
═══════════════════════════════════════════════════════════════ */

// BCP-47 language map used for recognition
const STT_LANG_MAP = {
    'en': 'en-US',
    'te': 'te-IN',
    'hi': 'hi-IN',
    'ta': 'ta-IN',
    'ml': 'ml-IN',
    'kn': 'kn-IN'
};

let micRecognition = null;   // SpeechRecognition instance
let micActive = false;  // Is mic currently listening?
let micInterimText = '';     // Interim (live) transcript to show while speaking

// Initialise the SpeechRecognition object
function initMic() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return null;

    const rec = new SpeechRecognition();
    rec.continuous = true;   // Keep listening until manually stopped
    rec.interimResults = true;   // Show partial results as user speaks
    rec.maxAlternatives = 1;
    rec.lang = STT_LANG_MAP[STATE.lang] || 'en-US';

    // Live / interim results → show streamed text in the textarea
    rec.onresult = (e) => {
        let interim = '';
        let final = '';

        for (let i = e.resultIndex; i < e.results.length; i++) {
            const t = e.results[i][0].transcript;
            if (e.results[i].isFinal) {
                final += t;
            } else {
                interim += t;
            }
        }

        // Append final words; show interim as a live preview suffix
        const inputEl = document.getElementById('main-input');
        if (final) {
            micInterimText = '';
            inputEl.value = (inputEl.value + final).trimStart();
        }

        // Update the mic status text with interim preview
        const statusText = document.getElementById('mic-status-text');
        if (statusText && interim) {
            statusText.textContent = '🎙️ ' + interim;
        } else if (statusText) {
            statusText.textContent = 'Listening... speak now';
        }
    };

    rec.onerror = (e) => {
        const msgs = {
            'no-speech': 'No speech detected — try again.',
            'audio-capture': 'Microphone not found. Please check your device.',
            'not-allowed': 'Microphone permission denied. Please allow it in browser settings.',
            'network': 'Network error during recognition.',
            'aborted': ''  // user stopped — silent
        };
        const msg = msgs[e.error] ?? `Recognition error: ${e.error}`;
        if (msg) {
            const statusText = document.getElementById('mic-status-text');
            if (statusText) statusText.textContent = '⚠️ ' + msg;
        }
        stopMic();
    };

    rec.onend = () => {
        // If user didn't explicitly stop, auto-restart to keep listening
        if (micActive) {
            try { rec.start(); } catch (_) { }
        } else {
            setMicUI(false);
        }
    };

    return rec;
}

// Update all mic-related UI elements
function setMicUI(on) {
    const btn = document.getElementById('btn-mic');
    const icon = document.getElementById('mic-icon');
    const statusBar = document.getElementById('mic-status-bar');
    const statusText = document.getElementById('mic-status-text');

    if (on) {
        btn?.classList.add('recording');
        if (icon) icon.className = 'fa-solid fa-microphone-lines';
        statusBar?.classList.add('visible');
        if (statusText) statusText.textContent = 'Listening... speak now';
    } else {
        btn?.classList.remove('recording');
        if (icon) icon.className = 'fa-solid fa-microphone';
        statusBar?.classList.remove('visible');
        micInterimText = '';
    }
}

// Start microphone
function startMic() {
    if (!window.SpeechRecognition && !window.webkitSpeechRecognition) {
        alert('Speech recognition is not supported in this browser.\nPlease use Chrome or Edge.');
        return;
    }

    // Stop TTS while mic is on (avoids feedback loop)
    if (window.speechSynthesis) window.speechSynthesis.cancel();

    micRecognition = initMic();
    if (!micRecognition) return;

    micRecognition.lang = STT_LANG_MAP[STATE.lang] || 'en-US';
    micActive = true;

    try {
        micRecognition.start();
        setMicUI(true);
    } catch (err) {
        console.warn('Mic start error:', err.message);
        micActive = false;
        setMicUI(false);
    }
}

// Stop microphone
function stopMic() {
    micActive = false;
    if (micRecognition) {
        try { micRecognition.stop(); } catch (_) { }
        micRecognition = null;
    }
    setMicUI(false);
}

// Toggle — called by the mic button in the HTML
function toggleMic() {
    if (micActive) {
        stopMic();
    } else {
        startMic();
    }
}


const els = {
    mainScreen: document.getElementById('main-screen'),
    chatUI: document.getElementById('workspace-chat-ui'),
    customUI: document.getElementById('workspace-custom'),
    customContent: document.getElementById('custom-content-container'),
    chatHistory: document.getElementById('chat-history-container'),
    mainInput: document.getElementById('main-input'),
    dynamicInputs: document.getElementById('dynamic-inputs'),
    filePreview: document.getElementById('file-preview'),
    fileInput: document.getElementById('file-upload'),
    btnNewChat: document.getElementById('btn-new-chat'),
    featureTitle: document.getElementById('current-feature-title'),
    langSelect: document.getElementById('lang-select')
};

// --- MULTI-LANGUAGE SYSTEM ---
const UI_DICT = {
    'en': { 'guest': 'Guest Login', 'acc': 'Account Login', 'clear': 'Clear Chat', 'new': 'New Chat', 'type': 'Type your message...', 'f_chat': 'Chat', 'f_code-gen': 'Code Generator', 'f_code-exp': 'Code Explainer', 'f_dts': 'DTS (Doc Summary)', 'f_schedule': 'Schedule Gen', 'f_calculator': 'Synthetic Calci', 'f_ebooks': 'E-Books', 'f_resume': 'Resume Builder', 'f_programs': 'Programs', 'f_jobs': 'Job Notifications', 'f_campus': 'Campus', 'f_motivational': 'Motivate Buddy' },
    'te': { 'guest': 'అతిథి లాగిన్', 'acc': 'ఖాతా లాగిన్', 'clear': 'చరిత్ర క్లియర్ చేయి', 'new': 'కొత్త చాట్', 'type': 'మీ సందేశాన్ని టైప్ చేయండి...', 'f_chat': 'చాట్', 'f_code-gen': 'కోడ్ జనరేటర్', 'f_code-exp': 'కోడ్ వివరణ', 'f_dts': 'పత్ర సారాంశం', 'f_schedule': 'షెడ్యూల్ సృష్టి', 'f_calculator': 'క్యాలిక్యులేటర్', 'f_ebooks': 'పుస్తకాలు', 'f_resume': 'రెజ్యూమ్', 'f_programs': 'ప్రోగ్రామ్‌లు', 'f_jobs': 'ఉద్యోగాలు', 'f_campus': 'క్యాంపస్', 'f_motivational': 'ప్రేరణ బడ్డీ' },
    'hi': { 'guest': 'अतिथि लॉगिन', 'acc': 'खाता लॉगिन', 'clear': 'चैट साफ़ करें', 'new': 'नई चैट', 'type': 'अपना संदेश टाइप करें...', 'f_chat': 'चैट', 'f_code-gen': 'कोड जेनरेटर', 'f_code-exp': 'कोड व्याख्याता', 'f_dts': 'दस्तावेज़ सारांश', 'f_schedule': 'अनुसूची जेनरेटर', 'f_calculator': 'कैलक्यूलेटर', 'f_ebooks': 'ई-पुस्तकें', 'f_resume': 'रिज्यूमे', 'f_programs': 'प्रोग्राम', 'f_jobs': 'नौकरियां', 'f_campus': 'कैंपस', 'f_motivational': 'प्रेरक साथी' },
    'ta': { 'guest': 'விருந்தினர் உள்நுழைவு', 'acc': 'கணக்கு உள்நுழைவு', 'clear': 'அரட்டையை அழி', 'new': 'புதிய அரட்டை', 'type': 'உங்கள் செய்தியை உள்ளிடவும்...' },
    'ml': { 'guest': 'അതിഥി ലോഗിൻ', 'acc': 'അക്കൗണ്ട് ലോഗിൻ', 'clear': 'ചാറ്റ് ഇല്ലാതാക്കുക', 'new': 'പുதிய ചാറ്റ്', 'type': 'നിങ്ങളുടെ സന്ദേശം ടൈപ്പ് ചെയ്യുക...' },
    'kn': { 'guest': 'ಅತಿಥಿ ಲಾಗಿನ್', 'acc': 'ಖಾತೆ ಲಾಗಿನ್', 'clear': 'ಚಾಟ್ ಅಳಿಸಿ', 'new': 'ಹೊಸ ಚಾಟ್', 'type': 'ನಿಮ್ಮ ಸಂದೇಶವನ್ನು ಟೈಪ್ ಮಾಡಿ...' }
};

function changeLanguage() {
    STATE.lang = els.langSelect.value;
    updateInterfaceLanguage();
    // Re-render UI based on new lang
    loadFeature(STATE.activeFeature);
}

function t(key) {
    const d = UI_DICT[STATE.lang] || UI_DICT['en'];
    return d[key] || UI_DICT['en'][key] || key;
}

function updateInterfaceLanguage() {
    // Update main app UI strings only (login elements live in login.html now)
    if (els.mainInput) els.mainInput.placeholder = t('type');

    const clearBtn = document.querySelector('.btn-danger');
    if (clearBtn) clearBtn.innerHTML = `<i class="fa-solid fa-trash-can"></i> ${t('clear')}`;
    if (els.btnNewChat) els.btnNewChat.innerHTML = `<i class="fa-solid fa-plus"></i> ${t('new')}`;

    document.querySelectorAll('.nav-item').forEach(item => {
        const feat = item.getAttribute('data-feature');
        const span = item.querySelector('.nav-text');
        if (span && t('f_' + feat) !== 'f_' + feat) span.innerText = t('f_' + feat);
    });
}


// --- LOGIN SYSTEM ---
// Login is handled by login.html. This script reads the session data it writes.

// Firebase config (used for Realtime DB features like jobs & books)
const firebaseConfig = {
    apiKey: "AIzaSyBdsMHXo28wH9Y-bhsi-uK8CKJfXzSJVfQ",
    authDomain: "chatbot-abcde.firebaseapp.com",
    projectId: "chatbot-abcde",
    storageBucket: "chatbot-abcde.firebasestorage.app",
    messagingSenderId: "889150163311",
    appId: "1:889150163311:web:5dc7d5191bba73d7e2009a",
    measurementId: "G-K5WTS6EHEF",
    databaseURL: "https://chatbot-abcde-default-rtdb.firebaseio.com/"
};

try {
    if (typeof firebase !== 'undefined') {
        if (!firebase.apps.length) {
            firebase.initializeApp(firebaseConfig);
        }
        // else: already initialized by login.html — just reuse existing app
    }
} catch (e) { console.warn("Firebase init error:", e.message); }

// Called once on page load — reads session set by login.html
function initSession() {
    const loginType = sessionStorage.getItem('cb_loginType');
    const username = sessionStorage.getItem('cb_username');
    const pic = sessionStorage.getItem('cb_profilePic') || '';

    // Should never be missing (index.html <head> guard redirects to login.html),
    // but handle gracefully just in case.
    if (!loginType || !username) {
        window.location.replace('login.html');
        return;
    }

    // Populate STATE
    STATE.loginType = loginType;
    STATE.username = username;
    STATE.profilePic = pic || null;

    // Clear session so a page-refresh forces re-login
    sessionStorage.removeItem('cb_loginType');
    sessionStorage.removeItem('cb_username');
    sessionStorage.removeItem('cb_profilePic');

    // Apply login-type rules
    if (loginType === 'guest') {
        els.btnNewChat.style.display = 'none';
    } else {
        els.btnNewChat.style.display = 'inline-flex';
    }

    // Profile picture
    const dpEl = document.getElementById('user-profile-dp');
    if (pic) {
        dpEl.src = pic;
        dpEl.style.display = 'block';
    } else {
        dpEl.src = '';
        dpEl.style.display = 'none';
    }

    // Boot the app
    els.langSelect.value = 'en';
    updateInterfaceLanguage();
    loadFeature('chat');
}

function logout() {
    // Clear guest memory
    if (STATE.loginType === 'guest') {
        STATE.guestMemory = {};
    }
    STATE.loginType = null;
    STATE.profilePic = null;
    STATE.username = '';
    // Redirect to login page
    window.location.replace('login.html');
}

// --- HISTORY MANAGEMENT ---
function getHistory(feature) {
    if (STATE.loginType === 'guest') {
        return STATE.guestMemory[feature] || [];
    } else {
        const key = `aiai_${STATE.username}_${feature}`;
        return JSON.parse(localStorage.getItem(key)) || [];
    }
}

function saveToHistory(feature, role, content) {
    const h = getHistory(feature);
    h.push({ role, content, timestamp: new Date().toISOString() });

    if (STATE.loginType === 'guest') {
        STATE.guestMemory[feature] = h;
    } else {
        const key = `aiai_${STATE.username}_${feature}`;
        localStorage.setItem(key, JSON.stringify(h));
    }
}

function clearCurrentChat() {
    if (STATE.loginType === 'guest') {
        STATE.guestMemory[STATE.activeFeature] = [];
    } else {
        const key = `aiai_${STATE.username}_${STATE.activeFeature}`;
        localStorage.removeItem(key);
    }
    renderChatHistory();
}

function newChatSession() {
    if (STATE.loginType === 'guest') return; // Does not apply
    // Auto save is intrinsic. We just clear UI context by resetting history array pointer
    // For simplicity, renaming current history dynamically in localstorage to backup
    const key = `aiai_${STATE.username}_${STATE.activeFeature}`;
    const past = localStorage.getItem(key);
    if (past) {
        localStorage.setItem(`${key}_backup_${Date.now()}`, past);
        localStorage.removeItem(key);
    }
    renderChatHistory();
}

// --- FEATURE RENDERING ---
document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
        document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
        item.classList.add('active');
        loadFeature(item.getAttribute('data-feature'));

        // Auto-close sidebar on mobile after navigation
        if (window.innerWidth <= 768) {
            const sidebar = document.querySelector('.sidebar');
            const overlay = document.getElementById('sidebar-overlay');
            if (sidebar && sidebar.classList.contains('mobile-open')) {
                toggleSidebar();
            }
        }
    });
});

const codingLangs = ['PYTHON', 'CSS', 'JAVA', 'JAVASCRIPT', 'C', 'C#', 'C++', 'HTML', 'DSA'];

function loadFeature(feature) {
    STATE.activeFeature = feature;
    els.featureTitle.innerText = document.querySelector(`.nav-item[data-feature="${feature}"] .nav-text`).innerText;

    // Reset inputs
    els.dynamicInputs.innerHTML = '';
    els.mainInput.value = '';
    els.fileInput.value = '';
    els.filePreview.style.display = 'none';

    // Stop mic & TTS when switching features
    if (micActive) stopMic();
    if (window.speechSynthesis) window.speechSynthesis.cancel();

    // Show/Hide workspace type
    const customFeats = ['ebooks', 'jobs', 'campus', 'programs', 'calculator', 'imagegen'];

    if (customFeats.includes(feature)) {
        els.chatUI.classList.remove('active');
        els.customUI.classList.add('active');
        renderCustomWorkspace(feature);
    } else {
        els.customUI.classList.remove('active');
        els.chatUI.classList.add('active');

        // Dynamic Input Injections
        if (feature === 'schedule') {
            const rSelect = document.createElement('select');
            rSelect.id = 'time-range-select';
            ['Hours', 'Days', 'Weeks', 'Months', 'Years'].forEach(r => {
                const opt = document.createElement('option'); opt.value = r; opt.innerText = r;
                rSelect.appendChild(opt);
            });
            els.dynamicInputs.appendChild(rSelect);
            els.mainInput.placeholder = "DESCRIBE your schedule needs...";
        } else if (feature === 'calculator') {
            els.mainInput.placeholder = "Enter expression (e.g. sin(45) * 10 + log(100))";
        }

        if (feature === 'chat') {
            document.getElementById('btn-upload-file').style.display = 'inline-block';
            els.mainInput.placeholder = "Type a message, ask to code, or upload a document...";
        } else {
            document.getElementById('btn-upload-file').style.display = 'none';
        }

        renderChatHistory();
    }
}

function renderChatHistory() {
    els.chatHistory.innerHTML = '';
    const h = getHistory(STATE.activeFeature);
    if (h.length === 0) {
        els.chatHistory.innerHTML = `<div class="welcome-msg">Welcome to ${els.featureTitle.innerText}. How can I assist you?</div>`;
        return;
    }

    h.forEach(msg => {
        const div = document.createElement('div');
        div.className = `chat-bubble ${msg.role}`;
        div.innerHTML = msg.content; // using innerHTML to allow formatted AI markdown responses
        els.chatHistory.appendChild(div);
    });
    els.chatHistory.scrollTop = els.chatHistory.scrollHeight;
}

// --- FILE UPLOAD ---
els.fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        els.filePreview.innerHTML = `<i class="fa-solid fa-file"></i> ${e.target.files[0].name}`;
        els.filePreview.style.display = 'flex';
    }
});

// --- MESSAGING ---
async function sendMessage() {
    const text = els.mainInput.value.trim();
    const file = els.fileInput.files[0];

    if (!text && !file && STATE.activeFeature !== 'resume') return;

    let userContent = text;
    if (file) {
        userContent = `<b>[Attached: ${file.name}]</b><br>` + text;
    }

    if (STATE.activeFeature === 'schedule') {
        const range = document.getElementById('time-range-select').value;
        userContent = `[Time Range: ${range}]<br>` + text;
    }

    // Save & render User msg
    saveToHistory(STATE.activeFeature, 'user', userContent.replace(/\n/g, '<br>'));
    renderChatHistory();

    els.mainInput.value = '';
    els.fileInput.value = '';
    els.filePreview.style.display = 'none';

    // Stop mic if it was active when the user sent the message
    if (micActive) stopMic();

    // Show a loading bubble
    els.chatHistory.innerHTML += `<div id="loading-bubble" class="chat-bubble ai"><i class="fa-solid fa-spinner fa-spin"></i> Generating...</div>`;
    els.chatHistory.scrollTop = els.chatHistory.scrollHeight;

    // Call AI
    const response = await generateAIResponse(STATE.activeFeature, text, file);

    // Remove loading
    const loader = document.getElementById('loading-bubble');
    if (loader) loader.remove();

    saveToHistory(STATE.activeFeature, 'ai', response);
    renderChatHistory();

    // 🔊 Speak the AI response if speaker is ON
    speakText(response);
}

els.mainInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
});

// --- AI RESPONSES MODULE ---
const GEMINI_API_KEY = "AIzaSyB2bjoYIOqzhNAA6soJ5nlAftr3_TkJwug";

function getOfflineFallback(feature, text, file, l) {
    switch (feature) {
        case 'chat':
            if (file) return `I have analyzed ${file.name}. What would you like to know about it? (Offline Fallback)`;
            return `Here is a simulated response regarding "${text}" in ${l.toUpperCase()} language. (Offline Fallback)`;
        case 'schedule':
            const rng = document.getElementById('time-range-select').value;
            return `<b>Smart Schedule (${rng}) (Offline Fallback)</b>:<br>Monday: Planning<br>Tuesday-Friday: Execution phase.`;
        case 'resume':
            return `<b>Generated Resume (Offline Fallback):</b><br><br><b>${STATE.username}</b><br><b>Skills:</b> AI, Frontend, System Design`;
        case 'motivational':
            return `Hey! You are doing great. Keep pushing forward! (Offline Fallback)`;
        default:
            let fMsg = "Processed successfully (Offline Fallback).";
            if (l === 'te') fMsg = "విజయవంతంగా ప్రాసెస్ చేయబడింది (ఆఫ్‌లైన్).";
            if (l === 'hi') fMsg = "सफलतापूर्वक संसाधित किया गया (ऑफ़लाइन)।";
            return fMsg;
    }
}

async function generateAIResponse(feature, text, file) {
    const l = STATE.lang;
    let fallbackMsg = "Processed successfully.";
    if (l === 'te') fallbackMsg = "విజయవంతంగా ప్రాసెస్ చేయబడింది.";
    if (l === 'hi') fallbackMsg = "सफलतापूर्वक संसाधित किया गया।";

    try {
        let systemPrompt = `You are an advanced AI assistant. Keep responses fast, accurate, and precise. Respond in the user's preferred language code: ${l.toUpperCase()} - (e.g. TE=Telugu, HI=Hindi, EN=English). Default to English if anything goes wrong.\n`;
        let userPrompt = text || "Hello";

        if (feature === 'chat') {
            systemPrompt += "You are a master AI assistant capable of handling anything the user needs. If they ask a general question, answer it. If they ask for code generation, write perfect, clean code. If they paste code, analyze and explain it clearly. If they upload a file/document, act as a Document-to-Summary (DTS) engine and analyze/summarize the content comprehensively. If they ask for the meaning or definition of a word, act as a Dictionary and provide Meaning, Synonyms, Antonyms, Usage, and Example structured using bolding for headings.";
        } else if (feature === 'schedule') {
            const rng = document.getElementById('time-range-select').value;
            systemPrompt += `You are a schedule planner. The time range is ${rng}. Generate a smart, structured, realistic, and well-organized schedule for the user's description.`;
        } else if (feature === 'resume') {
            systemPrompt += `You are an expert professional Resume Builder. Current username: ${STATE.username}. Turn the user's description into an extremely professional, clean, ATS-friendly resume format.`;
        } else if (feature === 'motivational') {
            systemPrompt += "Act as a Motivational Buddy. Have a friendly tone, motivational speaker style. Provide emotional support, encourage positively, and NEVER give harmful advice.";
        } else {
            // For any custom feats
            return fallbackMsg;
        }

        let promptParts = [{ text: userPrompt }];

        if (file) {
            // Convert file to base64 to send to Gemini explicitly
            const base64String = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onloadend = () => {
                    // Result looks like "data:image/png;base64,iVBO..."
                    // We only want the raw base64 string
                    const b64 = reader.result.split(',')[1];
                    resolve(b64);
                };
                reader.onerror = reject;
                reader.readAsDataURL(file);
            });

            promptParts.push({
                inlineData: {
                    data: base64String,
                    mimeType: file.type || 'application/octet-stream'
                }
            });

            systemPrompt += `\n[Note: The user attached a file named ${file.name}. Analyze its content carefully.]`;
        }

        // Conversation Memory Handling
        const pastMemory = getHistory(feature);
        const apiContents = [];

        // the last message in pastMemory is the current prompt pushed from sendMessage()
        // we slice(0, -1) to exclude it, then slice(-10) to keep the recent 10 messages for memory
        const recentHistory = pastMemory.slice(0, -1).slice(-10);
        recentHistory.forEach(m => {
            apiContents.push({
                role: m.role === 'ai' ? 'model' : 'user',
                parts: [{ text: m.content.replace(/<br>/g, '\n') }]
            });
        });

        // Push the current user prompt (which may contain text AND files)
        apiContents.push({
            role: "user",
            parts: promptParts
        });

        // Fetch to Google AI Studio (Gemini API)
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                system_instruction: {
                    parts: [{ text: systemPrompt }]
                },
                contents: apiContents,
                generationConfig: {
                    temperature: 0.7
                }
            })
        });

        const data = await response.json();

        if (data.candidates && data.candidates.length > 0) {
            let resText = data.candidates[0].content.parts[0].text;
            // Convert standard newlines to <br> to work with our UI if it doesn't have markup correctly wrapped. 
            return resText.replace(/\\n/g, '<br>').replace(/\n/g, '<br>');
        } else if (data.error) {
            console.warn("Gemini API Error:", data.error.message);
            return `<span style="color:var(--danger)"><i class="fa-solid fa-triangle-exclamation"></i> API Error: Switching to Offline Fallback Mode.</span><br><br>` + getOfflineFallback(feature, text, file, l);
        }

        return getOfflineFallback(feature, text, file, l);

    } catch (e) {
        console.warn("Execution Error:", e.message);
        return `<span style="color:var(--danger)"><i class="fa-solid fa-cloud-arrow-down"></i> Network/API Offline: Switching to Fallback Mode.</span><br><br>` + getOfflineFallback(feature, text, file, l);
    }
}

// --- CUSTOM WORKSPACES UI RENDERERS ---
function renderCustomWorkspace(feature) {
    let html = '';

    if (feature === 'ebooks') {
        html += `<h3>Global Digital Library <span style="font-size:0.8rem; color:var(--success); border:1px solid var(--success); padding:2px 8px; border-radius:10px; margin-left:10px">LIVE UPDATE SYSTEM</span></h3>
                 <div class="input-area"><input type="text" id="ebook-search" placeholder="Search millions of books (e.g., Programming, Sci-Fi, Engineering)..." style="width:100%; padding:0.8rem; border-radius:8px; background:var(--bg-panel); color:white; border:none; margin-bottom:1rem;" onkeypress="if(event.key==='Enter') window.fetchEBooks(this.value)"></div>
                 
                 <h4 style="margin-top:2rem; color:var(--text-secondary);"><i class="fa-solid fa-cloud-arrow-up"></i> Custom Uploads (From Admin Dashboard)</h4>
                 <div class="grid-layout" id="admin-books-container" style="margin-top:0.5rem; margin-bottom:2rem; min-height: 50px;">
                    <p style="color:var(--text-secondary); width: 100%; text-align: center;">Fetching latest custom books...</p>
                 </div>

                 <h4 style="color:var(--text-secondary);"><i class="fa-brands fa-google"></i> Google Digital Library Search Results</h4>
                 <div class="grid-layout" id="ebook-results" style="margin-top: 0.5rem;">
                    <p style="text-align:center; width:100%; color:var(--text-secondary);">Loading library recommendations...</p>
                 </div>`;
        // Auto-fetch default recommendations on load
        setTimeout(() => window.fetchEBooks("Technology and AI"), 100);
        setTimeout(() => window.fetchAdminBooks(), 100);
    }
    else if (feature === 'programs') {
        html += `<h3>Programming Challenges</h3>
                 <div class="input-area"><input type="text" id="prog-filter" placeholder="Filter by Topic..." style="width:100%; padding:0.8rem; border-radius:8px; background:var(--bg-panel); color:white; border:none; margin-bottom:1rem;"></div>
                 <div class="grid-layout">`;
        const topics = ['Arrays', 'Strings', 'DP', 'Graphs', 'Trees'];
        const diffs = ['Easy', 'Medium', 'Hard'];
        for (let i = 0; i < 10; i++) {
            html += `<div class="card">
                <h4>${topics[i % 5]} Problem ${i + 1}</h4>
                <p><b>Difficulty:</b> ${diffs[i % 3]}</p>
                <p><b>Input:</b> [1,2,3]</p>
                <p><b>Output:</b> true</p>
                <button class="btn btn-outline" style="margin-top:0.5rem">Solve</button>
            </div>`;
        }
        html += `</div>`;
    }
    else if (feature === 'jobs') {
        html += `<h3>Global MNC Job Search <span style="font-size:0.8rem; color:var(--success); border:1px solid var(--success); padding:2px 8px; border-radius:10px; margin-left:10px">LIVE UPDATE SYSTEM</span></h3>
                 <div class="input-area"><input type="text" id="job-search" placeholder="Search roles or companies (e.g., Google, Frontend, Data)..." style="width:100%; padding:0.8rem; border-radius:8px; background:var(--bg-panel); color:white; border:none; margin-bottom:1rem;" onkeypress="if(event.key==='Enter') window.fetchGlobalJobs(this.value)"></div>
                 
                 <h4 style="margin-top:2rem; color:var(--text-secondary);"><i class="fa-solid fa-cloud-arrow-up"></i> Campus Placements & Uploads</h4>
                 <div class="grid-layout" id="admin-jobs-container" style="margin-top:0.5rem; margin-bottom:2rem; min-height: 50px;">
                    <p style="color:var(--text-secondary); width: 100%; text-align: center;">Syncing campus jobs...</p>
                 </div>

                 <h4 style="color:var(--text-secondary);"><i class="fa-solid fa-globe"></i> Global MNC Jobs (Open to Apply)</h4>
                 <div class="grid-layout" id="global-jobs-container" style="margin-top: 0.5rem;">
                    <p style="text-align:center; width:100%; color:var(--text-secondary);">Loading MNC jobs...</p>
                 </div>`;

        setTimeout(() => window.fetchGlobalJobs('software'), 100);
        setTimeout(() => window.fetchAdminJobs(), 100);
    }
    else if (feature === 'campus') {
        html += `<div class="custom-form" style="max-width:800px">
                    <h2 style="text-align:center; color:var(--gold); margin-bottom: 2rem;">ANURAG UNIVERSITY PORTAL</h2>
                    
                    <div style="margin-bottom:2rem; padding: 1rem; border:1px solid #333; border-radius:8px;">
                        <h3 style="border-bottom:1px solid #333; padding-bottom:0.5rem;"><i class="fa-solid fa-calendar-check"></i> EVENTS</h3>
                        <ul style="margin: 1rem; color:var(--text-secondary); line-height:1.8;">
                            <li><b>SYNERGY</b> - The grand cultural event</li>
                            <li><b>FEST</b> - Annual Day celebration</li>
                            <li><b>INNOQUEST</b> - 24hr Hackathon</li>
                            <li><b>TECH HACK</b> - Programming Hackathon</li>
                            <li><b>DATA DYNAMO</b> - Technical & Non-Technical Activities</li>
                        </ul>
                    </div>
                    
                    <div style="margin-bottom:2rem; padding: 1rem; border:1px solid #333; border-radius:8px;">
                        <h3 style="border-bottom:1px solid #333; padding-bottom:0.5rem;"><i class="fa-solid fa-bus"></i> BUS ROUTES (70 Active)</h3>
                        <div style="height:150px; overflow-y:auto; margin-top:1rem; color:var(--text-secondary);">`;
        for (let b = 1; b <= 70; b++) {
            const routes = ['Kondapur', 'LB Nagar', 'Secunderabad', 'Ameerpet', 'Kukatpally'];
            const mins = 30 + (b % 40);
            html += `Bus No. ${b} - ${routes[b % 5]} to AU - 1hr ${mins}min<br>`;
        }
        html += `       </div>
                    </div>

                    <div style="margin-bottom:2rem; padding: 1rem; border:1px solid #333; border-radius:8px;">
                        <h3 style="border-bottom:1px solid #333; padding-bottom:0.5rem;"><i class="fa-solid fa-utensils"></i> CANTEEN</h3>
                        <p style="margin-top:1rem; color:var(--text-secondary);"><b>Timings:</b> 9AM - 3PM<br><b>Days:</b> Monday - Saturday<br><b>Menu:</b> All types of food available.</p>
                    </div>
                    
                    <div style="padding: 1rem; border:1px solid #333; border-radius:8px;">
                        <h3 style="border-bottom:1px solid #333; padding-bottom:0.5rem;"><i class="fa-solid fa-graduation-cap"></i> ADMISSION</h3>
                        <p style="margin-top:1rem; color:var(--text-secondary);">Detailed admission process guidelines across various streams. Refer to the AU Handbook.</p>
                        <a href="https://anurag.edu.in" target="_blank" class="btn btn-outline" style="margin-top:1rem; text-decoration:none;">Official Website</a>
                    </div>
                 </div>`;
    }
    else if (feature === 'calculator') {
        html += `
        <div class="mathws-container">

          <!-- Tab Row -->
          <div class="mathws-tab-row">
            <button class="mathws-tab-btn active" id="mwt-calc"   onclick="mwsSwitch('calc')"><i class="fa-solid fa-calculator"></i> Calculator</button>
            <button class="mathws-tab-btn"        id="mwt-matrix" onclick="mwsSwitch('matrix')"><i class="fa-solid fa-table-cells"></i> Matrix</button>
            <button class="mathws-tab-btn"        id="mwt-solver" onclick="mwsSwitch('solver')"><i class="fa-solid fa-square-root-variable"></i> Equation Solver</button>
          </div>

          <!-- ── CALCULATOR PANEL ── -->
          <div class="mathws-panel active" id="mwp-calc">
            <div class="sci-calc-container">
              <div class="sci-calc">
                <div class="calc-mode-bar">
                  <div style="display:flex;gap:5px;">
                    <button class="calc-mode-btn active" id="btn-deg" onclick="calcSetAngle('deg')">DEG</button>
                    <button class="calc-mode-btn"        id="btn-rad" onclick="calcSetAngle('rad')">RAD</button>
                  </div>
                  <span class="calc-mode-label" id="calc-mode-label">Degrees</span>
                  <button class="calc-mode-btn" id="btn-inv" onclick="calcToggleInv()">INV</button>
                </div>
                <div class="sci-display-wrap">
                  <div class="sci-expr"   id="calc-expr">&nbsp;</div>
                  <div class="sci-result" id="calc-result">0</div>
                </div>
                <div class="sci-keys">
                  <button class="sci-btn func" id="k-sin"  onclick="calcFn('sin')">sin</button>
                  <button class="sci-btn func" id="k-cos"  onclick="calcFn('cos')">cos</button>
                  <button class="sci-btn func" id="k-tan"  onclick="calcFn('tan')">tan</button>
                  <button class="sci-btn func" id="k-log"  onclick="calcFn('log')">log</button>
                  <button class="sci-btn func" id="k-ln"   onclick="calcFn('ln')">ln</button>
                  <button class="sci-btn func" id="k-x2"   onclick="calcFn('x2')">x²</button>
                  <button class="sci-btn func" id="k-x3"   onclick="calcFn('x3')">x³</button>
                  <button class="sci-btn func"             onclick="calcInsert('^')">xʸ</button>
                  <button class="sci-btn func" id="k-sqrt" onclick="calcFn('sqrt')">√</button>
                  <button class="sci-btn func" id="k-cbrt" onclick="calcFn('cbrt')">∛</button>
                  <button class="sci-btn func"             onclick="calcFn('abs')">|x|</button>
                  <button class="sci-btn func"             onclick="calcFn('inv1')">1/x</button>
                  <button class="sci-btn func"             onclick="calcFn('fact')">n!</button>
                  <button class="sci-btn func"             onclick="calcInsert('pi')">π</button>
                  <button class="sci-btn func"             onclick="calcInsert('e')">e</button>
                  <button class="sci-btn func"             onclick="calcInsert('(')"> ( </button>
                  <button class="sci-btn func"             onclick="calcInsert(')')"> ) </button>
                  <button class="sci-btn func"             onclick="calcInsert('EE')">EXP</button>
                  <button class="sci-btn func"             onclick="calcInsert('%')">%</button>
                  <button class="sci-btn func"             onclick="calcInsert('ans')">Ans</button>
                  <button class="sci-btn num"              onclick="calcInsert('7')">7</button>
                  <button class="sci-btn num"              onclick="calcInsert('8')">8</button>
                  <button class="sci-btn num"              onclick="calcInsert('9')">9</button>
                  <button class="sci-btn clr"              onclick="calcBackspace()">⌫</button>
                  <button class="sci-btn clr"              onclick="calcClear()">AC</button>
                  <button class="sci-btn num"              onclick="calcInsert('4')">4</button>
                  <button class="sci-btn num"              onclick="calcInsert('5')">5</button>
                  <button class="sci-btn num"              onclick="calcInsert('6')">6</button>
                  <button class="sci-btn op"               onclick="calcInsert('*')">×</button>
                  <button class="sci-btn op"               onclick="calcInsert('/')">÷</button>
                  <button class="sci-btn num"              onclick="calcInsert('1')">1</button>
                  <button class="sci-btn num"              onclick="calcInsert('2')">2</button>
                  <button class="sci-btn num"              onclick="calcInsert('3')">3</button>
                  <button class="sci-btn op"               onclick="calcInsert('+')">+</button>
                  <button class="sci-btn op"               onclick="calcInsert('-')">−</button>
                  <button class="sci-btn num span2"        onclick="calcInsert('0')">0</button>
                  <button class="sci-btn num"              onclick="calcInsert('.')">.</button>
                  <button class="sci-btn eval span2"       onclick="calcEval()">=</button>
                </div>
              </div>
              <div class="sci-history">
                <h4>History <button onclick="calcClearHistory()">Clear</button></h4>
                <div class="sci-history-list" id="calc-history-list">
                  <p class="sci-history-empty"><i class="fa-solid fa-clock-rotate-left" style="display:block;font-size:1.4rem;opacity:.3;margin-bottom:6px;"></i>No calculations yet</p>
                </div>
              </div>
            </div>
          </div>

          <!-- ── MATRIX PANEL ── -->
          <div class="mathws-panel" id="mwp-matrix">
            <div class="matrix-workspace">
              <div class="matrix-card">
                <h4>Matrix A <span style="font-size:0.7rem;color:#555;">Click cells to edit</span></h4>
                <div class="matrix-size-row">
                  Rows <select id="ma-rows" onchange="mxBuildGrid('a')"><option>2</option><option>3</option><option>4</option><option>5</option></select>
                  Cols <select id="ma-cols" onchange="mxBuildGrid('a')"><option>2</option><option>3</option><option>4</option><option>5</option></select>
                </div>
                <div class="matrix-grid" id="ma-grid"></div>
              </div>
              <div class="matrix-card">
                <h4>Matrix B <span style="font-size:0.7rem;color:#555;">For binary ops</span></h4>
                <div class="matrix-size-row">
                  Rows <select id="mb-rows" onchange="mxBuildGrid('b')"><option>2</option><option>3</option><option>4</option><option>5</option></select>
                  Cols <select id="mb-cols" onchange="mxBuildGrid('b')"><option>2</option><option>3</option><option>4</option><option>5</option></select>
                </div>
                <div class="matrix-grid" id="mb-grid"></div>
              </div>
            </div>
            <div class="matrix-ops-row">
              <button class="matrix-op-btn" onclick="mxOp('det')">det(A)</button>
              <button class="matrix-op-btn" onclick="mxOp('inv')">A⁻¹</button>
              <button class="matrix-op-btn" onclick="mxOp('trans')">Aᵀ</button>
              <button class="matrix-op-btn" onclick="mxOp('rank')">rank(A)</button>
              <button class="matrix-op-btn" onclick="mxOp('trace')">trace(A)</button>
              <button class="matrix-op-btn" onclick="mxOp('eigs')">eigenvalues</button>
              <button class="matrix-op-btn" onclick="mxOp('add')">A + B</button>
              <button class="matrix-op-btn" onclick="mxOp('sub')">A − B</button>
              <button class="matrix-op-btn" onclick="mxOp('mul')">A × B</button>
              <button class="matrix-op-btn" onclick="mxOp('pow')">A²</button>
              <button class="matrix-op-btn" onclick="mxOp('norm')">‖A‖</button>
            </div>
            <div class="matrix-result-box" id="mx-result"><span style="color:#333;">Result will appear here</span></div>
          </div>

          <!-- ── EQUATION SOLVER PANEL ── -->
          <div class="mathws-panel" id="mwp-solver">
            <div class="solver-workspace">
              <div>
                <div style="font-size:0.72rem;color:var(--gold);letter-spacing:1px;text-transform:uppercase;margin-bottom:0.7rem;">Solver Mode</div>
                <div class="solver-mode-select">
                  <button class="solver-mode-btn active" id="sm-linear"   onclick="smSwitch('linear')">Linear</button>
                  <button class="solver-mode-btn"        id="sm-quad"     onclick="smSwitch('quad')">Quadratic</button>
                  <button class="solver-mode-btn"        id="sm-cubic"    onclick="smSwitch('cubic')">Cubic</button>
                  <button class="solver-mode-btn"        id="sm-sys2"     onclick="smSwitch('sys2')">System 2×2</button>
                  <button class="solver-mode-btn"        id="sm-sys3"     onclick="smSwitch('sys3')">System 3×3</button>
                  <button class="solver-mode-btn"        id="sm-expr"     onclick="smSwitch('expr')">Expression</button>
                </div>
              </div>

              <!-- Linear: ax + b = c -->
              <div class="solver-fields" id="sf-linear">
                <div style="color:var(--text-secondary);font-size:0.88rem;margin-bottom:.4rem;">Solve: <strong style="color:var(--text-primary)">ax + b = c</strong></div>
                <div class="solver-row">
                  <div class="solver-group"><label>a</label><input class="solver-input" id="sl-a" value="2" placeholder="2"></div>
                  <div class="solver-separator">x +</div>
                  <div class="solver-group"><label>b</label><input class="solver-input" id="sl-b" value="3" placeholder="3"></div>
                  <div class="solver-separator">=</div>
                  <div class="solver-group"><label>c</label><input class="solver-input" id="sl-c" value="7" placeholder="7"></div>
                </div>
              </div>

              <!-- Quadratic: ax² + bx + c = 0 -->
              <div class="solver-fields" id="sf-quad" style="display:none;">
                <div style="color:var(--text-secondary);font-size:0.88rem;margin-bottom:.4rem;">Solve: <strong style="color:var(--text-primary)">ax² + bx + c = 0</strong></div>
                <div class="solver-row">
                  <div class="solver-group"><label>a</label><input class="solver-input" id="sq-a" value="1" placeholder="1"></div>
                  <div class="solver-group"><label>b</label><input class="solver-input" id="sq-b" value="-5" placeholder="-5"></div>
                  <div class="solver-group"><label>c</label><input class="solver-input" id="sq-c" value="6" placeholder="6"></div>
                </div>
              </div>

              <!-- Cubic: ax³ + bx² + cx + d = 0 -->
              <div class="solver-fields" id="sf-cubic" style="display:none;">
                <div style="color:var(--text-secondary);font-size:0.88rem;margin-bottom:.4rem;">Solve: <strong style="color:var(--text-primary)">ax³ + bx² + cx + d = 0</strong></div>
                <div class="solver-row">
                  <div class="solver-group"><label>a</label><input class="solver-input" id="sc-a" value="1"></div>
                  <div class="solver-group"><label>b</label><input class="solver-input" id="sc-b" value="-6"></div>
                  <div class="solver-group"><label>c</label><input class="solver-input" id="sc-c" value="11"></div>
                  <div class="solver-group"><label>d</label><input class="solver-input" id="sc-d" value="-6"></div>
                </div>
              </div>

              <!-- System 2×2 -->
              <div class="solver-fields" id="sf-sys2" style="display:none;">
                <div style="color:var(--text-secondary);font-size:0.88rem;margin-bottom:.4rem;">a₁x + b₁y = c₁ &nbsp; and &nbsp; a₂x + b₂y = c₂</div>
                <div class="solver-row">
                  <div class="solver-group"><label>a₁</label><input class="solver-input" id="s2-a1" value="2"></div>
                  <div class="solver-group"><label>b₁</label><input class="solver-input" id="s2-b1" value="1"></div>
                  <div class="solver-group"><label>c₁</label><input class="solver-input" id="s2-c1" value="5"></div>
                </div>
                <div class="solver-row">
                  <div class="solver-group"><label>a₂</label><input class="solver-input" id="s2-a2" value="1"></div>
                  <div class="solver-group"><label>b₂</label><input class="solver-input" id="s2-b2" value="3"></div>
                  <div class="solver-group"><label>c₂</label><input class="solver-input" id="s2-c2" value="10"></div>
                </div>
              </div>

              <!-- System 3×3 -->
              <div class="solver-fields" id="sf-sys3" style="display:none;">
                <div style="color:var(--text-secondary);font-size:0.88rem;margin-bottom:.4rem;">Solve 3 equations in x, y, z</div>
                <div class="solver-row">
                  <div class="solver-group"><label>a₁</label><input class="solver-input" id="s3-a1" value="1"></div>
                  <div class="solver-group"><label>b₁</label><input class="solver-input" id="s3-b1" value="1"></div>
                  <div class="solver-group"><label>c₁</label><input class="solver-input" id="s3-c1" value="1"></div>
                  <div class="solver-group"><label>d₁</label><input class="solver-input" id="s3-d1" value="6"></div>
                </div>
                <div class="solver-row">
                  <div class="solver-group"><label>a₂</label><input class="solver-input" id="s3-a2" value="2"></div>
                  <div class="solver-group"><label>b₂</label><input class="solver-input" id="s3-b2" value="-1"></div>
                  <div class="solver-group"><label>c₂</label><input class="solver-input" id="s3-c2" value="1"></div>
                  <div class="solver-group"><label>d₂</label><input class="solver-input" id="s3-d2" value="3"></div>
                </div>
                <div class="solver-row">
                  <div class="solver-group"><label>a₃</label><input class="solver-input" id="s3-a3" value="3"></div>
                  <div class="solver-group"><label>b₃</label><input class="solver-input" id="s3-b3" value="2"></div>
                  <div class="solver-group"><label>c₃</label><input class="solver-input" id="s3-c3" value="-1"></div>
                  <div class="solver-group"><label>d₃</label><input class="solver-input" id="s3-d3" value="4"></div>
                </div>
              </div>

              <!-- Expression (math.js powered) -->
              <div class="solver-fields" id="sf-expr" style="display:none;">
                <div style="color:var(--text-secondary);font-size:0.88rem;margin-bottom:.4rem;">Any expression — math.js evaluates matrices, complex numbers, statistics, units & more</div>
                <label>Expression</label>
                <input class="solver-input" id="se-expr" value="inv([1,2;3,4]) * [1,2;3,4]" placeholder="e.g. inv([1,2;3,4]), factorial(20), sqrt(-1), ...">
              </div>

              <button class="solver-solve-btn" onclick="smSolve()"><i class="fa-solid fa-bolt"></i> Solve</button>
              <div class="solver-result-box" id="sm-result"><span style="color:#333;">Solution will appear here…</span></div>
            </div>
          </div>

        </div>`;
    }
    else if (feature === 'imagegen') {
        html += `
        <div class="imggen-container">

            <!-- Header -->
            <div class="imggen-header">
                <div>
                    <h3 style="margin:0;"><i class="fa-solid fa-wand-magic-sparkles" style="margin-right:8px"></i>AI Image Generator</h3>
                    <p style="color:var(--text-secondary); font-size:0.82rem; margin-top:4px;">Powered by Pollinations AI — Free, No Limits</p>
                </div>
                <span class="imggen-badge">FREE ✦ UNLIMITED</span>
            </div>

            <!-- Prompt Input Row -->
            <div class="imggen-prompt-row">
                <textarea id="imggen-prompt" class="imggen-textarea" placeholder="Describe the image you want... e.g. 'A futuristic campus at sunset with glowing neon lights, ultra-realistic 4K'" rows="3"></textarea>
                <button class="imggen-generate-btn" id="imggen-btn" onclick="window.generateImage()">
                    <i class="fa-solid fa-wand-sparkles"></i>
                    Generate
                </button>
            </div>

            <!-- Options Row -->
            <div class="imggen-options-row">
                <div class="imggen-option-group">
                    <label class="imggen-label">Style</label>
                    <select id="imggen-style" class="imggen-select">
                        <option value="">Realistic</option>
                        <option value=", anime art style">Anime</option>
                        <option value=", oil painting style">Oil Painting</option>
                        <option value=", digital art, vibrant colors">Digital Art</option>
                        <option value=", watercolor painting">Watercolor</option>
                        <option value=", 3D render, octane render">3D Render</option>
                        <option value=", pixel art style">Pixel Art</option>
                        <option value=", pencil sketch, hand drawn">Pencil Sketch</option>
                        <option value=", cinematic, movie still">Cinematic</option>
                        <option value=", fantasy art, magical">Fantasy</option>
                    </select>
                </div>
                <div class="imggen-option-group">
                    <label class="imggen-label">Size</label>
                    <select id="imggen-size" class="imggen-select">
                        <option value="512x512">512 × 512 (Square)</option>
                        <option value="768x512">768 × 512 (Landscape)</option>
                        <option value="512x768">512 × 768 (Portrait)</option>
                        <option value="1024x512">1024 × 512 (Wide)</option>
                        <option value="1024x1024" selected>1024 × 1024 (HD Square)</option>
                    </select>
                </div>
                <div class="imggen-option-group">
                    <label class="imggen-label">Count</label>
                    <select id="imggen-count" class="imggen-select">
                        <option value="1">1 Image</option>
                        <option value="2">2 Images</option>
                        <option value="4" selected>4 Images</option>
                    </select>
                </div>
                <label class="imggen-enhance-toggle">
                    <input type="checkbox" id="imggen-enhance" checked>
                    <span class="imggen-toggle-knob"></span>
                    <span>AI Enhance</span>
                </label>
            </div>

            <!-- Status Bar -->
            <div class="imggen-status" id="imggen-status" style="display:none;">
                <i class="fa-solid fa-circle-notch fa-spin"></i>
                <span id="imggen-status-text">Generating your image...</span>
                <div class="imggen-progress-bar"><div class="imggen-progress-fill" id="imggen-progress"></div></div>
            </div>

            <!-- Gallery -->
            <div class="imggen-section-label" id="imggen-gallery-label" style="display:none;">
                <i class="fa-solid fa-images"></i> Generated Images
                <button class="imggen-clear-btn" onclick="window.clearImageGallery()"><i class="fa-solid fa-trash"></i> Clear All</button>
            </div>
            <div class="imggen-gallery" id="imggen-gallery"></div>

            <!-- Fullscreen Lightbox -->
            <div class="imggen-lightbox" id="imggen-lightbox" onclick="window.closeLightbox()">
                <div class="imggen-lightbox-inner" onclick="event.stopPropagation()">
                    <button class="imggen-lb-close" onclick="window.closeLightbox()"><i class="fa-solid fa-xmark"></i></button>
                    <img id="imggen-lb-img" src="" alt="Full Image">
                    <div class="imggen-lb-actions">
                        <button onclick="window.downloadLbImage()" class="btn btn-outline small"><i class="fa-solid fa-download"></i> Download</button>
                        <p id="imggen-lb-prompt" style="color:var(--text-secondary);font-size:0.82rem;margin-top:0.5rem;text-align:center;"></p>
                    </div>
                </div>
            </div>

        </div>`;
    }

    els.customContent.innerHTML = html;

    // Attach keyboard listener for calculator
    if (feature === 'calculator') {
        document.addEventListener('keydown', calcKeyHandler);
    } else {
        document.removeEventListener('keydown', calcKeyHandler);
    }

    // Enter key shortcut for Image Gen prompt
    if (feature === 'imagegen') {
        const promptEl = document.getElementById('imggen-prompt');
        if (promptEl) {
            promptEl.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); window.generateImage(); }
            });
        }
    }
}

/* ═══════════════════════════════════════════════════════════════
   IMAGE GENERATION ENGINE — Pollinations.ai (Free, No API Key)
═══════════════════════════════════════════════════════════════ */

// Session gallery store
const IMG_HISTORY = [];

window.generateImage = async function () {
    const promptEl = document.getElementById('imggen-prompt');
    const styleEl = document.getElementById('imggen-style');
    const sizeEl = document.getElementById('imggen-size');
    const countEl = document.getElementById('imggen-count');
    const enhanceEl = document.getElementById('imggen-enhance');
    const btn = document.getElementById('imggen-btn');
    const status = document.getElementById('imggen-status');
    const statusTxt = document.getElementById('imggen-status-text');
    const progress = document.getElementById('imggen-progress');

    const rawPrompt = promptEl?.value.trim();
    if (!rawPrompt) {
        promptEl.style.borderColor = 'var(--danger)';
        setTimeout(() => promptEl.style.borderColor = '', 1200);
        return;
    }

    const style = styleEl?.value || '';
    const size = sizeEl?.value || '1024x1024';
    const count = parseInt(countEl?.value || '4');
    const enhance = enhanceEl?.checked ?? true;
    const [w, h] = size.split('x').map(Number);

    // Build full prompt
    const enhanceSuffix = enhance ? ', ultra detailed, high quality, 8K resolution, professional photography' : '';
    const fullPrompt = rawPrompt + style + enhanceSuffix;

    // UI: loading state
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Generating...'; }
    if (status) { status.style.display = 'flex'; }
    if (progress) { progress.style.width = '0%'; }

    // Animate progress bar
    let prog = 0;
    const progInterval = setInterval(() => {
        prog = Math.min(prog + (100 / (count * 40)), 92);
        if (progress) progress.style.width = prog + '%';
    }, 200);

    const gallery = document.getElementById('imggen-gallery');
    const galLabel = document.getElementById('imggen-gallery-label');
    if (galLabel) galLabel.style.display = 'flex';

    // Generate `count` images in parallel via Pollinations.ai
    const seed = Math.floor(Math.random() * 999999);
    const tasks = [];

    for (let i = 0; i < count; i++) {
        const imgSeed = seed + i;
        const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(fullPrompt)}?width=${w}&height=${h}&seed=${imgSeed}&nologo=true&enhance=false`;
        tasks.push({ url, seed: imgSeed });
    }

    // Insert placeholder cards immediately
    const placeholderIds = tasks.map((_, i) => `imggen-card-${seed}-${i}`);
    tasks.forEach((task, i) => {
        const card = document.createElement('div');
        card.className = 'imggen-card loading';
        card.id = placeholderIds[i];
        card.innerHTML = `
            <div class="imggen-card-shimmer">
                <i class="fa-solid fa-circle-notch fa-spin" style="font-size:2rem;color:var(--gold);opacity:0.5;"></i>
            </div>`;
        if (gallery) gallery.prepend(card);
    });

    if (statusTxt) statusTxt.textContent = `Generating ${count} image${count > 1 ? 's' : ''}...`;

    // Load all images
    let doneCount = 0;
    await Promise.allSettled(tasks.map(async (task, i) => {
        return new Promise((resolve) => {
            const img = new Image();
            const cardEl = document.getElementById(placeholderIds[i]);

            img.onload = () => {
                doneCount++;
                if (cardEl) {
                    cardEl.classList.remove('loading');
                    cardEl.innerHTML = `
                        <img src="${task.url}" alt="Generated: ${rawPrompt}" loading="lazy"
                             onclick="window.openLightbox('${task.url}', \`${rawPrompt.replace(/`/g, "'")}\`)"
                             style="width:100%;height:100%;object-fit:cover;border-radius:10px;cursor:zoom-in;">
                        <div class="imggen-card-overlay">
                            <button class="imggen-action-btn" onclick="window.downloadImage('${task.url}', '${imgSeed}')" title="Download">
                                <i class="fa-solid fa-download"></i>
                            </button>
                            <button class="imggen-action-btn" onclick="window.openLightbox('${task.url}', \`${rawPrompt.replace(/`/g, "'")}\`)" title="Fullscreen">
                                <i class="fa-solid fa-expand"></i>
                            </button>
                        </div>`;
                }
                IMG_HISTORY.push({ url: task.url, prompt: rawPrompt, seed: task.seed });
                resolve();
            };
            img.onerror = () => {
                doneCount++;
                if (cardEl) {
                    cardEl.classList.remove('loading');
                    cardEl.innerHTML = `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;color:var(--danger);gap:8px;">
                        <i class="fa-solid fa-triangle-exclamation" style="font-size:1.5rem;"></i>
                        <span style="font-size:0.78rem;text-align:center;">Generation failed.<br>Try again.</span>
                    </div>`;
                }
                resolve();
            };
            img.src = task.url;
        });
    }));

    clearInterval(progInterval);
    if (progress) progress.style.width = '100%';
    setTimeout(() => { if (status) status.style.display = 'none'; if (progress) progress.style.width = '0%'; }, 800);

    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-wand-sparkles"></i> Generate'; }
    if (statusTxt) statusTxt.textContent = 'Done!';
};

window.downloadImage = function (url, seed) {
    const a = document.createElement('a');
    a.href = url;
    a.download = `campus_buddy_ai_${seed}.jpg`;
    a.target = '_blank';
    a.click();
};

window.openLightbox = function (url, prompt) {
    const lb = document.getElementById('imggen-lightbox');
    const lbImg = document.getElementById('imggen-lb-img');
    const lbP = document.getElementById('imggen-lb-prompt');
    if (!lb || !lbImg) return;
    lbImg.src = url;
    lbImg.dataset.url = url;
    if (lbP) lbP.textContent = '"' + prompt + '"';
    lb.classList.add('active');
};

window.closeLightbox = function () {
    const lb = document.getElementById('imggen-lightbox');
    if (lb) lb.classList.remove('active');
};

window.downloadLbImage = function () {
    const lbImg = document.getElementById('imggen-lb-img');
    if (!lbImg) return;
    window.downloadImage(lbImg.dataset.url, Date.now());
};

window.clearImageGallery = function () {
    const gallery = document.getElementById('imggen-gallery');
    const galLabel = document.getElementById('imggen-gallery-label');
    if (gallery) gallery.innerHTML = '';
    if (galLabel) galLabel.style.display = 'none';
    IMG_HISTORY.length = 0;
};

/* ═══════════════════════════════════════════════════════════════
   MATH WORKSPACE ENGINE  (math.js powered)
═══════════════════════════════════════════════════════════════ */
const CALC = { expr: '', angleMode: 'deg', inv: false, ans: 0, history: [] };

// ── math.js scope (persists variables between evaluations) ──
const mathScope = {};

// ── Configure math.js with deg mode by default ──
function mathCfg() {
    if (typeof math === 'undefined') return;
    math.config({ angleMode: CALC.angleMode });
}

/* ── Tab switcher ── */
window.mwsSwitch = function (tab) {
    ['calc', 'matrix', 'solver'].forEach(t => {
        document.getElementById('mwt-' + t)?.classList.toggle('active', t === tab);
        document.getElementById('mwp-' + t)?.classList.toggle('active', t === tab);
    });
    if (tab === 'matrix') { mxBuildGrid('a'); mxBuildGrid('b'); }
};

/* ── DEG / RAD ── */
window.calcSetAngle = function (mode) {
    CALC.angleMode = mode;
    mathCfg();
    document.getElementById('btn-deg')?.classList.toggle('active', mode === 'deg');
    document.getElementById('btn-rad')?.classList.toggle('active', mode === 'rad');
    document.getElementById('calc-mode-label').textContent = mode === 'deg' ? 'Degrees' : 'Radians';
};

/* ── INV toggle ── */
window.calcToggleInv = function () {
    CALC.inv = !CALC.inv;
    document.getElementById('btn-inv')?.classList.toggle('active', CALC.inv);
    const map = {
        'k-sin': ['sin', 'asin'], 'k-cos': ['cos', 'acos'], 'k-tan': ['tan', 'atan'],
        'k-log': ['log', '10^x'], 'k-ln': ['ln', 'e^x'],
        'k-x2': ['x²', '√'], 'k-x3': ['x³', '∛'], 'k-sqrt': ['√', 'x²'], 'k-cbrt': ['∛', 'x³']
    };
    for (const [id, [n, i]] of Object.entries(map)) {
        const el = document.getElementById(id); if (el) el.textContent = CALC.inv ? i : n;
    }
};

/* ── Render display ── */
function calcRender(live) {
    const eEl = document.getElementById('calc-expr'), rEl = document.getElementById('calc-result');
    if (!eEl || !rEl) return;
    eEl.textContent = CALC.expr || '\u00a0';
    if (live === undefined) return;
    const s = String(live);
    rEl.textContent = s; rEl.className = 'sci-result';
    if (s.length > 16) rEl.classList.add('xsmall');
    else if (s.length > 10) rEl.classList.add('small');
}

/* ── math.js evaluate with nice formatting ── */
function mjEval(expr) {
    if (typeof math === 'undefined') throw new Error('math.js not loaded');
    mathCfg();
    // Replace Ans
    const e = expr.replace(/\bans\b/gi, String(CALC.ans)).replace(/\bEE\b/g, 'e');
    const result = math.evaluate(e, mathScope);
    return result;
}

/* ── Format any math.js result for display ── */
function mjFmt(r) {
    if (r === undefined || r === null) return '';
    if (typeof r === 'number') {
        if (!isFinite(r)) return r > 0 ? 'Infinity' : '-Infinity';
        return String(parseFloat(r.toPrecision(12)));
    }
    // Matrix
    if (r && r.isMatrix) return math.format(r, { precision: 8 });
    // Complex
    if (r && r.isComplex) return math.format(r, { notation: 'fixed', precision: 8 });
    return math.format(r, { precision: 10 });
}

/* ── Insert ── */
window.calcInsert = function (v) {
    CALC.expr += v;
    try { const r = mjEval(CALC.expr); calcRender(mjFmt(r)); }
    catch { calcRender(''); }
};

/* ── Function helper ── */
window.calcFn = function (fn) {
    const inv = CALC.inv;
    const map = {
        sin: inv ? 'asin' : 'sin', cos: inv ? 'acos' : 'cos', tan: inv ? 'atan' : 'tan',
        log: inv ? '10^(' : 'log(', ln: inv ? 'e^(' : 'log(', // math.js log = natural log; log10 = log10
        x2: null, x3: null, sqrt: inv ? 'x2' : null, cbrt: inv ? 'x3' : null,
        abs: 'abs(', inv1: null, fact: 'factorial('
    };
    if (fn === 'ln') { CALC.expr += inv ? 'e^(' : 'log('; calcRender(''); return; }
    if (fn === 'log') { CALC.expr += inv ? '10^(' : 'log10('; calcRender(''); return; }
    if (fn === 'x2') { CALC.expr = CALC.expr ? `(${CALC.expr})^2` : ''; calcRender(''); return; }
    if (fn === 'x3') { CALC.expr = CALC.expr ? `(${CALC.expr})^3` : ''; calcRender(''); return; }
    if (fn === 'inv1') { CALC.expr = CALC.expr ? `(1/(${CALC.expr}))` : ''; calcRender(''); return; }
    if (fn === 'abs') { CALC.expr = CALC.expr ? `abs(${CALC.expr})` : 'abs('; calcRender(''); return; }
    if (fn === 'sqrt') { CALC.expr += inv ? '^2' : 'sqrt('; calcRender(''); return; }
    if (fn === 'cbrt') { CALC.expr += inv ? '^3' : 'cbrt('; calcRender(''); return; }
    const prefix = map[fn];
    if (prefix) { CALC.expr += prefix; }
    try { const r = mjEval(CALC.expr); calcRender(mjFmt(r)); }
    catch { calcRender(''); }
};

/* ── Backspace / Clear ── */
window.calcBackspace = function () {
    CALC.expr = CALC.expr.slice(0, -1);
    try { calcRender(CALC.expr ? mjFmt(mjEval(CALC.expr)) : '0'); }
    catch { calcRender(CALC.expr ? '' : '0'); }
};
window.calcClear = function () {
    CALC.expr = '';
    const rEl = document.getElementById('calc-result');
    if (rEl) { rEl.className = 'sci-result'; rEl.textContent = '0'; }
    calcRender('0');
};

/* ── Evaluate ── */
window.calcEval = function () {
    if (!CALC.expr.trim()) return;
    const snap = CALC.expr;
    try {
        const raw = mjEval(snap);
        const str = mjFmt(raw);
        if (typeof raw === 'number') CALC.ans = raw;
        calcAddHistory(snap, str);
        const rEl = document.getElementById('calc-result');
        rEl.className = 'sci-result'; rEl.textContent = str;
        if (str.length > 16) rEl.classList.add('xsmall');
        else if (str.length > 10) rEl.classList.add('small');
        document.getElementById('calc-expr').textContent = snap + ' =';
        CALC.expr = str;
    } catch (err) {
        const rEl = document.getElementById('calc-result');
        rEl.className = 'sci-result error';
        rEl.textContent = 'Error: ' + (err.message || 'check expression');
        document.getElementById('calc-expr').textContent = snap;
    }
};

/* ── History ── */
function calcAddHistory(expr, result) {
    CALC.history.unshift({ expr, result });
    if (CALC.history.length > 50) CALC.history.pop();
    calcRenderHistory();
}
function calcRenderHistory() {
    const list = document.getElementById('calc-history-list'); if (!list) return;
    if (!CALC.history.length) { list.innerHTML = '<p class="sci-history-empty"><i class="fa-solid fa-clock-rotate-left" style="display:block;font-size:1.4rem;opacity:.3;margin-bottom:6px;"></i>No calculations yet</p>'; return; }
    list.innerHTML = CALC.history.map((h, i) => `<div class="sci-hist-item" onclick="calcRecallHistory(${i})"><div class="sci-hist-expr">${h.expr}</div><div class="sci-hist-result">= ${h.result}</div></div>`).join('');
}
window.calcRecallHistory = function (i) { const h = CALC.history[i]; if (!h) return; CALC.expr = h.result; calcRender(h.result); };
window.calcClearHistory = function () { CALC.history = []; calcRenderHistory(); };

/* ── Keyboard ── */
function calcKeyHandler(e) {
    if (!document.getElementById('calc-result')) return;

    // Ignore keypresses if the user is typing into an input field
    const activeTag = document.activeElement?.tagName;
    if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') return;

    // Only process keys if the calculator tab is currently active
    const calcPanel = document.getElementById('mwp-calc');
    if (calcPanel && !calcPanel.classList.contains('active')) return;

    const k = e.key;
    if (k >= '0' && k <= '9') { calcInsert(k); e.preventDefault(); }
    else if ('+-*/%^().'.includes(k)) { calcInsert(k); e.preventDefault(); }
    else if (k === 'Enter' || k === '=') { calcEval(); e.preventDefault(); }
    else if (k === 'Backspace') { calcBackspace(); e.preventDefault(); }
    else if (k === 'Escape' || k === 'Delete') { calcClear(); e.preventDefault(); }
}
document.addEventListener('keydown', calcKeyHandler);

/* ═══════════════════════════════════════════════════════════════
   MATRIX CALCULATOR ENGINE
═══════════════════════════════════════════════════════════════ */
function mxRead(id) {
    const rows = +document.getElementById('m' + id + '-rows').value;
    const cols = +document.getElementById('m' + id + '-cols').value;
    const arr = [];
    for (let r = 0; r < rows; r++) {
        const row = [];
        for (let c = 0; c < cols; c++) {
            const v = parseFloat(document.getElementById(`m${id}c${r}_${c}`)?.value) || 0;
            row.push(v);
        }
        arr.push(row);
    }
    return math.matrix(arr);
}
function mxFmt(m) {
    if (typeof m === 'number') return parseFloat(m.toPrecision(10)).toString();
    if (m && m.isMatrix) {
        const a = m.toArray();
        if (!Array.isArray(a[0])) return '[' + a.map(v => parseFloat(v.toPrecision(8))).join(', ') + ']';
        return a.map(row => '[ ' + row.map(v => {
            const n = typeof v === 'number' ? parseFloat(v.toPrecision(8)) : mjFmt(v);
            return String(n).padStart(12);
        }).join('  ') + ' ]').join('\n');
    }
    return math.format(m, { precision: 8 });
}
window.mxBuildGrid = function (id) {
    const rows = +document.getElementById('m' + id + '-rows').value;
    const cols = +document.getElementById('m' + id + '-cols').value;
    const grid = document.getElementById('m' + id + '-grid'); if (!grid) return;
    grid.style.gridTemplateColumns = `repeat(${cols}, 52px)`;
    let html = '';
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++)
        html += `<input class="matrix-cell" id="m${id}c${r}_${c}" value="${r === c ? 1 : 0}" type="number">`;
    grid.innerHTML = html;
};
window.mxOp = function (op) {
    const rb = document.getElementById('mx-result');
    if (!rb) return;
    try {
        const A = mxRead('a');
        let label = '', result;
        if (op === 'det') { label = 'det(A)'; result = math.det(A); }
        else if (op === 'inv') { label = 'A⁻¹'; result = math.inv(A); }
        else if (op === 'trans') { label = 'Aᵀ'; result = math.transpose(A); }
        else if (op === 'rank') { label = 'rank(A)'; result = math.rank ? math.rank(A) : mjEval('rank(' + math.format(A) + ')'); }
        else if (op === 'trace') { label = 'trace(A)'; result = math.trace(A); }
        else if (op === 'norm') { label = '‖A‖'; result = math.norm(A); }
        else if (op === 'pow') { label = 'A²'; result = math.multiply(A, A); }
        else if (op === 'eigs') {
            label = 'Eigenvalues of A';
            const e = math.eigs(A);
            result = e.values;
        }
        else {
            const B = mxRead('b');
            if (op === 'add') { label = 'A + B'; result = math.add(A, B); }
            else if (op === 'sub') { label = 'A − B'; result = math.subtract(A, B); }
            else if (op === 'mul') { label = 'A × B'; result = math.multiply(A, B); }
        }
        rb.innerHTML = `<span class="mres-label">${label}</span><pre style="margin:0;color:var(--text-primary);font-family:'Courier New',monospace;font-size:0.95rem;">${mxFmt(result)}</pre>`;
    } catch (err) {
        rb.innerHTML = `<span class="mres-err"><i class="fa-solid fa-triangle-exclamation"></i> ${err.message}</span>`;
    }
};

/* ═══════════════════════════════════════════════════════════════
   EQUATION SOLVER ENGINE
═══════════════════════════════════════════════════════════════ */
const SM = { mode: 'linear' };
window.smSwitch = function (mode) {
    SM.mode = mode;
    ['linear', 'quad', 'cubic', 'sys2', 'sys3', 'expr'].forEach(m => {
        document.getElementById('sm-' + m)?.classList.toggle('active', m === mode);
        const sf = document.getElementById('sf-' + m);
        if (sf) sf.style.display = m === mode ? '' : 'none';
    });
};

function smDom(id) { return parseFloat(document.getElementById(id)?.value) || 0; }
function smShow(html) { document.getElementById('sm-result').innerHTML = html; }
function smStep(text) { return `<div class="sres-step">${text}</div>`; }
function smAns(text, cls = '') { return `<div class="sres-answer ${cls}">${text}</div>`; }

window.smSolve = function () {
    const m = SM.mode;
    try {
        if (m === 'linear') {
            const a = smDom('sl-a'), b = smDom('sl-b'), c = smDom('sl-c');
            if (a === 0) { smShow(smStep('a cannot be 0 for a linear equation') + smAns('No solution', 'sres-err')); return; }
            const x = (c - b) / a;
            smShow('<div class="sres-title">Linear Solution</div>' +
                smStep(`${a}x + ${b} = ${c}`) +
                smStep(`${a}x = ${c} - ${b} = ${c - b}`) +
                smStep(`x = ${c - b} / ${a}`) +
                smAns(`x = ${parseFloat(x.toPrecision(10))}`));
        }
        else if (m === 'quad') {
            const a = smDom('sq-a'), b = smDom('sq-b'), c = smDom('sq-c');
            const disc = b * b - 4 * a * c;
            let res = '<div class="sres-title">Quadratic Solution</div>' +
                smStep(`ax² + bx + c = 0  where a=${a}, b=${b}, c=${c}`) +
                smStep(`Discriminant Δ = b² - 4ac = ${b}² - 4(${a})(${c}) = ${disc}`);
            if (disc > 0) {
                const x1 = (-b + Math.sqrt(disc)) / (2 * a), x2 = (-b - Math.sqrt(disc)) / (2 * a);
                res += smStep('Two real roots (Δ > 0)') + smAns(`x₁ = ${parseFloat(x1.toPrecision(10))}`,) + smAns(`x₂ = ${parseFloat(x2.toPrecision(10))}`);
            } else if (disc === 0) {
                const x = -b / (2 * a);
                res += smStep('One repeated root (Δ = 0)') + smAns(`x = ${parseFloat(x.toPrecision(10))}`);
            } else {
                const re = -b / (2 * a), im = Math.sqrt(-disc) / (2 * a);
                res += smStep('Two complex roots (Δ < 0)') +
                    smAns(`x₁ = ${parseFloat(re.toPrecision(8))} + ${parseFloat(im.toPrecision(8))}i`, 'complex') +
                    smAns(`x₂ = ${parseFloat(re.toPrecision(8))} − ${parseFloat(im.toPrecision(8))}i`, 'complex');
            }
            smShow(res);
        }
        else if (m === 'cubic') {
            // Depressed cubic via Cardano's method
            const a = smDom('sc-a'), b = smDom('sc-b'), c = smDom('sc-c'), d = smDom('sc-d');
            // Use math.js polynomialRoot if available, else numerical Newton's method
            let roots = [];
            const f = x => a * x ** 3 + b * x ** 2 + c * x + d;
            const fp = x => 3 * a * x ** 2 + 2 * b * x + c;
            // Newton's method for 3 roots
            const newtonRoot = (start) => {
                let x = start;
                for (let i = 0; i < 100; i++) {
                    const fx = f(x), fpx = fp(x);
                    if (Math.abs(fpx) < 1e-15) break;
                    const dx = fx / fpx; x -= dx;
                    if (Math.abs(dx) < 1e-12) break;
                }
                return x;
            };
            const guesses = [-100, -10, -1, 0, 1, 10, 100];
            const found = new Set();
            guesses.forEach(g => {
                const r = parseFloat(newtonRoot(g).toPrecision(8));
                if (isFinite(r) && !found.has(r) && Math.abs(f(r)) < 0.001) found.add(r);
            });
            roots = [...found];
            let res = '<div class="sres-title">Cubic Solution</div>' +
                smStep(`${a}x³ + ${b}x² + ${c}x + ${d} = 0`) +
                smStep(`Found ${roots.length} real root(s) via Newton's method:`);
            roots.forEach((r, i) => res += smAns(`x${i + 1} = ${r}`));
            if (!roots.length) res += smAns('No real roots found (may have complex roots)', 'complex');
            smShow(res);
        }
        else if (m === 'sys2') {
            const A = math.matrix([[smDom('s2-a1'), smDom('s2-b1')], [smDom('s2-a2'), smDom('s2-b2')]]);
            const b = math.matrix([[smDom('s2-c1')], [smDom('s2-c2')]]);
            const sol = math.lusolve(A, b);
            const x = parseFloat(sol.get([0, 0]).toPrecision(10));
            const y = parseFloat(sol.get([1, 0]).toPrecision(10));
            smShow('<div class="sres-title">System 2×2 Solution</div>' +
                smStep(`${smDom('s2-a1')}x + ${smDom('s2-b1')}y = ${smDom('s2-c1')}`) +
                smStep(`${smDom('s2-a2')}x + ${smDom('s2-b2')}y = ${smDom('s2-c2')}`) +
                smStep('Solved via LU decomposition (math.js):') +
                smAns(`x = ${x}`) + smAns(`y = ${y}`));
        }
        else if (m === 'sys3') {
            const A = math.matrix([
                [smDom('s3-a1'), smDom('s3-b1'), smDom('s3-c1')],
                [smDom('s3-a2'), smDom('s3-b2'), smDom('s3-c2')],
                [smDom('s3-a3'), smDom('s3-b3'), smDom('s3-c3')]
            ]);
            const b = math.matrix([[smDom('s3-d1')], [smDom('s3-d2')], [smDom('s3-d3')]]);
            const sol = math.lusolve(A, b);
            const x = parseFloat(sol.get([0, 0]).toPrecision(10));
            const y = parseFloat(sol.get([1, 0]).toPrecision(10));
            const z = parseFloat(sol.get([2, 0]).toPrecision(10));
            smShow('<div class="sres-title">System 3×3 Solution</div>' +
                smStep('Solved via LU decomposition (math.js):') +
                smAns(`x = ${x}`) + smAns(`y = ${y}`) + smAns(`z = ${z}`));
        }
        else if (m === 'expr') {
            const expr = document.getElementById('se-expr')?.value || '';
            const raw = math.evaluate(expr, mathScope);
            const str = mjFmt(raw);
            smShow('<div class="sres-title">math.js Result</div>' +
                smStep(`Expression: ${expr}`) +
                smAns(`<pre style="margin:0;white-space:pre-wrap;font-family:'Courier New',monospace;">${str}</pre>`));
        }
    } catch (err) {
        smShow('<div class="sres-title">Error</div><div class="sres-err"><i class="fa-solid fa-triangle-exclamation"></i> ' + err.message + '</div>');
    }
};

// Initialize matrix grids when page first loads
setTimeout(() => { mxBuildGrid('a'); mxBuildGrid('b'); }, 100);

// Remove duplicate keydown listener
document.removeEventListener('keydown', calcKeyHandler);


// Event bindings inside custom renderer (e.g., search/filter bindings)
document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'prog-filter') {
        const val = e.target.value.toLowerCase();
        document.querySelectorAll('#workspace-custom .card').forEach(card => {
            const text = card.innerText.toLowerCase();
            card.style.display = text.includes(val) ? 'flex' : 'none';
        });
    }
});

// ── Helper to render a book list from normalised array ──
function renderBookCards(books) {
    return books.map(b => `
        <div class="card" style="align-items:center; text-align:center;">
            <img src="${b.img}" alt="Book Cover"
                 onerror="this.src='https://via.placeholder.com/128x192.png?text=No+Cover'"
                 style="height:150px; object-fit:cover; border-radius:4px; margin-bottom:0.8rem; box-shadow:0 4px 10px rgba(0,0,0,0.5);">
            <h4 style="font-size:1rem; margin-bottom:0.3rem;" title="${b.title}">${b.title.length > 40 ? b.title.substring(0, 40) + '...' : b.title}</h4>
            <p style="font-size:0.8rem; flex:none;">By ${b.authors}</p>
            <button class="btn btn-outline small w-full" style="margin-top:auto; padding:0.4rem 0.8rem; font-size:0.85rem;"
                    onclick="window.open('${b.link}', '_blank')">Read Online
                <i class="fa-solid fa-arrow-up-right-from-square" style="margin-left:5px"></i>
            </button>
        </div>`).join('');
}

/* ── Primary source: Google Books (best relevancy, no key needed for basic use) ── */
async function fetchViaGoogleBooks(query) {
    const res = await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=18`);
    const data = await res.json();
    if (!data.items || data.items.length === 0) throw new Error("No Google results");
    return data.items.map(b => {
        const v = b.volumeInfo;
        return {
            title: v.title || "Unknown Title",
            authors: v.authors ? v.authors.join(', ') : "Unknown Author",
            img: v.imageLinks ? v.imageLinks.thumbnail.replace('http://', 'https://') : '',
            link: v.previewLink || v.infoLink || '#'
        };
    });
}

/* ── Fallback source: Open Library (no key, no quota, global) ── */
async function fetchViaOpenLibrary(query) {
    const res = await fetch(`https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=18&fields=title,author_name,cover_i,key`);
    const data = await res.json();
    if (!data.docs || data.docs.length === 0) throw new Error("No OpenLibrary results");
    return data.docs.map(b => ({
        title: b.title || "Unknown Title",
        authors: b.author_name ? b.author_name.slice(0, 2).join(', ') : "Unknown Author",
        img: b.cover_i ? `https://covers.openlibrary.org/b/id/${b.cover_i}-M.jpg` : '',
        link: b.key ? `https://openlibrary.org${b.key}` : '#'
    }));
}

/* ── Global E-Books Fetcher — dual-source waterfall, never fails ── */
window.fetchEBooks = async function (query) {
    const container = document.getElementById('ebook-results');
    if (!container) return;

    container.innerHTML = '<p style="text-align:center; width:100%; color:var(--gold);"><i class="fa-solid fa-circle-notch fa-spin"></i> Fetching library...</p>';

    let books = [];
    let source = '';

    // 1️⃣ Try Google Books first (best results)
    try {
        books = await fetchViaGoogleBooks(query);
        source = 'Google Books';
    } catch (googleErr) {
        // 2️⃣ Google failed (quota / blocked) → silently fall back to Open Library
        try {
            books = await fetchViaOpenLibrary(query);
            source = 'Open Library';
        } catch (olErr) {
            // Both failed — show friendly error
            container.innerHTML = '<p style="text-align:center; width:100%; color:var(--danger);">Network Error: Could not load books. Please check your connection.</p>';
            return;
        }
    }

    if (books.length === 0) {
        container.innerHTML = '<p style="text-align:center; width:100%; color:var(--danger);">No books found. Try a different topic!</p>';
        return;
    }

    container.innerHTML = renderBookCards(books);
}


// Global Realtime Fetchers
window.fetchAdminBooks = function () {
    const container = document.getElementById('admin-books-container');
    if (!container || typeof firebase === 'undefined') return;

    firebase.database().ref('published_books').limitToLast(12).once('value')
        .then((snapshot) => {
            let html = '';
            if (snapshot.exists()) {
                const books = [];
                snapshot.forEach(child => { books.push(child.val()); });
                books.reverse(); // newest first

                books.forEach(b => {
                    html += `<div class="card" style="align-items:center; text-align:center; border-color:var(--gold);">
            <img src="${b.cover}" alt="Book Cover" style="height:150px; object-fit:cover; border-radius:4px; margin-bottom:0.8rem; box-shadow: 0 4px 10px rgba(0,0,0,0.5);">
            <h4 style="font-size:1rem; margin-bottom:0.3rem;">${b.title}</h4>
            <p style="font-size:0.8rem; flex:none;">By ${b.author}</p>
            <p style="font-size:0.7rem; color:var(--success); margin-bottom:0.5rem;"><i class="fa-solid fa-check-circle"></i> Campus Upload</p>
            <button class="btn btn-primary small w-full" style="margin-top:auto; padding:0.4rem 0.8rem; font-size:0.85rem;" onclick="window.open('${b.url}', '_blank')">Direct Access <i class="fa-solid fa-download" style="margin-left:5px"></i></button>
        </div>`;
                });
            } else {
                html = '<p style="text-align:center; width:100%; color:var(--text-secondary);">No custom books uploaded by admin yet.</p>';
            }
            container.innerHTML = html;
        }).catch(e => {
            container.innerHTML = '<p style="text-align:center; width:100%; color:var(--danger);">Error connecting to live database.</p>';
        });
}

window.fetchGlobalJobs = async function (query) {
    const container = document.getElementById('global-jobs-container');
    if (!container) return;

    container.innerHTML = '<p style="text-align:center; width:100%; color:var(--gold);"><i class="fa-solid fa-circle-notch fa-spin"></i> Fetching global MNC jobs...</p>';

    try {
        const response = await fetch(`https://remotive.com/api/remote-jobs?search=${encodeURIComponent(query)}&limit=18`);
        if (!response.ok) throw new Error("API Limit Reached");
        const data = await response.json();

        let jobHtml = '';
        if (data.jobs && data.jobs.length > 0) {
            data.jobs.slice(0, 18).forEach(j => {
                const title = j.title || "Unknown Title";
                const company = j.company_name || "Unknown Company";
                const type = j.job_type ? j.job_type.replace('_', ' ') : "Remote";
                const location = j.candidate_required_location || "Worldwide";
                const link = j.url || "#";
                const logo = j.company_logo || "https://via.placeholder.com/60?text=" + company.substring(0, 2);

                jobHtml += `<div class="card" style="display:flex; flex-direction:column;">
                    <div style="display:flex; align-items:center; margin-bottom:0.8rem;">
                        <img src="${logo}" alt="" style="width:40px; height:40px; border-radius:6px; margin-right:12px; object-fit:contain; background:white; padding:2px;">
                        <h4 style="font-size:0.95rem; margin:0; line-height:1.2; word-break:break-word;" title="${title}">${title.length > 35 ? title.substring(0, 35) + '...' : title}</h4>
                    </div>
                    <p style="font-size:0.8rem; color:var(--text-primary); margin-bottom:0.3rem;"><i class="fa-solid fa-building"></i> <b>Company:</b> <span style="color:var(--gold)">${company}</span></p>
                    <p style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:0.3rem;"><i class="fa-solid fa-briefcase"></i> <b>Type:</b> <span style="text-transform:capitalize">${type}</span></p>
                    <p style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:0.8rem;"><i class="fa-solid fa-location-dot"></i> <b>Loc:</b> ${location}</p>
                    <button class="btn btn-primary small w-full" style="margin-top:auto; padding:0.4rem; font-size:0.85rem;" onclick="window.open('${link}', '_blank')">Apply Now <i class="fa-solid fa-arrow-up-right-from-square" style="margin-left:5px"></i></button>
                </div>`;
            });
        } else {
            jobHtml = '<p style="text-align:center; width:100%; color:var(--danger);">No jobs found matching your search. Try another role!</p>';
        }
        container.innerHTML = jobHtml;
    } catch (err) {
        container.innerHTML = `<p style="text-align:center; width:100%; color:var(--danger);">Network Error: Could not load jobs at this time.</p>`;
    }
}

window.fetchAdminJobs = function () {
    const container = document.getElementById('admin-jobs-container');
    if (!container || typeof firebase === 'undefined') return;

    firebase.database().ref('published_jobs').limitToLast(18).once('value')
        .then((snapshot) => {
            let html = '';
            if (snapshot.exists()) {
                const jobs = [];
                snapshot.forEach(child => { jobs.push(child.val()); });
                // Newest jobs at the top
                jobs.reverse();

                jobs.forEach(j => {
                    html += `<div class="card" style="border-color:var(--success); display:flex; flex-direction:column;">
            <h4 style="color:var(--success); font-size:0.95rem; margin-bottom:0.8rem;"><i class="fa-solid fa-star"></i> ${j.title}</h4>
            <p style="font-size:0.8rem; margin-bottom:0.3rem;"><i class="fa-solid fa-building"></i> <b>Type:</b> ${j.type}</p>
            <p style="font-size:0.8rem; margin-bottom:0.3rem;"><i class="fa-solid fa-indian-rupee-sign"></i> <b>Salary:</b> ${j.salary}</p>
            <p style="font-size:0.8rem; margin-bottom:0.8rem;"><i class="fa-solid fa-location-dot"></i> <b>Loc:</b> ${j.location}</p>
            <button class="btn btn-outline small w-full" style="margin-top:auto">Contact Campus TPO</button>
        </div>`;
                });
            } else {
                html = '<p style="text-align:center; width:100%; color:var(--text-secondary);">No custom campus jobs posted yet.</p>';
            }
            container.innerHTML = html;
        }).catch(e => {
            container.innerHTML = '<p style="text-align:center; width:100%; color:var(--danger);">Error syncing jobs from database.</p>';
        });
}

// ─── Boot ────────────────────────────────────────────────────────────────────
// Initialise the session as soon as the script is loaded (DOM is ready because
// <script src="script.js"> sits at the bottom of <body> in index.html).
initSession();

// --- MOBILE SIDEBAR TOGGLE ---
window.toggleSidebar = function () {
    const sidebar = document.querySelector('.sidebar');
    const overlay = document.getElementById('sidebar-overlay');
    if (!sidebar || !overlay) return;

    // Toggle active classes
    sidebar.classList.toggle('mobile-open');
    overlay.classList.toggle('active');

    // Manage body scroll based on sidebar state
    if (sidebar.classList.contains('mobile-open')) {
        document.body.style.overflow = 'hidden'; // Prevent scrolling background
    } else {
        document.body.style.overflow = ''; // Restore scrolling
    }
};
