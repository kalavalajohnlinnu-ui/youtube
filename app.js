// --------------------------------------------------------------------------
// ClipTube PRO - Client Application Engine
// --------------------------------------------------------------------------

// Active default public backend tunnel for GitHub Pages & Remote devices
const DEFAULT_GITHUB_BACKEND = 'https://clock-compatibility-founder-funk.trycloudflare.com';

let API_BASE_URL = localStorage.getItem('cliptube_backend_url') || (
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
        ? ''
        : DEFAULT_GITHUB_BACKEND
);

// Auto-sync active backend from repository backend.json (with cache buster & local host auto-detection)
async function syncActiveBackend() {
    if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        API_BASE_URL = '';
        checkBackendHealth();
        return;
    }

    // Check if running on same PC where backend is running on port 8000
    try {
        const localCheck = await fetch('http://127.0.0.1:8000/api/health', {
            signal: AbortSignal.timeout ? AbortSignal.timeout(1500) : undefined
        });
        if (localCheck.ok) {
            API_BASE_URL = 'http://127.0.0.1:8000';
            localStorage.setItem('cliptube_backend_url', 'http://127.0.0.1:8000');
            if (backendUrlInput) backendUrlInput.value = 'http://127.0.0.1:8000';
            checkBackendHealth();
            return;
        }
    } catch (_) {}

    const t = Date.now();
    const endpoints = [
        'https://raw.githubusercontent.com/kalavalajohnlinnu-ui/youtube/main/backend.json?_t=' + t,
        'backend.json?_t=' + t
    ];

    for (const ep of endpoints) {
        try {
            const res = await fetch(ep, { cache: 'no-store' });
            if (res.ok) {
                const cfg = await res.json();
                if (cfg && cfg.url && (cfg.url.startsWith('https://') || cfg.url.startsWith('http://')) && !cfg.url.includes('//api.trycloudflare.com')) {
                    API_BASE_URL = cfg.url;
                    localStorage.setItem('cliptube_backend_url', cfg.url);
                    if (backendUrlInput) backendUrlInput.value = cfg.url;
                    checkBackendHealth();
                    return;
                }
            }
        } catch (_) {}
    }
    checkBackendHealth();
}

function getApiUrl(path) {
    if (!path) return '';
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    if (!API_BASE_URL) return path;
    const cleanBase = API_BASE_URL.replace(/\/+$/, '');
    const cleanPath = path.startsWith('/') ? path : '/' + path;
    return cleanBase + cleanPath;
}

let ytPlayer = null;
let currentVideoData = null;
let activeTaskId = null;
let pollTimer = null;
let playerTimeInterval = null;
let activeMode = 'trim-video';
let deferredPrompt = null;
let hasAutoDownloaded = false;
let ytApiReady = false;
let pendingVideoId = null;
let isBackendOnline = false;

const ytUrlInput = document.getElementById('ytUrlInput');
const clearUrlBtn = document.getElementById('clearUrlBtn');
const fetchInfoBtn = document.getElementById('fetchInfoBtn');
const mainWorkspace = document.getElementById('mainWorkspace');
const playerPlaceholder = document.getElementById('playerPlaceholder');
const ytPlayerContainer = document.getElementById('ytPlayerContainer');
const liveStatusTag = document.getElementById('liveStatusTag');
const unlockStreamRangeBtn = document.getElementById('unlockStreamRangeBtn');

const videoThumb = document.getElementById('videoThumb');
const videoTitle = document.getElementById('videoTitle');
const videoUploader = document.getElementById('videoUploader');
const videoDurationStr = document.getElementById('videoDurationStr');
const selectedDurationBadge = document.getElementById('selectedDurationBadge');

const modeTabs = document.querySelectorAll('.mode-tab');
const trimmerControlsSection = document.getElementById('trimmerControlsSection');
const quickCutToolbar = document.getElementById('quickCutToolbar');

const startRange = document.getElementById('startRange');
const endRange = document.getElementById('endRange');
const timelineProgress = document.getElementById('timelineProgress');

// SEPARATE TIME BOXES
const startH = document.getElementById('startH');
const startM = document.getElementById('startM');
const startS = document.getElementById('startS');

const endH = document.getElementById('endH');
const endM = document.getElementById('endM');
const endS = document.getElementById('endS');

const stepStartSub = document.getElementById('stepStartSub');
const stepStartAdd = document.getElementById('stepStartAdd');
const stepStart15mSub = document.getElementById('stepStart15mSub');
const stepStart15mAdd = document.getElementById('stepStart15mAdd');
const stepStart1hSub = document.getElementById('stepStart1hSub');
const stepStart1hAdd = document.getElementById('stepStart1hAdd');

const stepEndSub = document.getElementById('stepEndSub');
const stepEndAdd = document.getElementById('stepEndAdd');
const stepEnd15mSub = document.getElementById('stepEnd15mSub');
const stepEnd15mAdd = document.getElementById('stepEnd15mAdd');
const stepEnd1hSub = document.getElementById('stepEnd1hSub');
const stepEnd1hAdd = document.getElementById('stepEnd1hAdd');

const setStartBtn = document.getElementById('setStartBtn');
const setEndBtn = document.getElementById('setEndBtn');
const previewSegmentBtn = document.getElementById('previewSegmentBtn');
const currentStartPreview = document.getElementById('currentStartPreview');
const currentEndPreview = document.getElementById('currentEndPreview');

const formatSelect = document.getElementById('formatSelect');
const qualityGroup = document.getElementById('qualityGroup');
const qualityLabel = document.getElementById('qualityLabel');
const qualitySelect = document.getElementById('qualitySelect');
const startTrimBtn = document.getElementById('startTrimBtn');
const ctaBtnText = document.getElementById('ctaBtnText');

const progressModal = document.getElementById('progressModal');
const closeModalBtn = document.getElementById('closeModalBtn');
const statusIcon = document.getElementById('statusIcon');
const statusTitle = document.getElementById('statusTitle');
const progressBarFill = document.getElementById('progressBarFill');
const progressMessage = document.getElementById('progressMessage');
const progressPct = document.getElementById('progressPct');
const etaTimeText = document.getElementById('etaTimeText');
const downloadResult = document.getElementById('downloadResult');
const downloadLinkBtn = document.getElementById('downloadLinkBtn');
const fileSizeLabel = document.getElementById('fileSizeLabel');
const audioPreviewBlock = document.getElementById('audioPreviewBlock');
const audioPreviewElement = document.getElementById('audioPreviewElement');

const fallbackCloudDlBlock = document.getElementById('fallbackCloudDlBlock');
const cloudClipSummary = document.getElementById('cloudClipSummary');
const retryDirectProcessBtn = document.getElementById('retryDirectProcessBtn');
const openServerConfigBtn = document.getElementById('openServerConfigBtn');
const localAudioFileInput = document.getElementById('localAudioFileInput');
const localFileStatus = document.getElementById('localFileStatus');

if (retryDirectProcessBtn) {
    retryDirectProcessBtn.addEventListener('click', async () => {
        retryDirectProcessBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Reconnecting...';
        await syncActiveBackend();
        retryDirectProcessBtn.innerHTML = '<i class="fa-solid fa-rotate-right"></i> Retry Connection';
        fallbackCloudDlBlock.classList.add('hidden');
        startProcessing();
    });
}
if (openServerConfigBtn) {
    openServerConfigBtn.addEventListener('click', () => {
        serverModal.classList.remove('hidden');
    });
}

const serverConfigBtn = document.getElementById('serverConfigBtn');
const serverStatusText = document.getElementById('serverStatusText');
const serverModal = document.getElementById('serverModal');
const closeServerModalBtn = document.getElementById('closeServerModalBtn');
const backendUrlInput = document.getElementById('backendUrlInput');
const testBackendBtn = document.getElementById('testBackendBtn');
const saveBackendBtn = document.getElementById('saveBackendBtn');
const resetBackendBtn = document.getElementById('resetBackendBtn');
const backendTestResult = document.getElementById('backendTestResult');

const historyList = document.getElementById('historyList');
const refreshHistoryBtn = document.getElementById('refreshHistoryBtn');
const sampleBtns = document.querySelectorAll('.sample-btn');
const notifyBtn = document.getElementById('notifyBtn');
const installAppBtn = document.getElementById('installAppBtn');

// --- Server Settings Modal & Connectivity Check ---
function checkBackendHealth() {
    fetch(getApiUrl('/api/history'), {
        headers: { 'Bypass-Tunnel-Reminder': 'true' },
        signal: AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined
    })
    .then(r => {
        if (r.ok) {
            isBackendOnline = true;
            serverStatusText.innerHTML = '<span class="badge-active">● PRO Engine Active</span>';
            serverConfigBtn.style.borderColor = 'rgba(16, 185, 129, 0.4)';
        } else {
            isBackendOnline = false;
            serverStatusText.innerHTML = '<span class="badge-cloud">● Cloud Mode (Ready)</span>';
            serverConfigBtn.style.borderColor = 'rgba(56, 189, 248, 0.4)';
        }
    })
    .catch(() => {
        isBackendOnline = false;
        serverStatusText.innerHTML = '<span class="badge-cloud">● Cloud Mode (Ready)</span>';
        serverConfigBtn.style.borderColor = 'rgba(56, 189, 248, 0.4)';
    });
}

serverConfigBtn.addEventListener('click', () => {
    backendUrlInput.value = API_BASE_URL;
    backendTestResult.classList.add('hidden');
    serverModal.classList.remove('hidden');
});

closeServerModalBtn.addEventListener('click', () => serverModal.classList.add('hidden'));

if (resetBackendBtn) {
    resetBackendBtn.addEventListener('click', () => {
        backendUrlInput.value = DEFAULT_GITHUB_BACKEND;
    });
}

testBackendBtn.addEventListener('click', async () => {
    const testUrl = backendUrlInput.value.trim().replace(/\/+$/, '');
    backendTestResult.classList.remove('hidden');
    backendTestResult.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Testing connection...';
    backendTestResult.style.color = 'var(--text-muted)';

    try {
        const pingUrl = (testUrl ? testUrl : '') + '/api/history';
        const res = await fetch(pingUrl, {
            headers: { 'Bypass-Tunnel-Reminder': 'true' },
            signal: AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined
        });
        if (res.ok) {
            backendTestResult.innerHTML = '<i class="fa-solid fa-circle-check"></i> Connection successful! PRO Server is online and ready.';
            backendTestResult.style.color = '#10B981';
        } else {
            backendTestResult.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> Server responded with status ${res.status}.`;
            backendTestResult.style.color = '#F59E0B';
        }
    } catch (e) {
        backendTestResult.innerHTML = `<i class="fa-solid fa-circle-info"></i> Server unreachable. Cloud mode will be used automatically.`;
        backendTestResult.style.color = '#38BDF8';
    }
});

saveBackendBtn.addEventListener('click', () => {
    const newUrl = backendUrlInput.value.trim().replace(/\/+$/, '');
    API_BASE_URL = newUrl;
    localStorage.setItem('cliptube_backend_url', newUrl);
    serverModal.classList.add('hidden');
    checkBackendHealth();
    fetchHistory();
});

// --- YouTube IFrame API Ready Callback ---
window.onYouTubeIframeAPIReady = function() {
    ytApiReady = true;
    if (pendingVideoId) {
        createYTPlayer(pendingVideoId);
        pendingVideoId = null;
    }
};

if (window.YT && window.YT.Player) {
    ytApiReady = true;
}

// --- PWA & Notification Handlers ---
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(err => console.log('SW Reg Error:', err));
}

window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (installAppBtn) installAppBtn.classList.remove('hidden');
});

if (installAppBtn) {
    installAppBtn.addEventListener('click', async () => {
        if (deferredPrompt) {
            deferredPrompt.prompt();
            const { outcome } = await deferredPrompt.userChoice;
            if (outcome === 'accepted') installAppBtn.classList.add('hidden');
            deferredPrompt = null;
        }
    });
}

if (notifyBtn) {
    notifyBtn.addEventListener('click', () => {
        if ('Notification' in window) {
            Notification.requestPermission().then(permission => {
                if (permission === 'granted') {
                    notifyBtn.innerHTML = '<i class="fa-solid fa-bell-slash"></i> Alerts Active';
                    notifyBtn.style.borderColor = 'var(--accent-green)';
                }
            });
        }
    });
}

function sendDesktopNotification(title, message) {
    if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, {
            body: message,
            icon: currentVideoData ? currentVideoData.thumbnail : 'https://img.youtube.com/vi/aqz-KE-bpKQ/hqdefault.jpg'
        });
    }
}

// --- Time & Box Helpers ---
function getStartTotalSeconds() {
    const h = parseInt(startH.value) || 0;
    const m = parseInt(startM.value) || 0;
    const s = parseInt(startS.value) || 0;
    return h * 3600 + m * 60 + s;
}

function getEndTotalSeconds() {
    const h = parseInt(endH.value) || 0;
    const m = parseInt(endM.value) || 0;
    const s = parseInt(endS.value) || 0;
    return h * 3600 + m * 60 + s;
}

function setStartBoxFromSeconds(totalSec) {
    totalSec = Math.max(0, Math.floor(totalSec));
    startH.value = Math.floor(totalSec / 3600);
    startM.value = Math.floor((totalSec % 3600) / 60);
    startS.value = totalSec % 60;
}

function setEndBoxFromSeconds(totalSec) {
    totalSec = Math.max(0, Math.floor(totalSec));
    endH.value = Math.floor(totalSec / 3600);
    endM.value = Math.floor((totalSec % 3600) / 60);
    endS.value = totalSec % 60;
}

function getStartFormatted() {
    const pad = (n) => String(n || 0).padStart(2, '0');
    return `${pad(startH.value)}:${pad(startM.value)}:${pad(startS.value)}`;
}

function getEndFormatted() {
    const pad = (n) => String(n || 0).padStart(2, '0');
    return `${pad(endH.value)}:${pad(endM.value)}:${pad(endS.value)}`;
}

function formatSecondsToTimestamp(totalSeconds, forceHours = true) {
    totalSeconds = Math.max(0, Math.floor(totalSeconds));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    const pad = (n) => String(n).padStart(2, '0');
    if (hours > 0 || forceHours) {
        return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
    } else {
        return `${pad(minutes)}:${pad(seconds)}`;
    }
}

function extractYouTubeId(url) {
    if (!url) return null;
    const regExp = /^.*(youtu\.be\/|v\/|u\/\w\/|embed\/|live\/|shorts\/|watch\?v=|\&v=)([^#\&\?]*).*/;
    const match = url.trim().match(regExp);
    return (match && match[2].length === 11) ? match[2] : null;
}

// --- Mode Switching Handler ---
modeTabs.forEach(tab => {
    tab.addEventListener('click', () => {
        modeTabs.forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        activeMode = tab.dataset.mode;
        applyModeSettings();
    });
});

function applyModeSettings() {
    const isAudio = (activeMode === 'trim-audio' || activeMode === 'full-audio');
    
    if (isAudio) {
        if (!['mp3', 'm4a', 'wav', 'flac', 'aac'].includes(formatSelect.value)) {
            formatSelect.value = 'mp3';
        }
        if (qualityGroup && qualityLabel && qualitySelect) {
            qualityGroup.classList.remove('hidden');
            qualityLabel.innerHTML = '<i class="fa-solid fa-sliders"></i> Audio Bitrate';
            qualitySelect.innerHTML = `
                <option value="best" selected>320 kbps (Studio Master)</option>
                <option value="256k">256 kbps (High)</option>
                <option value="192k">192 kbps (Standard)</option>
                <option value="128k">128 kbps (Compact)</option>
            `;
        }
    } else {
        if (['mp3', 'm4a', 'wav', 'flac', 'aac'].includes(formatSelect.value)) {
            formatSelect.value = 'mp4';
        }
        if (qualityGroup && qualityLabel && qualitySelect) {
            qualityGroup.classList.remove('hidden');
            qualityLabel.innerHTML = '<i class="fa-solid fa-film"></i> Video Quality';
            qualitySelect.innerHTML = `
                <option value="best" selected>Best Available (Highest)</option>
                <option value="1080p">1080p Full HD</option>
                <option value="720p">720p HD</option>
                <option value="480p">480p SD</option>
            `;
        }
    }

    if (activeMode === 'trim-video') {
        trimmerControlsSection.classList.remove('hidden');
        quickCutToolbar.classList.remove('hidden');
        ctaBtnText.textContent = "Cut & Download Video Segment";
    } else if (activeMode === 'trim-audio') {
        trimmerControlsSection.classList.remove('hidden');
        quickCutToolbar.classList.remove('hidden');
        ctaBtnText.textContent = "Cut & Download MP3 Audio";
    } else if (activeMode === 'full-video') {
        trimmerControlsSection.classList.add('hidden');
        quickCutToolbar.classList.add('hidden');
        ctaBtnText.textContent = "Download Full Video";
    } else if (activeMode === 'full-audio') {
        trimmerControlsSection.classList.add('hidden');
        quickCutToolbar.classList.add('hidden');
        ctaBtnText.textContent = "Download Full MP3 Audio";
    }
}

formatSelect.addEventListener('change', () => {
    const isAudio = ['mp3', 'm4a', 'wav', 'flac', 'aac'].includes(formatSelect.value);
    if (isAudio && activeMode === 'trim-video') {
        activeMode = 'trim-audio';
        modeTabs.forEach(t => t.classList.toggle('active', t.dataset.mode === 'trim-audio'));
    } else if (!isAudio && activeMode === 'trim-audio') {
        activeMode = 'trim-video';
        modeTabs.forEach(t => t.classList.toggle('active', t.dataset.mode === 'trim-video'));
    } else if (isAudio && activeMode === 'full-video') {
        activeMode = 'full-audio';
        modeTabs.forEach(t => t.classList.toggle('active', t.dataset.mode === 'full-audio'));
    } else if (!isAudio && activeMode === 'full-audio') {
        activeMode = 'full-video';
        modeTabs.forEach(t => t.classList.toggle('active', t.dataset.mode === 'full-video'));
    }
    applyModeSettings();
});

// --- YouTube IFrame API ---
function loadYouTubePlayer(videoId) {
    ytPlayerContainer.classList.remove('hidden');
    playerPlaceholder.classList.add('hidden');

    if (ytPlayer && typeof ytPlayer.loadVideoById === 'function') {
        try { ytPlayer.loadVideoById(videoId); } catch (e) { console.error('loadVideoById error:', e); }
    } else if (ytApiReady || (window.YT && window.YT.Player)) {
        ytApiReady = true;
        createYTPlayer(videoId);
    } else {
        pendingVideoId = videoId;
    }
}

function createYTPlayer(videoId) {
    ytPlayerContainer.innerHTML = '<div id="ytIframe"></div>';
    ytPlayer = new YT.Player('ytIframe', {
        videoId: videoId,
        width: '100%',
        height: '100%',
        playerVars: { 'autoplay': 0, 'rel': 0, 'modestbranding': 1, 'playsinline': 1 },
        events: {
            'onReady': onPlayerReady,
            'onStateChange': onPlayerStateChange
        }
    });
}

function onPlayerReady(event) {
    if (playerTimeInterval) clearInterval(playerTimeInterval);
    playerTimeInterval = setInterval(updatePlayerTimeTags, 300);

    try {
        const dur = ytPlayer.getDuration();
        if (dur > 0 && (!currentVideoData || !currentVideoData.duration || currentVideoData.duration < dur)) {
            setVideoDuration(dur);
        }
    } catch (e) {}
}

function onPlayerStateChange(event) {
    if (event.data === YT.PlayerState.PLAYING) {
        try {
            const dur = ytPlayer.getDuration();
            if (dur > 0 && (!currentVideoData || !currentVideoData.duration || currentVideoData.duration < dur)) {
                setVideoDuration(dur);
            }
        } catch (e) {}
    }
}

function updatePlayerTimeTags() {
    if (ytPlayer && typeof ytPlayer.getCurrentTime === 'function') {
        try {
            const curTime = ytPlayer.getCurrentTime();
            const timeFormatted = formatSecondsToTimestamp(curTime, true);
            currentStartPreview.textContent = timeFormatted;
            currentEndPreview.textContent = timeFormatted;
        } catch (e) {}
    }
}

function setVideoDuration(durationSec) {
    durationSec = Math.max(durationSec, 10);

    if (!currentVideoData) {
        currentVideoData = { duration: durationSec };
    } else {
        currentVideoData.duration = durationSec;
    }

    const durStr = formatSecondsToTimestamp(durationSec, true);
    videoDurationStr.textContent = durStr;

    startRange.min = 0;
    startRange.max = durationSec;
    endRange.min = 0;
    endRange.max = durationSec;

    if (getEndTotalSeconds() <= getStartTotalSeconds()) {
        setEndBoxFromSeconds(durationSec);
        endRange.value = durationSec;
    }

    updateTimelineUI();
}

unlockStreamRangeBtn.addEventListener('click', () => {
    const twelveHoursInSec = 12 * 3600;
    setVideoDuration(twelveHoursInSec);
    alert('Unlocked 12-Hour Live Stream Timeline! You can set timestamps up to 12:00:00.');
});

// --- Metadata Fetcher (Dual Backend + Public oEmbed Fallback) ---
function fetchVideoData(url) {
    if (!url || !url.trim()) {
        alert('Please paste a valid YouTube video or live stream link.');
        return;
    }

    const cleanUrl = url.trim();
    const videoId = extractYouTubeId(cleanUrl);

    if (!videoId) {
        alert('Could not detect a valid YouTube Video ID. Please check the URL.');
        return;
    }

    currentVideoData = { id: videoId, url: cleanUrl, duration: 0 };

    mainWorkspace.classList.remove('hidden');
    videoTitle.textContent = 'Loading video title...';
    videoUploader.innerHTML = '<i class="fa-solid fa-user"></i> YouTube Channel';
    videoThumb.src = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

    setVideoDuration(3 * 3600);
    loadYouTubePlayer(videoId);
    mainWorkspace.scrollIntoView({ behavior: 'smooth' });

    // Step 1: Try server API
    fetch(getApiUrl('/api/info'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Bypass-Tunnel-Reminder': 'true' },
        body: JSON.stringify({ url: cleanUrl }),
        signal: AbortSignal.timeout ? AbortSignal.timeout(4000) : undefined
    })
    .then(r => r.ok ? r.json() : null)
    .then(data => {
        if (data && data.title && data.title !== 'YouTube Video') {
            videoTitle.textContent = data.title;
            if (data.uploader) videoUploader.innerHTML = `<i class="fa-solid fa-user"></i> ${data.uploader}`;
            if (data.duration && data.duration > 0) setVideoDuration(data.duration);
            if (data.is_live) liveStatusTag.classList.remove('hidden');
            if (data.thumbnail) videoThumb.src = data.thumbnail;
        } else {
            fallbackOEmbed(videoId);
        }
    })
    .catch(() => {
        fallbackOEmbed(videoId);
    });
}

function fallbackOEmbed(videoId) {
    const oembedUrl = `https://noembed.com/embed?url=https://www.youtube.com/watch?v=${videoId}`;
    fetch(oembedUrl)
    .then(r => r.json())
    .then(d => {
        if (d && d.title) {
            videoTitle.textContent = d.title;
            videoUploader.innerHTML = `<i class="fa-solid fa-user"></i> ${d.author_name || 'YouTube Channel'}`;
        } else {
            videoTitle.textContent = 'YouTube Video';
        }
    })
    .catch(() => {
        videoTitle.textContent = 'YouTube Video';
    });
}

// --- Sliders & Timeline ---
function updateTimelineUI() {
    const maxSec = (currentVideoData && currentVideoData.duration > 0) ? currentVideoData.duration : (12 * 3600);

    let startSec = getStartTotalSeconds();
    let endSec = getEndTotalSeconds();

    startSec = Math.max(0, Math.min(startSec, maxSec));
    endSec = Math.max(startSec + 1, Math.min(endSec, maxSec));

    startRange.value = startSec;
    endRange.value = endSec;

    const startPct = (startSec / maxSec) * 100;
    const endPct = (endSec / maxSec) * 100;

    timelineProgress.style.left = `${startPct}%`;
    timelineProgress.style.width = `${Math.max(1, endPct - startPct)}%`;

    const diff = endSec - startSec;
    selectedDurationBadge.textContent = `Selected: ${formatSecondsToTimestamp(diff, true)}`;
}

startRange.addEventListener('input', () => {
    let startSec = parseFloat(startRange.value);
    let endSec = parseFloat(endRange.value);
    if (startSec >= endSec) {
        startSec = Math.max(0, endSec - 1);
        startRange.value = startSec;
    }
    setStartBoxFromSeconds(startSec);
    updateTimelineUI();
});

endRange.addEventListener('input', () => {
    let startSec = parseFloat(startRange.value);
    let endSec = parseFloat(endRange.value);
    if (endSec <= startSec) {
        endSec = startSec + 1;
        endRange.value = endSec;
    }
    setEndBoxFromSeconds(endSec);
    updateTimelineUI();
});

[startH, startM, startS].forEach(input => input.addEventListener('input', updateTimelineUI));
[endH, endM, endS].forEach(input => input.addEventListener('input', updateTimelineUI));

function adjustStartSeconds(delta) {
    let curSec = getStartTotalSeconds() + delta;
    setStartBoxFromSeconds(curSec);
    updateTimelineUI();
}

function adjustEndSeconds(delta) {
    let curSec = getEndTotalSeconds() + delta;
    setEndBoxFromSeconds(curSec);
    updateTimelineUI();
}

stepStartSub.addEventListener('click', () => adjustStartSeconds(-5));
stepStartAdd.addEventListener('click', () => adjustStartSeconds(5));
stepStart15mSub.addEventListener('click', () => adjustStartSeconds(-900));
stepStart15mAdd.addEventListener('click', () => adjustStartSeconds(900));
stepStart1hSub.addEventListener('click', () => adjustStartSeconds(-3600));
stepStart1hAdd.addEventListener('click', () => adjustStartSeconds(3600));

stepEndSub.addEventListener('click', () => adjustEndSeconds(-5));
stepEndAdd.addEventListener('click', () => adjustEndSeconds(5));
stepEnd15mSub.addEventListener('click', () => adjustEndSeconds(-900));
stepEnd15mAdd.addEventListener('click', () => adjustEndSeconds(900));
stepEnd1hSub.addEventListener('click', () => adjustEndSeconds(-3600));
stepEnd1hAdd.addEventListener('click', () => adjustEndSeconds(3600));

setStartBtn.addEventListener('click', () => {
    if (ytPlayer && typeof ytPlayer.getCurrentTime === 'function') {
        const curTime = ytPlayer.getCurrentTime();
        setStartBoxFromSeconds(curTime);
        updateTimelineUI();
    }
});

setEndBtn.addEventListener('click', () => {
    if (ytPlayer && typeof ytPlayer.getCurrentTime === 'function') {
        const curTime = ytPlayer.getCurrentTime();
        setEndBoxFromSeconds(curTime);
        updateTimelineUI();
    }
});

previewSegmentBtn.addEventListener('click', () => {
    if (ytPlayer && typeof ytPlayer.seekTo === 'function') {
        const startSec = getStartTotalSeconds();
        ytPlayer.seekTo(startSec, true);
        ytPlayer.playVideo();
    }
});

// --- Non-Blocking Parallel Download Queue & Instant Auto-Download ---
const downloadQueueSection = document.getElementById('downloadQueueSection');
const downloadQueueList = document.getElementById('downloadQueueList');
const queueCountBadge = document.getElementById('queueCountBadge');
const clearCompletedQueueBtn = document.getElementById('clearCompletedQueueBtn');
const toastContainer = document.getElementById('toastContainer');

const activeJobs = new Map(); // taskId -> job metadata
let queuePollTimer = null;

function showToast(msg, type = 'info') {
    if (!toastContainer) return;
    const el = document.createElement('div');
    el.className = `toast-msg ${type}`;
    const icon = type === 'success' ? 'fa-circle-check' : (type === 'error' ? 'fa-triangle-exclamation' : 'fa-bolt');
    el.innerHTML = `<i class="fa-solid ${icon}"></i><span>${msg}</span>`;
    toastContainer.appendChild(el);
    setTimeout(() => {
        el.style.opacity = '0';
        el.style.transition = 'opacity 0.25s ease';
        setTimeout(() => el.remove(), 260);
    }, 4200);
}

function triggerAutoDownload(downloadUrl, filename) {
    if (!downloadUrl) return;
    // Hidden iframe triggers cross-origin Content-Disposition: attachment without navigating or popup-blocking
    const frame = document.createElement('iframe');
    frame.style.display = 'none';
    frame.src = downloadUrl;
    document.body.appendChild(frame);
    setTimeout(() => {
        if (frame.parentNode) frame.parentNode.removeChild(frame);
    }, 60000);
}

function renderQueue() {
    if (!downloadQueueSection || !downloadQueueList) return;
    const jobs = Array.from(activeJobs.values()).reverse();
    if (jobs.length === 0) {
        downloadQueueSection.classList.add('hidden');
        if (queueCountBadge) queueCountBadge.textContent = '0';
        return;
    }
    downloadQueueSection.classList.remove('hidden');
    if (queueCountBadge) {
        const running = jobs.filter(j => j.status === 'pending' || j.status === 'processing').length;
        queueCountBadge.textContent = running > 0 ? `${running} active` : `${jobs.length}`;
    }

    downloadQueueList.innerHTML = jobs.map(job => {
        const isDone = job.status === 'completed';
        const isErr = job.status === 'error';
        const badgeText = isDone ? 'Auto-Saved' : (isErr ? 'Error' : `${job.progress}%`);
        const isAudio = job.filename && /\.(mp3|m4a|wav|aac|flac|ogg)$/i.test(job.filename);
        const dlUrl = job.downloadUrl ? getApiUrl(job.downloadUrl) : '';
        const streamUrl = isAudio && job.filename ? getApiUrl(`/api/stream/${job.filename}`) : '';
        const etaStr = !isDone && !isErr && job.eta_seconds > 0 ? ` • ~${job.eta_seconds}s left` : '';

        return `
        <div class="queue-card ${isDone ? 'completed' : (isErr ? 'error' : '')}">
            <div class="queue-card-top">
                <div style="min-width:0; flex:1;">
                    <div class="queue-card-title">${job.title}</div>
                    <div class="queue-card-meta">${job.modeLabel} • ${job.format.toUpperCase()} • ${job.rangeLabel}${job.sizeMb ? ` • ${job.sizeMb} MB` : ''}</div>
                </div>
                <span class="queue-badge">${badgeText}</span>
            </div>
            <div class="queue-progress-track">
                <div class="queue-progress-fill" style="width:${isDone ? 100 : job.progress}%;"></div>
            </div>
            ${isDone && isAudio && streamUrl ? `<audio controls src="${streamUrl}" style="width:100%; height:32px; margin: 0.4rem 0 0.5rem 0; border-radius: 6px;"></audio>` : ''}
            <div class="queue-card-bottom">
                <span class="queue-status-text">${job.message}${etaStr}</span>
                <div class="queue-actions">
                    ${isDone && dlUrl ? `<a href="${dlUrl}" class="small-dl-btn" download><i class="fa-solid fa-download"></i> Save Again</a>` : ''}
                    ${(isDone || isErr) ? `<button class="queue-remove-btn" onclick="removeQueueJob('${job.taskId}')"><i class="fa-solid fa-xmark"></i></button>` : ''}
                </div>
            </div>
        </div>
        `;
    }).join('');
}

window.removeQueueJob = function(taskId) {
    activeJobs.delete(taskId);
    renderQueue();
};

if (clearCompletedQueueBtn) {
    clearCompletedQueueBtn.addEventListener('click', () => {
        for (const [id, job] of activeJobs.entries()) {
            if (job.status === 'completed' || job.status === 'error') activeJobs.delete(id);
        }
        renderQueue();
    });
}

function ensureQueuePoller() {
    if (queuePollTimer) return;
    queuePollTimer = setInterval(pollAllJobs, 1200);
}

async function pollAllJobs() {
    const running = Array.from(activeJobs.values()).filter(j => j.status === 'pending' || j.status === 'processing');
    if (running.length === 0) {
        clearInterval(queuePollTimer);
        queuePollTimer = null;
        return;
    }

    await Promise.all(running.map(async (job) => {
        try {
            const response = await fetch(getApiUrl(`/api/status/${job.taskId}`), {
                headers: { 'Bypass-Tunnel-Reminder': 'true' }
            });
            if (!response.ok) return;
            const data = await response.json();

            job.progress = data.progress ?? job.progress;
            job.message = data.message || job.message;
            job.eta_seconds = data.eta_seconds || 0;
            job.status = data.status;

            if (data.status === 'completed') {
                job.progress = 100;
                job.filename = data.filename;
                job.downloadUrl = data.download_url;
                job.sizeMb = data.file_size_mb;
                job.message = 'Downloaded automatically to your device!';

                if (!job.autoDownloaded && data.download_url) {
                    job.autoDownloaded = true;
                    triggerAutoDownload(getApiUrl(data.download_url), data.filename);
                    showToast(`Downloaded: ${data.filename} (${data.file_size_mb} MB)`, 'success');
                    sendDesktopNotification('ClipTube PRO - Download Ready!', `${data.filename} (${data.file_size_mb} MB) is downloading.`);
                }
                fetchHistory();
            } else if (data.status === 'error') {
                job.message = data.message || 'Processing failed.';
                showToast(`Error: ${job.title}`, 'error');
            }
        } catch (_) {
            // Keep retrying gently in background
        }
    }));

    renderQueue();
}

async function startProcessing() {
    const url = ytUrlInput.value.trim();
    if (!url) {
        alert('Please paste a YouTube URL first.');
        return;
    }

    const format = formatSelect.value;
    const quality = qualitySelect.value;
    const is_full_download = (activeMode === 'full-video' || activeMode === 'full-audio');
    const audio_only = (activeMode === 'trim-audio' || activeMode === 'full-audio' || ['mp3', 'm4a', 'wav', 'flac', 'aac'].includes(format));

    let start_time = getStartFormatted();
    let end_time = getEndFormatted();

    if (is_full_download) {
        start_time = "00:00:00";
        end_time = videoDurationStr.textContent || "00:00:00";
    } else {
        let startSec = getStartTotalSeconds();
        let endSec = getEndTotalSeconds();
        if (endSec <= startSec) {
            endSec = startSec + 10;
            setEndBoxFromSeconds(endSec);
            end_time = getEndFormatted();
            updateTimelineUI();
        }
    }

    const modeLabel = is_full_download
        ? (audio_only ? 'Full Audio' : 'Full Video')
        : (audio_only ? 'Trim Audio' : 'Trim Video');
    const rangeLabel = is_full_download ? 'Full' : `${start_time} ➜ ${end_time}`;
    const displayTitle = (videoTitle && videoTitle.textContent && videoTitle.textContent !== 'Video Title')
        ? videoTitle.textContent.trim()
        : url;

    // Immediately show non-blocking feedback so user can paste the next video right away
    showToast(`Queued ${modeLabel} — you can paste another video now!`, 'info');

    try {
        const response = await fetch(getApiUrl('/api/trim'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Bypass-Tunnel-Reminder': 'true' },
            body: JSON.stringify({
                url,
                start_time,
                end_time,
                format,
                quality,
                audio_only,
                is_full_download
            }),
            signal: AbortSignal.timeout ? AbortSignal.timeout(25000) : undefined
        });

        if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(errData.detail || 'Backend processing error');
        }

        const data = await response.json();
        activeTaskId = data.task_id;

        activeJobs.set(data.task_id, {
            taskId: data.task_id,
            title: displayTitle,
            modeLabel,
            format,
            rangeLabel,
            progress: 10,
            eta_seconds: 10,
            message: 'Processing in background — will auto-download when ready...',
            status: 'processing',
            filename: null,
            downloadUrl: null,
            sizeMb: null,
            autoDownloaded: false
        });

        renderQueue();
        ensureQueuePoller();
        if (downloadQueueSection) {
            downloadQueueSection.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }

    } catch (err) {
        // Try auto-resync in case backend URL was just updated or localhost is available
        try {
            const localCheck = await fetch('http://127.0.0.1:8000/api/health', {
                signal: AbortSignal.timeout ? AbortSignal.timeout(1500) : undefined
            });
            if (localCheck.ok) {
                API_BASE_URL = 'http://127.0.0.1:8000';
                localStorage.setItem('cliptube_backend_url', 'http://127.0.0.1:8000');
                return startProcessing();
            }
        } catch (_) {}

        try {
            const rawRes = await fetch('https://raw.githubusercontent.com/kalavalajohnlinnu-ui/youtube/main/backend.json?_t=' + Date.now(), { cache: 'no-store' });
            if (rawRes.ok) {
                const rawCfg = await rawRes.json();
                if (rawCfg && rawCfg.url && rawCfg.url !== API_BASE_URL && !rawCfg.url.includes('//api.trycloudflare.com')) {
                    API_BASE_URL = rawCfg.url;
                    localStorage.setItem('cliptube_backend_url', rawCfg.url);
                    return startProcessing();
                }
            }
        } catch (_) {}

        progressModal.classList.remove('hidden');
        downloadResult.classList.add('hidden');
        activateConnectionAlert(err.message || 'Server connection failed', start_time, end_time);
    }
}

function activateConnectionAlert(msg, start_time, end_time) {
    statusIcon.className = "fa-solid fa-triangle-exclamation";
    statusTitle.textContent = "Processing Alert";
    progressMessage.textContent = msg || "Could not reach processing engine. Click Retry below.";
    progressBarFill.style.width = "100%";
    progressPct.textContent = "!";
    etaTimeText.textContent = "Stopped";
    if (cloudClipSummary) {
        cloudClipSummary.innerHTML = `Selected range: <strong style="color:#10B981;">${start_time}</strong> ➜ <strong style="color:#10B981;">${end_time}</strong>`;
    }
    fallbackCloudDlBlock.classList.remove('hidden');
}

function parseTimeToSec(str) {
    if (!str) return 0;
    const parts = str.split(':').map(Number);
    if (parts.length === 3) return parts[0]*3600 + parts[1]*60 + parts[2];
    if (parts.length === 2) return parts[0]*60 + parts[1];
    return parts[0] || 0;
}

async function pollTaskStatus() {
    if (!activeTaskId) return;

    try {
        const response = await fetch(getApiUrl(`/api/status/${activeTaskId}`), {
            headers: { 'Bypass-Tunnel-Reminder': 'true' }
        });
        if (!response.ok) return;

        const data = await response.json();

        progressBarFill.style.width = `${data.progress}%`;
        progressPct.textContent = `${data.progress}%`;
        progressMessage.textContent = data.message;

        if (data.eta_seconds !== undefined && data.eta_seconds > 0) {
            etaTimeText.textContent = `~${data.eta_seconds}s remaining`;
        } else if (data.progress >= 90) {
            etaTimeText.textContent = `~1s remaining`;
        }

        if (data.status === 'completed') {
            clearInterval(pollTimer);
            pollTimer = null;

            statusIcon.className = "fa-solid fa-circle-check";
            statusTitle.textContent = "Media Ready!";
            downloadResult.classList.remove('hidden');
            
            const resolvedDownloadUrl = getApiUrl(data.download_url);
            downloadLinkBtn.href = resolvedDownloadUrl;
            fileSizeLabel.textContent = `${data.file_size_mb} MB`;
            etaTimeText.textContent = "Done!";

            // In-browser Audio Player Preview
            const isAudioFile = data.filename && (
                data.filename.endsWith('.mp3') || 
                data.filename.endsWith('.m4a') || 
                data.filename.endsWith('.wav') || 
                data.filename.endsWith('.aac') || 
                data.filename.endsWith('.flac') || 
                data.filename.endsWith('.ogg')
            );
            
            if (audioPreviewBlock && audioPreviewElement) {
                if (isAudioFile) {
                    const streamUrl = getApiUrl(`/api/stream/${data.filename}`);
                    audioPreviewElement.src = streamUrl;
                    audioPreviewBlock.classList.remove('hidden');
                    audioPreviewElement.load();
                } else {
                    audioPreviewBlock.classList.add('hidden');
                    audioPreviewElement.pause();
                }
            }

            // INSTANT AUTOMATIC FILE DOWNLOAD
            if (!hasAutoDownloaded && resolvedDownloadUrl) {
                hasAutoDownloaded = true;
                const autoLink = document.createElement('a');
                autoLink.href = resolvedDownloadUrl;
                autoLink.download = data.filename || 'clip';
                document.body.appendChild(autoLink);
                autoLink.click();
                document.body.removeChild(autoLink);
            }

            sendDesktopNotification("ClipTube PRO - Download Ready!", `Your file ${data.filename} (${data.file_size_mb} MB) is ready.`);

            fetchHistory();
        } else if (data.status === 'error') {
            clearInterval(pollTimer);
            pollTimer = null;
            activateConnectionAlert('Processing stopped', getStartFormatted(), getEndFormatted());
        }
    } catch (e) {
        clearInterval(pollTimer);
        pollTimer = null;
        activateConnectionAlert('Processing stopped', getStartFormatted(), getEndFormatted());
    }
}

// --- In-Browser Web Audio Trimmer (Zero-Server Audio Slicing) ---
if (localAudioFileInput) {
    localAudioFileInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        localFileStatus.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin"></i> Decoding ${file.name}...`;

        try {
            const arrayBuffer = await file.arrayBuffer();
            const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
            const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

            const startSec = getStartTotalSeconds();
            const endSec = Math.min(getEndTotalSeconds(), audioBuffer.duration);

            if (endSec <= startSec) {
                alert('Please check your start and end timestamps. End time must be after start time.');
                localFileStatus.textContent = 'Trimming cancelled (check timestamps).';
                return;
            }

            localFileStatus.innerHTML = `<i class="fa-solid fa-scissors"></i> Slicing ${formatSecondsToTimestamp(endSec - startSec, false)}...`;

            // Encode to standard WAV
            const wavBlob = audioBufferToWav(audioBuffer, startSec, endSec);
            const blobUrl = URL.createObjectURL(wavBlob);

            const dl = document.createElement('a');
            dl.href = blobUrl;
            dl.download = `trimmed_${file.name.replace(/\.[^/.]+$/, "")}_clip.wav`;
            document.body.appendChild(dl);
            dl.click();
            document.body.removeChild(dl);

            localFileStatus.innerHTML = `<span style="color:#10B981;"><i class="fa-solid fa-circle-check"></i> Trimmed ${formatSecondsToTimestamp(endSec - startSec, false)} saved to device!</span>`;
            
            if (audioPreviewBlock && audioPreviewElement) {
                audioPreviewElement.src = blobUrl;
                audioPreviewBlock.classList.remove('hidden');
                audioPreviewElement.load();
                audioPreviewElement.play().catch(() => {});
            }
        } catch (err) {
            console.error('Audio slice error:', err);
            localFileStatus.innerHTML = `<span style="color:#EF4444;"><i class="fa-solid fa-triangle-exclamation"></i> Error decoding audio file.</span>`;
        }
    });
}

function audioBufferToWav(buffer, startSec, endSec) {
    const sampleRate = buffer.sampleRate;
    const numChannels = buffer.numberOfChannels;
    const startOffset = Math.floor(startSec * sampleRate);
    const endOffset = Math.min(buffer.length, Math.floor(endSec * sampleRate));
    const frameCount = Math.max(0, endOffset - startOffset);

    const wavBuffer = new ArrayBuffer(44 + frameCount * numChannels * 2);
    const view = new DataView(wavBuffer);

    function writeString(v, offset, string) {
        for (let i = 0; i < string.length; i++) {
            v.setUint8(offset + i, string.charCodeAt(i));
        }
    }

    writeString(view, 0, 'RIFF');
    view.setUint32(4, 36 + frameCount * numChannels * 2, true);
    writeString(view, 8, 'WAVE');
    writeString(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numChannels * 2, true);
    view.setUint16(32, numChannels * 2, true);
    view.setUint16(34, 16, true); // 16-bit
    writeString(view, 36, 'data');
    view.setUint32(40, frameCount * numChannels * 2, true);

    let offset = 44;
    for (let i = 0; i < frameCount; i++) {
        for (let channel = 0; channel < numChannels; channel++) {
            const sample = Math.max(-1, Math.min(1, buffer.getChannelData(channel)[startOffset + i]));
            const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
            view.setInt16(offset, intSample, true);
            offset += 2;
        }
    }
    return new Blob([view], { type: 'audio/wav' });
}

// --- History Renderer ---
async function fetchHistory() {
    try {
        const res = await fetch(getApiUrl('/api/history'), {
            headers: { 'Bypass-Tunnel-Reminder': 'true' }
        });
        if (!res.ok) return;
        const data = await res.json();

        if (!data.history || data.history.length === 0) {
            historyList.innerHTML = '<div class="empty-history">No videos or MP3s downloaded yet in this session.</div>';
            return;
        }

        historyList.innerHTML = data.history.map(item => {
            const dlUrl = getApiUrl(item.download_url);
            const isAudio = item.filename && (item.filename.endsWith('.mp3') || item.filename.endsWith('.m4a') || item.filename.endsWith('.wav'));
            return `
            <div class="history-card">
                <div class="history-card-header">
                    <div>
                        <div class="history-title">${item.filename}</div>
                        <span class="history-mode">${item.mode || 'Trimmed'}</span>
                    </div>
                    <div class="history-time">${item.start_time} ➜ ${item.end_time}</div>
                </div>
                ${isAudio ? `<audio controls src="${dlUrl}" style="width:100%; height:32px; margin: 0.5rem 0; border-radius: 4px;"></audio>` : ''}
                <div class="history-card-footer">
                    <span class="history-size">${item.size_mb} MB • ${item.created_at}</span>
                    <a href="${dlUrl}" class="small-dl-btn" download><i class="fa-solid fa-download"></i> Save</a>
                </div>
            </div>
            `;
        }).join('');

    } catch (e) {}
}

// --- Event Listeners ---
fetchInfoBtn.addEventListener('click', () => fetchVideoData(ytUrlInput.value));
ytUrlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') fetchVideoData(ytUrlInput.value);
});

clearUrlBtn.addEventListener('click', () => {
    ytUrlInput.value = '';
    ytUrlInput.focus();
});

sampleBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        ytUrlInput.value = btn.dataset.url;
        fetchVideoData(btn.dataset.url);
    });
});

startTrimBtn.addEventListener('click', startProcessing);
closeModalBtn.addEventListener('click', () => {
    progressModal.classList.add('hidden');
    if (audioPreviewElement) audioPreviewElement.pause();
});
refreshHistoryBtn.addEventListener('click', fetchHistory);

// Initial Load Setup
if (getEndTotalSeconds() === 0) {
    setEndBoxFromSeconds(10);
}
applyModeSettings();
syncActiveBackend();
fetchHistory();
