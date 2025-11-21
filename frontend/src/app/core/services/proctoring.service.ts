/* eslint-disable @typescript-eslint/no-explicit-any */
import { inject, Injectable, NgZone, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Subscription, timer } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AuthService } from './auth.service';

export type ProctoringEventType =
  | 'TAB_SWITCH'
  | 'WINDOW_MINIMIZE'
  | 'MULTIPLE_FACES'
  | 'NO_FACE_DETECTED'
  | 'MOBILE_PHONE_DETECTED'
  | 'LOOKING_AWAY'
  | 'COPY_PASTE'
  | 'CURSOR_EXIT'
  | 'NETWORK_FLUCTUATION';

@Injectable({ providedIn: 'root' })
export class ProctoringService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly zone = inject(NgZone);
  private listeners: Array<() => void> = [];
  private mediaStream?: MediaStream;
  private videoElement?: HTMLVideoElement;
  private canvasElement?: HTMLCanvasElement;
  private faceScanSubscription?: Subscription;
  private mobilePhoneScanSubscription?: Subscription;
  private assessmentId?: number;
  private submissionId?: number;
  private noFaceCount = 0;
  private readonly NO_FACE_THRESHOLD = 2; // 2 consecutive scans with no face = violation (faster detection)
  private lookingAwayCount = 0;
  private readonly LOOKING_AWAY_THRESHOLD = 3; // 3 consecutive detections = violation (reduced false positives)
  private baselineFacePosition: { x: number; y: number } | null = null; // Baseline for calibration
  private modelsLoaded = false;
  private modelsLoading = false;
  private faceApi: any = null;
  private cocoSsdModel: any = null; // For mobile phone detection
  
  // Warning state
  public warningMessage = signal<string | null>(null);
  public showWarning = signal(false);
  public cameraActive = signal(false);

  init(assessmentId: number, submissionId?: number) {
    this.cleanup();
    this.assessmentId = assessmentId;
    this.submissionId = submissionId;

    this.listeners.push(this.registerEvent(document, 'visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.showWarningPopup('TAB_SWITCH', 'Tab switch detected! Please stay on this page during the assessment.');
        this.logEvent('TAB_SWITCH', 'Tab hidden', false);
      }
    }));

    this.listeners.push(this.registerEvent(window, 'blur', () => this.logEvent('CURSOR_EXIT', 'Window blurred')));
    this.listeners.push(
      this.registerEvent(window, 'resize', () => this.logEvent('WINDOW_MINIMIZE', 'Window resized/minimized'))
    );
    this.listeners.push(
      this.registerEvent(document, 'copy', () => {
        this.showWarningPopup('COPY_PASTE', 'Copy action detected! Copying is not allowed during the assessment.');
        this.logEvent('COPY_PASTE', 'Copy detected', false);
      })
    );
    this.listeners.push(
      this.registerEvent(document, 'paste', () => {
        this.showWarningPopup('COPY_PASTE', 'Paste action detected! Pasting is not allowed during the assessment.');
        this.logEvent('COPY_PASTE', 'Paste detected', false);
      })
    );

    this.zone.runOutsideAngular(() => {
      this.startFaceDetection();
      this.monitorNetwork();
    });
  }

  cleanup() {
    this.listeners.forEach((dispose) => dispose());
    this.listeners = [];

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = undefined;
    }
    this.faceScanSubscription?.unsubscribe();
    this.mobilePhoneScanSubscription?.unsubscribe();
    this.videoElement = undefined;
    this.canvasElement = undefined;
    this.noFaceCount = 0;
    this.lookingAwayCount = 0;
    this.mobilePhoneDetectionCount = 0;
    this.baselineFacePosition = null; // Reset baseline on cleanup
    this.cameraActive.set(false);
    this.showWarning.set(false);
    this.warningMessage.set(null);
  }

  private registerEvent(target: EventTarget, event: string, handler: EventListener): () => void {
    target.addEventListener(event, handler);
    return () => target.removeEventListener(event, handler);
  }

  private async logEvent(type: ProctoringEventType, detail?: string, capturePhoto: boolean = false) {
    if (!this.assessmentId) {
      console.warn('[proctoring] Cannot log event: missing assessmentId');
      return;
    }

    const token = this.authService.token;
    if (!token) {
      console.warn('[proctoring] Cannot log event: missing token. User may need to re-login.');
      // Don't show popup here - let the HTTP error handler show it
      return;
    }

    // Check token expiration silently (log only, don't show popup)
    // The actual HTTP error will trigger the appropriate warning
    if (this.authService.isTokenExpired()) {
      console.warn('[proctoring] Token expired. Event will fail, but malpractice warning will still show.');
      // Continue to log the event - let HTTP error handler deal with auth issues
    }

    let photoBase64: string | null = null;
    if (capturePhoto && this.videoElement && this.canvasElement) {
      try {
        const photo = await this.capturePhoto();
        // Remove data URL prefix if present
        photoBase64 = photo.includes(',') ? photo.split(',')[1] : photo;
        console.log('[proctoring] Photo captured, size:', photoBase64?.length || 0, 'bytes');
      } catch (err) {
        console.warn('[proctoring] Failed to capture photo', err);
      }
    }

    const payload = {
      assessmentId: this.assessmentId,
      submissionId: this.submissionId,
      type,
      metadata: detail,
      photoBase64: photoBase64
    };

    console.log('[proctoring] Logging event:', type, 'with photo:', !!photoBase64);
    console.log('[proctoring] Token status:', token ? `present (${token.substring(0, 20)}...)` : 'missing');

    this.http
      .post(`${environment.apiUrl}/proctoring/events`, payload)
      .subscribe({
        next: () => {
          console.log('[proctoring] Event logged successfully:', type);
        },
        error: (err) => {
          console.error('[proctoring] Failed to log event:', err);
          if (err.status === 403 || err.status === 401) {
            console.error(`[proctoring] ${err.status} ${err.status === 403 ? 'Forbidden' : 'Unauthorized'} - Authentication issue.`);
            console.error('[proctoring] Token:', token ? `present (${token.substring(0, 20)}...)` : 'missing');
            console.error('[proctoring] Error details:', err.error);
            
            // Don't show popup here - it would replace malpractice warnings
            // Just log the error. The user should log out and back in after the assessment.
            if (token) {
              console.warn('[proctoring] Token may be expired. Events are not being saved. Please log out and log back in after the assessment.');
            }
          } else {
            console.error('[proctoring] Unexpected error:', err.status, err.message);
          }
        }
      });
  }

  private capturePhoto(): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!this.videoElement || !this.canvasElement) {
        reject(new Error('Video or canvas not available'));
        return;
      }

      const canvas = this.canvasElement;
      const video = this.videoElement;
      
      // Wait for video to be ready
      if (video.readyState < video.HAVE_METADATA) {
        video.addEventListener('loadedmetadata', () => {
          this.capturePhotoFromVideo(video, canvas, resolve, reject);
        });
      } else {
        this.capturePhotoFromVideo(video, canvas, resolve, reject);
      }
    });
  }

  private capturePhotoFromVideo(
    video: HTMLVideoElement,
    canvas: HTMLCanvasElement,
    resolve: (value: string) => void,
    reject: (reason?: any) => void
  ) {
    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;
    
    if (width === 0 || height === 0) {
      reject(new Error('Video dimensions not available'));
      return;
    }
    
    canvas.width = width;
    canvas.height = height;
    
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      reject(new Error('Canvas context not available'));
      return;
    }
    
    try {
      ctx.drawImage(video, 0, 0, width, height);
      const base64 = canvas.toDataURL('image/jpeg', 0.7);
      resolve(base64);
    } catch (err) {
      reject(err);
    }
  }

  private async loadFaceApiModels(): Promise<boolean> {
    if (this.modelsLoaded) {
      return true;
    }

    if (this.modelsLoading) {
      // Wait for ongoing load
      return new Promise((resolve) => {
        const checkInterval = setInterval(() => {
          if (this.modelsLoaded) {
            clearInterval(checkInterval);
            resolve(true);
          }
        }, 100);
      });
    }

    this.modelsLoading = true;

    try {
      // Dynamically import face-api.js to reduce initial bundle size
      const faceapi = await import('face-api.js');
      this.faceApi = faceapi;

      // Load models from CDN - Using SSD MobileNet for better accuracy
      // Try the official CDN first, fallback to alternative if needed
      const MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/';
      
      console.log('[face-api] Loading models from:', MODEL_URL);
      
      // SSD MobileNet is more accurate than TinyFaceDetector
      // Try loading SSD MobileNet, fallback to TinyFaceDetector if it fails
      try {
        await Promise.all([
          faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
          faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
          faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
        ]);
        console.log('[face-api] SSD MobileNet models loaded successfully');
      } catch (ssdError) {
        console.warn('[face-api] SSD MobileNet failed, trying TinyFaceDetector:', ssdError);
        // Fallback to TinyFaceDetector if SSD MobileNet fails
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
          faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
          faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
        ]);
        console.log('[face-api] TinyFaceDetector models loaded as fallback');
        // Set flag to use TinyFaceDetector
        (this.faceApi as any).useTinyFaceDetector = true;
      }

      // Try to load COCO-SSD for better mobile phone detection
      try {
        const cocoSsd = await import('@tensorflow-models/coco-ssd');
        this.cocoSsdModel = await cocoSsd.load();
        console.log('[ml-models] COCO-SSD loaded for object detection');
      } catch (cocoError) {
        console.warn('[ml-models] COCO-SSD not available, using heuristic detection for mobile phones');
      }

      this.modelsLoaded = true;
      this.modelsLoading = false;
      console.log('[face-api] Models loaded successfully');
      return true;
    } catch (error) {
      console.error('[face-api] Failed to load models:', error);
      console.error('[face-api] Error details:', JSON.stringify(error, null, 2));
      this.modelsLoading = false;
      return false;
    }
  }

  private startFaceDetection() {
    if (!navigator.mediaDevices?.getUserMedia) {
      console.warn('Camera API not supported in this browser.');
      this.cameraActive.set(false);
      return;
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'user' } })
      .then(async (stream) => {
        this.mediaStream = stream;
        this.cameraActive.set(true);
        const video = document.createElement('video');
        video.srcObject = stream;
        video.autoplay = true;
        video.playsInline = true;
        video.muted = true;
        video.play();
        this.videoElement = video;

        // Create canvas for photo capture
        const canvas = document.createElement('canvas');
        this.canvasElement = canvas;

        // Wait for video to be ready before starting detection
        video.addEventListener('loadedmetadata', async () => {
          // Wait a bit more for video to actually start playing
          setTimeout(async () => {
            // Try to load face-api.js models
            const modelsLoaded = await this.loadFaceApiModels();

            if (modelsLoaded) {
              // Use face-api.js for detection
              this.startFaceApiDetection(video);
            } else {
              // Fallback to heuristic detection
              console.info('face-api.js models not available. Using heuristic detection.');
              this.startHeuristicDetection(video);
            }

            // Start independent mobile phone detection (runs every 3 seconds)
            this.startMobilePhoneDetection(video);
          }, 500);
        });
      })
      .catch((err) => {
        console.warn('Camera permission denied', err);
        this.cameraActive.set(false);
        this.warningMessage.set('Camera access denied. Please enable camera access to continue with the assessment.');
        this.showWarning.set(true);
      });
  }

  private startFaceApiDetection(video: HTMLVideoElement): void {
    if (!this.faceApi) {
      console.error('face-api.js not loaded');
      this.startHeuristicDetection(video);
      return;
    }

    const detectFaces = async () => {
      if (!video || video.readyState !== video.HAVE_ENOUGH_DATA || video.videoWidth === 0) {
        return;
      }

      try {
        // Use SSD MobileNet if available, otherwise fallback to TinyFaceDetector
        let detections;
        if ((this.faceApi as any).useTinyFaceDetector) {
          // Use TinyFaceDetector as fallback
          console.log('[face-api] Using TinyFaceDetector');
          detections = await this.faceApi
            .detectAllFaces(video, new this.faceApi.TinyFaceDetectorOptions())
            .withFaceLandmarks()
            .withFaceDescriptors();
        } else {
          // Use SSD MobileNet for better accuracy
          console.log('[face-api] Using SSD MobileNet');
          const options = this.faceApi.SsdMobilenetv1Options 
            ? new this.faceApi.SsdMobilenetv1Options({ minConfidence: 0.5 })
            : { minConfidence: 0.5 };
          
          detections = await this.faceApi
            .detectAllFaces(video, options)
            .withFaceLandmarks()
            .withFaceDescriptors();
        }
        
        console.log('[face-api] Detected', detections.length, 'face(s)');

        const faceCount = detections.length;

        // Check for multiple faces
        if (faceCount > 1) {
          this.showWarningPopup('MULTIPLE_FACES', `Multiple faces detected (${faceCount})! Only one person should be visible during the assessment.`);
          this.logEvent('MULTIPLE_FACES', `Detected ${faceCount} faces`, true);
          this.noFaceCount = 0;
          this.lookingAwayCount = 0;
        }
        // Check for no face
        else if (faceCount === 0) {
          this.noFaceCount++;
          if (this.noFaceCount >= this.NO_FACE_THRESHOLD) {
            this.showWarningPopup('NO_FACE_DETECTED', 'No face detected! Please ensure your face is visible to the camera.');
            this.logEvent('NO_FACE_DETECTED', 'No face detected for extended period', false);
            this.noFaceCount = 0;
          }
          this.lookingAwayCount = 0;
        }
        // Face detected - check gaze direction
        else {
          this.noFaceCount = 0;
          
          // Detect if candidate is looking away using face landmarks
          const detection = detections[0];
          if (detection.landmarks) {
            const isLookingAway = this.detectLookingAway(detection.landmarks, video);
            if (isLookingAway) {
              this.lookingAwayCount++;
              if (this.lookingAwayCount >= this.LOOKING_AWAY_THRESHOLD) {
                this.showWarningPopup('LOOKING_AWAY', 'Please look at the screen during the assessment.');
                this.logEvent('LOOKING_AWAY', 'Candidate looking away from screen', false);
                this.lookingAwayCount = 0;
              }
            } else {
              this.lookingAwayCount = 0;
            }
          }
        }

        // Detect mobile phone (runs independently)
        // Note: detectMobilePhone is called separately via startMobilePhoneDetection
      } catch (err: unknown) {
        console.error('[face-api] Face detection error:', err);
        console.error('[face-api] Error details:', err instanceof Error ? err.message : String(err));
        this.noFaceCount++;
        if (this.noFaceCount >= this.NO_FACE_THRESHOLD) {
          this.logEvent('NO_FACE_DETECTED', 'Face detection failed - possible no face', false);
          this.noFaceCount = 0;
        }
      }
    };

    // Scan every 3 seconds for faster detection
    this.faceScanSubscription = timer(0, 3000).subscribe(() => detectFaces());
  }

  private startMobilePhoneDetection(video: HTMLVideoElement): void {
    // Run mobile phone detection independently every 3 seconds
    this.mobilePhoneScanSubscription = timer(0, 3000).subscribe(async () => {
      if (video && video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
        try {
          await this.detectMobilePhone(video);
        } catch (err) {
          console.warn('[mobile-detection] Error in mobile phone detection:', err);
        }
      }
    });
  }

  private startHeuristicDetection(video: HTMLVideoElement): void {
    const detectWithHeuristics = () => {
      if (!video || video.readyState !== video.HAVE_ENOUGH_DATA || video.videoWidth === 0) {
        return;
      }

      // Use heuristic face detection based on image analysis
      const faceDetected = this.detectFaceHeuristic(video);
      
      if (!faceDetected) {
        this.noFaceCount++;
        if (this.noFaceCount >= this.NO_FACE_THRESHOLD) {
          this.showWarningPopup('NO_FACE_DETECTED', 'No face detected! Please ensure your face is visible to the camera.');
          this.logEvent('NO_FACE_DETECTED', 'No face detected for extended period (heuristic)', false);
          this.noFaceCount = 0;
        }
      } else {
        this.noFaceCount = 0;
      }

    };

    // Scan every 3 seconds for faster detection
    this.faceScanSubscription = timer(0, 3000).subscribe(() => detectWithHeuristics());
  }

  private detectFaceHeuristic(video: HTMLVideoElement): boolean {
    // Heuristic face detection: Look for skin-tone colored regions
    // This is a simplified approach - in production, use proper ML models
    if (!this.canvasElement) return false;

    const canvas = this.canvasElement;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return false;

    if (video.readyState < video.HAVE_CURRENT_DATA) {
      return false;
    }

    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;

    // Skin tone detection: Look for pixels in the skin color range
    // Typical skin tones: R > 95, G > 40, B > 20, and R > G > B
    let skinPixels = 0;
    const totalPixels = data.length / 4;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      // Skin tone heuristic
      if (r > 95 && g > 40 && b > 20 && r > g && g > b && Math.max(r, g, b) - Math.min(r, g, b) > 15) {
        skinPixels++;
      }
    }

    // If more than 5% of pixels are skin-toned, likely a face is present
    const skinRatio = skinPixels / totalPixels;
    return skinRatio > 0.05;
  }

  private showWarningPopup(type: ProctoringEventType, message: string) {
    this.warningMessage.set(message);
    this.showWarning.set(true);
    
    // Auto-hide after 5 seconds if not acknowledged
    setTimeout(() => {
      if (this.showWarning()) {
        this.showWarning.set(false);
        this.warningMessage.set(null);
      }
    }, 5000);
  }

  showWarningMessage(message: string) {
    this.warningMessage.set(message);
    this.showWarning.set(true);
  }

  acknowledgeWarning() {
    this.showWarning.set(false);
    this.warningMessage.set(null);
  }

  private mobilePhoneDetectionCount = 0;
  private readonly MOBILE_PHONE_THRESHOLD = 2; // Require 2 consecutive detections

  private async detectMobilePhone(video: HTMLVideoElement): Promise<void> {
    if (!this.canvasElement) return;

    const canvas = this.canvasElement;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    if (video.readyState < video.HAVE_CURRENT_DATA) {
      return;
    }

    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    // Try using COCO-SSD for better object detection
    if (this.cocoSsdModel) {
      try {
        const predictions = await this.cocoSsdModel.detect(canvas);
        const mobileDevices = predictions.filter(
          (p: any) => {
            const className = p.class?.toLowerCase() || '';
            return className.includes('phone') || 
                   className.includes('cell') || 
                   className === 'laptop' || 
                   className === 'remote' ||
                   className === 'tv' ||
                   className === 'monitor';
          }
        );
        
        if (mobileDevices.length > 0) {
          console.log('[mobile-detection] COCO-SSD detected devices:', mobileDevices.map((p: any) => p.class));
          this.mobilePhoneDetectionCount++;
          if (this.mobilePhoneDetectionCount >= this.MOBILE_PHONE_THRESHOLD) {
            this.showWarningPopup('MOBILE_PHONE_DETECTED', 'Mobile phone or electronic device detected! Please remove any devices from view.');
            this.logEvent('MOBILE_PHONE_DETECTED', `Detected ${mobileDevices.length} electronic device(s): ${mobileDevices.map((p: any) => p.class).join(', ')}`, true);
            this.mobilePhoneDetectionCount = 0;
          }
        } else {
          this.mobilePhoneDetectionCount = 0;
        }
        return;
      } catch (err) {
        console.warn('[ml-models] COCO-SSD detection failed, falling back to heuristic', err);
      }
    }

    // Fallback to heuristic detection
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;

    // Check for bright rectangular regions (potential phone screens)
    let brightRegions = 0;
    const threshold = 220; // Higher threshold to reduce false positives

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const brightness = (r + g + b) / 3;

      if (brightness > threshold) {
        brightRegions++;
      }
    }

    // If more than 30% of pixels are very bright, might be a phone screen (lowered threshold)
    const brightRatio = brightRegions / (data.length / 4);
    if (brightRatio > 0.30) {
      // Additional check: look for rectangular patterns
      const hasRectangularPattern = this.detectRectangularPattern(imageData);
      if (hasRectangularPattern) {
        console.log('[mobile-detection] Heuristic detection: bright region + rectangular pattern detected', {
          brightRatio: (brightRatio * 100).toFixed(1) + '%',
          count: this.mobilePhoneDetectionCount + 1
        });
        this.mobilePhoneDetectionCount++;
        if (this.mobilePhoneDetectionCount >= this.MOBILE_PHONE_THRESHOLD) {
          this.showWarningPopup('MOBILE_PHONE_DETECTED', 'Mobile phone or electronic device detected! Please remove any devices from view.');
          this.logEvent('MOBILE_PHONE_DETECTED', 'Potential mobile phone detected in camera view (heuristic)', true);
          this.mobilePhoneDetectionCount = 0; // Reset after logging
        }
      } else {
        this.mobilePhoneDetectionCount = 0;
      }
    } else {
      this.mobilePhoneDetectionCount = 0;
    }
  }

  /**
   * Detects if candidate is looking away from screen using face landmarks
   * Uses nose position relative to face center and eye positions
   * Includes baseline calibration to reduce false positives
   */
  private detectLookingAway(landmarks: any, video: HTMLVideoElement): boolean {
    if (!landmarks || !landmarks.positions) return false;

    const positions = landmarks.positions;

    // Get key facial landmarks (68-point model)
    const noseTip = positions[30];
    const leftEyeCenter = {
      x: (positions[36].x + positions[37].x + positions[38].x + positions[39].x + positions[40].x + positions[41].x) / 6,
      y: (positions[36].y + positions[37].y + positions[38].y + positions[39].y + positions[40].y + positions[41].y) / 6
    };
    const rightEyeCenter = {
      x: (positions[42].x + positions[43].x + positions[44].x + positions[45].x + positions[46].x + positions[47].x) / 6,
      y: (positions[42].y + positions[43].y + positions[44].y + positions[45].y + positions[46].y + positions[47].y) / 6
    };

    // Calculate eye center
    const eyeCenterX = (leftEyeCenter.x + rightEyeCenter.x) / 2;
    const eyeCenterY = (leftEyeCenter.y + rightEyeCenter.y) / 2;

    // Calculate face width and height for normalization
    const faceWidth = Math.abs(rightEyeCenter.x - leftEyeCenter.x);
    const faceHeight = Math.abs(noseTip.y - eyeCenterY);

    // Establish baseline on first detection (calibration)
    if (!this.baselineFacePosition) {
      this.baselineFacePosition = {
        x: noseTip.x - eyeCenterX,
        y: noseTip.y - eyeCenterY
      };
      console.log('[gaze-detection] Baseline established');
      return false; // Don't trigger on first detection
    }

    // Calculate deviation from baseline (normalized by face size)
    const horizontalOffset = (noseTip.x - eyeCenterX) - this.baselineFacePosition.x;
    const verticalOffset = (noseTip.y - eyeCenterY) - this.baselineFacePosition.y;

    // Normalize by face dimensions
    const horizontalDeviation = Math.abs(horizontalOffset / (faceWidth || 1));
    const verticalDeviation = Math.abs(verticalOffset / (faceHeight || 1));

    // More conservative thresholds to reduce false positives
    // Only trigger on significant head movements (30%+ deviation from baseline)
    const HORIZONTAL_THRESHOLD = 0.30; // 30% of face width deviation
    const VERTICAL_THRESHOLD = 0.35; // 35% of face height deviation

    const isLookingAway = 
      horizontalDeviation > HORIZONTAL_THRESHOLD || 
      verticalDeviation > VERTICAL_THRESHOLD;

    if (isLookingAway) {
      console.log('[gaze-detection] Looking away detected:', {
        horizontalDeviation: (horizontalDeviation * 100).toFixed(1) + '%',
        verticalDeviation: (verticalDeviation * 100).toFixed(1) + '%',
        count: this.lookingAwayCount + 1
      });
    }

    return isLookingAway;
  }

  private detectRectangularPattern(imageData: ImageData): boolean {
    // Simplified rectangular pattern detection
    // In production, use proper computer vision or ML models
    const data = imageData.data;
    const width = imageData.width;
    const height = imageData.height;

    // Check for horizontal and vertical lines (indicating rectangular objects)
    let horizontalLines = 0;
    let verticalLines = 0;

    // Sample horizontal lines (every 20px to reduce computation)
    for (let y = 0; y < height; y += 20) {
      let consecutiveBright = 0;
      let maxConsecutive = 0;
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const brightness = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
        if (brightness > 200) {
          consecutiveBright++;
          maxConsecutive = Math.max(maxConsecutive, consecutiveBright);
        } else {
          consecutiveBright = 0;
        }
      }
      if (maxConsecutive > width * 0.4) {
        horizontalLines++;
      }
    }

    // Sample vertical lines (every 20px)
    for (let x = 0; x < width; x += 20) {
      let consecutiveBright = 0;
      let maxConsecutive = 0;
      for (let y = 0; y < height; y++) {
        const idx = (y * width + x) * 4;
        const brightness = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
        if (brightness > 200) {
          consecutiveBright++;
          maxConsecutive = Math.max(maxConsecutive, consecutiveBright);
        } else {
          consecutiveBright = 0;
        }
      }
      if (maxConsecutive > height * 0.4) {
        verticalLines++;
      }
    }

    // If we detect multiple horizontal and vertical lines, might be a rectangular device
    return horizontalLines >= 3 && verticalLines >= 3;
  }

  private monitorNetwork() {
    this.listeners.push(
      this.registerEvent(window, 'offline', () => this.logEvent('NETWORK_FLUCTUATION', 'Offline detected'))
    );
    this.listeners.push(
      this.registerEvent(window, 'online', () => this.logEvent('NETWORK_FLUCTUATION', 'Back online'))
    );
  }
}


