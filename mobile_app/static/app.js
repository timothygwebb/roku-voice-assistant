// Backend base URL and API token are configurable so the PWA can run
// from GitHub Pages while the Flask backend stays on the home PC
// (reached through an ngrok tunnel). Defaults keep LAN use unchanged:
// the page's own origin, and no token until the server enforces one.
let backendUrl = normalizeBackendUrl(localStorage.getItem('backendUrl'));
let apiToken = localStorage.getItem('apiToken') || '';
let rokuIpAddress = localStorage.getItem('rokuIpAddress') || null;

document.addEventListener('DOMContentLoaded', () => {
    loadConfig();
    checkBrowserSupport();
});

function normalizeBackendUrl(value) {
    const trimmed = (value || '').trim().replace(/\/+$/, '');
    return trimmed || window.location.origin;
}

function apiUrl(path) {
    return backendUrl.replace(/\/+$/, '') + path;
}

function apiHeaders() {
    const headers = { 'Content-Type': 'application/json' };
    if (apiToken) headers['Authorization'] = 'Bearer ' + apiToken;
    // Lets API calls pass the ngrok free-tier browser interstitial.
    headers['ngrok-skip-browser-warning'] = 'true';
    return headers;
}

// Load saved IP, backend URL, and token into the config form.
function loadConfig() {
    const ipInput = document.getElementById('roku-ip');
    if (rokuIpAddress) ipInput.value = rokuIpAddress;
    const backendInput = document.getElementById('backend-url');
    if (backendInput) backendInput.value = localStorage.getItem('backendUrl') || '';
    const tokenInput = document.getElementById('api-token');
    if (tokenInput) tokenInput.value = apiToken;
}

// Save IP + backend URL + token, then send the Roku IP to the backend.
function saveConfig() {
    const ipInput = document.getElementById('roku-ip');
    const ip = ipInput.value.trim();

    if (!ip) return showStatus('Please enter a valid IP address', true);

    const ipRegex = /^(?:[0-9]{1,3}\.){3}[0-9]{1,3}$/;
    if (!ipRegex.test(ip)) return showStatus('Invalid IP address format', true);

    const backendInput = document.getElementById('backend-url');
    const backendValue = backendInput ? backendInput.value.trim().replace(/\/+$/, '') : '';
    if (backendValue && !/^https?:\/\/.+/.test(backendValue)) {
        return showStatus('Backend URL must start with http:// or https://', true);
    }
    const tokenInput = document.getElementById('api-token');
    const tokenValue = tokenInput ? tokenInput.value.trim() : '';

    rokuIpAddress = ip;
    backendUrl = normalizeBackendUrl(backendValue);
    apiToken = tokenValue;
    localStorage.setItem('rokuIpAddress', ip);
    localStorage.setItem('backendUrl', backendValue);
    localStorage.setItem('apiToken', tokenValue);

    fetch(apiUrl('/api/config'), {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify({ roku_ip: ip })
    })
    .then(res => {
        if (res.status === 401) throw new Error('Unauthorized: check the API token');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
    })
    .then(data => showStatus(data.message || 'Configuration saved'))
    .catch(err => {
        console.error(err);
        showStatus(err.message || 'Failed to save configuration', true);
    });
}

// Status display
function showStatus(message, isError = false) {
    const status = document.getElementById("status");
    status.textContent = message;
    status.classList.remove("hidden");
    status.classList.toggle("error", isError);
    setTimeout(() => status.classList.add("hidden"), 2000);
}

// Voice recognition
let recognition = null;

function checkBrowserSupport() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        showStatus('Voice recognition not supported', true);
        return false;
    }
    return true;
}

function startVoiceRecognition() {
    if (!rokuIpAddress) return showStatus('Set Roku IP first', true);

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return showStatus('Voice recognition not supported', true);

    recognition = new SpeechRecognition();
    recognition.lang = 'en-US';
    recognition.interimResults = false;

    const voiceBtn = document.getElementById('voice-btn');
    const voiceResult = document.getElementById('voice-result');

    voiceBtn.classList.add('listening');
    voiceResult.textContent = 'Listening...';

    recognition.start();

    recognition.onresult = event => {
        const transcript = event.results[0][0].transcript;
        voiceResult.textContent = `You said: "${transcript}"`;
        processVoiceCommand(transcript);
    };

    recognition.onerror = event => {
        showStatus(event.error || 'Voice error', true);
        voiceBtn.classList.remove('listening');
    };

    recognition.onend = () => voiceBtn.classList.remove('listening');
}

// Send a voice transcript to the backend for processing.
function processVoiceCommand(transcript) {
    fetch(apiUrl('/api/voice'), {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify({ command: transcript })
    })
    .then(res => {
        if (res.status === 401) throw new Error('Unauthorized: check the API token');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
    })
    .then(data => showStatus(data.message || 'Command sent'))
    .catch(err => {
        console.error(err);
        showStatus(err.message || 'Failed to process voice command', true);
    });
}

// Register the service worker. Only secure contexts (HTTPS or
// localhost) support workers, so this is a no-op on plain HTTP LAN.
// The relative URL resolves to /sw.js on the LAN Flask server and to
// /roku-voice-assistant/sw.js on GitHub Pages.
if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost')) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('../sw.js').catch(err => console.error('Service worker registration failed:', err));
    });
}

// FIXED: Correct Roku endpoint
function sendCommand(command) {
    fetch(apiUrl('/api/roku'), {
        method: 'POST',
        headers: apiHeaders(),
        body: JSON.stringify({ command })
    })
    .then(res => {
        if (res.status === 401) throw new Error('Unauthorized: check the API token');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
    })
    .then(() => showStatus(`Sent: ${command}`))
    .catch(err => {
        console.error(err);
        showStatus(err.message || `Error sending ${command}`, true);
    });
}

// Launch Roku app
function launchApp(name, appId) {
    sendCommand(`Launch:${appId}`);
}
