import os
import sys
import numpy as np
from flask import Flask, request, render_template, jsonify, send_from_directory
from werkzeug.utils import secure_filename
from werkzeug.exceptions import RequestEntityTooLarge
import easyocr
import cv2
import traceback
import logging

# Configure logging
logging.basicConfig(level=logging.DEBUG)
app = Flask(__name__)

# Configuration
app.config['UPLOAD_FOLDER'] = '/tmp/uploads'  # Use /tmp for cloud platforms
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024 * 1024  # 16MB
app.config['SECRET_KEY'] = os.environ.get('SECRET_KEY', 'dev-key')
ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'gif', 'bmp'}

# Create upload folder
os.makedirs(app.config['UPLOAD_FOLDER'], exist_ok=True)

# Initialize EasyOCR with error handling
reader = None
try:
    print("Loading EasyOCR...")
    reader = easyocr.Reader(['en'], gpu=False)
    print("✅ EasyOCR loaded successfully!")
except Exception as e:
    print(f"❌ Error loading EasyOCR: {e}")
    print(traceback.format_exc())
    reader = None

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

@app.errorhandler(RequestEntityTooLarge)
def handle_file_too_large(e):
    return jsonify({'error': 'File too large. Maximum size is 16MB'}), 413

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/health')
def health():
    """Health check endpoint"""
    return jsonify({
        'status': 'healthy',
        'easyocr_loaded': reader is not None,
        'python_version': sys.version,
        'upload_folder': app.config['UPLOAD_FOLDER']
    })

@app.route('/upload', methods=['POST'])
def upload_file():
    try:
        # Log request
        print(f"Upload request received. Files: {request.files}")
        
        if 'file' not in request.files:
            return jsonify({'error': 'No file part'}), 400
        
        file = request.files['file']
        
        if file.filename == '':
            return jsonify({'error': 'No file selected'}), 400
        
        if not file or not allowed_file(file.filename):
            return jsonify({'error': 'File type not allowed'}), 400
        
        # Save file
        filename = secure_filename(file.filename)
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
        file.save(filepath)
        
        print(f"File saved to: {filepath}")
        
        # Verify file was saved
        if not os.path.exists(filepath):
            return jsonify({'error': 'Failed to save file'}), 500
        
        # Get image info
        img = cv2.imread(filepath)
        if img is None:
            os.remove(filepath)
            return jsonify({'error': 'Could not read image file'}), 400
        
        height, width = img.shape[:2]
        file_size = os.path.getsize(filepath)
        
        print(f"Image info: {width}x{height}, {file_size} bytes")
        
        # Don't delete the file yet - keep for recognition
        return jsonify({
            'success': True,
            'filename': filename,
            'width': width,
            'height': height,
            'file_size': round(file_size / 1024, 2)
        })
        
    except Exception as e:
        print(f"Upload error: {e}")
        print(traceback.format_exc())
        return jsonify({'error': str(e)}), 500

@app.route('/recognize', methods=['POST'])
def recognize():
    try:
        print("Recognize request received")
        
        if reader is None:
            return jsonify({'error': 'OCR engine not loaded. Please try again later.'}), 500
        
        if 'file' not in request.files:
            return jsonify({'error': 'No file uploaded'}), 400
        
        file = request.files['file']
        
        if file.filename == '':
            return jsonify({'error': 'No file selected'}), 400
        
        if not file or not allowed_file(file.filename):
            return jsonify({'error': 'Invalid file type'}), 400
        
        # Save file
        filename = secure_filename(file.filename)
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
        file.save(filepath)
        
        print(f"File saved for recognition: {filepath}")
        
        # Check if file exists
        if not os.path.exists(filepath):
            return jsonify({'error': 'File not saved properly'}), 500
        
        # Read image
        image = cv2.imread(filepath)
        if image is None:
            if os.path.exists(filepath):
                os.remove(filepath)
            return jsonify({'error': 'Could not read image'}), 400
        
        print(f"Image loaded: {image.shape}")
        
        # Extract text
        print("Running OCR...")
        try:
            results = reader.readtext(image)
            print(f"OCR found {len(results)} text segments")
        except Exception as e:
            print(f"OCR error: {e}")
            print(traceback.format_exc())
            return jsonify({'error': f'OCR failed: {str(e)}'}), 500
        
        # Process results
        words = []
        full_text = ""
        
        for (bbox, text, confidence) in results:
            words.append({
                'text': text,
                'confidence': round(float(confidence) * 100, 2)
            })
            full_text += text + " "
        
        # Clean up
        try:
            if os.path.exists(filepath):
                os.remove(filepath)
                print(f"Cleaned up: {filepath}")
        except Exception as e:
            print(f"Cleanup error: {e}")
        
        response_data = {
            'success': True,
            'text': full_text.strip(),
            'words': words,
            'count': len(words)
        }
        
        print(f"Response: {len(words)} words found")
        return jsonify(response_data)
        
    except Exception as e:
        print(f"Recognition error: {e}")
        print(traceback.format_exc())
        return jsonify({'error': str(e)}), 500

# For local testing
if __name__ == '__main__':
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port, debug=True)