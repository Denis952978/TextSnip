// DOM Elements
let currentFile = null;
let currentFilePath = null;

const uploadArea = document.getElementById('uploadArea');
const fileInput = document.getElementById('fileInput');
const previewArea = document.getElementById('previewArea');
const previewImage = document.getElementById('previewImage');
const imageInfo = document.getElementById('imageInfo');
const recognizeBtn = document.getElementById('recognizeBtn');
const resultsCard = document.getElementById('resultsCard');
const resultsDiv = document.getElementById('results');
const statusDiv = document.getElementById('status');

// Constants
const MAX_FILE_SIZE = 16 * 1024 * 1024; // 16MB

// Initialize event listeners
function initEventListeners() {
    uploadArea.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
        if (e.target.files[0]) handleFile(e.target.files[0]);
    });
    
    // Drag and drop
    uploadArea.addEventListener('dragover', handleDragOver);
    uploadArea.addEventListener('dragleave', handleDragLeave);
    uploadArea.addEventListener('drop', handleDrop);
    
    // Recognize button
    recognizeBtn.addEventListener('click', recognizeText);
}

// Drag handlers
function handleDragOver(e) {
    e.preventDefault();
    uploadArea.style.background = '#f8f9ff';
    uploadArea.style.borderColor = '#764ba2';
}

function handleDragLeave(e) {
    e.preventDefault();
    uploadArea.style.background = 'white';
    uploadArea.style.borderColor = '#667eea';
}

async function handleDrop(e) {
    e.preventDefault();
    uploadArea.style.background = 'white';
    uploadArea.style.borderColor = '#667eea';
    
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) {
        await handleFile(file);
    } else {
        showError('Please drop an image file');
    }
}

// File handling
async function handleFile(file) {
    console.log('File selected:', file.name, file.type, file.size);
    
    if (file.size > MAX_FILE_SIZE) {
        showError('File too large! Maximum size is 16MB');
        return;
    }
    
    currentFile = file;
    
    // Show preview
    const reader = new FileReader();
    reader.onload = (e) => {
        previewImage.src = e.target.result;
        previewArea.classList.remove('hidden');
        recognizeBtn.classList.remove('hidden');
        resultsCard.classList.add('hidden');
        showSuccess('Image loaded successfully!');
    };
    reader.readAsDataURL(file);
    
    // Upload to server
    await uploadFile(file);
}

// Upload to server
async function uploadFile(file) {
    const formData = new FormData();
    formData.append('file', file);
    
    try {
        showLoading('Uploading...');
        const response = await fetch('/upload', {
            method: 'POST',
            body: formData
        });
        
        const data = await response.json();
        
        if (data.success) {
            currentFilePath = data.filename;
            imageInfo.innerHTML = `📏 ${data.width} x ${data.height} pixels | 💾 ${data.file_size} KB`;
            showSuccess('Upload successful!');
        } else {
            showError(data.error || 'Upload failed');
        }
    } catch (error) {
        console.error('Upload error:', error);
        showError('Failed to upload: ' + error.message);
    }
}

// Recognize text
async function recognizeText() {
    if (!currentFile) {
        showError('Please select an image first');
        return;
    }
    
    // Show loading
    resultsDiv.innerHTML = `
        <div class="loading">
            <div class="spinner"></div>
            <p>Extracting text with EasyOCR...</p>
            <p style="font-size: 12px; margin-top: 10px;">This may take a few seconds</p>
        </div>
    `;
    resultsCard.classList.remove('hidden');
    recognizeBtn.disabled = true;
    
    const formData = new FormData();
    formData.append('file', currentFile);
    
    try {
        const response = await fetch('/recognize', {
            method: 'POST',
            body: formData
        });
        
        const data = await response.json();
        
        if (data.success) {
            displayResults(data);
            showSuccess(`Found ${data.count} words!`);
        } else {
            showError(data.error || 'Recognition failed');
            resultsDiv.innerHTML = `<div class="error">❌ ${data.error || 'Recognition failed'}</div>`;
        }
    } catch (error) {
        console.error('Recognition error:', error);
        showError('Recognition failed: ' + error.message);
        resultsDiv.innerHTML = `<div class="error">❌ Network error: ${error.message}<br><br>Please check if the server is running.</div>`;
    } finally {
        recognizeBtn.disabled = false;
    }
}

// Display results
function displayResults(data) {
    if (data.count === 0) {
        resultsDiv.innerHTML = `
            <div class="error">
                ⚠️ No text detected in the image
            </div>
            <div class="info" style="margin-top: 15px;">
                <strong>Tips for better results:</strong><br>
                • Use clear, well-lit images<br>
                • Ensure text is horizontal and in focus<br>
                • High contrast between text and background<br>
                • Text should be at least 20-30 pixels tall
            </div>
        `;
        return;
    }
    
    let html = `
        <div class="results-box">
            <strong>📝 Extracted Text:</strong>
            <div class="text-content">${escapeHtml(data.text)}</div>
        </div>
        <div class="results-box">
            <strong>📊 Statistics:</strong><br>
            Words detected: ${data.count}
        </div>
        <strong>🔍 Detailed Results:</strong>
    `;
    
    data.words.forEach(word => {
        html += `
            <div class="word-item">
                <div style="flex: 1;">
                    <div class="word-text">${escapeHtml(word.text)}</div>
                    <div class="confidence-bar">
                        <div class="confidence-fill" style="width: ${word.confidence}%"></div>
                    </div>
                </div>
                <div class="word-confidence">${word.confidence}%</div>
            </div>
        `;
    });
    
    resultsDiv.innerHTML = html;
}

// Health check
async function checkHealth() {
    try {
        const response = await fetch('/health');
        const data = await response.json();
        if (data.easyocr_loaded) {
            statusDiv.textContent = '✅ Ready';
            statusDiv.style.background = 'rgba(39, 174, 96, 0.9)';
        } else {
            statusDiv.textContent = '⚠️ OCR Loading...';
            statusDiv.style.background = 'rgba(243, 156, 18, 0.9)';
        }
    } catch (error) {
        console.error('Health check failed:', error);
        statusDiv.textContent = '❌ Server Error';
        statusDiv.style.background = 'rgba(231, 76, 60, 0.9)';
    }
}

// Utility functions
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function showError(message) {
    const errorDiv = document.createElement('div');
    errorDiv.className = 'error';
    errorDiv.textContent = `⚠️ ${message}`;
    errorDiv.style.position = 'fixed';
    errorDiv.style.top = '70px';
    errorDiv.style.right = '10px';
    errorDiv.style.zIndex = '1000';
    errorDiv.style.maxWidth = '300px';
    errorDiv.style.fontSize = '12px';
    document.body.appendChild(errorDiv);
    
    setTimeout(() => {
        errorDiv.remove();
    }, 5000);
}

function showSuccess(message) {
    const successDiv = document.createElement('div');
    successDiv.className = 'success';
    successDiv.textContent = `✅ ${message}`;
    successDiv.style.position = 'fixed';
    successDiv.style.top = '70px';
    successDiv.style.right = '10px';
    successDiv.style.zIndex = '1000';
    successDiv.style.maxWidth = '300px';
    successDiv.style.fontSize = '12px';
    document.body.appendChild(successDiv);
    
    setTimeout(() => {
        successDiv.remove();
    }, 3000);
}

function showLoading(message) {
    // Optional: You can add a loading indicator
    console.log(message);
}

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
    initEventListeners();
    checkHealth();
    setInterval(checkHealth, 30000); // Check every 30 seconds
});